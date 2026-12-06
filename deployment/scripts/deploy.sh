#!/usr/bin/env bash
# One-command deploy on a single server (Ubuntu 22.04+, Docker 24+). Run from repo root.
set -euo pipefail
[ -f .env ] || deployment/scripts/generate_secrets.sh
docker compose pull db minio || true
docker compose up -d --build
echo "waiting for API..."; for i in $(seq 1 60); do curl -fs http://localhost:8080/health && break; sleep 2; done
echo; docker compose ps
echo "Web: http://localhost:8080   API docs: http://localhost:8080/docs"
