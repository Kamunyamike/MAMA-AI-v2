#!/usr/bin/env bash
# Development without Docker: SQLite + local storage + reference model.
set -euo pipefail
cd "$(dirname "$0")/../.."
pip install -r backend/requirements.txt numpy scipy scikit-learn lightgbm joblib
(cd web && npm install --no-audit --no-fund && npm run sync-model)
export PYTHONPATH=ai_models DATABASE_URL=sqlite:///./mama_ai.db STORAGE_DIR=./storage
(cd backend && uvicorn app.main:app --reload --port 8000) &
cd web && npm run dev   # http://localhost:3000 ; use 'Connect to API' -> http://localhost:8000
