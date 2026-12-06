"""REST API v1."""
from __future__ import annotations

import csv
import hashlib
import io
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response, StreamingResponse
from fastapi.security import OAuth2PasswordRequestForm
from PIL import Image, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.security import Perm, Role, create_access_token, hash_password, verify_password
from ..db.session import get_db
from ..models.entities import (Analysis, AuditLog, Facility, ModelVersion, Patient, Referral, Scan, User, Visit)
from ..schemas import schemas as S
from ..services.services import (audit, clinical_dict, get_engine, get_storage, reset_engine, scan_key,
                                 verify_audit_chain)
from .deps import check_patient_scope, client_ip, current_user, require

router = APIRouter(prefix="/api/v1")


def get_or_404(db: Session, model, obj_id: str, msg: str):
    obj = db.get(model, obj_id)
    if obj is None:
        raise HTTPException(404, msg)
    return obj


# =========================================================================== #
# Auth
# =========================================================================== #
@router.post("/auth/login", response_model=S.Token, tags=["auth"])
def login(request: Request, form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.execute(select(User).where(User.email == form.username.lower())).scalar_one_or_none()
    if not user or not verify_password(form.password, user.hashed_password) or not user.is_active:
        audit(db, "auth.login_failed", None, "user", None, {"email": form.username}, client_ip(request))
        raise HTTPException(401, "Incorrect email or password")
    user.last_login = datetime.now(timezone.utc)
    audit(db, "auth.login", user, "user", user.id, None, client_ip(request))
    return S.Token(access_token=create_access_token(user.id, user.role), role=user.role, user_id=user.id,
                   full_name=user.full_name)


@router.get("/auth/me", response_model=S.UserOut, tags=["auth"])
def me(user: User = Depends(current_user)):
    return user


# =========================================================================== #
# Users & facilities (admin)
# =========================================================================== #
@router.get("/users", response_model=list[S.UserOut], tags=["admin"])
def list_users(db: Session = Depends(get_db), _: User = Depends(require(Perm.USER_ADMIN))):
    return db.execute(select(User).order_by(User.created_at)).scalars().all()


@router.post("/users", response_model=S.UserOut, status_code=201, tags=["admin"])
def create_user(body: S.UserCreate, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require(Perm.USER_ADMIN))):
    if db.execute(select(User).where(User.email == body.email.lower())).first():
        raise HTTPException(409, "Email already registered")
    u = User(email=body.email.lower(), full_name=body.full_name, hashed_password=hash_password(body.password),
             role=body.role, facility_id=body.facility_id)
    db.add(u); db.flush()
    audit(db, "user.create", admin, "user", u.id, {"role": u.role}, client_ip(request))
    return u


@router.patch("/users/{user_id}", response_model=S.UserOut, tags=["admin"])
def update_user(user_id: str, body: S.UserUpdate, request: Request, db: Session = Depends(get_db),
                admin: User = Depends(require(Perm.USER_ADMIN))):
    u = get_or_404(db, User, user_id, "User not found")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(u, k, v)
    audit(db, "user.update", admin, "user", u.id, changes, client_ip(request))
    return u


@router.get("/facilities", response_model=list[S.FacilityOut], tags=["facilities"])
def list_facilities(db: Session = Depends(get_db), _: User = Depends(current_user)):
    return db.execute(select(Facility).order_by(Facility.level.desc(), Facility.name)).scalars().all()


@router.post("/facilities", response_model=S.FacilityOut, status_code=201, tags=["facilities"])
def create_facility(body: S.FacilityIn, request: Request, db: Session = Depends(get_db),
                    admin: User = Depends(require(Perm.USER_ADMIN))):
    f = Facility(**body.model_dump()); db.add(f); db.flush()
    audit(db, "facility.create", admin, "facility", f.id, None, client_ip(request))
    return f


# =========================================================================== #
# Patients & visits
# =========================================================================== #
def _new_study_id(db: Session) -> str:
    while True:
        sid = f"MAMA-{datetime.now():%y}-{secrets.token_hex(3).upper()}"
        if not db.execute(select(Patient.id).where(Patient.study_id == sid)).first():
            return sid


def _patient_out(p: Patient, db: Session) -> S.PatientOut:
    out = S.PatientOut.model_validate(p)
    a = db.execute(select(Analysis).where(Analysis.patient_id == p.id).order_by(Analysis.created_at.desc())
                   .limit(1)).scalar_one_or_none()
    if a:
        out.latest_risk, out.latest_probability = a.category, a.probability
    return out


