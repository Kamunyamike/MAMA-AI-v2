"""Serving-time inference engine.

    engine = MamaAIEngine.from_dir("artifacts/synthetic_run")   # or MamaAIEngine() for reference mode
    result = engine.analyse(image_bytes, clinical_dict, scan_meta={"depth_cm": 16})

Modes
  "trained"   - U-Net segmentation + gated fusion network (+ LightGBM explanations)
                Requires torch and the artefacts written by training/pipeline.py.
  "reference" - classical segmentation + transparent reference logistic model.
                numpy/scipy/Pillow only: runs on a Raspberry Pi / low-end server.

Every result carries: risk probability and category, component scores,
biomarkers, quality assessment, contributions (explanations), clinical red
flags, recommendation text, model provenance and a non-diagnostic disclaimer.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import time
from pathlib import Path
from typing import Any, Mapping

import numpy as np
from PIL import Image

from ..data.datasets import roi_crop
from ..data.features import ALL_FEATURES, Standardizer, clinical_feature_dict, feature_vector
from ..models import reference
from ..preprocessing.biomarkers import classical_placenta_segmentation, extract_biomarkers
from ..preprocessing.standardize import standardize

REF = reference.REF
DISCLAIMER = ("Research prototype - decision support only. Not a diagnostic device. Risk estimates have not been "
              "clinically validated. Always follow national ANC and malaria-in-pregnancy guidelines and clinical judgement.")


def risk_category(p: float) -> str:
    t = REF["risk_thresholds"]
    return "high" if p >= t["high"] else "moderate" if p >= t["moderate"] else "low"


def red_flags(clinical: Mapping[str, Any]) -> list[dict]:
    rf, flags = REF["red_flags"], []
    hb = clinical.get("hemoglobin_g_dl")
    sbp, dbp = clinical.get("systolic_bp"), clinical.get("diastolic_bp")
    if hb is not None and float(hb) < rf["severe_anaemia_hb"]:
        flags.append({"code": "SEVERE_ANAEMIA", "severity": "urgent", "text": f"Hb {hb} g/dL < {rf['severe_anaemia_hb']}"})
    elif hb is not None and float(hb) < 11:
        flags.append({"code": "ANAEMIA", "severity": "warning", "text": f"Hb {hb} g/dL (< 11)"})
    if sbp and dbp and (float(sbp) >= rf["severe_hypertension_sbp"] or float(dbp) >= rf["severe_hypertension_dbp"]):
        flags.append({"code": "SEVERE_HYPERTENSION", "severity": "urgent", "text": f"BP {sbp}/{dbp}"})
    elif sbp and dbp and (float(sbp) >= rf["hypertension_sbp"] or float(dbp) >= rf["hypertension_dbp"]):
        flags.append({"code": "HYPERTENSION", "severity": "warning", "text": f"BP {sbp}/{dbp}"})
    if (clinical.get("malaria_rdt") or "").lower() == "positive":
        flags.append({"code": "MALARIA_RDT_POSITIVE", "severity": "urgent" if clinical.get("fever_last_7d") else "warning",
                      "text": "Positive malaria RDT - treat per national guideline"})
    d = clinical_feature_dict(clinical)
    if d["sfh_lag_cm"] >= 2:
        flags.append({"code": "SFH_LAG", "severity": "warning",
                      "text": "Fundal height lags gestational age by > 4 cm - possible growth restriction"})
    return flags


def recommendation(category: str, flags: list[dict], image_used: bool, quality: float) -> dict:
    urgent = any(f["severity"] == "urgent" for f in flags)
    if urgent:
        level, action = "urgent_referral", "Refer the same day to the nearest facility with a clinician."
    elif category == "high":
        level, action = "referral", "Refer within 72 hours for clinician review, malaria testing (RDT/microscopy) and obstetric ultrasound."
    elif category == "moderate":
        level, action = "enhanced_follow_up", "Confirm IPTp-SP schedule and ITN use; repeat assessment at next ANC contact (<= 4 weeks)."
    else:
        level, action = "routine", "Continue routine ANC schedule, IPTp-SP per guideline and nightly ITN use."
    notes = []
    if not image_used:
        notes.append("Image not used (missing or quality below threshold) - estimate is based on clinical data only; rescan if possible.")
    elif quality < 0.6:
        notes.append("Image quality is marginal - consider rescanning.")
    return {"level": level, "action": action, "notes": notes}


def _png_b64(arr: np.ndarray) -> str:
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def overlay_png(img: np.ndarray, mask: np.ndarray, heat: np.ndarray | None = None) -> str:
    g = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    rgb = np.stack([g, g, g], -1).astype(np.float32)
    if heat is not None:
        h = np.clip(heat, 0, 1)
        rgb[..., 0] = rgb[..., 0] * (1 - 0.5 * h) + 255 * 0.5 * h
        rgb[..., 1] = rgb[..., 1] * (1 - 0.3 * h)
    from scipy import ndimage as ndi
    edge = mask.astype(bool) ^ ndi.binary_erosion(mask.astype(bool), iterations=1)
    rgb[edge] = [40, 220, 160]
    return _png_b64(rgb.clip(0, 255).astype(np.uint8))


class MamaAIEngine:
    def __init__(self, model_dir: str | Path | None = None, image_size: int = 128, roi_size: int = 96):
        self.mode = "reference"
        self.model_dir = Path(model_dir) if model_dir else None
        self.image_size, self.roi_size = image_size, roi_size
        self.version = REF["version"]
        self.card: dict = {"model_name": REF["name"], "version": REF["version"], "status": REF["status"]}
        if self.model_dir and (self.model_dir / "gated_fusion.pt").exists():
            try:
                self._load_trained()
            except Exception as e:  # pragma: no cover - fall back safely
                self.load_error = str(e)
                self.mode = "reference"

    @classmethod
    def from_dir(cls, d):
        return cls(d)

    def _load_trained(self):
        import torch
        from ..models.networks import GatedFusionNet, PlacentaUNet, build_image_encoder
        from ..models.tabular import CalibratedTabularModel
        card = json.loads((self.model_dir / "model_card.json").read_text())
        cfg = card["config"]
        self.image_size, self.roi_size = cfg["image_size"], cfg["roi_size"]
        self.seg = PlacentaUNet(base=cfg["seg_base"])
        self.seg.load_state_dict(torch.load(self.model_dir / "placenta_unet.pt", map_location="cpu"))
        self.seg.eval()
        self.fusion = GatedFusionNet(build_image_encoder(cfg["backbone"], False), len(ALL_FEATURES), n_aux=0)
        self.fusion.load_state_dict(torch.load(self.model_dir / "gated_fusion.pt", map_location="cpu"))
        self.fusion.eval()
        self.scaler = Standardizer.from_dict(json.loads((self.model_dir / "scaler.json").read_text()))
        tab_path = self.model_dir / "lightgbm_full.joblib"
        self.tab = CalibratedTabularModel.load(tab_path) if tab_path.exists() else None
        self.card = card
        self.version = card["version"]
        self.mode = "trained"
        self._torch = torch

    # ------------------------------------------------------------------ #
    def _segment(self, img, sector):
        if self.mode == "trained":
            with self._torch.no_grad():
                x = self._torch.from_numpy(img[None, None].astype(np.float32))
                prob = self._torch.sigmoid(self.seg(x))[0, 0].numpy()
            return (prob > 0.5) & sector, prob
        m = classical_placenta_segmentation(img, sector)
        return m, m.astype(np.float32)

    def analyse(self, image: bytes | np.ndarray | None, clinical: Mapping[str, Any],
                scan_meta: Mapping[str, Any] | None = None, include_images: bool = True) -> dict:
        t0 = time.time()
        scan_meta = scan_meta or {}
        depth_cm = float(scan_meta.get("depth_cm") or 16.0)
        ga = clinical.get("gestational_age_weeks")
        result: dict[str, Any] = {"model": {"mode": self.mode, "version": self.version, "name": self.card.get("model_name")}}
        biomarkers, quality, st, mask = None, 0.0, None, None
        if image is not None:
            st = standardize(image, self.image_size)
            quality = st.quality
            mask, prob = self._segment(st.image, st.sector_mask)
            biomarkers = extract_biomarkers(st.image, mask, st.sector_mask, float(ga) if ga else None, depth_cm)
            result["image_hash"] = hashlib.sha256(st.image.tobytes()).hexdigest()[:16]
            result["standardization"] = {"steps": st.steps, "quality": round(quality, 3),
                                         "quality_components": {k: round(v, 3) for k, v in st.quality_components.items()}}
        ref = reference.predict(clinical, biomarkers, quality)
        if self.mode == "trained":
            fv = feature_vector(clinical, biomarkers, quality)[None]
            T = self.scaler.transform(fv)
            roi = roi_crop(st.image, mask, self.roi_size) if st is not None else np.zeros((self.roi_size,) * 2, np.float32)
            q = np.array([[quality if (biomarkers and biomarkers.get("roi_found")) else 0.0]], np.float32)
            with self._torch.no_grad():
                out = self.fusion(self._torch.from_numpy(roi[None, None]), self._torch.from_numpy(T),
                                  self._torch.from_numpy(q), return_gate=True)
            p = float(self._torch.sigmoid(out["pm_logit"])[0])
            gate = float(out["gate"][0])
            contributions = ref["contributions"]
            if self.tab is not None:
                c = self.tab.contributions(fv)[0]
                contributions = dict(sorted({ALL_FEATURES[i]: float(c[i]) for i in range(len(ALL_FEATURES))
                                             if abs(c[i]) > 1e-3}.items(), key=lambda kv: -abs(kv[1])))
            scores = {"fusion": p, "reference": ref["probability"], "clinical_only": ref["clinical_probability"],
                      "image_gate": gate}
            image_used = q[0, 0] > 0
        else:
            p = ref["probability"]
            contributions = ref["contributions"]
            scores = {"fusion": p, "clinical_only": ref["clinical_probability"], "image_only": ref["image_probability"]}
            image_used = ref["image_used"]
        cat = risk_category(p)
        flags = red_flags(clinical)
        result.update(
            risk={"placental_malaria_probability": round(p, 4), "category": cat, "scores": scores},
            biomarkers=biomarkers, image_used=bool(image_used), image_quality=round(quality, 3),
            contributions={k: round(v, 4) for k, v in list(contributions.items())[:10]},
            red_flags=flags, recommendation=recommendation(cat, flags, bool(image_used), quality),
            disclaimer=DISCLAIMER, latency_ms=round((time.time() - t0) * 1000, 1),
        )
        if include_images and st is not None:
            heat = None
            if biomarkers and biomarkers.get("roi_found"):
                from scipy import ndimage as ndi
                dark = ndi.gaussian_filter((st.image < 0.6 * np.median(st.image[mask])) & mask, 2)
                bright = ndi.gaussian_filter((st.image > 0.9) & mask, 2)
                heat = np.clip(2.5 * dark + 4 * bright, 0, 1)
            result["images"] = {"standardized_png": _png_b64((st.image * 255).astype(np.uint8)),
                                "overlay_png": overlay_png(st.image, mask, heat)}
        return result
