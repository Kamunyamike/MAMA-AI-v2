import io
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

TMP = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=f"sqlite:///{TMP}/test.db", STORAGE_DIR=f"{TMP}/storage", SEED_DEMO_DATA="true")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ai_models"))

from fastapi.testclient import TestClient  # noqa: E402

from app.db.init_db import DEMO_PASSWORD  # noqa: E402
from app.main import app  # noqa: E402
from mama_ai.data.synthetic import render_ultrasound, sample_phenotype  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def token(client, who):
    r = client.post("/api/v1/auth/login", data={"username": f"{who}@mama-ai.demo", "password": DEMO_PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def png_bytes(pm=1, seed=3):
    img, _ = render_ultrasound(sample_phenotype(29, pm, np.random.default_rng(seed), seed), 256)
    buf = io.BytesIO(); Image.fromarray((img * 255).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


def test_health_and_auth(client):
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/api/v1/patients").status_code == 401
    bad = client.post("/api/v1/auth/login", data={"username": "chw@mama-ai.demo", "password": "nope"})
    assert bad.status_code == 401
    me = client.get("/api/v1/auth/me", headers=token(client, "chw")).json()
    assert me["role"] == "chw"


def test_full_chw_workflow_and_rbac(client):
    chw, clin, adm, res = (token(client, w) for w in ("chw", "clinician", "admin", "researcher"))
    # consent is mandatory
    r = client.post("/api/v1/patients", headers=chw, json={"full_name": "Test Mother", "consent_given": False})
    assert r.status_code == 422
    r = client.post("/api/v1/patients", headers=chw, json={
        "full_name": "Akinyi Test", "date_of_birth": "2007-05-01", "county": "Kisumu", "endemicity": "high",
        "gravidity": 1, "parity": 0, "hiv_status": "negative", "consent_given": True})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert r.json()["study_id"].startswith("MAMA-")

    v = client.post(f"/api/v1/patients/{pid}/visits", headers=chw, json={
        "gestational_age_weeks": 29, "hemoglobin_g_dl": 8.7, "malaria_rdt": "positive", "fever_last_7d": False,
        "iptp_doses": 0, "itn_use": False, "muac_cm": 22.5, "systolic_bp": 112, "diastolic_bp": 70,
        "fundal_height_cm": 25, "client_uuid": "11111111-1111-1111-1111-111111111111"})
    assert v.status_code == 201
    vid = v.json()["id"]
    # idempotent offline re-sync returns same visit
    v2 = client.post(f"/api/v1/patients/{pid}/visits", headers=chw, json={
        "gestational_age_weeks": 29, "client_uuid": "11111111-1111-1111-1111-111111111111"})
    assert v2.json()["id"] == vid

    s = client.post(f"/api/v1/visits/{vid}/scans", headers=chw,
                    files={"file": ("scan.png", png_bytes(), "image/png")},
                    data={"source": "simulator", "device_model": "Virtual Convex C5-2", "depth_cm": "16"})
    assert s.status_code == 201, s.text
    bad = client.post(f"/api/v1/visits/{vid}/scans", headers=chw, files={"file": ("x.txt", b"hello", "text/plain")})
    assert bad.status_code == 415

    a = client.post(f"/api/v1/visits/{vid}/analyses", headers=chw, json={"include_images": True})
    assert a.status_code == 201, a.text
    body = a.json()
    assert body["category"] in ("low", "moderate", "high")
    assert body["result"]["disclaimer"] and body["result"]["biomarkers"]["roi_found"]
    assert body["image_used"] is True

    # CHW cannot review; clinician can
    assert client.post(f"/api/v1/analyses/{body['id']}/review", headers=chw, json={"review_status": "agree"}).status_code == 403
    facs = client.get("/api/v1/facilities", headers=chw).json()
    to = next(f for f in facs if f["level"] == 5 and f["county"] == "Kisumu")
    ref = client.post("/api/v1/referrals", headers=chw, json={
        "patient_id": pid, "analysis_id": body["id"], "to_facility_id": to["id"], "urgency": "urgent",
        "reason": "AI high risk + positive RDT"})
    assert ref.status_code == 201
    # receiving clinician can now see the patient (referred to their facility) and review
    assert client.get(f"/api/v1/patients/{pid}", headers=clin).status_code == 200
    assert client.post(f"/api/v1/analyses/{body['id']}/review", headers=clin,
                       json={"review_status": "agree", "review_note": "Confirmed"}).status_code == 200
    u = client.patch(f"/api/v1/referrals/{ref.json()['id']}", headers=clin, json={"status": "arrived"})
    assert u.status_code == 200 and u.json()["status"] == "arrived"
    assert client.patch(f"/api/v1/referrals/{ref.json()['id']}", headers=chw, json={"status": "completed"}).status_code == 403

    hist = client.get(f"/api/v1/patients/{pid}/history", headers=chw).json()
    assert len(hist["visits"]) == 1 and len(hist["referrals"]) == 1

    # researcher: no PHI access, but de-identified export works
    assert client.get("/api/v1/patients", headers=res).status_code == 403
    exp = client.get("/api/v1/research/export", headers=res)
    assert exp.status_code == 200 and "Akinyi" not in exp.text and "pid" in exp.text

    # admin: dashboards, audit chain integrity
    d = client.get("/api/v1/dashboard/summary", headers=adm).json()
    assert d["patients"] >= 1 and d["analyses"] >= 1
    assert client.get("/api/v1/audit", headers=chw).status_code == 403
    logs = client.get("/api/v1/audit", headers=adm).json()
    actions = {l["action"] for l in logs}
    assert {"patient.create", "scan.upload", "analysis.run", "referral.create", "research.export"} <= actions
    assert client.get("/api/v1/audit/verify", headers=adm).json()["valid"] is True


def test_admin_user_management(client):
    adm = token(client, "admin")
    r = client.post("/api/v1/users", headers=adm, json={"email": "new.chw@mama-ai.demo", "full_name": "New CHP",
                                                          "password": "longpassword1", "role": "chw"})
    assert r.status_code == 201
    assert client.post("/api/v1/users", headers=token(client, "chw"),
                       json={"email": "x@y.z", "full_name": "X", "password": "longpassword1", "role": "admin"}).status_code == 403
    r2 = client.patch(f"/api/v1/users/{r.json()['id']}", headers=adm, json={"is_active": False})
    assert r2.json()["is_active"] is False
    assert len(client.get("/api/v1/admin/models", headers=adm).json()) >= 1
