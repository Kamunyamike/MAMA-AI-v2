/**
 * Data layer. Two interchangeable implementations of `DataStore`:
 *   DemoStore - in-browser store seeded with FICTIONAL patients (no network, no real data)
 *   ApiStore  - the FastAPI backend (/api/v1), JWT-authenticated
 */
import { analyse, type Clinical } from "./analysis";
import { DATASETS, EXAMPLES, FACILITIES, STUDIES, USERS } from "./seed";
import SYNTH from "./synthetic_metrics.json";
import type {
  Analysis, AnalyticsSummary, AnnotationTask, AuditEntry, CaptureRecord, Dashboard, DatasetEntry, Enrolment, Facility, History,
  ModelEvaluation, ModelVersion, Patient, Referral, ReferralOutcome, ReferralStatus, Role, Scan, Study, User, Visit,
} from "./types";
import { rng } from "./ultrasound";

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
const now = () => new Date().toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString();

export type NewPatient = Omit<Patient, "id" | "study_id" | "facility_id" | "created_at"> & { facility_id?: string };
export type NewVisit = Partial<Omit<Visit, "id" | "patient_id" | "performed_by_id" | "created_at">>;

export interface DataStore {
  kind: "demo" | "api";
  user: User | null;
  setRole?(role: Role): void;
  listPatients(q?: string): Promise<Patient[]>;
  getPatient(id: string): Promise<Patient | undefined>;
  createPatient(b: NewPatient): Promise<Patient>;
  createVisit(pid: string, b: NewVisit): Promise<Visit>;
  history(pid: string): Promise<History>;
  uploadScan(vid: string, c: CaptureRecord): Promise<Scan>;
  runAnalysis(vid: string, scanId?: string): Promise<Analysis>;
  getAnalysis(id: string): Promise<Analysis | undefined>;
  latestAnalysis(pid?: string): Promise<Analysis | undefined>;
  review(id: string, status: "agree" | "disagree", note?: string): Promise<Analysis>;
  listReferrals(): Promise<Referral[]>;
  createReferral(b: { patient_id: string; analysis_id?: string | null; to_facility_id: string; urgency: Referral["urgency"]; reason: string }): Promise<Referral>;
  updateReferral(id: string, status: ReferralStatus, notes?: string, outcome?: ReferralOutcome): Promise<Referral>;
  facilities(): Promise<Facility[]>;
  users(): Promise<User[]>;
  auditLog(): Promise<AuditEntry[]>;
  verifyAudit(): Promise<{ valid: boolean; entries_checked: number }>;
  models(): Promise<ModelVersion[]>;
  dashboard(): Promise<Dashboard>;
  analytics(): Promise<AnalyticsSummary>;
  studies(): Promise<Study[]>;
  enrolments(studyId: string): Promise<Enrolment[]>;
  enrol(studyId: string, patientId: string, consentVersion: string): Promise<Enrolment>;
  datasets(): Promise<DatasetEntry[]>;
  annotationTasks(): Promise<AnnotationTask[]>;
  createAnnotationTask(scanId: string, type: AnnotationTask["task_type"]): Promise<AnnotationTask>;
  evaluations(): Promise<ModelEvaluation[]>;
}

/** Deterministic, clearly-labelled simulated referral outcome (no clinical meaning). */
export function simulateOutcome(ref: Referral, a?: Analysis): ReferralOutcome {
  const r = rng([...ref.id].reduce((s, c) => s + c.charCodeAt(0), 0));
  const flags = a?.result.red_flags.map((f) => f.code) ?? [];
  const tests = ["Haemoglobin (point-of-care)", "Malaria RDT and microscopy", "Obstetric ultrasound by sonographer"];
  const findings: string[] = [], management: string[] = [];
  if (flags.includes("SEVERE_ANAEMIA") || flags.includes("ANAEMIA")) { findings.push("Anaemia confirmed on repeat Hb"); management.push("Iron/folate; review in 2 weeks per guideline"); }
  if (flags.includes("MALARIA_RDT_POSITIVE")) { findings.push("Malaria parasitaemia confirmed"); management.push("Antimalarial treatment per national guideline"); }
  if (flags.includes("HYPERTENSION") || flags.includes("SEVERE_HYPERTENSION")) { findings.push("Raised BP confirmed"); management.push("Pre-eclampsia work-up per protocol"); }
  if (a && a.category !== "low") findings.push(r() > 0.5 ? "Placenta appears thickened on sonographer scan" : "Sonographer scan within normal limits");
  if (!management.length) management.push("Continue routine ANC");
  management.push("IPTp-SP dose given if due; ITN counselling");
  return {
    simulated: true, seen_by: "Clinical officer (simulated)", days_to_arrival: ref.urgency === "urgent" ? 0 : ref.urgency === "priority" ? 1 + Math.floor(r() * 2) : 3 + Math.floor(r() * 5),
    tests, findings: findings.length ? findings : ["No acute findings"], management,
    disposition: flags.includes("SEVERE_ANAEMIA") || flags.includes("SEVERE_HYPERTENSION") ? "Admitted for observation (simulated)" : "Discharged home with follow-up plan (simulated)",
  };
}

