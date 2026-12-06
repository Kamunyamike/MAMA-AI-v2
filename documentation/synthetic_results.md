# Synthetic experiment summary

**SYNTHETIC DATA - not clinical performance.**

Segmentation Dice: test 0.981, shifted-site 0.982

| split | model | AUROC (95% CI) | AUPRC | Brier | ECE | Sens@Spec80 | Spec@Sens90 |
|---|---|---|---|---|---|---|---|
| test | reference_logistic | 0.897 (0.844-0.945) | 0.613 | 0.064 | 0.047 | 0.841 | 0.671 |
| test | lightgbm_clinical | 0.837 (0.777-0.909) | 0.510 | 0.070 | 0.018 | 0.705 | 0.388 |
| test | lightgbm_clinical_biomarkers | 0.928 (0.881-0.967) | 0.711 | 0.049 | 0.033 | 0.909 | 0.885 |
| test | gated_fusion | 0.962 (0.931-0.984) | 0.853 | 0.037 | 0.031 | 0.909 | 0.907 |
| shift | reference_logistic | 0.945 (0.908-0.977) | 0.811 | 0.060 | 0.080 | 0.925 | 0.823 |
| shift | lightgbm_clinical | 0.843 (0.785-0.913) | 0.571 | 0.078 | 0.029 | 0.700 | 0.369 |
| shift | lightgbm_clinical_biomarkers | 0.926 (0.872-0.973) | 0.782 | 0.047 | 0.023 | 0.900 | 0.862 |
| shift | gated_fusion | 0.981 (0.957-0.995) | 0.928 | 0.031 | 0.021 | 0.975 | 0.962 |
