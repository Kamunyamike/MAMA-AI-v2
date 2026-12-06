import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyse, category, predict, redFlags, REF, type Biomarkers, type Clinical } from "@/lib/analysis";
import cases from "../fixtures/reference_cases.json";

describe("reference model parity with Python (ai_models/mama_ai/models/reference.py)", () => {
  it("web copy of reference_model.json equals the AI package's", () => {
    const src = JSON.parse(readFileSync(new URL("../../../ai_models/mama_ai/reference_model.json", import.meta.url), "utf8"));
    expect(REF).toEqual(src);
  });
  for (const [i, c] of (cases as { clinical: Clinical; biomarkers: Biomarkers | null; quality: number; probability: number; clinical_probability: number; image_used: boolean; category: string; flags: string[] }[]).entries()) {
    it(`case ${i}: probability, category and red flags match`, () => {
      const r = predict(c.clinical, c.biomarkers, c.quality);
      expect(r.probability).toBeCloseTo(c.probability, 9);
      expect(r.clinical_probability).toBeCloseTo(c.clinical_probability, 9);
      expect(r.image_used).toBe(c.image_used);
      expect(category(r.probability)).toBe(c.category);
      expect(redFlags(c.clinical).map((f) => f.code).sort()).toEqual(c.flags);
    });
  }
});

describe("analysis without image", () => {
  it("falls back to clinical data and says so", () => {
    const r = analyse(null, { gravidity: 3, malaria_rdt: "negative", itn_use: true, iptp_doses: 3, endemicity: "low", hemoglobin_g_dl: 12.5 });
    expect(r.image_used).toBe(false);
    expect(r.risk.category).toBe("low");
    expect(r.recommendation.notes[0]).toMatch(/clinical data only/);
    expect(r.disclaimer).toMatch(/Not a diagnostic device/);
  });
  it("urgent red flags force same-day referral regardless of model output", () => {
    const r = analyse(null, { gravidity: 3, hemoglobin_g_dl: 6.2, endemicity: "low", itn_use: true, iptp_doses: 3 });
    expect(r.recommendation.level).toBe("urgent_referral");
  });
});