/* ======================================================================== */
/*  Demo store                                                              */
/* ======================================================================== */
interface DB {
  patients: Patient[]; visits: Visit[]; scans: Scan[]; analyses: Analysis[]; referrals: Referral[]; audit: AuditEntry[];
  users: User[]; models: ModelVersion[]; studies: Study[]; enrolments: Enrolment[]; tasks: AnnotationTask[];
}

export class DemoStore implements DataStore {
  kind = "demo" as const;
  user: User | null = USERS[0];
  private prevHash = "0".repeat(16);
  db: DB;

  constructor() { this.db = this.seed(); }

  setRole(role: Role) { this.user = USERS.find((u) => u.role === role) ?? USERS[0]; }

  private async hash(s: string): Promise<string> {
    try {
      const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
      return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
    } catch {
      let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
      return (h >>> 0).toString(16).padStart(16, "0");
    }
  }
  private async audit(action: string, rtype: string | null, rid: string | null, detail?: Record<string, unknown>) {
    const e: AuditEntry = { id: this.db.audit.length + 1, timestamp: now(), user_id: this.user?.id, user_role: this.user?.role, action, resource_type: rtype, resource_id: rid, detail: detail ?? null, prev_hash: this.prevHash, hash: "" };
    e.hash = await this.hash(JSON.stringify({ ...e, hash: undefined }));
    this.prevHash = e.hash; this.db.audit.unshift(e);
  }

  clinical(p: Patient, v: Visit): Clinical {
    const age = p._age ?? (p.date_of_birth ? (Date.now() - new Date(p.date_of_birth).getTime()) / (365.25 * 864e5) : null);
    return { maternal_age: age, gravidity: p.gravidity, endemicity: p.endemicity, hiv_status: p.hiv_status, previous_adverse_outcome: p.previous_adverse_outcome,
      gestational_age_weeks: v.gestational_age_weeks, hemoglobin_g_dl: v.hemoglobin_g_dl, malaria_rdt: v.malaria_rdt, fever_last_7d: v.fever_last_7d,
      iptp_doses: v.iptp_doses, itn_use: v.itn_use, muac_cm: v.muac_cm, systolic_bp: v.systolic_bp, diastolic_bp: v.diastolic_bp, fundal_height_cm: v.fundal_height_cm };
  }
  private record(r: ReturnType<typeof analyse>, v: Visit, p: Patient, scan: Scan | null, at?: string): Analysis {
    const { _st, _mask, ...result } = r;
    return { id: uid(), visit_id: v.id, patient_id: p.id, scan_id: scan?.id ?? null, created_by_id: this.user?.id, model_name: r.model.name, model_version: r.model.version,
      model_mode: r.model.mode, probability: r.risk.placental_malaria_probability, category: r.risk.category, recommendation_level: r.recommendation.level,
      image_used: r.image_used, result, review_status: "pending", review_note: null, created_at: at ?? now(), _st, _mask };
  }

