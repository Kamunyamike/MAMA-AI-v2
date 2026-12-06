"""Clinical feature engineering shared by the tabular branch, the fusion
network, the reference model and the backend. One function, one schema, so
training and serving can never disagree about feature order."""
from __future__ import annotations

import math
from typing import Any, Mapping

import numpy as np

CLINICAL_FEATURES = [
    "maternal_age", "age_under_20", "gravidity", "primigravida", "gestational_age_weeks",
    "hemoglobin_g_dl", "hb_deficit", "malaria_rdt_positive", "malaria_rdt_missing", "fever_last_7d",
    "iptp_doses", "itn_use", "hiv_positive", "hiv_unknown", "muac_cm", "muac_low",
    "systolic_bp", "diastolic_bp", "moderate_endemicity", "high_endemicity",
    "sfh_lag_cm", "previous_adverse_outcome",
]
BIOMARKER_FEATURES = ["thickness_z", "heterogeneity_z", "calcification_z", "lesion_z", "image_quality"]
ALL_FEATURES = CLINICAL_FEATURES + BIOMARKER_FEATURES


def _f(v, default=math.nan):
    try:
        return float(v) if v is not None and v != "" else default
    except (TypeError, ValueError):
        return default


def clinical_feature_dict(c: Mapping[str, Any]) -> dict:
    age = _f(c.get("maternal_age"))
    grav = _f(c.get("gravidity"))
    ga = _f(c.get("gestational_age_weeks"))
    hb = _f(c.get("hemoglobin_g_dl"))
    muac = _f(c.get("muac_cm"))
    sfh = _f(c.get("fundal_height_cm"))
    rdt = (c.get("malaria_rdt") or "not_done").lower()
    hiv = (c.get("hiv_status") or "unknown").lower()
    end = (c.get("endemicity") or "moderate").lower()
    return {
        "maternal_age": age,
        "age_under_20": float(age < 20) if not math.isnan(age) else 0.0,
        "gravidity": grav,
        "primigravida": float(grav == 1) if not math.isnan(grav) else 0.0,
        "gestational_age_weeks": ga,
        "hemoglobin_g_dl": hb,
        "hb_deficit": max(0.0, 11.0 - hb) if not math.isnan(hb) else 0.0,
        "malaria_rdt_positive": float(rdt == "positive"),
        "malaria_rdt_missing": float(rdt not in ("positive", "negative")),
        "fever_last_7d": float(bool(c.get("fever_last_7d"))),
        "iptp_doses": float(min(3, _f(c.get("iptp_doses"), 0.0))),
        "itn_use": float(bool(c.get("itn_use"))),
        "hiv_positive": float(hiv == "positive"),
        "hiv_unknown": float(hiv not in ("positive", "negative")),
        "muac_cm": muac,
        "muac_low": float(muac < 23) if not math.isnan(muac) else 0.0,
        "systolic_bp": _f(c.get("systolic_bp")),
        "diastolic_bp": _f(c.get("diastolic_bp")),
        "moderate_endemicity": float(end == "moderate"),
        "high_endemicity": float(end == "high"),
        "sfh_lag_cm": max(0.0, (ga - sfh) - 2.0) if not (math.isnan(ga) or math.isnan(sfh)) else 0.0,
        "previous_adverse_outcome": float(bool(c.get("previous_adverse_outcome"))),
    }


def feature_vector(clinical: Mapping[str, Any], biomarkers: Mapping[str, Any] | None = None,
                   image_quality: float | None = None, include_biomarkers: bool = True) -> np.ndarray:
    d = clinical_feature_dict(clinical)
    vec = [d[k] for k in CLINICAL_FEATURES]
    if include_biomarkers:
        b = biomarkers or {}
        vec += [_f(b.get("thickness_z"), 0.0), _f(b.get("heterogeneity_z"), 0.0),
                _f(b.get("calcification_z"), 0.0), _f(b.get("lesion_z"), 0.0),
                _f(image_quality, 0.0)]
    return np.asarray(vec, dtype=np.float32)


class Standardizer:
    """Median-impute + z-score, serialisable to JSON for serving."""

    def __init__(self, mean=None, std=None, median=None):
        self.mean, self.std, self.median = mean, std, median

    def fit(self, X: np.ndarray):
        self.median = np.nanmedian(X, 0)
        Xi = np.where(np.isnan(X), self.median, X)
        self.mean, self.std = Xi.mean(0), Xi.std(0) + 1e-6
        return self

    def transform(self, X: np.ndarray) -> np.ndarray:
        X = np.where(np.isnan(X), self.median, X)
        return ((X - self.mean) / self.std).astype(np.float32)

    def to_dict(self):
        return {k: np.asarray(getattr(self, k)).tolist() for k in ("mean", "std", "median")}

    @classmethod
    def from_dict(cls, d):
        return cls(*(np.asarray(d[k], dtype=np.float32) for k in ("mean", "std", "median")))
