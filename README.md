# MAMA-AI — Maternal Assessment and Malaria Analytics using AI

Research-grade proof of concept: AI-assisted handheld placental ultrasound plus routine antenatal data to estimate **placental-malaria risk** and support referral in community antenatal care in low-resource settings (first setting: Kenya's Lake endemic region).

> **Research prototype. Not a medical device. No clinical diagnostic claim.** All images are synthetic and all patients fictional. Synthetic metrics verify the software, not clinical accuracy.

## What is here

```
MAMA-AI/
├── web/             Next.js 14 + TypeScript + Tailwind: 12 pages incl. Virtual Ultrasound Scanner (static export)
├── frontend_v1_legacy/  v1 single-page prototype (kept for reference)
├── backend/         FastAPI, SQLAlchemy, PostgreSQL, JWT auth, RBAC, hash-chained audit, storage, REST API, tests, Alembic
├── ai_models/       mama_ai package: synthetic generator, standardisation, U-Net, encoders, LightGBM, gated fusion,
│                    metrics, Grad-CAM, inference engine, training pipeline, tests; artifacts/synthetic_run (trained)
├── datasets/        download scripts, study data dictionary, data-card template (no raw data committed)
├── simulation/      cohort generator CLI, example patients, simulator notes
├── documentation/   Mermaid diagrams (architecture, ERD, DFD, UML), API reference, synthetic results
├── deployment/      deploy/backup/train scripts, production nginx (TLS), Kubernetes manifests, deployment guide
├── tests/           cross-component integration test (trained model via API), E2E browser smoke test
├── notebooks/       data exploration, experiment/evaluation, public-dataset pre-training template
├── docker-compose.yml, .env.example, Makefile
```

## Quick start

```bash
deployment/scripts/generate_secrets.sh && deployment/scripts/deploy.sh   # http://localhost:8080
# or, without Docker:
deployment/scripts/run_local.sh
# web only (demo mode, no backend):
cd web && npm install && npm run dev   # http://localhost:3000
```
Demo logins (password `MamaAI-demo-2026`): `chw@`, `clinician@`, `admin@`, `researcher@mama-ai.demo`.

## Tests
```bash
make test          # AI pipeline (11), backend API + research (4), integration with trained model (2), web unit (34)
make e2e           # Playwright on the static export (11); see documentation/developer_guide.md for the live-API spec
```
CI/CD: `.github/workflows/ci.yml` (tests, build, images) and `deploy.yml` (manual promotion). Cloud and on-premise designs with costs: `deployment/CLOUD.md`.

## Pipeline at a glance
Probe → standardisation (overlay removal, sector crop, normalisation, despeckle, quality score) → upload (checksum, content-addressed storage) → U-Net placenta ROI → biomarkers (thickness z, heterogeneity, calcification, lesions) → image encoder (EfficientNet-B0 default; ConvNeXt-T, ResNet50, DenseNet121, ViT-B/16 available) + clinical features (LightGBM / MLP) → quality-aware gated fusion → calibrated risk → red-flag rule overrides → recommendation → CHW and clinician dashboards.

Two serving modes: **reference** (transparent logistic with illustrative coefficients from `reference_model.json`; numpy/scipy only) and **trained** (`MODEL_DIR` with U-Net + fusion + LightGBM).

## Synthetic pipeline verification (latest run)
See `documentation/synthetic_results.md`. Segmentation Dice 0.98; gated fusion AUROC 0.96 vs clinical-only LightGBM 0.84 (simulated second site: 0.98 vs 0.84). The generator was built to contain this signal.

## Research documents
Proposal, dataset report, technical design, roadmap, KASH paper draft and KEMRI clinical-study pathway: **MAMA-AI Research Dossier** (Claude Docs), see `documentation/README.md`.

## Licence
Code: MIT (see LICENSE). Datasets keep their own licences.

## Live demo
The web app (demo mode, fictional data) is published as a claude.ai artifact: **MAMA-AI Platform**. To republish: `cd web && npm run build && scripts/prepare-artifact.sh`, then publish `web/artifact-out/`.
