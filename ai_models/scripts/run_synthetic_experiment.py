"""Run the full synthetic experiment and write artefacts + a markdown summary.

    python scripts/run_synthetic_experiment.py --out artifacts/synthetic_run
"""
import argparse, json, sys
from dataclasses import fields
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mama_ai.training.pipeline import ExperimentConfig, run_experiment, summary_table  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    for f in fields(ExperimentConfig):
        flag = f"--{f.name.replace('_', '-')}"
        if isinstance(f.default, bool):
            ap.add_argument(flag, action="store_true", default=f.default)
        else:
            ap.add_argument(flag, type=type(f.default), default=f.default)
    ap.add_argument("--out", default=None)
    a = vars(ap.parse_args())
    out = a.pop("out")
    cfg = ExperimentConfig(**a)
    if out:
        cfg.out_dir = out
    res = run_experiment(cfg)
    md = summary_table(res)
    seg = res["segmentation"]
    md = (f"# Synthetic experiment summary\n\n**SYNTHETIC DATA - not clinical performance.**\n\n"
          f"Segmentation Dice: test {seg['test']['dice']:.3f}, shifted-site {seg['shift']['dice']:.3f}\n\n" + md + "\n")
    Path(cfg.out_dir, "SUMMARY.md").write_text(md)
    print(md)
