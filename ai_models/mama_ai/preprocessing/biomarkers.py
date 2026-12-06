"""Placental ROI extraction and quantitative ultrasound biomarkers.

Given a standardised image and a placenta mask (from the U-Net, or from the
classical fallback below) we compute interpretable biomarkers that a
clinician can sanity-check, and that feed the tabular/fusion branch:

  thickness_mm            maximal perpendicular thickness (median of column-wise extents)
  thickness_z             vs. the GA-in-mm rule of thumb (sd ~ 6 mm)
  heterogeneity           coefficient of variation of smoothed echotexture
  calcification_fraction  fraction of ROI pixels that are bright foci (> p99.5 of sector + local peak)
  lesion_fraction         fraction of ROI that is hypoechoic (lakes / infarct-like)
  area_fraction           ROI area / sector area
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

REF = json.loads((Path(__file__).resolve().parents[1] / "reference_model.json").read_text())


def classical_placenta_segmentation(img: np.ndarray, sector: np.ndarray,
                                    top_frac: float = 0.19) -> np.ndarray:
    """Heuristic placenta segmentation for anterior placentas (reference mode).

    Per image column: skip the superficial layers (skin, fat, rectus,
    myometrium ~ first `top_frac` of the sector depth), then grow downward
    through medium-echogenicity tissue until the anechoic amniotic fluid
    begins (intensity stays below a data-driven threshold for >= 6 px).
    Works on the synthetic generator and gives a rough ROI on many real
    anterior-placenta images; the trained U-Net replaces it when weights
    are available.
    """
    sm = ndi.gaussian_filter(img, 2.5)
    H, W = img.shape
    rows = np.nonzero(sector.any(1))[0]
    if rows.size < 20:
        return np.zeros_like(sector, dtype=bool)
    y0, y1 = rows[0], rows[-1]
    h = y1 - y0
    band = sector.copy()
    band[: y0 + int(top_frac * h)] = False
    band[y0 + int((top_frac + 0.12) * h):] = False
    if band.sum() < 50:
        return np.zeros_like(sector, dtype=bool)
    tissue_level = max(float(np.quantile(sm[band], 0.8)), 0.6)  # floor: no leak if placenta out of view
    thr = 0.40 * tissue_level
    mask = np.zeros_like(sector, dtype=bool)
    start = y0 + int(top_frac * h)
    low = sm < thr
    run = 10
    for x in range(W):
        if not sector[start, x]:
            continue
        col_low = low[start:, x] | ~sector[start:, x]
        # first position where `run` consecutive low pixels begin
        csum = np.convolve(col_low.astype(np.int16), np.ones(run, np.int16), "valid")
        idx = np.nonzero(csum >= run)[0]
        bot = start + (int(idx[0]) if idx.size else 0)
        if bot - start > 3:
            mask[start:bot, x] = True
    mask &= sector
    mask = ndi.binary_opening(mask, iterations=2)
    lab, n = ndi.label(mask)
    if n:
        sizes = ndi.sum(mask, lab, range(1, n + 1))
        mask = lab == (int(np.argmax(sizes)) + 1)
    mask = ndi.binary_fill_holes(mask)
    return mask


def extract_biomarkers(img: np.ndarray, mask: np.ndarray, sector: np.ndarray,
                       gestational_age_weeks: float | None, depth_cm: float = 16.0) -> dict:
    mask = mask.astype(bool)
    rr = REF["image"]["reference_ranges"]
    out = dict(thickness_mm=None, thickness_z=0.0, heterogeneity=None, heterogeneity_z=0.0,
               calcification_fraction=None, calcification_z=0.0, lesion_fraction=None, lesion_z=0.0,
               area_fraction=0.0, roi_found=False)
    if mask.sum() < 80:
        return out
    ys = np.nonzero(sector.any(1))[0]
    sector_height_px = max(1, ys[-1] - ys[0])
    mm_per_px = depth_cm * 10.0 / sector_height_px
    col_extent = mask.sum(0)
    col_extent = col_extent[col_extent > 0]
    thickness = float(np.percentile(col_extent, 35) * mm_per_px)  # lower percentile: central columns run ~perpendicular to the plate
    roi = img[mask]
    sm = ndi.gaussian_filter(img, 3.0)[mask]
    het = float(sm.std() / (sm.mean() + 1e-6))
    bright_thr = max(np.quantile(img[sector], 0.995), 0.8)
    peaks = (img == ndi.maximum_filter(img, 3)) & (img > bright_thr) & mask
    calc = float(peaks.sum() / mask.sum())
    lesion = float((ndi.gaussian_filter(img, 1.5) < 0.6 * np.median(roi))[mask].mean())
    ga = gestational_age_weeks or 28.0
    out.update(
        thickness_mm=round(thickness, 1),
        thickness_z=round((thickness - ga) / rr["thickness_mm"]["sd_mm"], 2),
        heterogeneity=round(het, 3),
        heterogeneity_z=round((het - rr["heterogeneity"]["mean"]) / rr["heterogeneity"]["sd"], 2),
        calcification_fraction=round(calc, 4),
        calcification_z=round((calc - rr["calcification_fraction"]["mean"]) / rr["calcification_fraction"]["sd"], 2),
        lesion_fraction=round(lesion, 3),
        lesion_z=round((lesion - rr["lesion_fraction"]["mean"]) / rr["lesion_fraction"]["sd"], 2),
        area_fraction=round(float(mask.sum() / max(1, sector.sum())), 3),
        roi_found=True,
    )
    return out
