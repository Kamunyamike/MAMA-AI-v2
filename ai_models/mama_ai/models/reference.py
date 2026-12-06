"""Transparent reference model (logistic, hand-specified coefficients).

Used (a) as the serving model before trained weights exist, (b) as a
clinically interpretable baseline in experiments, and (c) mirrored 1:1 in the
browser simulation. Coefficients live in reference_model.json and are
ILLUSTRATIVE ONLY.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Mapping

from ..data.features import clinical_feature_dict

REF = json.loads((Path(__file__).resolve().parents[1] / "reference_model.json").read_text())


def _sig(z):
    return 1 / (1 + math.exp(-z))


def clinical_logit(clinical: Mapping[str, Any]) -> tuple[float, dict]:
    d = clinical_feature_dict(clinical)
    co = REF["clinical"]["coefficients"]
    contrib = {k: co[k] * d.get(k, 0.0) for k in co}
    return REF["clinical"]["intercept"] + sum(contrib.values()), contrib


def image_logit(biomarkers: Mapping[str, Any]) -> tuple[float, dict]:
    co = REF["image"]["coefficients"]
    contrib = {}
    for k, w in co.items():
        v = biomarkers.get(k) or 0.0
        contrib[k] = w * max(-2.0, min(4.0, float(v)))  # clamp outliers
    return sum(contrib.values()), contrib


def predict(clinical: Mapping[str, Any], biomarkers: Mapping[str, Any] | None, quality: float) -> dict:
    zc, cc = clinical_logit(clinical)
    use_img = biomarkers is not None and biomarkers.get("roi_found") and quality >= REF["fusion"]["quality_floor"]
    zi, ci = image_logit(biomarkers) if use_img else (0.0, {})
    q = quality if use_img else 0.0
    z = REF["fusion"]["w_clinical"] * zc + REF["fusion"]["w_image"] * q * zi
    contributions = {**{f"clinical:{k}": v for k, v in cc.items() if abs(v) > 1e-9},
                     **{f"image:{k}": q * v for k, v in ci.items()}}
    return {
        "probability": _sig(z),
        "clinical_probability": _sig(zc),
        "image_probability": _sig(REF["clinical"]["intercept"] + zi) if use_img else None,
        "image_used": bool(use_img),
        "logit": z,
        "contributions": dict(sorted(contributions.items(), key=lambda kv: -abs(kv[1]))),
    }
