"""Integration: backend API serving the *trained* synthetic model end to end.

    pytest tests/   (requires torch and ai_models/artifacts/synthetic_run)
"""
import io
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "ai_models/artifacts/synthetic_run"
pytest.importorskip("torch")
if not (ART / "gated_fusion.pt").exists():
    pytest.skip("train first: deployment/scripts/train_synthetic.sh", allow_module_level=True)

TMP = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=f"sqlite:///{TMP}/it.db", STORAGE_DIR=f"{TMP}/s", MODEL_DIR=str(ART))
sys.path[:0] = [str(ROOT / "backend"), str(ROOT / "ai_models")]

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from mama_ai.data.synthetic import render_ultrasound, sample_phenotype  # noqa: E402
from mama_ai.inference.engine import MamaAIEngine  # noqa: E402


def _png(pm, seed):
    img, _ = render_ultrasound(sample_phenotype(30, pm, np.random.default_rng(seed), seed), 256)
    b = io.BytesIO(); Image.fromarray((img * 255).astype(np.uint8)).save(b, "PNG"); return b.getvalue()


def test_engine_trained_mode_separates_phenotypes():
    eng = MamaAIEngine(ART)
    assert eng.mode == "trained"
    clin = dict(maternal_age=24, gravidity=2, gestational_age_weeks=30, hemoglobin_g_dl=11.5, malaria_rdt="negative",
                iptp_doses=2, itn_use=True, hiv_status="negative", endemicity="moderate", muac_cm=25, fundal_height_cm=30)
    p_abn = np.mean([eng.analyse(_png(1, s), clin)["risk"]["placental_malaria_probability"] for s in range(5)])
    p_nrm = np.mean([eng.analyse(_png(0, s + 50), clin)["risk"]["placental_malaria_probability"] for s in range(5)])
    assert p_abn > p_nrm


def test_api_uses_trained_model():
    with TestClient(app) as c:
        assert c.get("/health").json()["model_mode"] == "trained"
        t = c.post("/api/v1/auth/login", data={"username": "chw@mama-ai.demo", "password": "MamaAI-demo-2026"}).json()
        h = {"Authorization": "Bearer " + t["access_token"]}
        p = c.post("/api/v1/patients", headers=h, json={"full_name": "Integration Test", "consent_given": True, "gravidity": 1}).json()
        v = c.post(f"/api/v1/patients/{p['id']}/visits", headers=h, json={"gestational_age_weeks": 30}).json()
        c.post(f"/api/v1/visits/{v['id']}/scans", headers=h, files={"file": ("s.png", _png(1, 3), "image/png")})
        a = c.post(f"/api/v1/visits/{v['id']}/analyses", headers=h, json={}).json()
        assert a["model_mode"] == "trained" and "image_gate" in a["result"]["risk"]["scores"]