@router.get("/patients", response_model=list[S.PatientOut], tags=["patients"])
def list_patients(q: str | None = None, risk: str | None = None, limit: int = Query(100, le=500),
                  db: Session = Depends(get_db), user: User = Depends(require(Perm.PATIENT_READ))):
    stmt = select(Patient).order_by(Patient.created_at.desc()).limit(limit)
    if user.role != Role.ADMIN.value and user.facility_id:
        stmt = stmt.where(Patient.facility_id == user.facility_id)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(func.lower(Patient.full_name).like(like) | func.lower(Patient.study_id).like(like))
    out = [_patient_out(p, db) for p in db.execute(stmt).scalars()]
    return [o for o in out if not risk or o.latest_risk == risk]


@router.post("/patients", response_model=S.PatientOut, status_code=201, tags=["patients"])
def create_patient(body: S.PatientIn, request: Request, db: Session = Depends(get_db),
                   user: User = Depends(require(Perm.PATIENT_WRITE))):
    if not body.consent_given:
        raise HTTPException(422, "Informed consent is required before registration")
    facility_id = body.facility_id if user.role == Role.ADMIN.value and body.facility_id else user.facility_id
    if not facility_id:
        raise HTTPException(422, "facility_id required")
    p = Patient(**body.model_dump(exclude={"facility_id"}), facility_id=facility_id, registered_by_id=user.id,
                study_id=_new_study_id(db), consent_date=datetime.now().date())
    db.add(p); db.flush()
    audit(db, "patient.create", user, "patient", p.id, {"study_id": p.study_id}, client_ip(request))
    return _patient_out(p, db)


@router.get("/patients/{patient_id}", response_model=S.PatientOut, tags=["patients"])
def get_patient(patient_id: str, request: Request, db: Session = Depends(get_db),
                user: User = Depends(require(Perm.PATIENT_READ))):
    p = check_patient_scope(user, db.get(Patient, patient_id), db)
    audit(db, "patient.read", user, "patient", p.id, None, client_ip(request))
    return _patient_out(p, db)


@router.get("/patients/{patient_id}/history", tags=["patients"])
def patient_history(patient_id: str, db: Session = Depends(get_db), user: User = Depends(require(Perm.PATIENT_READ))):
    p = check_patient_scope(user, db.get(Patient, patient_id), db)
    visits = []
    for v in p.visits:
        visits.append({
            "visit": S.VisitOut.model_validate(v).model_dump(mode="json"),
            "scans": [S.ScanOut.model_validate(s).model_dump(mode="json") for s in v.scans],
            "analyses": [{k: getattr(a, k) for k in ("id", "probability", "category", "recommendation_level",
                                                    "image_used", "model_version", "review_status")}
                         | {"created_at": a.created_at.isoformat(),
                            "biomarkers": (a.result or {}).get("biomarkers")} for a in v.analyses],
        })
    refs = db.execute(select(Referral).where(Referral.patient_id == p.id).order_by(Referral.created_at)).scalars()
    return {"patient": _patient_out(p, db).model_dump(mode="json"), "visits": visits,
            "referrals": [_referral_out(r).model_dump(mode="json") for r in refs]}


@router.post("/patients/{patient_id}/visits", response_model=S.VisitOut, status_code=201, tags=["visits"])
def create_visit(patient_id: str, body: S.VisitIn, request: Request, db: Session = Depends(get_db),
                 user: User = Depends(require(Perm.VISIT_WRITE))):
    p = check_patient_scope(user, db.get(Patient, patient_id), db)
    if body.client_uuid:  # idempotent re-sync from offline mobile app
        existing = db.execute(select(Visit).where(Visit.client_uuid == body.client_uuid)).scalar_one_or_none()
        if existing:
            return existing
    data = body.model_dump()
    if data.get("visit_date") is None:
        data.pop("visit_date")
    v = Visit(**data, patient_id=p.id, performed_by_id=user.id)
    db.add(v); db.flush()
    audit(db, "visit.create", user, "visit", v.id, {"patient_id": p.id}, client_ip(request))
    return v


# =========================================================================== #
# Scans (image storage layer)
# =========================================================================== #
ALLOWED = {"image/png": "png", "image/jpeg": "jpg", "application/dicom": "dcm"}


