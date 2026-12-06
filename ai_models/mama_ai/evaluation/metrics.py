"""Evaluation metrics for screening-oriented risk models.

Beyond AUROC we report what matters for a referral tool used by community
health workers: sensitivity at a fixed high specificity (and vice versa),
calibration (ECE, Brier, calibration slope/intercept), decision-curve net
benefit, bootstrap confidence intervals, and subgroup (fairness) breakdowns.
Segmentation metrics: Dice, IoU, 95th-percentile Hausdorff distance.
"""
from __future__ import annotations

import numpy as np
from scipy import ndimage as ndi
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score, roc_curve


def ece(y, p, n_bins: int = 10) -> float:
    y, p = np.asarray(y), np.asarray(p)
    bins = np.linspace(0, 1, n_bins + 1)
    idx = np.clip(np.digitize(p, bins) - 1, 0, n_bins - 1)
    e = 0.0
    for b in range(n_bins):
        m = idx == b
        if m.any():
            e += m.mean() * abs(y[m].mean() - p[m].mean())
    return float(e)


def calibration_slope_intercept(y, p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    lo = np.log(p / (1 - p)).reshape(-1, 1)
    lr = LogisticRegression(C=1e6, max_iter=1000).fit(lo, y)
    return float(lr.coef_[0, 0]), float(lr.intercept_[0])


def sens_at_spec(y, p, spec: float = 0.80):
    fpr, tpr, thr = roc_curve(y, p)
    ok = (1 - fpr) >= spec
    i = np.argmax(tpr * ok)
    return float(tpr[i]), float(thr[i])


def spec_at_sens(y, p, sens: float = 0.90):
    fpr, tpr, thr = roc_curve(y, p)
    ok = tpr >= sens
    i = np.argmax(ok)
    return float(1 - fpr[i]), float(thr[i])


def net_benefit(y, p, thresholds=np.linspace(0.05, 0.6, 12)):
    y, p = np.asarray(y), np.asarray(p)
    n, prev = len(y), y.mean()
    out = []
    for t in thresholds:
        tp = ((p >= t) & (y == 1)).sum()
        fp = ((p >= t) & (y == 0)).sum()
        nb = tp / n - fp / n * t / (1 - t)
        nb_all = prev - (1 - prev) * t / (1 - t)
        out.append({"threshold": round(float(t), 3), "model": float(nb), "treat_all": float(nb_all), "treat_none": 0.0})
    return out


def binary_report(y, p, n_boot: int = 200, seed: int = 0) -> dict:
    y, p = np.asarray(y).astype(int), np.asarray(p).astype(float)
    rep = {
        "n": int(len(y)), "prevalence": float(y.mean()),
        "auroc": float(roc_auc_score(y, p)), "auprc": float(average_precision_score(y, p)),
        "brier": float(brier_score_loss(y, p)), "ece": ece(y, p),
    }
    rep["sens_at_spec80"], rep["thr_spec80"] = sens_at_spec(y, p, 0.80)
    rep["spec_at_sens90"], rep["thr_sens90"] = spec_at_sens(y, p, 0.90)
    rep["calibration_slope"], rep["calibration_intercept"] = calibration_slope_intercept(y, p)
    rng = np.random.default_rng(seed)
    boots = []
    for _ in range(n_boot):
        i = rng.integers(0, len(y), len(y))
        if len(np.unique(y[i])) == 2:
            boots.append(roc_auc_score(y[i], p[i]))
    if boots:
        rep["auroc_ci95"] = [float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))]
    rep["decision_curve"] = net_benefit(y, p)
    return rep


def subgroup_report(y, p, groups: dict[str, np.ndarray]) -> dict:
    out = {}
    for name, g in groups.items():
        for val in np.unique(g):
            m = g == val
            if m.sum() >= 20 and len(np.unique(y[m])) == 2:
                out[f"{name}={val}"] = {"n": int(m.sum()), "auroc": float(roc_auc_score(y[m], p[m])),
                                        "prevalence": float(y[m].mean()), "mean_pred": float(p[m].mean())}
    return out


# -- segmentation ------------------------------------------------------------ #
def dice(a, b):
    a, b = a.astype(bool), b.astype(bool)
    return float(2 * (a & b).sum() / (a.sum() + b.sum() + 1e-8))


def iou(a, b):
    a, b = a.astype(bool), b.astype(bool)
    return float((a & b).sum() / ((a | b).sum() + 1e-8))


def hd95(a, b):
    a, b = a.astype(bool), b.astype(bool)
    if not a.any() or not b.any():
        return float("nan")
    ea = a ^ ndi.binary_erosion(a)
    eb = b ^ ndi.binary_erosion(b)
    da = ndi.distance_transform_edt(~eb)[ea]
    db = ndi.distance_transform_edt(~ea)[eb]
    return float(np.percentile(np.r_[da, db], 95))
