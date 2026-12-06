# Simulation

Two simulators share one anatomy model (anterior placenta, convex probe, Rayleigh speckle, attenuation, TGC):

* **Virtual Ultrasound Scanner** (browser): `frontend/src/ultrasound.js`. Live B-mode at ~20 fps with probe position, depth, gain and far-field TGC; six example phenotypes; guided sweep that auto-captures the best-quality frame. Workflow: select patient → select image → scan → upload → AI analysis → risk detection → recommendation.
* **Cohort generator** (Python): `ai_models/mama_ai/data/synthetic.py`, CLI `simulation/generate_cases.py`. Paired clinical records, images, masks and latent placental-malaria labels for training and tests.

`example_patients.json` lists the six fictional patients seeded in the web demo with their hidden phenotypes.

Phenotype parameters: `thickness_mm`, `heterogeneity` (0-1), `calcification_density` (foci per cm²), `lesion_burden` (fraction of placenta), `seed`. PM-like cases are thicker, more heterogeneous, more calcified and contain more hypoechoic lakes, with overlap with normal placentas. Effects are directional only; magnitudes are invented.
