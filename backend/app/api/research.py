"""Research management + analytics APIs (v1).

    /research/studies                 GET, POST          research:manage (GET also research:enrol)
    /research/studies/{id}            PATCH              research:manage
    /research/studies/{id}/enrolments GET, POST          research:enrol / research:manage
    /research/enrolments/{id}         PATCH              research:enrol (withdraw, complete, outcome label)
    /research/datasets                GET, POST          research:manage
    /research/datasets/{id}           PATCH              research:manage (approval workflow)
    /research/annotations             GET, POST          research:manage
    /research/annotations/{id}        PATCH              research:manage (submit label, adjudicate)
    /research/evaluations             GET, POST          research:manage
    /analytics/summary                GET                analytics:read

Researchers never receive names, phones, DOB or villages from these endpoints: patients are
referenced by pseudonymous study ID only.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.security import Perm, has_perm
from ..db.session import get_db
from ..models.entities import (Analysis, AnnotationTask, DatasetRecord, Enrolment, ModelEvaluation, Patient, Referral, Scan,
                               Study, User, Visit)
from ..services.services import audit
from .deps import client_ip, current_user, require

router = APIRouter(prefix="/api/v1", tags=["research"])


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ----------------------------------------------------------------- schemas -- #
class StudyIn(BaseModel):
    code: str = Field(min_length=3, max_length=40)
    title: str
    status: Literal["planning", "approved", "recruiting", "closed"] = "planning"
    target_enrolment: int = Field(0, ge=0)
    ethics_ref: Optional[str] = None
    pi_name: str
    sites: list[str] = []
    start_date: Optional[date] = None
    consent_version: str = "v1.0"


class StudyPatch(BaseModel):
    title: Optional[str] = None
    status: Optional[Literal["planning", "approved", "recruiting", "closed"]] = None
    target_enrolment: Optional[int] = None
    ethics_ref: Optional[str] = None
    consent_version: Optional[str] = None


class StudyOut(ORM, StudyIn):
    id: str
    created_at: datetime
    enrolled: int = 0


class EnrolIn(BaseModel):
    patient_id: str
    consent_version: str


class EnrolPatch(BaseModel):
    status: Optional[Literal["enrolled", "withdrawn", "completed", "lost_to_follow_up"]] = None
    outcome_label: Optional[Literal["none", "active", "chronic", "past", "not_available"]] = None


class EnrolOut(ORM):
    id: str
    study_id: str
    patient_id: str
    patient_study_id: Optional[str] = None
    consent_version: str
    status: str
    enrolled_at: datetime
    outcome_label: Optional[str]


class DatasetIn(BaseModel):
    rank: int = 99
    name: str
    source: str
    url: Optional[str] = None
    modality: str
    images: Optional[int] = None
    records: Optional[int] = None
    labels: str
    licence: str
    access: Literal["open", "registration", "request", "restricted"]
    role: str
    status: Literal["candidate", "approved", "downloaded", "in_use", "rejected"] = "candidate"
    checksum: Optional[str] = None


class DatasetPatch(BaseModel):
    status: Optional[Literal["candidate", "approved", "downloaded", "in_use", "rejected"]] = None
    rank: Optional[int] = None
    checksum: Optional[str] = None
    licence: Optional[str] = None


class DatasetOut(ORM, DatasetIn):
    id: str


class TaskIn(BaseModel):
    scan_id: str
    task_type: Literal["placenta_mask", "quality_label", "finding_label"]
    assignee_id: Optional[str] = None


class TaskPatch(BaseModel):
    status: Optional[Literal["open", "in_progress", "submitted", "adjudicated"]] = None
    assignee_id: Optional[str] = None
    label: Optional[dict[str, Any]] = None
    agreement: Optional[float] = Field(None, ge=0, le=1)


class TaskOut(ORM):
    id: str
    scan_id: str
    patient_study_id: Optional[str] = None
    task_type: str
    assignee_id: Optional[str]
    assignee: Optional[str] = None
    status: str
    agreement: Optional[float]
    created_at: datetime


class EvalIn(BaseModel):
    model_name: str
    model_version: str
    dataset: str
    split: str
    synthetic: bool = False
    metrics: dict[str, Any]


class EvalOut(ORM, EvalIn):
    id: str
    created_at: datetime


def _404(db: Session, model, oid: str, what: str):
    obj = db.get(model, oid)
    if obj is None:
        raise HTTPException(404, f"{what} not found")
    return obj


# ----------------------------------------------------------------- studies -- #
def _can_view_studies(user: User = Depends(current_user)) -> User:
    if not (has_perm(user.role, Perm.RESEARCH_MANAGE) or has_perm(user.role, Perm.RESEARCH_ENROL)):
        raise HTTPException(403, "Research access required")
    return user


@router.get("/research/studies", response_model=list[StudyOut])
def list_studies(db: Session = Depends(get_db), _: User = Depends(_can_view_studies)):
    counts = dict(db.execute(select(Enrolment.study_id, func.count()).where(Enrolment.status != "withdrawn")
                             .group_by(Enrolment.study_id)).all())
    out = []
    for s in db.execute(select(Study).order_by(Study.created_at)).scalars():
        o = StudyOut.model_validate(s)
        o.sites, o.enrolled = s.sites or [], counts.get(s.id, 0)
        out.append(o)
    return out


@router.post("/research/studies", response_model=StudyOut, status_code=201)
def create_study(body: StudyIn, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    if db.execute(select(Study.id).where(Study.code == body.code)).first():
        raise HTTPException(409, "Study code already exists")
    s = Study(**body.model_dump())
    db.add(s); db.flush()
    audit(db, "research.study_create", user, "study", s.id, {"code": s.code}, client_ip(request))
    return StudyOut.model_validate(s)


@router.patch("/research/studies/{study_id}", response_model=StudyOut)
def patch_study(study_id: str, body: StudyPatch, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    s = _404(db, Study, study_id, "Study")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(s, k, v)
    audit(db, "research.study_update", user, "study", s.id, changes, client_ip(request))
    return StudyOut.model_validate(s)


@router.get("/research/studies/{study_id}/enrolments", response_model=list[EnrolOut])
def list_enrolments(study_id: str, db: Session = Depends(get_db), _: User = Depends(_can_view_studies)):
    _404(db, Study, study_id, "Study")
    rows = db.execute(select(Enrolment, Patient.study_id).join(Patient, Patient.id == Enrolment.patient_id)
                      .where(Enrolment.study_id == study_id).order_by(Enrolment.enrolled_at)).all()
    out = []
    for e, sid in rows:
        o = EnrolOut.model_validate(e); o.patient_study_id = sid; out.append(o)
    return out


@router.post("/research/studies/{study_id}/enrolments", response_model=EnrolOut, status_code=201)
def enrol(study_id: str, body: EnrolIn, request: Request, db: Session = Depends(get_db), user: User = Depends(_can_view_studies)):
    s = _404(db, Study, study_id, "Study")
    p = _404(db, Patient, body.patient_id, "Patient")
    if s.status in ("closed",):
        raise HTTPException(409, "Study is closed to enrolment")
    if not p.consent_given:
        raise HTTPException(422, "Patient has no recorded consent")
    if body.consent_version != s.consent_version:
        raise HTTPException(422, f"Consent version must be the study's current version ({s.consent_version})")
    if db.execute(select(Enrolment.id).where(Enrolment.study_id == study_id, Enrolment.patient_id == p.id)).first():
        raise HTTPException(409, "Already enrolled in this study")
    e = Enrolment(study_id=study_id, patient_id=p.id, consent_version=body.consent_version, enrolled_by_id=user.id)
    db.add(e); db.flush()
    audit(db, "research.enrol", user, "enrolment", e.id, {"study": s.code}, client_ip(request))
    o = EnrolOut.model_validate(e); o.patient_study_id = p.study_id
    return o


@router.patch("/research/enrolments/{enrolment_id}", response_model=EnrolOut)
def patch_enrolment(enrolment_id: str, body: EnrolPatch, request: Request, db: Session = Depends(get_db), user: User = Depends(_can_view_studies)):
    e = _404(db, Enrolment, enrolment_id, "Enrolment")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(e, k, v)
    audit(db, "research.enrolment_update", user, "enrolment", e.id, changes, client_ip(request))
    return EnrolOut.model_validate(e)


# ---------------------------------------------------------------- datasets -- #
@router.get("/research/datasets", response_model=list[DatasetOut])
def list_datasets(db: Session = Depends(get_db), _: User = Depends(require(Perm.RESEARCH_MANAGE))):
    return db.execute(select(DatasetRecord).order_by(DatasetRecord.rank)).scalars().all()


@router.post("/research/datasets", response_model=DatasetOut, status_code=201)
def add_dataset(body: DatasetIn, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    if db.execute(select(DatasetRecord.id).where(DatasetRecord.name == body.name)).first():
        raise HTTPException(409, "Dataset already registered")
    d = DatasetRecord(**body.model_dump()); db.add(d); db.flush()
    audit(db, "research.dataset_add", user, "dataset", d.id, {"name": d.name}, client_ip(request))
    return d


@router.patch("/research/datasets/{dataset_id}", response_model=DatasetOut)
def patch_dataset(dataset_id: str, body: DatasetPatch, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    d = _404(db, DatasetRecord, dataset_id, "Dataset")
    changes = body.model_dump(exclude_unset=True)
    if changes.get("status") in ("approved", "in_use") and d.licence.lower().startswith("not specified"):
        raise HTTPException(422, "Cannot approve a dataset whose licence is not specified; record the owner's permission first")
    for k, v in changes.items():
        setattr(d, k, v)
    audit(db, "research.dataset_update", user, "dataset", d.id, changes, client_ip(request))
    return d


# ------------------------------------------------------------- annotations -- #
def _task_out(db: Session, t: AnnotationTask) -> TaskOut:
    o = TaskOut.model_validate(t)
    s = db.get(Scan, t.scan_id)
    p = db.get(Patient, s.patient_id) if s else None
    o.patient_study_id = p.study_id if p else None
    u = db.get(User, t.assignee_id) if t.assignee_id else None
    o.assignee = u.full_name if u else None
    return o


@router.get("/research/annotations", response_model=list[TaskOut])
def list_tasks(status: Optional[str] = None, db: Session = Depends(get_db), _: User = Depends(require(Perm.RESEARCH_MANAGE))):
    stmt = select(AnnotationTask).order_by(AnnotationTask.created_at.desc())
    if status:
        stmt = stmt.where(AnnotationTask.status == status)
    return [_task_out(db, t) for t in db.execute(stmt).scalars()]


@router.post("/research/annotations", response_model=TaskOut, status_code=201)
def create_task(body: TaskIn, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    _404(db, Scan, body.scan_id, "Scan")
    t = AnnotationTask(**body.model_dump()); db.add(t); db.flush()
    audit(db, "research.annotation_task", user, "annotation", t.id, {"type": t.task_type}, client_ip(request))
    return _task_out(db, t)


@router.patch("/research/annotations/{task_id}", response_model=TaskOut)
def patch_task(task_id: str, body: TaskPatch, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    t = _404(db, AnnotationTask, task_id, "Annotation task")
    changes = body.model_dump(exclude_unset=True)
    if changes.get("status") == "adjudicated" and changes.get("agreement", t.agreement) is None:
        raise HTTPException(422, "Adjudication requires an inter-rater agreement value")
    for k, v in changes.items():
        setattr(t, k, v)
    audit(db, "research.annotation_update", user, "annotation", t.id, {k: v for k, v in changes.items() if k != "label"}, client_ip(request))
    return _task_out(db, t)


# ------------------------------------------------------------- evaluations -- #
@router.get("/research/evaluations", response_model=list[EvalOut])
def list_evals(db: Session = Depends(get_db), _: User = Depends(require(Perm.RESEARCH_MANAGE))):
    return db.execute(select(ModelEvaluation).order_by(ModelEvaluation.created_at.desc())).scalars().all()


@router.post("/research/evaluations", response_model=EvalOut, status_code=201)
def add_eval(body: EvalIn, request: Request, db: Session = Depends(get_db), user: User = Depends(require(Perm.RESEARCH_MANAGE))):
    e = ModelEvaluation(**body.model_dump()); db.add(e); db.flush()
    audit(db, "research.evaluation_add", user, "evaluation", e.id, {"model": e.model_name, "split": e.split}, client_ip(request))
    return e


# --------------------------------------------------------------- analytics -- #
@router.get("/analytics/summary", tags=["analytics"])
def analytics_summary(weeks: int = 20, db: Session = Depends(get_db), _: User = Depends(require(Perm.ANALYTICS_READ))):
    """Aggregates only (no identifiers). Same shape as the web app's AnalyticsSummary."""
    since = datetime.now(timezone.utc) - timedelta(weeks=weeks)

    def week(d: datetime) -> str:
        d = d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        return (d - timedelta(days=d.weekday())).date().isoformat()

    wk: dict[str, dict[str, Any]] = defaultdict(lambda: {"visits": 0, "scans": 0, "high": 0, "referrals": 0})
    for (d,) in db.execute(select(Visit.visit_date).where(Visit.visit_date >= since)):
        wk[week(d)]["visits"] += 1
    for (d,) in db.execute(select(Scan.created_at).where(Scan.created_at >= since)):
        wk[week(d)]["scans"] += 1
    for (d,) in db.execute(select(Analysis.created_at).where(Analysis.created_at >= since, Analysis.category == "high")):
        wk[week(d)]["high"] += 1
    for (d,) in db.execute(select(Referral.created_at).where(Referral.created_at >= since)):
        wk[week(d)]["referrals"] += 1
    latest: dict[str, Analysis] = {}
    for a in db.execute(select(Analysis).order_by(Analysis.created_at)).scalars():
        latest[a.patient_id] = a
    dist: dict[str, int] = defaultdict(int)
    for a in latest.values():
        dist[a.category] += 1
    by_c: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for pid, county in db.execute(select(Patient.id, Patient.county)):
        e = by_c[county or "Unknown"]; e[0] += 1
        if latest.get(pid) and latest[pid].category == "high":
            e[1] += 1
    refs = db.execute(select(Referral)).scalars().all()
    hours = sorted(((r.updated_at - r.created_at).total_seconds() / 3600) for r in refs if r.status != "pending" and r.updated_at and r.created_at)
    n_pat = db.execute(select(func.count()).select_from(Patient)).scalar_one()
    n_an = db.execute(select(func.count()).select_from(Analysis)).scalar_one()
    n_img = db.execute(select(func.count()).select_from(Analysis).where(Analysis.image_used.is_(True))).scalar_one()
    uniq = lambda st: len({r.patient_id for r in refs if r.status in st})  # noqa: E731
    return {
        "weekly": [{"week": k, **v} for k, v in sorted(wk.items())],
        "by_county": sorted(({"county": c, "patients": n, "high_share": (h / n if n else 0)} for c, (n, h) in by_c.items()), key=lambda x: -x["patients"]),
        "quality": [q for (q,) in db.execute(select(Scan.quality_score).where(Scan.quality_score.is_not(None)))],
        "funnel": [
            {"stage": "Mothers registered", "count": n_pat},
            {"stage": "Assessed", "count": len(latest)},
            {"stage": "High risk", "count": dist.get("high", 0)},
            {"stage": "Referred", "count": len({r.patient_id for r in refs})},
            {"stage": "Reached facility", "count": uniq({"arrived", "completed"})},
            {"stage": "Referral completed", "count": uniq({"completed"})},
        ],
        "chw": [],
        "risk_distribution": dict(dist),
        "turnaround_hours_median": hours[len(hours) // 2] if hours else None,
        "image_use_rate": (n_img / n_an) if n_an else 0.0,
    }
