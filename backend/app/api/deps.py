from __future__ import annotations

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from ..core.security import Perm, Role, decode_token, has_perm
from ..db.session import get_db
from ..models.entities import Patient, User

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def current_user(token: str = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    try:
        payload = decode_token(token)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token",
                            headers={"WWW-Authenticate": "Bearer"})
    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inactive or unknown user")
    return user


def require(perm: Perm):
    def dep(user: User = Depends(current_user)) -> User:
        if not has_perm(user.role, perm):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Role '{user.role}' lacks permission '{perm.value}'")
        return user
    return dep


def client_ip(request: Request) -> str | None:
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)


def check_patient_scope(user: User, patient: Patient | None, db: Session | None = None):
    """CHWs and clinicians see only patients registered at their facility; admins see all.
    Clinicians at a receiving facility may also see patients referred to them."""
    if patient is None:
        raise HTTPException(404, "Patient not found")
    if user.role == Role.ADMIN.value:
        return patient
    if user.facility_id and patient.facility_id != user.facility_id:
        if user.role == Role.CLINICIAN.value and db is not None:
            from sqlalchemy import select
            from ..models.entities import Referral
            hit = db.execute(select(Referral.id).where(Referral.patient_id == patient.id,
                                                       Referral.to_facility_id == user.facility_id)).first()
            if hit:
                return patient
        raise HTTPException(403, "Patient belongs to another facility")
    return patient
