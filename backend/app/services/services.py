"""Backend services: image storage, hash-chained audit log, inference wrapper."""
from __future__ import annotations

import hashlib
import json
import os
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..models.entities import AuditLog

# make the sibling ai_models package importable when running from the repo
_AI = Path(__file__).resolve().parents[3] / "ai_models"
if _AI.exists() and str(_AI) not in sys.path:
    sys.path.insert(0, str(_AI))


# --------------------------------------------------------------------------- #
# Storage
# --------------------------------------------------------------------------- #
class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...


class LocalStorage:
    """Content-addressed files on disk. Mount an encrypted volume in production."""

    def __init__(self, root: str):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _p(self, key: str) -> Path:
        p = (self.root / key).resolve()
        if not str(p).startswith(str(self.root.resolve())):
            raise ValueError("invalid key")
        return p

    def put(self, key, data, content_type):
        p = self._p(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def get(self, key):
        return self._p(key).read_bytes()

    def delete(self, key):
        self._p(key).unlink(missing_ok=True)


class S3Storage:
    """S3 / MinIO object storage with server-side encryption."""

    def __init__(self, endpoint, bucket, access_key, secret_key):
        import boto3  # optional dependency
        self.bucket = bucket
        self.s3 = boto3.client("s3", endpoint_url=endpoint, aws_access_key_id=access_key,
                               aws_secret_access_key=secret_key)
        try:
            self.s3.head_bucket(Bucket=bucket)
        except Exception:
            self.s3.create_bucket(Bucket=bucket)

    def put(self, key, data, content_type):
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type,
                           ServerSideEncryption="AES256")

    def get(self, key):
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key):
        self.s3.delete_object(Bucket=self.bucket, Key=key)


_storage: Storage | None = None


def get_storage() -> Storage:
    global _storage
    if _storage is None:
        s = get_settings()
        _storage = (S3Storage(s.s3_endpoint, s.s3_bucket, s.s3_access_key, s.s3_secret_key)
                    if s.storage_backend == "s3" else LocalStorage(s.storage_dir))
    return _storage


def scan_key(patient_id: str, sha256: str, ext: str) -> str:
    return f"scans/{patient_id[:2]}/{patient_id}/{sha256}.{ext}"


# --------------------------------------------------------------------------- #
# Audit
# --------------------------------------------------------------------------- #
_audit_lock = threading.Lock()
GENESIS = "0" * 64


def _digest(prev: str, ts: str, user_id, action, rtype, rid, detail) -> str:
    body = json.dumps([prev, ts, user_id, action, rtype, rid, detail], sort_keys=True, default=str)
    return hashlib.sha256(body.encode()).hexdigest()


def audit(db: Session, action: str, user=None, resource_type: str | None = None, resource_id: str | None = None,
          detail: dict | None = None, ip: str | None = None, commit: bool = True) -> AuditLog:
    with _audit_lock:
        last = db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(1)).scalar_one_or_none()
        prev = last.hash if last else GENESIS
        ts = datetime.now(timezone.utc)
        uid = getattr(user, "id", None)
        h = _digest(prev, ts.isoformat(), uid, action, resource_type, resource_id, detail)
        entry = AuditLog(timestamp=ts, user_id=uid, user_role=getattr(user, "role", None), action=action,
                         resource_type=resource_type, resource_id=resource_id, ip=ip, detail=detail,
                         prev_hash=prev, hash=h)
        db.add(entry)
        if commit:
            db.commit()
        else:
            db.flush()
        return entry


def verify_audit_chain(db: Session) -> dict:
    prev, n = GENESIS, 0
    for e in db.execute(select(AuditLog).order_by(AuditLog.id)).scalars():
        ts = e.timestamp if e.timestamp.tzinfo else e.timestamp.replace(tzinfo=timezone.utc)
        if e.prev_hash != prev or e.hash != _digest(prev, ts.isoformat(), e.user_id, e.action,
                                                     e.resource_type, e.resource_id, e.detail):
            return {"valid": False, "entries_checked": n, "broken_at_id": e.id}
        prev, n = e.hash, n + 1
    return {"valid": True, "entries_checked": n, "head": prev}


# --------------------------------------------------------------------------- #
# Inference
# --------------------------------------------------------------------------- #
_engine = None
_engine_lock = threading.Lock()


def get_engine():
    global _engine
    with _engine_lock:
        if _engine is None:
            from mama_ai.inference.engine import MamaAIEngine
            _engine = MamaAIEngine(get_settings().model_dir)
        return _engine


def reset_engine(model_dir: str | None):
    global _engine
    from mama_ai.inference.engine import MamaAIEngine
    with _engine_lock:
        _engine = MamaAIEngine(model_dir)
    return _engine


def clinical_dict(patient, visit) -> dict[str, Any]:
    age = None
    if patient.date_of_birth:
        ref = visit.visit_date.date() if visit.visit_date else datetime.now().date()
        age = (ref - patient.date_of_birth).days / 365.25
    return dict(
        maternal_age=age, gravidity=patient.gravidity, gestational_age_weeks=visit.gestational_age_weeks,
        hemoglobin_g_dl=visit.hemoglobin_g_dl, malaria_rdt=visit.malaria_rdt, fever_last_7d=visit.fever_last_7d,
        iptp_doses=visit.iptp_doses, itn_use=visit.itn_use, hiv_status=patient.hiv_status, muac_cm=visit.muac_cm,
        systolic_bp=visit.systolic_bp, diastolic_bp=visit.diastolic_bp, endemicity=patient.endemicity,
        fundal_height_cm=visit.fundal_height_cm, previous_adverse_outcome=patient.previous_adverse_outcome,
    )