  private seed(): DB {
    const db: DB = { patients: [], visits: [], scans: [], analyses: [], referrals: [], audit: [], users: USERS.map((u) => ({ ...u, last_login: daysAgo(Math.random() * 3) })),
      models: [
        { id: "m1", name: "mama-ai-reference", version: "0.1.0-reference", mode: "reference", status: "active", created_at: daysAgo(30), card: { note: "Transparent reference model, illustrative coefficients" } },
        { id: "m2", name: "mama-ai-gated-fusion", version: "0.1.0-synthetic-2026", mode: "trained", status: "shadow", created_at: daysAgo(9), card: { data: "SYNTHETIC ONLY" }, metrics: SYNTH },
      ],
      studies: STUDIES.map((s) => ({ ...s })), enrolments: [], tasks: [] };
    const mkVisit = (p: Patient, d: number, v: Partial<Visit>): Visit => ({ id: uid(), patient_id: p.id, performed_by_id: "u-chw", visit_date: daysAgo(d), setting: "home",
      malaria_rdt: "not_done", fever_last_7d: false, iptp_doses: 0, itn_use: false, created_at: daysAgo(d), ...v });
    EXAMPLES.forEach((ex, k) => {
      const p: Patient = { id: "p" + (k + 1), study_id: "MAMA-26-" + (0xa10 + k * 37).toString(16).toUpperCase().padStart(6, "0"), full_name: ex.full_name,
        phone: "07xx xxx " + (100 + k * 11), date_of_birth: new Date(Date.now() - ex.age * 365.25 * 864e5).toISOString().slice(0, 10), village: ex.village, county: ex.county,
        endemicity: ex.endemicity, gravidity: ex.gravidity, parity: ex.parity, hiv_status: ex.hiv_status, previous_adverse_outcome: false, consent_given: true,
        facility_id: "f3", created_at: daysAgo(60 - k * 7), _ph: ex.ph, _story: ex.story, _age: ex.age, _example: true };
      db.patients.push(p);
      const v0 = mkVisit(p, 42, { ...ex.visit, gestational_age_weeks: Math.max(14, ex.visit.gestational_age_weeks - 6), fundal_height_cm: Math.max(12, ex.visit.fundal_height_cm - 6),
        hemoglobin_g_dl: Math.round((ex.visit.hemoglobin_g_dl + 0.6) * 10) / 10, malaria_rdt: "negative", fever_last_7d: false, iptp_doses: Math.max(0, ex.visit.iptp_doses - 1) });
      db.visits.push(v0);
      db.analyses.push(this.record(analyse(null, this.clinical(p, v0)), v0, p, null, daysAgo(42)));
      db.visits.push(mkVisit(p, 0.02, { ...ex.visit })); // today's visit, awaiting scan
    });
    // Fictional background caseload for analytics (clinical-only assessments, seeded RNG)
    const r = rng(20261204), counties = ["Kisumu", "Kisumu", "Migori", "Homa Bay", "Siaya"];
    for (let k = 0; k < 54; k++) {
      const age = Math.round(16 + r() * 22), grav = 1 + Math.floor(r() * (age > 22 ? 5 : 2)), county = counties[Math.floor(r() * counties.length)];
      const p: Patient = { id: "b" + k, study_id: "MAMA-26-B" + String(k).padStart(4, "0"), full_name: `Example mother ${String(k + 1).padStart(3, "0")}`, county, village: "-",
        endemicity: r() < 0.5 ? "high" : r() < 0.7 ? "moderate" : "low", gravidity: grav, parity: grav - 1, hiv_status: r() < 0.07 ? "positive" : "negative",
        previous_adverse_outcome: false, consent_given: true, facility_id: "f3", created_at: daysAgo(150 - k * 2), _age: age };
      db.patients.push(p);
      const nv = 1 + Math.floor(r() * 3);
      for (let j = 0; j < nv; j++) {
        const d = 140 - k * 2 - j * 28 + Math.floor(r() * 10);
        if (d < 1) continue;
        const ga = 16 + j * 4 + Math.floor(r() * 10);
        const v = mkVisit(p, d, { gestational_age_weeks: ga, hemoglobin_g_dl: Math.round((9 + r() * 4.5) * 10) / 10, malaria_rdt: r() < 0.14 ? "positive" : r() < 0.85 ? "negative" : "not_done",
          fever_last_7d: r() < 0.1, iptp_doses: Math.min(3, j + Math.floor(r() * 2)), itn_use: r() < 0.65, muac_cm: Math.round((21 + r() * 7) * 10) / 10,
          systolic_bp: Math.round(100 + r() * 40), diastolic_bp: Math.round(62 + r() * 28), fundal_height_cm: ga - 2 + Math.round(r() * 4) });
        db.visits.push(v);
        const a = this.record(analyse(null, this.clinical(p, v)), v, p, null, v.visit_date);
        if (r() < 0.6) { // a scan was taken: quality only (images not stored for background cases)
          const s: Scan = { id: uid(), visit_id: v.id, patient_id: p.id, sha256: Math.floor(r() * 1e16).toString(16), content_type: "image/png", size_bytes: 120000 + Math.floor(r() * 80000),
            source: "device", device_model: "handheld convex (seed)", depth_cm: 16, quality_score: Math.min(0.98, Math.max(0.2, 0.55 + (r() - 0.35) * 0.7)), status: "analysed", created_at: v.visit_date };
          db.scans.push(s);
        }
        db.analyses.push(a);
        if (a.category === "high" && r() < 0.8) {
          const st: ReferralStatus = d > 20 ? "completed" : d > 7 ? "arrived" : "acknowledged";
          db.referrals.push({ id: uid(), patient_id: p.id, analysis_id: a.id, created_by_id: "u-chw", from_facility_id: "f3", to_facility_id: r() < 0.6 ? "f1" : "f2",
            urgency: a.recommendation_level === "urgent_referral" ? "urgent" : "priority", status: st, reason: `Clinical risk ${Math.round(a.probability * 100)}%`,
            outcome_notes: st === "completed" ? "Seen; plan documented (seed)" : null, created_at: v.visit_date, updated_at: daysAgo(Math.max(0, d - 1 - r() * 3)) });
        }
      }
    }
    const a5 = db.analyses.find((a) => a.patient_id === "p5");
    db.referrals.push({ id: uid(), patient_id: "p5", analysis_id: a5?.id ?? null, created_by_id: "u-chw", from_facility_id: "f3", to_facility_id: "f1", urgency: "priority", status: "completed",
      reason: "Anaemia at previous visit", outcome_notes: "Iron/folate started; review in 2 weeks", created_at: daysAgo(41), updated_at: daysAgo(38) });
    // research seed: enrol the six examples in the pilot, create annotation tasks
    db.patients.filter((p) => p._example).forEach((p, i) => db.enrolments.push({ id: uid(), study_id: "s1", patient_id: p.id, consent_version: "v1.0-2026-11", status: "enrolled", enrolled_at: daysAgo(30 - i) }));
    db.scans.slice(0, 18).forEach((s, i) => db.tasks.push({ id: uid(), scan_id: s.id, patient_study_id: db.patients.find((p) => p.id === s.patient_id)?.study_id, task_type: "placenta_mask",
      assignee: i % 3 === 0 ? "Annotator A" : i % 3 === 1 ? "Annotator B" : null, status: i < 6 ? "adjudicated" : i < 11 ? "submitted" : i < 14 ? "in_progress" : "open",
      agreement: i < 6 ? Math.round((0.78 + r() * 0.17) * 100) / 100 : null, created_at: s.created_at }));
    return db;
  }

