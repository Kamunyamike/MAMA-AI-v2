"""Write a synthetic paired cohort to disk in the PairedStudyDataset format.

    python simulation/generate_cases.py --n 200 --out simulation/output --seed 7 [--site-shift 1.0]

Produces <out>/images/*.png, <out>/masks/*.png and <out>/cases.csv with the
columns of datasets/study_data_dictionary.csv. SYNTHETIC: for engineering,
teaching and the virtual scanner only.
"""
import argparse
import csv
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai_models"))
from mama_ai.data.synthetic import generate_cohort  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--n", type=int, default=200)
ap.add_argument("--out", default="simulation/output")
ap.add_argument("--seed", type=int, default=7)
ap.add_argument("--size", type=int, default=384)
ap.add_argument("--site-shift", type=float, default=0.0)
a = ap.parse_args()
out = Path(a.out); (out / "images").mkdir(parents=True, exist_ok=True); (out / "masks").mkdir(exist_ok=True)
cases = generate_cohort(a.n, seed=a.seed, image_size=a.size, site_shift=a.site_shift)
with open(out / "cases.csv", "w", newline="") as f:
    w = None
    for c in cases:
        Image.fromarray((c.image * 255).astype(np.uint8)).save(out / "images" / f"{c.case_id}.png")
        Image.fromarray(c.mask * 255).save(out / "masks" / f"{c.case_id}.png")
        row = {"scan_id": c.case_id, "image_path": f"images/{c.case_id}.png", "site": f"SIM-{int(a.site_shift)}",
               **c.clinical.to_dict(), "operator_type": "simulated", "device_model": "virtual-c5-2",
               "depth_cm": round(c.phenotype.depth_cm, 1), "placental_malaria": c.placental_malaria}
        if w is None:
            w = csv.DictWriter(f, fieldnames=list(row)); w.writeheader()
        w.writerow(row)
print(f"wrote {len(cases)} cases to {out} (prevalence {np.mean([c.placental_malaria for c in cases]):.2f})")
