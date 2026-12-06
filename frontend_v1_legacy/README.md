# Frontend

Single-page app built from `src/` into one self-contained `dist/index.html`:

```
python frontend/build.py     # inlines styles + scripts, reference_model.json and synthetic metrics
```

| File | Role |
|---|---|
| `src/ultrasound.js` | Virtual scanner: procedural convex-probe B-mode renderer, example image library |
| `src/analysis.js` | In-browser port of the reference pipeline (standardise, segment, biomarkers, risk, red flags) |
| `src/store.js` | `LocalAdapter` (demo data, fictional patients) and `HttpAdapter` (FastAPI) |
| `src/charts.js` | Gauge, line and histogram SVG helpers |
| `src/app.js` | Router, shell and the 9 pages |
| `src/styles.css` | Design tokens, light/dark themes |

Pages (hash routes): `#home`, `#chw`, `#register`, `#scanner`, `#upload`, `#results`, `#history`, `#referrals`, `#admin`.
In Docker, nginx serves the page and proxies `/api`; use **Connect to backend API** in the left rail.
