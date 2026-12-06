import io

import numpy as np
import pytest
from PIL import Image

from mama_ai.data.features import ALL_FEATURES, Standardizer, feature_vector
from mama_ai.data.synthetic import generate_cohort, render_ultrasound, sample_phenotype
from mama_ai.evaluation.metrics import binary_report, dice
from mama_ai.inference.engine import MamaAIEngine, red_flags, risk_category
from mama_ai.models import reference
from mama_ai.preprocessing.biomarkers import classical_placenta_segmentation, extract_biomarkers
from mama_ai.preprocessing.standardize import standardize

CLIN = dict(maternal_age=18, gravidity=1, gestational_age_weeks=28, hemoglobin_g_dl=8.9, malaria_rdt="positive",
            fever_last_7d=True, iptp_doses=0, itn_use=False, hiv_status="negative", muac_cm=22.0,
            systolic_bp=118, diastolic_bp=74, endemicity="high", fundal_height_cm=24)
LOW = dict(CLIN, maternal_age=29, gravidity=3, hemoglobin_g_dl=12.4, malaria_rdt="negative", fever_last_7d=False,
           iptp_doses=3, itn_use=True, muac_cm=26, endemicity="low", fundal_height_cm=28)


def _png(img):
    buf = io.BytesIO(); Image.fromarray((img * 255).astype(np.uint8)).save(buf, "PNG"); return buf.getvalue()


def test_renderer_shapes_and_mask():
    rng = np.random.default_rng(0)
    img, mask = render_ultrasound(sample_phenotype(28, 1, rng, 3), 128)
    assert img.shape == (128, 128) and img.dtype == np.float32
    assert 0 <= img.min() and img.max() <= 1
    assert 0.03 < mask.mean() < 0.4


def test_standardize_handles_overlays_and_rgb():
    rng = np.random.default_rng(1)
    img, _ = render_ultrasound(sample_phenotype(30, 0, rng, 4), 200)
    rgb = np.stack([img] * 3, -1)
    rgb[5:15, 5:60] = [1.0, 1.0, 0.0]  # yellow burnt-in text
    st = standardize((rgb * 255).astype(np.uint8), 128)
    assert st.image.shape == (128, 128)
    assert 0 <= st.quality <= 1
    assert st.sector_mask.sum() > 1000


def test_classical_segmentation_dice():
    cases = generate_cohort(10, seed=5, image_size=256)
    d = [dice(classical_placenta_segmentation(c.image, c.image > 0.003), c.mask) for c in cases]
    assert np.mean(d) > 0.7


def test_biomarkers_and_reference_direction():
    rng = np.random.default_rng(2)
    img, _ = render_ultrasound(sample_phenotype(28, 1, rng, 9), 256)
    st = standardize(img, 128)
    m = classical_placenta_segmentation(st.image, st.sector_mask)
    b = extract_biomarkers(st.image, m, st.sector_mask, 28)
    assert b["roi_found"] and b["thickness_mm"] > 5
    hi = reference.predict(CLIN, b, st.quality)["probability"]
    lo = reference.predict(LOW, b, st.quality)["probability"]
    assert hi > lo


def test_feature_vector_and_standardizer():
    X = np.stack([feature_vector(CLIN, {"thickness_z": 1}, 0.8), feature_vector(LOW, None, None)])
    assert X.shape == (2, len(ALL_FEATURES))
    s = Standardizer().fit(X)
    s2 = Standardizer.from_dict(s.to_dict())
    np.testing.assert_allclose(s.transform(X), s2.transform(X), atol=1e-5)


def test_red_flags_and_categories():
    codes = {f["code"] for f in red_flags(dict(CLIN, hemoglobin_g_dl=6.5, systolic_bp=165, diastolic_bp=112))}
    assert {"SEVERE_ANAEMIA", "SEVERE_HYPERTENSION", "MALARIA_RDT_POSITIVE"} <= codes
    assert risk_category(0.05) == "low" and risk_category(0.3) == "moderate" and risk_category(0.8) == "high"


def test_engine_reference_mode_end_to_end():
    rng = np.random.default_rng(3)
    img, _ = render_ultrasound(sample_phenotype(28, 1, rng, 11), 256)
    eng = MamaAIEngine()
    r = eng.analyse(_png(img), CLIN, {"depth_cm": 16})
    assert r["model"]["mode"] == "reference"
    assert 0 <= r["risk"]["placental_malaria_probability"] <= 1
    assert r["recommendation"]["level"] == "urgent_referral"   # positive RDT + fever
    assert "overlay_png" in r["images"] and r["disclaimer"]
    r2 = eng.analyse(None, LOW)
    assert r2["image_used"] is False and r2["risk"]["category"] == "low"


def test_metrics_report():
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 300)
    p = np.clip(y * 0.4 + rng.random(300) * 0.6, 0, 1)
    rep = binary_report(y, p, n_boot=20)
    assert rep["auroc"] > 0.7 and 0 <= rep["ece"] <= 1 and len(rep["decision_curve"]) > 3


torch = pytest.importorskip("torch")


def test_networks_forward_and_gradcam():
    from mama_ai.explain.gradcam import gradcam
    from mama_ai.models.networks import GatedFusionNet, PlacentaUNet, build_image_encoder
    unet = PlacentaUNet(base=8)
    assert unet(torch.zeros(2, 1, 64, 64)).shape == (2, 1, 64, 64)
    net = GatedFusionNet(build_image_encoder("small_cnn"), len(ALL_FEATURES), n_aux=0)
    out = net(torch.rand(3, 1, 64, 64), torch.rand(3, len(ALL_FEATURES)), torch.ones(3, 1), return_gate=True)
    assert out["pm_logit"].shape == (3,) and out["gate"].shape == (3,)
    cam = gradcam(net, np.random.rand(64, 64).astype(np.float32), np.random.rand(len(ALL_FEATURES)).astype(np.float32))
    assert cam.shape == (64, 64) and cam.max() <= 1.0 + 1e-6


@pytest.mark.parametrize("name", ["efficientnet_b0", "resnet50"])
def test_torchvision_backbones(name):
    from mama_ai.models.networks import build_image_encoder
    enc = build_image_encoder(name, pretrained=False)
    assert enc(torch.rand(1, 1, 96, 96)).shape == (1, enc.out_dim)