@router.post("/visits/{visit_id}/scans", response_model=S.ScanOut, status_code=201, tags=["scans"])
async def upload_scan(visit_id: str, request: Request, file: UploadFile = File(...),
                      source: str = Form("upload"), device_model: str | None = Form(None),
                      preset: str | None = Form("OB"), depth_cm: float | None = Form(None),
                      view: str = Form("placenta"), db: Session = Depends(get_db),
                      user: User = Depends(require(Perm.SCAN_UPLOAD))):
    v = get_or_404(db, Visit, visit_id, "Visit not found")
    check_patient_scope(user, v.patient, db)
    data = await file.read()
    if len(data) > get_settings().max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File too large")
    ctype = file.content_type or "application/octet-stream"
    if ctype not in ALLOWED:
        raise HTTPException(415, f"Unsupported content type {ctype}")
    width = height = None
    if ctype != "application/dicom":
        try:
            im = Image.open(io.BytesIO(data)); fmt = (im.format or "").lower(); im.verify(); width, height = im.size
        except (UnidentifiedImageError, OSError):
            raise HTTPException(422, "Corrupt or unreadable image")
        if {"png": "image/png", "jpeg": "image/jpeg"}.get(fmt) != ctype:  # bytes must match the declared type
            raise HTTPException(415, f"File content ({fmt or 'unknown'}) does not match declared type {ctype}")
    elif data[128:132] != b"DICM":
        raise HTTPException(422, "Not a DICOM Part 10 file")
    sha = hashlib.sha256(data).hexdigest()
    key = scan_key(v.patient_id, sha, ALLOWED[ctype])
    get_storage().put(key, data, ctype)
    s = Scan(visit_id=v.id, patient_id=v.patient_id, uploaded_by_id=user.id, storage_key=key, sha256=sha,
             content_type=ctype, size_bytes=len(data), width=width, height=height, source=source,
             device_model=device_model, preset=preset, depth_cm=depth_cm, view=view,
             acquired_at=datetime.now(timezone.utc))
    db.add(s); db.flush()
    audit(db, "scan.upload", user, "scan", s.id, {"sha256": sha, "bytes": len(data), "source": source},
          client_ip(request))
    return s


@router.get("/scans/{scan_id}/image", tags=["scans"])
def scan_image(scan_id: str, request: Request, db: Session = Depends(get_db),
               user: User = Depends(require(Perm.SCAN_READ))):
    s = get_or_404(db, Scan, scan_id, "Scan not found")
    check_patient_scope(user, db.get(Patient, s.patient_id), db)
    data = get_storage().get(s.storage_key)
    if hashlib.sha256(data).hexdigest() != s.sha256:  # content-addressed: detect corruption or substitution
        audit(db, "scan.integrity_failure", user, "scan", s.id, {"expected": s.sha256}, client_ip(request))
        raise HTTPException(500, "Stored image failed its integrity check")
    audit(db, "scan.read", user, "scan", s.id, None, client_ip(request))
    return Response(data, media_type=s.content_type)


# =========================================================================== #
# AI analysis
# =========================================================================== #
@router.post("/visits/{visit_id}/analyses", response_model=S.AnalysisOut, status_code=201, tags=["analysis"])
def run_analysis(visit_id: str, body: S.AnalysisRequest, request: Request, db: Session = Depends(get_db),
                 user: User = Depends(require(Perm.ANALYSIS_RUN))):
    v = get_or_404(db, Visit, visit_id, "Visit not found")
    p = check_patient_scope(user, v.patient, db)
    scan = None
    if body.scan_id:
        scan = db.get(Scan, body.scan_id)
        if not scan or scan.visit_id != v.id:
            raise HTTPException(404, "Scan not found for this visit")
    elif v.scans:
        scan = v.scans[-1]
    image = get_storage().get(scan.storage_key) if scan and scan.content_type != "application/dicom" else None
    engine = get_engine()
    res = engine.analyse(image, clinical_dict(p, v), {"depth_cm": scan.depth_cm if scan else None},
                         include_images=body.include_images)
    if scan:
        scan.quality_score = res.get("image_quality")
        scan.status = "analysed"
    a = Analysis(visit_id=v.id, patient_id=p.id, scan_id=scan.id if scan else None, created_by_id=user.id,
                 model_name=res["model"]["name"] or "mama-ai", model_version=res["model"]["version"],
                 model_mode=res["model"]["mode"], probability=res["risk"]["placental_malaria_probability"],
                 category=res["risk"]["category"], recommendation_level=res["recommendation"]["level"],
                 image_used=res["image_used"], result=res)
    db.add(a); db.flush()
    audit(db, "analysis.run", user, "analysis", a.id,
          {"model_version": a.model_version, "category": a.category, "p": round(a.probability, 4)}, client_ip(request))
    return a


