import os
import sys
import tempfile
from pathlib import Path

import pytest

TMP = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=f"sqlite:///{TMP}/research.db", STORAGE_DIR=f"{TMP}/storage", SEED_DEMO_DATA="true")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ai_models"))

from fastapi.testclient import TestClient  # noqa: E402

from app.db.init_db import DEMO_PASSWORD  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def auth(c, who):
    t = c.post("/api/v1/auth/login", data={"username": f"{who}@mama-ai.demo", "password": DEMO_PASSWORD}).json()
    return {"Authorization": "Bearer " + t["access_token"]}


def test_research_workflow(client):
    res, chw, adm = auth(client, "researcher"), auth(client, "chw"), auth(client, "admin")
    studies = client.get("/api/v1/research/studies", headers=res).json()
    assert {s["code"] for s in studies} >= {"MAMA-PILOT-01", "MAMA-DX-02"}
    pilot = next(s for s in studies if s["code"] == "MAMA-PILOT-01")

    ds = client.get("/api/v1/research/datasets", headers=res).json()
    assert len(ds) == 17 and ds[0]["rank"] == 1
    assert client.get("/api/v1/research/datasets", headers=chw).status_code == 403
    nig = next(d for d in ds if "Figshare" in d["name"])
    r = client.patch(f"/api/v1/research/datasets/{nig['id']}", headers=res, json={"status": "approved"})
    assert r.status_code == 422  # licence not specified -> cannot approve

    p = client.post("/api/v1/patients", headers=chw, json={"full_name": "Research Mother", "consent_given": True, "gravidity": 1}).json()
    bad = client.post(f"/api/v1/research/studies/{pilot['id']}/enrolments", headers=chw, json={"patient_id": p["id"], "consent_version": "v0"})
    assert bad.status_code == 422
    e = client.post(f"/api/v1/research/studies/{pilot['id']}/enrolments", headers=chw, json={"patient_id": p["id"], "consent_version": pilot["consent_version"]})
    assert e.status_code == 201 and e.json()["patient_study_id"].startswith("MAMA-")
    assert client.post(f"/api/v1/research/studies/{pilot['id']}/enrolments", headers=chw, json={"patient_id": p["id"], "consent_version": pilot["consent_version"]}).status_code == 409
    rows = client.get(f"/api/v1/research/studies/{pilot['id']}/enrolments", headers=res).json()
    assert "full_name" not in rows[0]

    v = client.post(f"/api/v1/patients/{p['id']}/visits", headers=chw, json={"gestational_age_weeks": 26}).json()
    import io
    from PIL import Image
    b = io.BytesIO(); Image.new("L", (64, 64), 80).save(b, "PNG")
    s = client.post(f"/api/v1/visits/{v['id']}/scans", headers=chw, files={"file": ("s.png", b.getvalue(), "image/png")}).json()
    t = client.post("/api/v1/research/annotations", headers=res, json={"scan_id": s["id"], "task_type": "placenta_mask"}).json()
    assert client.patch(f"/api/v1/research/annotations/{t['id']}", headers=res, json={"status": "adjudicated"}).status_code == 422
    ok = client.patch(f"/api/v1/research/annotations/{t['id']}", headers=res, json={"status": "adjudicated", "agreement": 0.86, "label": {"mask_key": "masks/x.png"}})
    assert ok.json()["status"] == "adjudicated"

    ev = client.get("/api/v1/research/evaluations", headers=res).json()
    assert any(x["synthetic"] for x in ev) or ev == []
    an = client.get("/api/v1/analytics/summary", headers=res).json()
    assert an["funnel"][0]["stage"] == "Mothers registered" and an["funnel"][0]["count"] >= 1
    assert client.get("/api/v1/analytics/summary", headers=chw).status_code == 403
    assert client.get("/api/v1/audit/verify", headers=adm).json()["valid"] is True


def test_upload_type_sniffing_and_integrity(client):
    import io
    from PIL import Image
    chw, clin = auth(client, "chw"), auth(client, "clinician")
    p = client.post("/api/v1/patients", headers=chw, json={"full_name": "Integrity Mother", "consent_given": True}).json()
    v = client.post(f"/api/v1/patients/{p['id']}/visits", headers=chw, json={"gestational_age_weeks": 28}).json()
    b = io.BytesIO(); Image.new("L", (32, 32), 90).save(b, "JPEG")
    bad = client.post(f"/api/v1/visits/{v['id']}/scans", headers=chw, files={"file": ("x.png", b.getvalue(), "image/png")})
    assert bad.status_code == 415  # JPEG bytes declared as PNG
    b = io.BytesIO(); Image.new("L", (32, 32), 90).save(b, "PNG")
    s = client.post(f"/api/v1/visits/{v['id']}/scans", headers=chw, files={"file": ("x.png", b.getvalue(), "image/png")}).json()
    assert client.get(f"/api/v1/scans/{s['id']}/image", headers=chw).status_code == 200
    assert client.get(f"/api/v1/scans/{s['id']}/image", headers=clin).status_code == 403  # other facility: scoped out
    from app.services.services import get_storage
    from app.db.session import SessionLocal
    from app.models.entities import Scan
    with SessionLocal() as db:
        key = db.get(Scan, s["id"]).storage_key
    get_storage().put(key, b"tampered", "image/png")
    assert client.get(f"/api/v1/scans/{s['id']}/image", headers=chw).status_code == 500
    log = client.get("/api/v1/audit", headers=auth(client, "admin")).json()
    assert any(e["action"] == "scan.integrity_failure" for e in (log if isinstance(log, list) else log.get("items", [])))
