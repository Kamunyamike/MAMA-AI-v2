// Copy the single source of truth for the reference model (and synthetic metrics) into the web app.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const root = new URL("../../", import.meta.url).pathname;
copyFileSync(root + "ai_models/mama_ai/reference_model.json", "lib/reference_model.json");
const m = root + "ai_models/artifacts/synthetic_run/metrics.json";
let slim = null;
if (existsSync(m)) {
  const j = JSON.parse(readFileSync(m, "utf8"));
  slim = { seg_dice: j.segmentation.test.dice, shift_seg_dice: j.segmentation.shift.dice, splits: {} };
  for (const s of ["test", "shift"]) {
    slim.splits[s] = Object.fromEntries(Object.entries(j.classification[s]).map(([k, v]) => [k, {
      auroc: v.auroc, auroc_ci95: v.auroc_ci95, auprc: v.auprc, brier: v.brier, ece: v.ece,
      sens_at_spec80: v.sens_at_spec80, spec_at_sens90: v.spec_at_sens90 }]));
  }
}
writeFileSync("lib/synthetic_metrics.json", JSON.stringify(slim, null, 1));
console.log("synced reference_model.json and synthetic_metrics.json");
