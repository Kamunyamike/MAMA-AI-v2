"""Synthetic maternal ultrasound + clinical data generator.

Everything produced here is SYNTHETIC. It exists so that the full pipeline
(standardisation -> segmentation -> image branch -> tabular branch -> fusion ->
API -> dashboard) can be built and tested before real, ethically approved data
is available. Effects are literature-informed in *direction* only; magnitudes
are invented. Never report metrics on this data as clinical performance.

Image model
-----------
A curvilinear (convex-probe) B-mode sector is rendered in polar coordinates:
skin / subcutaneous fat -> rectus muscle -> myometrium -> placenta (anterior)
-> amniotic fluid -> fetal part (skull ring). Rayleigh speckle, depth
attenuation and time-gain compensation are applied. Placental-malaria-like
phenotypes (the "abnormal" class) shift thickness, echotexture heterogeneity,
micro-calcification density and hypoechoic lesion ("lake") burden - with deliberate
overlap with normal placentas so the task is not trivially separable.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict, field
from typing import Optional

import numpy as np
from scipy import ndimage as ndi


# --------------------------------------------------------------------------- #
# Clinical record generator
# --------------------------------------------------------------------------- #
ENDEMICITY = ("low", "moderate", "high")


@dataclass
class ClinicalRecord:
    maternal_age: float
    gravidity: int
    gestational_age_weeks: float
    hemoglobin_g_dl: float
    malaria_rdt: str            # "positive" | "negative" | "not_done"
    fever_last_7d: bool
    iptp_doses: int
    itn_use: bool
    hiv_status: str             # "positive" | "negative" | "unknown"
    muac_cm: float
    systolic_bp: int
    diastolic_bp: int
    endemicity: str             # "low" | "moderate" | "high"
    fundal_height_cm: float
    previous_adverse_outcome: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class ImagePhenotype:
    gestational_age_weeks: float
    thickness_mm: float
    heterogeneity: float        # 0..1 texture irregularity amplitude
    calcification_density: float  # bright foci per cm^2 (approx)
    lesion_burden: float        # fraction of placenta that is hypoechoic lakes
    placenta_position: str = "anterior"
    depth_cm: float = 16.0
    gain: float = 1.0
    seed: int = 0


@dataclass
class SyntheticCase:
    case_id: str
    clinical: ClinicalRecord
    phenotype: ImagePhenotype
    placental_malaria: int      # latent label (synthetic ground truth)
    image: Optional[np.ndarray] = field(default=None, repr=False)
    mask: Optional[np.ndarray] = field(default=None, repr=False)


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def sample_clinical(rng: np.random.Generator) -> ClinicalRecord:
    age = float(np.clip(rng.normal(25, 6), 14, 45))
    gravidity = int(1 + rng.poisson(1.6 if age > 22 else 0.5))
    ga = float(np.clip(rng.normal(27, 6), 14, 40))
    endemic = rng.choice(ENDEMICITY, p=[0.25, 0.35, 0.40])
    itn = bool(rng.random() < 0.62)
    iptp = int(min(3, rng.poisson(1.3 if ga > 20 else 0.3)))
    hiv = rng.choice(["negative", "positive", "unknown"], p=[0.86, 0.06, 0.08])
    muac = float(np.clip(rng.normal(25.5, 2.8), 17, 36))
    fever = bool(rng.random() < 0.12)
    rdt = rng.choice(["negative", "positive", "not_done"], p=[0.72, 0.13, 0.15])
    hb = float(np.clip(rng.normal(11.2, 1.5), 5.0, 15.5))
    sbp = int(np.clip(rng.normal(114, 13), 85, 185))
    dbp = int(np.clip(sbp * 0.64 + rng.normal(0, 6), 50, 125))
    sfh = float(np.clip(ga + rng.normal(0, 1.8), 12, 42))
    prev = bool(gravidity > 1 and rng.random() < 0.12)
    return ClinicalRecord(age, gravidity, ga, hb, str(rdt), fever, iptp, itn, str(hiv),
                          muac, sbp, dbp, str(endemic), sfh, prev)


def latent_pm_probability(c: ClinicalRecord) -> float:
    """Synthetic data-generating process for placental malaria (PM)."""
    z = -2.6
    z += 0.95 * (c.gravidity == 1)
    z += 0.5 * (c.maternal_age < 20)
    z += {"low": -0.9, "moderate": 0.0, "high": 0.8}[c.endemicity]
    z += 1.8 * (c.malaria_rdt == "positive")
    z += 0.4 * c.fever_last_7d
    z -= 0.35 * min(c.iptp_doses, 3)
    z -= 0.5 * c.itn_use
    z += 0.6 * (c.hiv_status == "positive")
    return float(_sigmoid(z))


def apply_pm_consequences(c: ClinicalRecord, pm: int, rng: np.random.Generator) -> ClinicalRecord:
    """PM lowers Hb and slows fundal growth (anaemia / FGR pathways)."""
    if pm:
        c.hemoglobin_g_dl = float(np.clip(c.hemoglobin_g_dl - abs(rng.normal(1.1, 0.6)), 4.5, 15))
        c.fundal_height_cm = float(np.clip(c.fundal_height_cm - abs(rng.normal(1.8, 1.2)), 10, 42))
        if c.malaria_rdt == "negative" and rng.random() < 0.15:
            c.malaria_rdt = "positive"
    return c


def sample_phenotype(ga: float, pm: int, rng: np.random.Generator, seed: int) -> ImagePhenotype:
    expected = ga  # mm, rule of thumb thickness ~ GA weeks
    if pm:
        thickness = expected + rng.normal(9, 6)
        het = float(np.clip(rng.normal(0.62, 0.15), 0.1, 1.0))
        calc = float(np.clip(rng.normal(1.1, 0.5), 0, 4))
        lesion = float(np.clip(rng.normal(0.10, 0.05), 0, 0.3))
    else:
        thickness = expected + rng.normal(0, 5)
        het = float(np.clip(rng.normal(0.32, 0.12), 0.05, 1.0))
        calc = float(np.clip(rng.normal(0.25 + 0.03 * max(0, ga - 30), 0.25), 0, 4))
        lesion = float(np.clip(rng.normal(0.025, 0.025), 0, 0.3))
    return ImagePhenotype(ga, float(np.clip(thickness, 10, 70)), het, calc, lesion,
                          placenta_position="anterior",
                          depth_cm=float(rng.uniform(14, 18)), gain=float(rng.uniform(0.85, 1.15)),
                          seed=seed)


# --------------------------------------------------------------------------- #
# Ultrasound renderer
# --------------------------------------------------------------------------- #
def _smooth_noise(rng, shape, sigma):
    n = rng.standard_normal(shape)
    n = ndi.gaussian_filter(n, sigma)
    return n / (n.std() + 1e-8)


def render_ultrasound(p: ImagePhenotype, size: int = 256, frame: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """Render a synthetic convex-probe B-mode image and its placenta mask.

    Returns (image float32 in [0,1], mask uint8 {0,1}), both (size, size).
    `frame` perturbs speckle so consecutive frames look "live".
    """
    rng = np.random.default_rng(p.seed * 1000 + frame)
    rng_struct = np.random.default_rng(p.seed)  # anatomy is stable across frames
    H = W = size
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    apex_y, apex_x = -0.18 * H, W / 2
    r = np.sqrt((yy - apex_y) ** 2 + (xx - apex_x) ** 2)
    th = np.arctan2(xx - apex_x, yy - apex_y)  # 0 = straight down
    r0, r1 = 0.20 * H, 1.15 * H
    half_angle = np.deg2rad(34)
    sector = (r >= r0) & (r <= r1) & (np.abs(th) <= half_angle)
    depth = np.clip((r - r0) / (r1 - r0), 0, 1)  # 0..1 across displayed depth
    px_per_mm = (r1 - r0) / (p.depth_cm * 10.0)

    # wavy layer boundaries (stable anatomy)
    def wave(amp, freq, phase):
        return amp * np.sin(freq * th + phase)

    ph = rng_struct.uniform(0, 6.28, 6)
    skin = 0.03
    fat = 0.09 + wave(0.01, 3, ph[0])
    muscle = 0.15 + wave(0.012, 4, ph[1])
    myo = 0.20 + wave(0.012, 3.5, ph[2])
    thick_frac = (p.thickness_mm * px_per_mm) / (r1 - r0)
    plac_top = myo
    plac_bot = myo + thick_frac * (1 + 0.12 * np.sin(2.2 * th + ph[3]))

    img = np.zeros((H, W), np.float32)
    img += np.where(depth < skin, 0.6, 0)
    img += np.where((depth >= skin) & (depth < fat), 0.30, 0)
    img += np.where((depth >= fat) & (depth < muscle), 0.50, 0)
    img += np.where((depth >= muscle) & (depth < myo), 0.40, 0)
    # myometrium/placenta interface: bright basal line
    img += 0.35 * np.exp(-((depth - myo) / 0.006) ** 2)

    placenta = (depth >= plac_top) & (depth < plac_bot) & sector
    # placental echotexture: medium-bright granular with heterogeneity
    tex = 0.50 + 0.07 * _smooth_noise(rng_struct, (H, W), 2.0)
    het_field = _smooth_noise(rng_struct, (H, W), 6.0)
    tex += p.heterogeneity * 0.22 * het_field
    img = np.where(placenta, tex, img)
    # chorionic plate: bright line on fetal surface
    img += 0.45 * np.exp(-((depth - plac_bot) / 0.005) ** 2) * (np.abs(th) <= half_angle)

    # hypoechoic lakes (lesions) inside placenta
    lesion_mask = np.zeros_like(placenta)
    if p.lesion_burden > 0.002:
        blob = _smooth_noise(rng_struct, (H, W), 5.0)
        vals = blob[placenta]
        if vals.size:
            thr = np.quantile(vals, 1 - min(0.35, p.lesion_burden))
            lesion_mask = placenta & (blob > thr)
            img = np.where(lesion_mask, 0.16 + 0.05 * _smooth_noise(rng_struct, (H, W), 1.5), img)

    # micro-calcifications: bright foci
    area_cm2 = placenta.sum() / (px_per_mm * 10) ** 2
    n_calc = rng_struct.poisson(max(0.0, p.calcification_density * area_cm2))
    ys, xs = np.nonzero(placenta)
    if n_calc and ys.size:
        idx = rng_struct.choice(ys.size, size=min(n_calc, ys.size), replace=False)
        foci = np.zeros((H, W), np.float32)
        foci[ys[idx], xs[idx]] = 1.0
        foci = ndi.gaussian_filter(foci, 0.8) * 6.0
        img = img + np.clip(foci, 0, 0.7)

    # amniotic fluid below placenta
    fluid = (depth >= plac_bot) & sector
    img = np.where(fluid & ~placenta, 0.025, img)
    # fetal skull ring + brain in the fluid
    cy = apex_y + r0 + (r1 - r0) * min(0.92, float(np.max(plac_bot)) + 0.30)
    cx = W / 2 + rng_struct.uniform(-0.12, 0.12) * W
    a, b = 0.17 * W, 0.13 * W
    ell = ((xx - cx) / a) ** 2 + ((yy - cy) / b) ** 2
    ring = np.exp(-((ell - 1.0) / 0.07) ** 2)
    img += np.where(fluid, 0.75 * ring + 0.10 * (ell < 0.95), 0)
    # midline echo
    img += np.where(fluid & (ell < 0.9), 0.3 * np.exp(-((xx - cx) / 1.2) ** 2), 0)

    # speckle (Rayleigh, multiplicative) + attenuation + TGC + gain
    speckle = rng.rayleigh(0.8, (H, W)).astype(np.float32)
    speckle = ndi.gaussian_filter(speckle, (0.7, 1.4))  # laterally elongated speckle
    img = img * (0.15 + speckle)
    atten = np.exp(-1.25 * depth) * (1 + 0.9 * depth)  # attenuation partly compensated by TGC
    img = img * atten * p.gain
    img += 0.015 * rng.standard_normal((H, W))
    img = np.where(sector, img, 0)
    # sector edge darkening
    edge = np.clip((half_angle - np.abs(th)) / 0.06, 0, 1)
    img = img * edge
    img = np.clip(img / 1.15, 0, 1).astype(np.float32)
    # log-compression-like gamma
    img = np.power(img, 0.85).astype(np.float32)
    return img, placenta.astype(np.uint8)


# --------------------------------------------------------------------------- #
# Cohort generator
# --------------------------------------------------------------------------- #
def generate_cohort(n: int, seed: int = 42, image_size: int = 128, with_images: bool = True,
                    site_shift: float = 0.0) -> list[SyntheticCase]:
    """Generate `n` synthetic paired (clinical, image, label) cases.

    `site_shift` (0..1) perturbs acquisition (gain/depth) to emulate a different
    device/site for domain-shift experiments.
    """
    rng = np.random.default_rng(seed)
    cases = []
    for i in range(n):
        c = sample_clinical(rng)
        pm = int(rng.random() < latent_pm_probability(c))
        c = apply_pm_consequences(c, pm, rng)
        ph = sample_phenotype(c.gestational_age_weeks, pm, rng, seed=seed * 100_000 + i)
        if site_shift:
            ph.gain *= float(1 + site_shift * rng.uniform(-0.35, 0.35))
            ph.depth_cm *= float(1 + site_shift * rng.uniform(-0.2, 0.2))
        case = SyntheticCase(f"SYN-{seed}-{i:05d}", c, ph, pm)
        if with_images:
            case.image, case.mask = render_ultrasound(ph, size=image_size)
        cases.append(case)
    return cases


def cohort_to_frame(cases: list[SyntheticCase]):
    import pandas as pd  # optional dependency
    rows = []
    for cs in cases:
        d = cs.clinical.to_dict()
        d.update(case_id=cs.case_id, placental_malaria=cs.placental_malaria)
        rows.append(d)
    return pd.DataFrame(rows)
