"""Create tables and seed demo facilities/users (DEMO CREDENTIALS - change in any real deployment)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.security import hash_password
import json
from datetime import date
from pathlib import Path

from ..models.entities import DatasetRecord, Facility, ModelEvaluation, ModelVersion, Study, User
from .session import Base, engine

DEMO_PASSWORD = "MamaAI-demo-2026"

FACILITIES = [
    dict(name="Kisumu County Referral Hospital", mfl_code="DEMO-0001", county="Kisumu", level=5, has_ultrasound=True,
         latitude=-0.0917, longitude=34.7680),
    dict(name="Ahero Sub-County Hospital", mfl_code="DEMO-0002", county="Kisumu", level=4, has_ultrasound=True,
         latitude=-0.1747, longitude=34.9180),
    dict(name="Rabuor Health Centre (demo)", mfl_code="DEMO-0003", county="Kisumu", level=3, has_ultrasound=False,
         latitude=-0.1270, longitude=34.8600),
    dict(name="Migori County Referral Hospital", mfl_code="DEMO-0004", county="Migori", level=5, has_ultrasound=True,
         latitude=-1.0634, longitude=34.4731),
]


def init_db(seed: bool = True, bind=None) -> None:
    Base.metadata.create_all(bind=bind or engine)
    if not seed:
        return
    from .session import SessionLocal
    with SessionLocal(bind=bind or engine) as db:
        seed_demo(db)
        seed_research(db)


def seed_demo(db: Session) -> None:
    if db.execute(select(User.id).limit(1)).first():
        return
    facs = [Facility(**f) for f in FACILITIES]
    db.add_all(facs); db.flush()
    hc, ref = facs[2], facs[0]
    pw = hash_password(DEMO_PASSWORD)
    db.add_all([
        User(email="admin@mama-ai.demo", full_name="System Administrator", hashed_password=pw, role="admin", facility_id=ref.id),
        User(email="chw@mama-ai.demo", full_name="Achieng Otieno (CHP)", hashed_password=pw, role="chw", facility_id=hc.id),
        User(email="clinician@mama-ai.demo", full_name="Dr. Wanjiru Kamau", hashed_password=pw, role="clinician", facility_id=ref.id),
        User(email="researcher@mama-ai.demo", full_name="Research Analyst", hashed_password=pw, role="researcher"),
    ])
    db.add(ModelVersion(name="mama-ai-reference", version="0.1.0-reference", mode="reference", status="active",
                        card={"note": "Transparent reference model, illustrative coefficients", "model_dir": None}))
    db.commit()


ROOT = Path(__file__).resolve().parents[3]


def seed_research(db: Session) -> None:
    """Studies (planning), the ranked dataset registry (datasets/registry.json) and synthetic evaluations."""
    if db.execute(select(Study.id).limit(1)).first():
        return
    db.add_all([
        Study(code="MAMA-PILOT-01", title="Feasibility pilot: CHP handheld placental scanning with AI decision support", status="planning",
              target_enrolment=60, ethics_ref="KEMRI/SERU (to be submitted)", pi_name="KEMRI PI (to be confirmed)", sites=["Kisumu", "Migori"],
              start_date=date(2027, 6, 1), consent_version="v1.0-2026-11"),
        Study(code="MAMA-DX-02", title="Prospective diagnostic-accuracy cohort: placental ultrasound + ANC data vs delivery histology", status="planning",
              target_enrolment=600, pi_name="KEMRI PI (to be confirmed)", sites=["Kisumu", "Migori"], start_date=date(2028, 1, 15), consent_version="v1.0-2026-11"),
    ])
    reg = ROOT / "datasets" / "registry.json"
    if reg.exists():
        for d in json.loads(reg.read_text()):
            db.add(DatasetRecord(**{k: d.get(k) for k in ("rank", "name", "source", "url", "modality", "images", "records", "labels", "licence", "access", "role", "status")}))
    metrics = ROOT / "ai_models" / "artifacts" / "synthetic_run" / "metrics.json"
    if metrics.exists():
        m = json.loads(metrics.read_text())
        for split, models in m["classification"].items():
            for name, met in models.items():
                db.add(ModelEvaluation(model_name=name, model_version="0.1.0-synthetic-2026", dataset="MAMA-AI synthetic generator", split=split, synthetic=True,
                                       metrics={k: met[k] for k in ("auroc", "auprc", "brier", "ece", "sens_at_spec80", "spec_at_sens90", "auroc_ci95") if k in met}))
    db.commit()
