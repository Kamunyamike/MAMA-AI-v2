import { describe, expect, it } from "vitest";
import { DemoStore, simulateOutcome } from "@/lib/store";

describe("demo store (research + workflow)", () => {
  it("enforces consent and records an audit chain", async () => {
    const s = new DemoStore();
    await expect(s.createPatient({ full_name: "X", consent_given: false, endemicity: "low", gravidity: 1, parity: 0, hiv_status: "unknown", previous_adverse_outcome: false })).rejects.toThrow(/consent/);
    const p = await s.createPatient({ full_name: "Test Mother", consent_given: true, endemicity: "high", gravidity: 1, parity: 0, hiv_status: "negative", previous_adverse_outcome: false });
    const v = await s.createVisit(p.id, { gestational_age_weeks: 28, malaria_rdt: "positive", hemoglobin_g_dl: 9 });
    const a = await s.runAnalysis(v.id);
    expect(["low", "moderate", "high"]).toContain(a.category);
    const r = await s.createReferral({ patient_id: p.id, analysis_id: a.id, to_facility_id: "f1", urgency: "priority", reason: "test" });
    const done = await s.updateReferral(r.id, "completed", "seen", simulateOutcome(r, a));
    expect(done.outcome?.simulated).toBe(true);
    expect((await s.verifyAudit()).valid).toBe(true);
    s.db.audit[1].detail = { tampered: true };
    expect((await s.verifyAudit()).valid).toBe(false);
  });
  it("prevents double enrolment and computes analytics", async () => {
    const s = new DemoStore();
    await s.enrol("s2", "p1", "v1.0");
    await expect(s.enrol("s2", "p1", "v1.0")).rejects.toThrow(/Already enrolled/);
    const an = await s.analytics();
    expect(an.funnel[0].count).toBeGreaterThan(50);
    expect(an.funnel.every((f, i) => i === 0 || f.count <= an.funnel[i - 1].count)).toBe(true);
    expect((await s.datasets()).map((d) => d.rank)).toEqual([...Array(17)].map((_, i) => i + 1));
  });
});