  private latestFor(pid: string) {
    return this.db.analyses.filter((a) => a.patient_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  }
  async listPatients(q?: string) {
    return this.db.patients
      .filter((p) => !q || (p.full_name + p.study_id).toLowerCase().includes(q.toLowerCase()))
      .map((p) => { const a = this.latestFor(p.id); return { ...p, latest_risk: a?.category ?? null, latest_probability: a?.probability ?? null, latest_at: a?.created_at ?? null }; });
  }
  async getPatient(id: string) { return this.db.patients.find((p) => p.id === id); }
  async createPatient(b: NewPatient) {
    if (!b.consent_given) throw new Error("Informed consent is required before registration");
    const p: Patient = { ...b, id: uid(), study_id: "MAMA-26-" + Math.random().toString(16).slice(2, 8).toUpperCase(), facility_id: this.user?.facility_id ?? "f3", created_at: now() };
    this.db.patients.unshift(p);
    await this.audit("patient.create", "patient", p.id, { study_id: p.study_id });
    return p;
  }
  async createVisit(pid: string, b: NewVisit) {
    const v: Visit = { id: uid(), patient_id: pid, performed_by_id: this.user?.id ?? "u-chw", visit_date: now(), setting: "home", malaria_rdt: "not_done",
      fever_last_7d: false, iptp_doses: 0, itn_use: false, created_at: now(), ...b } as Visit;
    this.db.visits.push(v);
    await this.audit("visit.create", "visit", v.id, { patient_id: pid });
    return v;
  }
  async history(pid: string): Promise<History> {
    const p = (await this.getPatient(pid))!;
    const visits = this.db.visits.filter((v) => v.patient_id === pid).sort((a, b) => a.visit_date.localeCompare(b.visit_date))
      .map((v) => ({ visit: v, scans: this.db.scans.filter((s) => s.visit_id === v.id), analyses: this.db.analyses.filter((a) => a.visit_id === v.id) }));
    return { patient: p, visits, referrals: (await this.listReferrals()).filter((r) => r.patient_id === pid) };
  }
  async uploadScan(vid: string, c: CaptureRecord) {
    const v = this.db.visits.find((x) => x.id === vid)!;
    const s: Scan = { id: uid(), visit_id: vid, patient_id: v.patient_id, sha256: await this.hash(c.png.slice(0, 5000) + c.png.length), content_type: "image/png",
      size_bytes: Math.round(c.png.length * 0.75), width: c.N, height: c.N, source: c.label === "file" ? "upload" : "simulator", device_model: c.device_model,
      depth_cm: c.depth_cm, quality_score: null, status: "uploaded", created_at: now(), _capture: c };
    this.db.scans.push(s);
    await this.audit("scan.upload", "scan", s.id, { sha256: s.sha256, bytes: s.size_bytes, source: s.source });
    return s;
  }
  async runAnalysis(vid: string, scanId?: string) {
    const v = this.db.visits.find((x) => x.id === vid)!, p = this.db.patients.find((x) => x.id === v.patient_id)!;
    const s = scanId ? this.db.scans.find((x) => x.id === scanId) : this.db.scans.filter((x) => x.visit_id === vid).slice(-1)[0];
    const r = analyse(s?._capture ?? null, this.clinical(p, v));
    if (s) { s.status = "analysed"; s.quality_score = r.image_quality; }
    const a = this.record(r, v, p, s ?? null);
    this.db.analyses.push(a);
    await this.audit("analysis.run", "analysis", a.id, { model_version: a.model_version, category: a.category, p: +a.probability.toFixed(4) });
    return a;
  }
  async getAnalysis(id: string) { return this.db.analyses.find((a) => a.id === id); }
  async latestAnalysis(pid?: string) {
    const list = this.db.analyses.filter((a) => !pid || a.patient_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list.find((a) => a.image_used) && !pid ? list.find((a) => a.image_used) : list[0];
  }
  async review(id: string, status: "agree" | "disagree", note?: string) {
    const a = (await this.getAnalysis(id))!; a.review_status = status; a.review_note = note ?? null;
    await this.audit("analysis.review", "analysis", id, { status });
    return a;
  }
  private decorate(r: Referral): Referral {
    const p = this.db.patients.find((x) => x.id === r.patient_id), f = FACILITIES.find((x) => x.id === r.to_facility_id);
    return { ...r, patient_name: p?.full_name, patient_study_id: p?.study_id, to_facility_name: f?.name };
  }
  async listReferrals() { return this.db.referrals.map((r) => this.decorate(r)).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
  async createReferral(b: { patient_id: string; analysis_id?: string | null; to_facility_id: string; urgency: Referral["urgency"]; reason: string }) {
    const p = (await this.getPatient(b.patient_id))!;
    const r: Referral = { id: uid(), ...b, analysis_id: b.analysis_id ?? null, created_by_id: this.user?.id ?? "", from_facility_id: p.facility_id, status: "pending", outcome_notes: null, created_at: now(), updated_at: now() };
    this.db.referrals.unshift(r);
    await this.audit("referral.create", "referral", r.id, { urgency: r.urgency });
    return this.decorate(r);
  }
  async updateReferral(id: string, status: ReferralStatus, notes?: string, outcome?: ReferralOutcome) {
    const r = this.db.referrals.find((x) => x.id === id)!, old = r.status;
    r.status = status; r.updated_at = now();
    if (notes) r.outcome_notes = notes;
    if (outcome) r.outcome = outcome;
    await this.audit("referral.update", "referral", id, { from: old, to: status, simulated_outcome: !!outcome });
    return this.decorate(r);
  }
  async facilities() { return FACILITIES; }
  async users() { return this.db.users; }
  async auditLog() { return this.db.audit; }
  async verifyAudit() {
    let prev = "0".repeat(16), n = 0;
    for (const e of this.db.audit.slice().reverse()) {
      if (e.prev_hash !== prev || (await this.hash(JSON.stringify({ ...e, hash: undefined }))) !== e.hash) return { valid: false, entries_checked: n };
      prev = e.hash; n++;
    }
    return { valid: true, entries_checked: n };
  }
  async models() { return this.db.models; }
  async dashboard(): Promise<Dashboard> {
    const dist: Record<string, number> = {}, refs: Record<string, number> = {};
    this.db.patients.map((p) => this.latestFor(p.id)).filter(Boolean).forEach((a) => (dist[a!.category] = (dist[a!.category] ?? 0) + 1));
    this.db.referrals.forEach((r) => (refs[r.status] = (refs[r.status] ?? 0) + 1));
    return { patients: this.db.patients.length, visits: this.db.visits.length, scans: this.db.scans.length, analyses: this.db.analyses.length,
      risk_distribution: dist, referrals_by_status: refs, pending_reviews: this.db.analyses.filter((a) => a.review_status === "pending").length,
      model: { mode: "reference", version: "0.1.0-reference" } };
  }
  async analytics(): Promise<AnalyticsSummary> { return computeAnalytics(this.db.patients, this.db.visits, this.db.scans, this.db.analyses, this.db.referrals); }
  async studies() { return this.db.studies.map((s) => ({ ...s, enrolled: this.db.enrolments.filter((e) => e.study_id === s.id && e.status !== "withdrawn").length })); }
  async enrolments(studyId: string) { return this.db.enrolments.filter((e) => e.study_id === studyId); }
  async enrol(studyId: string, patientId: string, consentVersion: string) {
    if (this.db.enrolments.some((e) => e.study_id === studyId && e.patient_id === patientId)) throw new Error("Already enrolled in this study");
    const e: Enrolment = { id: uid(), study_id: studyId, patient_id: patientId, consent_version: consentVersion, status: "enrolled", enrolled_at: now() };
    this.db.enrolments.push(e);
    await this.audit("research.enrol", "enrolment", e.id, { study_id: studyId });
    return e;
  }
  async datasets() { return DATASETS; }
  async annotationTasks() { return this.db.tasks; }
  async createAnnotationTask(scanId: string, type: AnnotationTask["task_type"]) {
    const s = this.db.scans.find((x) => x.id === scanId);
    const t: AnnotationTask = { id: uid(), scan_id: scanId, patient_study_id: this.db.patients.find((p) => p.id === s?.patient_id)?.study_id, task_type: type, assignee: null, status: "open", agreement: null, created_at: now() };
    this.db.tasks.unshift(t);
    await this.audit("research.annotation_task", "annotation", t.id, { type });
    return t;
  }
  async evaluations() { return syntheticEvaluations(); }
}

export function syntheticEvaluations(): ModelEvaluation[] {
  const m = SYNTH as unknown as { splits: Record<string, Record<string, Record<string, number>>>; seg_dice: number } | null;
  if (!m) return [];
  const out: ModelEvaluation[] = [];
  for (const [split, models] of Object.entries(m.splits))
    for (const [name, met] of Object.entries(models))
      out.push({ id: `${split}-${name}`, model_name: name, model_version: "0.1.0-synthetic-2026", dataset: "MAMA-AI synthetic generator", split, metrics: met, synthetic: true, created_at: "2026-11-25T11:00:00Z" });
  return out;
}

export function computeAnalytics(patients: Patient[], visits: Visit[], scans: Scan[], analyses: Analysis[], referrals: Referral[]): AnalyticsSummary {
  const weekKey = (iso: string) => { const d = new Date(iso); const s = new Date(d); s.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return s.toISOString().slice(0, 10); };
  const weeks = new Map<string, { week: string; visits: number; scans: number; high: number; referrals: number }>();
  const W = (k: string) => { if (!weeks.has(k)) weeks.set(k, { week: k, visits: 0, scans: 0, high: 0, referrals: 0 }); return weeks.get(k)!; };
  visits.forEach((v) => W(weekKey(v.visit_date)).visits++);
  scans.forEach((s) => W(weekKey(s.created_at)).scans++);
  analyses.filter((a) => a.category === "high").forEach((a) => W(weekKey(a.created_at)).high++);
  referrals.forEach((r) => W(weekKey(r.created_at)).referrals++);
  const weekly = [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).slice(-20);
  const latest = new Map<string, Analysis>();
  analyses.forEach((a) => { const c = latest.get(a.patient_id); if (!c || c.created_at < a.created_at) latest.set(a.patient_id, a); });
  const byC = new Map<string, { n: number; hi: number }>();
  patients.forEach((p) => { const k = p.county ?? "Unknown"; const e = byC.get(k) ?? { n: 0, hi: 0 }; e.n++; if (latest.get(p.id)?.category === "high") e.hi++; byC.set(k, e); });
  const dist: Record<string, number> = {};
  latest.forEach((a) => (dist[a.category] = (dist[a.category] ?? 0) + 1));
  const done = referrals.filter((r) => r.status !== "pending").map((r) => (new Date(r.updated_at).getTime() - new Date(r.created_at).getTime()) / 36e5).sort((a, b) => a - b);
  const qs = scans.map((s) => s.quality_score).filter((q): q is number => q != null);
  return {
    weekly,
    by_county: [...byC.entries()].map(([county, e]) => ({ county, patients: e.n, high_share: e.n ? e.hi / e.n : 0 })).sort((a, b) => b.patients - a.patients),
    quality: qs,
    funnel: [
      { stage: "Mothers registered", count: patients.length },
      { stage: "Assessed", count: latest.size },
      { stage: "High risk", count: dist.high ?? 0 },
      { stage: "Referred", count: new Set(referrals.map((r) => r.patient_id)).size },
      { stage: "Reached facility", count: new Set(referrals.filter((r) => ["arrived", "completed"].includes(r.status)).map((r) => r.patient_id)).size },
      { stage: "Referral completed", count: new Set(referrals.filter((r) => r.status === "completed").map((r) => r.patient_id)).size },
    ],
    chw: [
      { name: "Achieng Otieno (CHP)", visits: visits.filter((v) => v.performed_by_id === "u-chw").length, scans: scans.length, median_quality: qs.length ? qs.slice().sort()[Math.floor(qs.length / 2)] : 0 },
    ],
    risk_distribution: dist,
    turnaround_hours_median: done.length ? done[Math.floor(done.length / 2)] : null,
    image_use_rate: analyses.length ? analyses.filter((a) => a.image_used).length / analyses.length : 0,
  };
}

/* ======================================================================== */
/*  API store                                                               */
/* ======================================================================== */
export class ApiStore implements DataStore {
  kind = "api" as const;
  user: User | null = null;
  private token: string | null = null;
  constructor(public base: string) { this.base = base.replace(/\/$/, ""); }

  private async req<T>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { ...(opts.headers as Record<string, string>) };
    if (this.token) headers.Authorization = "Bearer " + this.token;
    let body = opts.body;
    if (opts.json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.json); }
    const r = await fetch(this.base + path, { ...opts, headers, body });
    if (!r.ok) {
      let d: unknown = r.statusText;
      try { d = (await r.json()).detail ?? d; } catch { /* keep status text */ }
      throw new Error(typeof d === "string" ? d : JSON.stringify(d));
    }
    return (r.headers.get("content-type")?.includes("json") ? r.json() : r.text()) as Promise<T>;
  }
  async login(email: string, password: string) {
    const t = await this.req<{ access_token: string }>("/api/v1/auth/login", { method: "POST", body: new URLSearchParams({ username: email, password }), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    this.token = t.access_token;
    this.user = await this.req<User>("/api/v1/auth/me");
    return this.user;
  }
  listPatients(q?: string) { return this.req<Patient[]>("/api/v1/patients" + (q ? "?q=" + encodeURIComponent(q) : "")); }
  getPatient(id: string) { return this.req<Patient>(`/api/v1/patients/${id}`); }
  createPatient(b: NewPatient) { const { _ph, _story, _age, _example, ...body } = b as Patient; void _ph; void _story; void _age; void _example; return this.req<Patient>("/api/v1/patients", { method: "POST", json: body }); }
  createVisit(pid: string, b: NewVisit) { return this.req<Visit>(`/api/v1/patients/${pid}/visits`, { method: "POST", json: b }); }
  history(pid: string) { return this.req<History>(`/api/v1/patients/${pid}/history`); }
  async uploadScan(vid: string, c: CaptureRecord) {
    const blob = await (await fetch(c.png)).blob(), fd = new FormData();
    fd.append("file", blob, "scan.png"); fd.append("source", c.label === "file" ? "upload" : "simulator");
    fd.append("device_model", c.device_model); fd.append("depth_cm", String(c.depth_cm));
    const s = await this.req<Scan>(`/api/v1/visits/${vid}/scans`, { method: "POST", body: fd });
    return { ...s, _capture: c };
  }
  runAnalysis(vid: string, scanId?: string) { return this.req<Analysis>(`/api/v1/visits/${vid}/analyses`, { method: "POST", json: { scan_id: scanId ?? null, include_images: true } }); }
  getAnalysis(id: string) { return this.req<Analysis>(`/api/v1/analyses/${id}`); }
  async latestAnalysis(pid?: string) {
    if (!pid) return undefined;
    const h = await this.history(pid);
    const ids = h.visits.flatMap((v) => v.analyses).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return ids[0] ? this.getAnalysis(ids[0].id) : undefined;
  }
  review(id: string, status: "agree" | "disagree", note?: string) { return this.req<Analysis>(`/api/v1/analyses/${id}/review`, { method: "POST", json: { review_status: status, review_note: note } }); }
  listReferrals() { return this.req<Referral[]>("/api/v1/referrals"); }
  createReferral(b: { patient_id: string; analysis_id?: string | null; to_facility_id: string; urgency: Referral["urgency"]; reason: string }) { return this.req<Referral>("/api/v1/referrals", { method: "POST", json: b }); }
  updateReferral(id: string, status: ReferralStatus, notes?: string, outcome?: ReferralOutcome) {
    const n = outcome ? `${notes ?? ""} [SIMULATED OUTCOME] ${outcome.disposition}; ${outcome.findings.join("; ")}` : notes;
    return this.req<Referral>(`/api/v1/referrals/${id}`, { method: "PATCH", json: { status, outcome_notes: n } });
  }
  facilities() { return this.req<Facility[]>("/api/v1/facilities"); }
  users() { return this.req<User[]>("/api/v1/users"); }
  auditLog() { return this.req<AuditEntry[]>("/api/v1/audit?limit=200"); }
  verifyAudit() { return this.req<{ valid: boolean; entries_checked: number }>("/api/v1/audit/verify"); }
  models() { return this.req<ModelVersion[]>("/api/v1/admin/models"); }
  dashboard() { return this.req<Dashboard>("/api/v1/dashboard/summary"); }
  analytics() { return this.req<AnalyticsSummary>("/api/v1/analytics/summary"); }
  studies() { return this.req<Study[]>("/api/v1/research/studies"); }
  enrolments(studyId: string) { return this.req<Enrolment[]>(`/api/v1/research/studies/${studyId}/enrolments`); }
  enrol(studyId: string, patientId: string, consentVersion: string) { return this.req<Enrolment>(`/api/v1/research/studies/${studyId}/enrolments`, { method: "POST", json: { patient_id: patientId, consent_version: consentVersion } }); }
  datasets() { return this.req<DatasetEntry[]>("/api/v1/research/datasets"); }
  annotationTasks() { return this.req<AnnotationTask[]>("/api/v1/research/annotations"); }
  createAnnotationTask(scanId: string, type: AnnotationTask["task_type"]) { return this.req<AnnotationTask>("/api/v1/research/annotations", { method: "POST", json: { scan_id: scanId, task_type: type } }); }
  evaluations() { return this.req<ModelEvaluation[]>("/api/v1/research/evaluations"); }
}
