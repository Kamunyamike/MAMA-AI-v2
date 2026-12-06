"""Password hashing (bcrypt), JWT access tokens and role-based permissions."""
from __future__ import annotations

import enum
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import get_settings

ALGORITHM = "HS256"


class Role(str, enum.Enum):
    CHW = "chw"                  # community health worker
    CLINICIAN = "clinician"      # nurse / clinical officer / doctor at receiving facility
    ADMIN = "admin"              # system administrator
    RESEARCHER = "researcher"    # de-identified, aggregate access only


class Perm(str, enum.Enum):
    PATIENT_READ = "patient:read"
    PATIENT_WRITE = "patient:write"
    VISIT_WRITE = "visit:write"
    SCAN_UPLOAD = "scan:upload"
    SCAN_READ = "scan:read"
    ANALYSIS_RUN = "analysis:run"
    ANALYSIS_REVIEW = "analysis:review"
    REFERRAL_CREATE = "referral:create"
    REFERRAL_UPDATE = "referral:update"
    REFERRAL_READ = "referral:read"
    DASHBOARD_READ = "dashboard:read"
    USER_ADMIN = "user:admin"
    MODEL_ADMIN = "model:admin"
    AUDIT_READ = "audit:read"
    RESEARCH_EXPORT = "research:export"
    RESEARCH_MANAGE = "research:manage"
    RESEARCH_ENROL = "research:enrol"
    ANALYTICS_READ = "analytics:read"


ROLE_PERMISSIONS: dict[Role, set[Perm]] = {
    Role.CHW: {Perm.PATIENT_READ, Perm.PATIENT_WRITE, Perm.VISIT_WRITE, Perm.SCAN_UPLOAD, Perm.SCAN_READ,
               Perm.ANALYSIS_RUN, Perm.REFERRAL_CREATE, Perm.REFERRAL_READ, Perm.DASHBOARD_READ, Perm.RESEARCH_ENROL},
    Role.CLINICIAN: {Perm.PATIENT_READ, Perm.PATIENT_WRITE, Perm.VISIT_WRITE, Perm.SCAN_UPLOAD, Perm.SCAN_READ,
                     Perm.ANALYSIS_RUN, Perm.ANALYSIS_REVIEW, Perm.REFERRAL_CREATE, Perm.REFERRAL_UPDATE,
                     Perm.REFERRAL_READ, Perm.DASHBOARD_READ, Perm.RESEARCH_ENROL, Perm.ANALYTICS_READ},
    Role.RESEARCHER: {Perm.DASHBOARD_READ, Perm.RESEARCH_EXPORT, Perm.RESEARCH_MANAGE, Perm.ANALYTICS_READ},
    Role.ADMIN: set(Perm),
}


def has_perm(role: Role | str, perm: Perm) -> bool:
    return perm in ROLE_PERMISSIONS[Role(role)]


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except ValueError:
        return False


def create_access_token(sub: str, role: str, minutes: int | None = None) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {"sub": sub, "role": role, "iat": now, "exp": now + timedelta(minutes=minutes or s.access_token_minutes)}
    return jwt.encode(payload, s.secret_key, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, get_settings().secret_key, algorithms=[ALGORITHM])