@router.get("/analyses/{analysis_id}", response_model=S.AnalysisOut, tags=["analysis"])
def get_analysis(analysis_id: str, db: Session = Depends(get_db), user: User = Depends(require(Perm.PATIENT_READ))):
    a = get_or_404(db, Analysis, analysis_id, "Analysis not found")
    check_patient_scope(user, db.get(Patient, a.patient_id), db)
    return a


@router.post("/analyses/{analysis_id}/review", response_model=S.AnalysisOut, tags=["analysis"])
def review_analysis(analysis_id: str, body: S.ReviewIn, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require(Perm.ANALYSIS_REVIEW))):
    a = get_or_404(db, Analysis, analysis_id, "Analysis not found")
    check_patient_scope(user, db.get(Patient, a.patient_id), db)
    a.review_status, a.review_note = body.review_status, body.review_note
    a.reviewed_by_id, a.reviewed_at = user.id, datetime.now(timezone.utc)
    audit(db, "analysis.review", user, "analysis", a.id, body.model_dump(), client_ip(request))
    return a


# =========================================================================== #
# Referrals
# =========================================================================== #
def _referral_out(r: Referral) -> S.ReferralOut:
    o = S.ReferralOut.model_validate(r)
    o.patient_study_id = r.patient.study_id if r.patient else None
    o.patient_name = r.patient.full_name if r.patient else None
    o.to_facility_name = r.to_facility.name if r.to_facility else None
    return o


@router.get("/referrals", response_model=list[S.ReferralOut], tags=["referrals"])
def list_referrals(status: str | None = None, db: Session = Depends(get_db),
                   user: User = Depends(require(Perm.REFERRAL_READ))):
    stmt = select(Referral).order_by(Referral.created_at.desc())
    if user.role == Role.CHW.value:
        stmt = stmt.where(Referral.created_by_id == user.id)
    elif user.role == Role.CLINICIAN.value and user.facility_id:
        stmt = stmt.where((Referral.to_facility_id == user.facility_id) | (Referral.from_facility_id == user.facility_id))
    if status:
        stmt = stmt.where(Referral.status == status)
    return [_referral_out(r) for r in db.execute(stmt).scalars()]


@router.post("/referrals", response_model=S.ReferralOut, status_code=201, tags=["referrals"])
def create_referral(body: S.ReferralIn, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require(Perm.REFERRAL_CREATE))):
    p = check_patient_scope(user, db.get(Patient, body.patient_id), db)
    if not db.get(Facility, body.to_facility_id):
        raise HTTPException(404, "Destination facility not found")
    r = Referral(**body.model_dump(), created_by_id=user.id, from_facility_id=p.facility_id)
    db.add(r); db.flush(); db.refresh(r)
    audit(db, "referral.create", user, "referral", r.id, {"urgency": r.urgency, "to": r.to_facility_id},
          client_ip(request))
    return _referral_out(r)


@router.patch("/referrals/{referral_id}", response_model=S.ReferralOut, tags=["referrals"])
def update_referral(referral_id: str, body: S.ReferralUpdate, request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require(Perm.REFERRAL_UPDATE))):
    r = get_or_404(db, Referral, referral_id, "Referral not found")
    if user.role != Role.ADMIN.value and user.facility_id not in (r.to_facility_id, r.from_facility_id):
        raise HTTPException(403, "Not your facility's referral")
    old = r.status
    r.status = body.status
    if body.outcome_notes:
        r.outcome_notes = body.outcome_notes
    audit(db, "referral.update", user, "referral", r.id, {"from": old, "to": r.status}, client_ip(request))
    return _referral_out(r)


