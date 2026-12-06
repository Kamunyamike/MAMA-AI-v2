from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- auth / users ----------------------------------------------------------- #
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    user_id: str
    full_name: str


class UserOut(ORM):
    id: str
    email: str
    full_name: str
    role: str
    facility_id: Optional[str]
    is_active: bool
    last_login: Optional[datetime] = None


class UserCreate(BaseModel):
    email: str
    full_name: str
    password: str = Field(min_length=8)
    role: Literal["chw", "clinician", "admin", "researcher"]
    facility_id: Optional[str] = None


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[Literal["chw", "clinician", "admin", "researcher"]] = None
    facility_id: Optional[str] = None
    is_active: Optional[bool] = None


class FacilityIn(BaseModel):
    name: str
    mfl_code: Optional[str] = None
    county: str
    level: int = 2
    has_ultrasound: bool = False
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class FacilityOut(ORM, FacilityIn):
    id: str


# --- patients / visits ------------------------------------------------------- #
class PatientIn(BaseModel):
    full_name: str = Field(min_length=2)
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    village: Optional[str] = None
    county: Optional[str] = None
    endemicity: Literal["low", "moderate", "high"] = "moderate"
    gravidity: int = Field(1, ge=1, le=20)
    parity: int = Field(0, ge=0, le=20)
    lmp_date: Optional[date] = None
    hiv_status: Literal["positive", "negative", "unknown"] = "unknown"
    previous_adverse_outcome: bool = False
    consent_given: bool
    facility_id: Optional[str] = None


class PatientOut(ORM):
    id: str
    study_id: str
    full_name: str
    phone: Optional[str]
    date_of_birth: Optional[date]
    village: Optional[str]
    county: Optional[str]
    endemicity: str
    gravidity: int
    parity: int
    lmp_date: Optional[date]
    hiv_status: str
    previous_adverse_outcome: bool
    consent_given: bool
    facility_id: str
    created_at: datetime
    latest_risk: Optional[str] = None
    latest_probability: Optional[float] = None


class VisitIn(BaseModel):
    setting: Literal["home", "facility"] = "home"
    visit_date: Optional[datetime] = None
    gestational_age_weeks: Optional[float] = Field(None, ge=4, le=44)
    hemoglobin_g_dl: Optional[float] = Field(None, ge=2, le=20)
    malaria_rdt: Literal["positive", "negative", "not_done"] = "not_done"
    fever_last_7d: bool = False
    iptp_doses: int = Field(0, ge=0, le=6)
    itn_use: bool = False
    muac_cm: Optional[float] = Field(None, ge=10, le=50)
    systolic_bp: Optional[int] = Field(None, ge=60, le=260)
    diastolic_bp: Optional[int] = Field(None, ge=30, le=160)
    fundal_height_cm: Optional[float] = Field(None, ge=5, le=50)
    notes: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    client_uuid: Optional[str] = None


class VisitOut(ORM, VisitIn):
    id: str
    patient_id: str
    performed_by_id: str
    visit_date: datetime
    created_at: datetime


class ScanOut(ORM):
    id: str
    visit_id: str
    patient_id: str
    sha256: str
    content_type: str
    size_bytes: int
    width: Optional[int]
    height: Optional[int]
    source: str
    device_model: Optional[str]
    preset: Optional[str]
    depth_cm: Optional[float]
    view: str
    quality_score: Optional[float]
    status: str
    created_at: datetime


class AnalysisRequest(BaseModel):
    scan_id: Optional[str] = None
    include_images: bool = True


class AnalysisOut(ORM):
    id: str
    visit_id: str
    patient_id: str
    scan_id: Optional[str]
    model_name: str
    model_version: str
    model_mode: str
    probability: float
    category: str
    recommendation_level: str
    image_used: bool
    result: dict[str, Any]
    review_status: str
    review_note: Optional[str]
    created_at: datetime


class ReviewIn(BaseModel):
    review_status: Literal["agree", "disagree"]
    review_note: Optional[str] = None


class ReferralIn(BaseModel):
    patient_id: str
    analysis_id: Optional[str] = None
    to_facility_id: str
    urgency: Literal["urgent", "priority", "routine"] = "priority"
    reason: str = Field(min_length=3)


class ReferralUpdate(BaseModel):
    status: Literal["pending", "acknowledged", "in_transit", "arrived", "completed", "cancelled"]
    outcome_notes: Optional[str] = None


class ReferralOut(ORM):
    id: str
    patient_id: str
    analysis_id: Optional[str]
    created_by_id: str
    from_facility_id: Optional[str]
    to_facility_id: str
    urgency: str
    status: str
    reason: str
    outcome_notes: Optional[str]
    created_at: datetime
    updated_at: datetime
    patient_study_id: Optional[str] = None
    patient_name: Optional[str] = None
    to_facility_name: Optional[str] = None


class AuditOut(ORM):
    id: int
    timestamp: datetime
    user_id: Optional[str]
    user_role: Optional[str]
    action: str
    resource_type: Optional[str]
    resource_id: Optional[str]
    ip: Optional[str]
    detail: Optional[dict]
    hash: str


class ModelVersionOut(ORM):
    id: str
    name: str
    version: str
    mode: str
    status: str
    metrics: Optional[dict]
    card: Optional[dict]
    created_at: datetime
