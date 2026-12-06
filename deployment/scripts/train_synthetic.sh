#!/usr/bin/env bash
# Train the full synthetic pipeline (CPU, ~10 min) and rebuild the frontend with its metrics.
set -euo pipefail
cd "$(dirname "$0")/../.."
pip install -r ai_models/requirements.txt
PYTHONPATH=ai_models python ai_models/scripts/run_synthetic_experiment.py --out ai_models/artifacts/synthetic_run "$@"
python frontend/build.py
echo "To serve the trained model: set MODEL_DIR=/models/synthetic_run and WITH_TORCH=true in .env, then docker compose up -d --build"