# =========================================================================== #
# Dashboards, audit, models, research export
# =========================================================================== #
@router.get("/dashboard/summary", tags=["dashboard"])
def dashboard(db: Session = Depends(get_db), user: User = Depends(require(Perm.DASHBOARD_READ))):
    scoped = user.role in (Role.CHW.value, Role.CLINICIAN.value) and user.facility_id
    pf = (Patient.facility_id == user.facility_id) if scoped else True

    def count(model, *where):
        return db.execute(select(func.count()).select_from(model).where(*where)).scalar_one()

    risk = dict(db.execute(select(Analysis.category, func.count()).join(Patient, Patient.id == Analysis.patient_id)
                           .where(pf).group_by(Analysis.category)).all())
    refs = dict(db.execute(select(Referral.status, func.count()).group_by(Referral.status)).all())
    return {
        "patients": count(Patient, pf),
        "visits": db.execute(select(func.count()).select_from(Visit).join(Patient).where(pf)).scalar_one(),
        "scans": db.execute(select(func.count()).select_from(Scan).join(Patient, Patient.id == Scan.patient_id).where(pf)).scalar_one(),
        "analyses": sum(risk.values()), "risk_distribution": risk, "referrals_by_status": refs,
        "pending_reviews": count(Analysis, Analysis.review_status == "pending"),
        "model": {"mode": get_engine().mode, "version": get_engine().version},
    }


@router.get("/audit", response_model=list[S.AuditOut], tags=["admin"])
def audit_log(limit: int = Query(200, le=2000), action: str | None = None, db: Session = Depends(get_db),
              _: User = Depends(require(Perm.AUDIT_READ))):
    stmt = select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"{action}%"))
    return db.execute(stmt).scalars().all()


@router.get("/audit/verify", tags=["admin"])
def audit_verify(db: Session = Depends(get_db), _: User = Depends(require(Perm.AUDIT_READ))):
    return verify_audit_chain(db)


@router.get("/admin/models", response_model=list[S.ModelVersionOut], tags=["admin"])
def list_models(db: Session = Depends(get_db), _: User = Depends(require(Perm.MODEL_ADMIN))):
    return db.execute(select(ModelVersion).order_by(ModelVersion.created_at.desc())).scalars().all()


@router.post("/admin/models/{model_id}/activate", response_model=S.ModelVersionOut, tags=["admin"])
def activate_model(model_id: str, request: Request, db: Session = Depends(get_db),
                   admin: User = Depends(require(Perm.MODEL_ADMIN))):
    m = get_or_404(db, ModelVersion, model_id, "Model not found")
    for other in db.execute(select(ModelVersion).where(ModelVersion.status == "active")).scalars():
        other.status = "shadow"
    m.status = "active"
    reset_engine((m.card or {}).get("model_dir"))
    audit(db, "model.activate", admin, "model", m.id, {"version": m.version}, client_ip(request))
    return m


@router.get("/research/export", tags=["research"])
def research_export(request: Request, db: Session = Depends(get_db),
                    user: User = Depends(require(Perm.RESEARCH_EXPORT))):
    """De-identified analysis-level export: no names, phones, DOB, village or GPS; IDs are salted hashes."""
    salt = get_settings().secret_key[:16]
    buf = io.StringIO()
    w = csv.writer(buf)
    cols = ["pid", "county", "endemicity", "gravidity", "hiv_status", "ga_weeks", "hb", "rdt", "iptp", "itn",
            "muac", "sbp", "dbp", "sfh", "image_used", "quality", "thickness_z", "heterogeneity_z", "probability",
            "category", "review_status", "model_version"]
    w.writerow(cols)
    rows = db.execute(select(Analysis, Visit, Patient).join(Visit, Visit.id == Analysis.visit_id)
                      .join(Patient, Patient.id == Analysis.patient_id)).all()
    for a, v, p in rows:
        b = (a.result or {}).get("biomarkers") or {}
        w.writerow([hashlib.sha256((salt + p.id).encode()).hexdigest()[:12], p.county, p.endemicity, p.gravidity,
                    p.hiv_status, v.gestational_age_weeks, v.hemoglobin_g_dl, v.malaria_rdt, v.iptp_doses,
                    int(v.itn_use), v.muac_cm, v.systolic_bp, v.diastolic_bp, v.fundal_height_cm, int(a.image_used),
                    (a.result or {}).get("image_quality"), b.get("thickness_z"), b.get("heterogeneity_z"),
                    round(a.probability, 4), a.category, a.review_status, a.model_version])
    audit(db, "research.export", user, None, None, {"rows": len(rows)}, client_ip(request))
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=mama_ai_deidentified.csv"})
