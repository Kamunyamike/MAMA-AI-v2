# Deploying the web app on Vercel

The web app (`web/`) is a Next.js static export and runs on Vercel as-is. On its own it runs in **demo mode**: fictional patients, data kept in the browser tab. Connecting it to a backend is optional (section 3).

## 1. One-time setup (dashboard, recommended)
1. Push this repository to GitHub, GitLab or Bitbucket.
2. vercel.com → **Add New → Project** → import the repository.
3. **Root Directory:** `web`. Leave "Include files outside the root directory in the Build Step" **on**. The build reads `../ai_models/mama_ai/reference_model.json`, `../ai_models/artifacts/synthetic_run/metrics.json` and `../datasets/registry.json`.
4. Framework preset: Next.js (detected). Build and install commands come from `web/vercel.json`.
5. Node.js version: 20.x or 22.x (Project Settings → Build and Deployment).
6. **Deploy.** Every push to the main branch then redeploys; pull requests get preview URLs.

## 2. Or from your own computer (CLI)
```bash
npm i -g vercel
cd MAMA-AI/web
vercel            # first run: log in, link a new project, accept web as the root
vercel --prod     # production deployment
```
When the CLI deploys from `web/`, it uploads only that folder. If the build cannot find `../ai_models` or `../datasets`, run `vercel` from the repository root and set the Root Directory to `web` when it asks.

## 3. Connecting a backend (optional)
The FastAPI backend does **not** belong on Vercel. Its scientific Python stack (numpy, scipy, scikit-learn, LightGBM, optionally PyTorch) is too large for serverless functions. It also needs a persistent PostgreSQL database and file storage for scans. Host it on a container platform instead: `render.yaml` (Render blueprint), the Docker setup in `docker-compose.yml`, or the KEMRI/county server in `deployment/CLOUD.md`.

Then:
1. In Vercel → Project Settings → Environment Variables, set `NEXT_PUBLIC_API_BASE` = your API's URL (e.g. `https://mama-ai-api.onrender.com`) and redeploy. The "Connect to backend API" dialog is then pre-filled with it.
2. On the backend, set `CORS_ORIGINS` = your Vercel URL(s), comma-separated (e.g. `https://mama-ai.vercel.app`).
3. Set `SEED_DEMO_DATA=false` before any real data.

## 4. Data protection
Vercel and Render host outside Kenya. Use them for the **demo and synthetic data only**. Identifiable participant data stays on Kenyan-hosted infrastructure (see `deployment/CLOUD.md`).
