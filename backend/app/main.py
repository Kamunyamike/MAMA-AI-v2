"""MAMA-AI FastAPI application.

    uvicorn app.main:app --reload            # dev (SQLite)
    DATABASE_URL=postgresql+psycopg://... uvicorn app.main:app   # prod
"""
from __future__ import annotations

import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api.research import router as research_router
from .api.routes import router
from .core.config import get_settings
from .db.init_db import init_db
from .services.services import get_engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    init_db(seed=s.seed_demo_data)
    get_engine()  # warm the model
    yield


app = FastAPI(
    title="MAMA-AI API",
    version="0.1.0",
    description="Maternal Assessment and Malaria Analytics using AI - research prototype. "
                "NOT a medical device; outputs are decision support for research use only.",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    rid = request.headers.get("x-request-id", str(uuid.uuid4()))
    t0 = time.time()
    response = await call_next(request)
    response.headers.update({
        "X-Request-ID": rid, "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer", "Cache-Control": "no-store",
        "X-Process-Time-ms": f"{(time.time() - t0) * 1000:.1f}",
    })
    return response


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):  # never leak stack traces / PHI
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/health", tags=["system"])
def health():
    eng = get_engine()
    return {"status": "ok", "model_mode": eng.mode, "model_version": eng.version}


app.include_router(router)
app.include_router(research_router)
