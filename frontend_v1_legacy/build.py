"""Inline the frontend sources into one self-contained dist/index.html.

    python frontend/build.py
The reference-model coefficients are copied from ai_models so the browser and
the backend can never drift apart; synthetic-run metrics are embedded if present.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
src = HERE / "src"
html = (src / "index.template.html").read_text()
ref = (ROOT / "ai_models/mama_ai/reference_model.json").read_text()
metrics_path = ROOT / "ai_models/artifacts/synthetic_run/metrics.json"
metrics = "null"
if metrics_path.exists():
    m = json.loads(metrics_path.read_text())
    slim = {split: {k: {"auroc": v["auroc"], "auprc": v["auprc"], "ece": v["ece"], "brier": v["brier"]}
                    for k, v in m["classification"][split].items()} for split in ("test", "shift")}
    slim["seg_dice"] = m["segmentation"]["test"]["dice"]
    metrics = json.dumps(slim)
scripts = "\n".join((src / f).read_text() for f in ("ultrasound.js", "analysis.js", "charts.js", "store.js", "app.js"))
html = (html.replace("/*__STYLES__*/", (src / "styles.css").read_text())
            .replace("/*__REFERENCE_MODEL__*/null", ref)
            .replace("/*__SYNTH_METRICS__*/null", metrics)
            .replace("/*__SCRIPTS__*/", scripts))
out = HERE / "dist" / "index.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(f"wrote {out} ({len(html) / 1024:.0f} KB)")
