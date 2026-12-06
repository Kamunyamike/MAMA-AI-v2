# Deployment instructions

All modes are research deployments. Do not use outputs for clinical decisions.

## 1. Docker Compose (recommended: laptop, county or KEMRI server)

Requirements: Docker 24+, 4 GB RAM, 10 GB disk.

```bash
git clone <repo> MAMA-AI && cd MAMA-AI
deployment/scripts/generate_secrets.sh      # creates .env with random secrets
deployment/scripts/deploy.sh                # builds and starts db, minio, api, web
```

* Web app: http://localhost:8080 (click **Connect to backend API**; demo users below)
* API docs (OpenAPI): http://localhost:8080/docs
* Demo users (all with password `MamaAI-demo-2026`, created when `SEED_DEMO_DATA=true`):
  `chw@mama-ai.demo`, `clinician@mama-ai.demo`, `admin@mama-ai.demo`, `researcher@mama-ai.demo`.
  Set `SEED_DEMO_DATA=false` and create real accounts via `POST /api/v1/users` for any pilot.

### Using the trained model
```bash
deployment/scripts/train_synthetic.sh       # ~10 min CPU; writes ai_models/artifacts/synthetic_run
# in .env:  MODEL_DIR=/models/synthetic_run   WITH_TORCH=true
docker compose up -d --build api
curl localhost:8080/health                  # model_mode should be "trained"
```

## 2. Without Docker (development)
```bash
deployment/scripts/run_local.sh             # SQLite, local storage, reference model, http://localhost:8080
```

## 3. Production hardening checklist
- [ ] TLS in front (`deployment/nginx/production.conf`, certbot), HSTS on
- [ ] `ENVIRONMENT=production` (refuses default secret), `SEED_DEMO_DATA=false`
- [ ] Encrypted disk for PostgreSQL and MinIO volumes; MinIO bucket policy private
- [ ] Nightly `deployment/scripts/backup.sh` via cron; restore test monthly
- [ ] Firewall: only 443 open; Postgres and MinIO not exposed
- [ ] Database migrations: `cd backend && alembic upgrade head`
- [ ] Audit chain verified weekly: `GET /api/v1/audit/verify`
- [ ] ODPC registration and DPIA filed; access list reviewed monthly

## 4. Kubernetes
`deployment/k8s/mama-ai.yaml` contains API, web, services, ingress and a secret template. Use managed PostgreSQL and S3-compatible storage; build and push images from `backend/Dockerfile` and `web/Dockerfile` (context = repo root).

## 5. Edge / offline facility
Reference mode needs only numpy, scipy and Pillow. A facility laptop can run `run_local.sh` with SQLite; the client's `client_uuid` makes later re-sync idempotent.
