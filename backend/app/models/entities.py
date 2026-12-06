"""ORM entities. Portable across PostgreSQL (production) and SQLite (tests/edge).

ER summary
  Facility 1─* User
  Facility 1─* Patient 1─* Visit 1─* Scan
  Visit 1─* Analysis *─0..1 Scan
  Patient 1─* Referral *─0..1 Analysis ; Referral *─1 Facility (destination)
  User 1─* AuditLog (hash-chained, append-only)
  ModelVersion (registry of deployed models)
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..db.session import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


def _id() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)


class Facility(TimestampMixin, Base):
    __tablename__ = "facilities"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    name: Mapped[str] = mapped_column(String(200))
    mfl_code: Mapped[str | None] = mapped_column(String(20), unique=True)   # Kenya Master Facility List code
    county: Mapped[str] = mapped_column(String(80), index=True)
    level: Mapped[int] = mapped_column(Integer, default=2)                  # KEPH level 1-6
    has_ultrasound: Mapped[bool] = mapped_column(Boolean, default=False)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)


class User(TimestampMixin, Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    hashed_password: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20), index=True)
    facility_id: Mapped[str | None] = mapped_column(ForeignKey("facilities.id"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    facility: Mapped[Facility | None] = relationship()


class Patient(TimestampMixin, Base):
    __tablename__ = "patients"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    study_id: Mapped[str] = mapped_column(String(30), unique=True, index=True)  # pseudonymous ID
    full_name: Mapped[str] = mapped_column(String(200))                          # PII
    phone: Mapped[str | None] = mapped_column(String(30))                        # PII
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    village: Mapped[str | None] = mapped_column(String(120))
    county: Mapped[str | None] = mapped_column(String(80), index=True)
    endemicity: Mapped[str] = mapped_column(String(20), default="moderate")
    gravidity: Mapped[int] = mapped_column(Integer, default=1)
    parity: Mapped[int] = mapped_column(Integer, default=0)
    lmp_date: Mapped[date | None] = mapped_column(Date)
    hiv_status: Mapped[str] = mapped_column(String(20), default="unknown")
    previous_adverse_outcome: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_given: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_date: Mapped[date | None] = mapped_column(Date)
    facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"), index=True)
    registered_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    visits: Mapped[list["Visit"]] = relationship(back_populates="patient", order_by="Visit.visit_date",
                                                 cascade="all, delete-orphan")


class Visit(TimestampMixin, Base):
    """One antenatal contact (home visit or facility ANC) with clinical measurements."""
    __tablename__ = "visits"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    performed_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    visit_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    setting: Mapped[str] = mapped_column(String(20), default="home")   # home | facility
    gestational_age_weeks: Mapped[float | None] = mapped_column(Float)
    hemoglobin_g_dl: Mapped[float | None] = mapped_column(Float)
    malaria_rdt: Mapped[str] = mapped_column(String(20), default="not_done")
    fever_last_7d: Mapped[bool] = mapped_column(Boolean, default=False)
    iptp_doses: Mapped[int] = mapped_column(Integer, default=0)
    itn_use: Mapped[bool] = mapped_column(Boolean, default=False)
    muac_cm: Mapped[float | None] = mapped_column(Float)
    systolic_bp: Mapped[int | None] = mapped_column(Integer)
    diastolic_bp: Mapped[int | None] = mapped_column(Integer)
    fundal_height_cm: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str | None] = mapped_column(Text)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    client_uuid: Mapped[str | None] = mapped_column(String(36), unique=True)  # idempotent offline sync
    patient: Mapped[Patient] = relationship(back_populates="visits")
    scans: Mapped[list["Scan"]] = relationship(back_populates="visit", cascade="all, delete-orphan")
    analyses: Mapped[list["Analysis"]] = relationship(back_populates="visit", cascade="all, delete-orphan")


class Scan(TimestampMixin, Base):
    __tablename__ = "scans"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    visit_id: Mapped[str] = mapped_column(ForeignKey("visits.id", ondelete="CASCADE"), index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    uploaded_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    storage_key: Mapped[str] = mapped_column(String(300))
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    content_type: Mapped[str] = mapped_column(String(50))
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(20), default="upload")       # device | simulator | upload
    device_model: Mapped[str | None] = mapped_column(String(80))            # e.g. Butterfly iQ3, Philips Lumify C5-2
    preset: Mapped[str | None] = mapped_column(String(40))                  # OB/GYN
    depth_cm: Mapped[float | None] = mapped_column(Float)
    view: Mapped[str] = mapped_column(String(40), default="placenta")
    acquired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    quality_score: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="uploaded")     # uploaded | analysed | rejected
    visit: Mapped[Visit] = relationship(back_populates="scans")


class Analysis(TimestampMixin, Base):
    __tablename__ = "analyses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    visit_id: Mapped[str] = mapped_column(ForeignKey("visits.id", ondelete="CASCADE"), index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    scan_id: Mapped[str | None] = mapped_column(ForeignKey("scans.id", ondelete="SET NULL"))
    created_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    model_name: Mapped[str] = mapped_column(String(80))
    model_version: Mapped[str] = mapped_column(String(80))
    model_mode: Mapped[str] = mapped_column(String(20))
    probability: Mapped[float] = mapped_column(Float)
    category: Mapped[str] = mapped_column(String(20), index=True)
    recommendation_level: Mapped[str] = mapped_column(String(30))
    image_used: Mapped[bool] = mapped_column(Boolean, default=False)
    result: Mapped[dict] = mapped_column(JSONType)
    review_status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | agree | disagree
    reviewed_by_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    visit: Mapped[Visit] = relationship(back_populates="analyses")


class Referral(TimestampMixin, Base):
    __tablename__ = "referrals"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    analysis_id: Mapped[str | None] = mapped_column(ForeignKey("analyses.id", ondelete="SET NULL"))
    created_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    from_facility_id: Mapped[str | None] = mapped_column(ForeignKey("facilities.id"))
    to_facility_id: Mapped[str] = mapped_column(ForeignKey("facilities.id"))
    urgency: Mapped[str] = mapped_column(String(20), default="routine")     # urgent | priority | routine
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    reason: Mapped[str] = mapped_column(Text)
    outcome_notes: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)
    patient: Mapped[Patient] = relationship()
    to_facility: Mapped[Facility] = relationship(foreign_keys=[to_facility_id])


class AuditLog(Base):
    """Append-only, hash-chained audit trail (tamper-evident)."""
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    user_id: Mapped[str | None] = mapped_column(String(36), index=True)
    user_role: Mapped[str | None] = mapped_column(String(20))
    action: Mapped[str] = mapped_column(String(60), index=True)
    resource_type: Mapped[str | None] = mapped_column(String(40))
    resource_id: Mapped[str | None] = mapped_column(String(36))
    ip: Mapped[str | None] = mapped_column(String(64))
    detail: Mapped[dict | None] = mapped_column(JSONType)
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


class ModelVersion(TimestampMixin, Base):
    __tablename__ = "model_versions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    name: Mapped[str] = mapped_column(String(80))
    version: Mapped[str] = mapped_column(String(80))
    mode: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="shadow")  # active | shadow | retired
    metrics: Mapped[dict | None] = mapped_column(JSONType)
    card: Mapped[dict | None] = mapped_column(JSONType)


# --------------------------------------------------------------------------- #
# Research management
# --------------------------------------------------------------------------- #
class Study(TimestampMixin, Base):
    __tablename__ = "studies"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="planning")   # planning | approved | recruiting | closed
    target_enrolment: Mapped[int] = mapped_column(Integer, default=0)
    ethics_ref: Mapped[str | None] = mapped_column(String(120))
    pi_name: Mapped[str] = mapped_column(String(200))
    sites: Mapped[list | None] = mapped_column(JSONType)
    start_date: Mapped[date | None] = mapped_column(Date)
    consent_version: Mapped[str] = mapped_column(String(40), default="v1.0")


class Enrolment(TimestampMixin, Base):
    __tablename__ = "enrolments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    study_id: Mapped[str] = mapped_column(ForeignKey("studies.id", ondelete="CASCADE"), index=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    consent_version: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(30), default="enrolled")  # enrolled | withdrawn | completed | lost_to_follow_up
    enrolled_by_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    enrolled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    outcome_label: Mapped[str | None] = mapped_column(String(40))       # e.g. histology: none|active|chronic|past


class DatasetRecord(TimestampMixin, Base):
    """Registry of external and internal datasets with provenance, licence and approval status."""
    __tablename__ = "dataset_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    rank: Mapped[int] = mapped_column(Integer, default=99)
    name: Mapped[str] = mapped_column(String(200), unique=True)
    source: Mapped[str] = mapped_column(String(200))
    url: Mapped[str | None] = mapped_column(String(400))
    modality: Mapped[str] = mapped_column(String(200))
    images: Mapped[int | None] = mapped_column(Integer)
    records: Mapped[int | None] = mapped_column(Integer)
    labels: Mapped[str] = mapped_column(String(300))
    licence: Mapped[str] = mapped_column(String(120))
    access: Mapped[str] = mapped_column(String(20))        # open | registration | request | restricted
    role: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(20), default="candidate")  # candidate | approved | downloaded | in_use | rejected
    checksum: Mapped[str | None] = mapped_column(String(128))


class AnnotationTask(TimestampMixin, Base):
    __tablename__ = "annotation_tasks"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    scan_id: Mapped[str] = mapped_column(ForeignKey("scans.id", ondelete="CASCADE"), index=True)
    task_type: Mapped[str] = mapped_column(String(30))     # placenta_mask | quality_label | finding_label
    assignee_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | in_progress | submitted | adjudicated
    label: Mapped[dict | None] = mapped_column(JSONType)   # e.g. {"mask_key": "...", "polygon": [...]} or {"quality": "good"}
    agreement: Mapped[float | None] = mapped_column(Float)  # inter-rater Dice / kappa after adjudication


class ModelEvaluation(TimestampMixin, Base):
    __tablename__ = "model_evaluations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_id)
    model_name: Mapped[str] = mapped_column(String(80))
    model_version: Mapped[str] = mapped_column(String(80))
    dataset: Mapped[str] = mapped_column(String(200))
    split: Mapped[str] = mapped_column(String(40))
    synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    metrics: Mapped[dict] = mapped_column(JSONType)
