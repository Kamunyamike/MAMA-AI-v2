/* ============================================================================
 * Data layer. Two adapters share one interface:
 *   LocalAdapter - in-browser demo store with seeded EXAMPLE patients (no real data)
 *   HttpAdapter  - the FastAPI backend (/api/v1), used when served by the stack
 * ========================================================================== */
const Store = (() => {
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
  const now = () => new Date().toISOString();
  const daysAgo = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const studyId = () => "MAMA-26-" + Math.random().toString(16).slice(2, 8).toUpperCase();

  const FACILITIES = [
    { id: "f1", name: "Kisumu County Referral Hospital", county: "Kisumu", level: 5, has_ultrasound: true },
    { id: "f2", name: "Ahero Sub-County Hospital", county: "Kisumu", level: 4, has_ultrasound: true },
    { id: "f3", name: "Rabuor Health Centre (demo)", county: "Kisumu", level: 3, has_ultrasound: false },
    { id: "f4", name: "Migori County Referral Hospital", county: "Migori", level: 5, has_ultrasound: true },
  ];
  const USERS = [
    { id: "u-chw", email: "chw@mama-ai.demo", full_name: "Achieng Otieno (CHP)", role: "chw", facility_id: "f3", is_active: true },
    { id: "u-clin", email: "clinician@mama-ai.demo", full_name: "Dr. Wanjiru Kamau", role: "clinician", facility_id: "f1", is_active: true },
    { id: "u-adm", email: "admin@mama-ai.demo", full_name: "System Administrator", role: "admin", facility_id: "f1", is_active: true },
    { id: "u-res", email: "researcher@mama-ai.demo", full_name: "Research Analyst", role: "researcher", facility_id: null, is_active: true },
  ];

  /* Example patients: fictional, each with a hidden placental phenotype the scanner renders. */
  const EXAMPLES = [
    { full_name: "Akinyi O. (example)", age: 17, gravidity: 1, parity: 0, county: "Kisumu", village: "Nyalenda", endemicity: "high", hiv_status: "negative",
      visit: { gestational_age_weeks: 29, hemoglobin_g_dl: 8.6, malaria_rdt: "positive", fever_last_7d: false, iptp_doses: 0, itn_use: false, muac_cm: 22.1, systolic_bp: 112, diastolic_bp: 70, fundal_height_cm: 24 },
      ph: { thickness_mm: 42, heterogeneity: 0.7, calcification_density: 1.2, lesion_burden: 0.12, seed: 201 }, story: "First pregnancy, no IPTp yet, positive RDT" },
    { full_name: "Mary W. (example)", age: 28, gravidity: 3, parity: 2, county: "Kisumu", village: "Ahero", endemicity: "moderate", hiv_status: "negative",
      visit: { gestational_age_weeks: 26, hemoglobin_g_dl: 12.1, malaria_rdt: "negative", fever_last_7d: false, iptp_doses: 2, itn_use: true, muac_cm: 25.8, systolic_bp: 116, diastolic_bp: 74, fundal_height_cm: 26 },
      ph: { thickness_mm: 26, heterogeneity: 0.25, calcification_density: 0.2, lesion_burden: 0.015, seed: 202 }, story: "Multigravida, protected (IPTp x2, ITN)" },
    { full_name: "Faith A. (example)", age: 22, gravidity: 2, parity: 1, county: "Migori", village: "Awendo", endemicity: "high", hiv_status: "positive",
      visit: { gestational_age_weeks: 31, hemoglobin_g_dl: 9.8, malaria_rdt: "negative", fever_last_7d: true, iptp_doses: 1, itn_use: true, muac_cm: 23.5, systolic_bp: 120, diastolic_bp: 78, fundal_height_cm: 28 },
      ph: { thickness_mm: 38, heterogeneity: 0.55, calcification_density: 0.8, lesion_burden: 0.08, seed: 203 }, story: "HIV-positive, recent fever, RDT negative" },
    { full_name: "Grace N. (example)", age: 34, gravidity: 4, parity: 3, county: "Kisumu", village: "Kombewa", endemicity: "moderate", hiv_status: "negative",
      visit: { gestational_age_weeks: 35, hemoglobin_g_dl: 11.4, malaria_rdt: "not_done", fever_last_7d: false, iptp_doses: 3, itn_use: true, muac_cm: 27.0, systolic_bp: 148, diastolic_bp: 94, fundal_height_cm: 34 },
      ph: { thickness_mm: 34, heterogeneity: 0.34, calcification_density: 0.6, lesion_burden: 0.02, seed: 204 }, story: "Raised blood pressure, otherwise low malaria risk" },
    { full_name: "Beatrice K. (example)", age: 19, gravidity: 1, parity: 0, county: "Migori", village: "Uriri", endemicity: "high", hiv_status: "unknown",
      visit: { gestational_age_weeks: 22, hemoglobin_g_dl: 6.7, malaria_rdt: "positive", fever_last_7d: true, iptp_doses: 0, itn_use: false, muac_cm: 21.4, systolic_bp: 104, diastolic_bp: 66, fundal_height_cm: 19 },
      ph: { thickness_mm: 33, heterogeneity: 0.75, calcification_density: 1.0, lesion_burden: 0.15, seed: 205 }, story: "Severe anaemia, febrile, positive RDT" },
    { full_name: "Joy M. (example)", age: 25, gravidity: 2, parity: 1, county: "Kisumu", village: "Rabuor", endemicity: "low", hiv_status: "negative",
      visit: { gestational_age_weeks: 20, hemoglobin_g_dl: 12.6, malaria_rdt: "negative", fever_last_7d: false, iptp_doses: 1, itn_use: true, muac_cm: 26.2, systolic_bp: 110, diastolic_bp: 70, fundal_height_cm: 20 },
      ph: { thickness_mm: 20, heterogeneity: 0.22, calcification_density: 0.1, lesion_burden: 0.01, seed: 206 }, story: "Routine visit, low risk" },
  ];

  /* ------------------------------ Local adapter ------------------------------ */
  class LocalAdapter {
    constructor() { this.kind = "demo"; this.user = USERS[0]; this.prevHash = "0".repeat(16); this.db = this.seed(); }
    async hash(s) {
      try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16); }
      catch { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(16).padStart(16, "0"); }
    }
    async audit(action, rtype, rid, detail) {
      const e = { id: this.db.audit.length + 1, timestamp: now(), user_id: this.user.id, user_role: this.user.role, action, resource_type: rtype, resource_id: rid, detail: detail || null, prev_hash: this.prevHash };
      e.hash = await this.hash(JSON.stringify(e)); this.prevHash = e.hash; this.db.audit.unshift(e);
    }
    seed() {
      const db = { facilities: FACILITIES, users: USERS.map((u) => ({ ...u, last_login: daysAgo(Math.random() * 3) })), patients: [], visits: [], scans: [], analyses: [], referrals: [], audit: [],
        models: [
          { id: "m1", name: "mama-ai-reference", version: AI.REF.version, mode: "reference", status: "active", created_at: daysAgo(30), card: { note: "Transparent reference model, illustrative coefficients" } },
          { id: "m2", name: "mama-ai-gated-fusion", version: "0.1.0-synthetic-2026", mode: "trained", status: "shadow", created_at: daysAgo(2), card: { data: "SYNTHETIC ONLY" }, metrics: window.__SYNTH_METRICS__ || null },
        ] };
      EXAMPLES.forEach((ex, k) => {
        const p = { id: "p" + (k + 1), study_id: "MAMA-26-" + (0xA10 + k * 37).toString(16).toUpperCase().padStart(6, "0"), full_name: ex.full_name, phone: "07xx xxx " + (100 + k * 11),
          date_of_birth: new Date(Date.now() - ex.age * 365.25 * 864e5).toISOString().slice(0, 10), village: ex.village, county: ex.county, endemicity: ex.endemicity,
          gravidity: ex.gravidity, parity: ex.parity, hiv_status: ex.hiv_status, previous_adverse_outcome: false, consent_given: true, facility_id: "f3",
          created_at: daysAgo(60 - k * 7), _ph: ex.ph, _story: ex.story, _age: ex.age };
        db.patients.push(p);
        // an earlier visit with a clinical-only assessment, to give history something to show
        const gaPrev = Math.max(14, ex.visit.gestational_age_weeks - 6);
        const v0 = { id: uid(), patient_id: p.id, performed_by_id: "u-chw", visit_date: daysAgo(42), setting: "home", ...ex.visit, gestational_age_weeks: gaPrev,
          fundal_height_cm: Math.max(12, ex.visit.fundal_height_cm - 6), hemoglobin_g_dl: Math.round((ex.visit.hemoglobin_g_dl + 0.6) * 10) / 10,
          malaria_rdt: "negative", fever_last_7d: false, iptp_doses: Math.max(0, ex.visit.iptp_doses - 1), created_at: daysAgo(42) };
        db.visits.push(v0);
        const clin0 = this.clinical(p, v0), r0 = AI.analyse(null, clin0);
        db.analyses.push(this.analysisRecord(r0, v0, p, null, daysAgo(42)));
        // today's home visit: measurements recorded, scan not yet done
        db.visits.push({ id: uid(), patient_id: p.id, performed_by_id: "u-chw", visit_date: daysAgo(0.02), setting: "home", ...ex.visit, created_at: daysAgo(0.02) });
      });
      // seed referrals so the referral board is not empty
      const a5 = db.analyses.find((a) => a.patient_id === "p5"), a3 = db.analyses.find((a) => a.patient_id === "p3");
      db.referrals.push({ id: uid(), patient_id: "p5", analysis_id: a5.id, created_by_id: "u-chw", from_facility_id: "f3", to_facility_id: "f1", urgency: "priority", status: "completed", reason: "Anaemia at previous visit", outcome_notes: "Iron/folate started; review in 2 weeks", created_at: daysAgo(41), updated_at: daysAgo(38) });
      db.referrals.push({ id: uid(), patient_id: "p3", analysis_id: a3.id, created_by_id: "u-chw", from_facility_id: "f3", to_facility_id: "f2", urgency: "routine", status: "acknowledged", reason: "HIV-positive, enhanced follow-up", outcome_notes: null, created_at: daysAgo(10), updated_at: daysAgo(9) });
      return db;
    }
    clinical(p, v) {
      const age = p._age ?? (p.date_of_birth ? (Date.now() - new Date(p.date_of_birth)) / (365.25 * 864e5) : null);
      return { maternal_age: age, gravidity: p.gravidity, endemicity: p.endemicity, hiv_status: p.hiv_status, previous_adverse_outcome: p.previous_adverse_outcome,
        gestational_age_weeks: v.gestational_age_weeks, hemoglobin_g_dl: v.hemoglobin_g_dl, malaria_rdt: v.malaria_rdt, fever_last_7d: v.fever_last_7d, iptp_doses: v.iptp_doses,
        itn_use: v.itn_use, muac_cm: v.muac_cm, systolic_bp: v.systolic_bp, diastolic_bp: v.diastolic_bp, fundal_height_cm: v.fundal_height_cm };
    }
    analysisRecord(r, v, p, scan, at) {
      const { _st, _mask, ...result } = r;
      return { id: uid(), visit_id: v.id, patient_id: p.id, scan_id: scan ? scan.id : null, created_by_id: this.user.id, model_name: r.model.name, model_version: r.model.version,
        model_mode: r.model.mode, probability: r.risk.placental_malaria_probability, category: r.risk.category, recommendation_level: r.recommendation.level,
        image_used: r.image_used, result, review_status: "pending", review_note: null, created_at: at || now(), _st, _mask };
    }
    setRole(role) { this.user = USERS.find((u) => u.role === role) || USERS[0]; }
    async login() { return this.user; }
    latest(pid) { return this.db.analyses.filter((a) => a.patient_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]; }
    async listPatients(q) {
      return this.db.patients.filter((p) => !q || (p.full_name + p.study_id).toLowerCase().includes(q.toLowerCase()))
        .map((p) => { const a = this.latest(p.id); return { ...p, latest_risk: a?.category, latest_probability: a?.probability, latest_at: a?.created_at }; });
    }
    async getPatient(id) { return this.db.patients.find((p) => p.id === id); }
    async createPatient(body) {
      if (!body.consent_given) throw new Error("Informed consent is required before registration");
      const p = { id: uid(), study_id: studyId(), ...body, facility_id: this.user.facility_id || "f3", created_at: now(), _ph: body._ph || null };
      this.db.patients.unshift(p); await this.audit("patient.create", "patient", p.id, { study_id: p.study_id }); return p;
    }
    async createVisit(pid, body) {
      const v = { id: uid(), patient_id: pid, performed_by_id: this.user.id, visit_date: now(), setting: "home", ...body, created_at: now() };
      this.db.visits.push(v); await this.audit("visit.create", "visit", v.id, { patient_id: pid }); return v;
    }
    async uploadScan(vid, capture, meta) {
      const v = this.db.visits.find((x) => x.id === vid);
      const s = { id: uid(), visit_id: vid, patient_id: v.patient_id, sha256: await this.hash(capture.png.slice(0, 5000) + capture.png.length), content_type: "image/png",
        size_bytes: Math.round(capture.png.length * 0.75), width: capture.N, height: capture.N, source: meta.source || "simulator", device_model: meta.device_model,
        preset: "OB", depth_cm: capture.depth_cm, view: "placenta", quality_score: null, status: "uploaded", created_at: now(), _capture: capture };
      this.db.scans.push(s); await this.audit("scan.upload", "scan", s.id, { sha256: s.sha256, bytes: s.size_bytes, source: s.source }); return s;
    }
    async runAnalysis(vid, scanId) {
      const v = this.db.visits.find((x) => x.id === vid), p = this.db.patients.find((x) => x.id === v.patient_id);
      const s = scanId ? this.db.scans.find((x) => x.id === scanId) : this.db.scans.filter((x) => x.visit_id === vid).slice(-1)[0];
      const r = AI.analyse(s ? s._capture : null, this.clinical(p, v));
      if (s) { s.status = "analysed"; s.quality_score = r.image_quality; }
      const a = this.analysisRecord(r, v, p, s); this.db.analyses.push(a);
      await this.audit("analysis.run", "analysis", a.id, { model_version: a.model_version, category: a.category, p: +a.probability.toFixed(4) }); return a;
    }
    async getAnalysis(id) { return this.db.analyses.find((a) => a.id === id); }
    async review(id, status, note) {
      const a = await this.getAnalysis(id); a.review_status = status; a.review_note = note; await this.audit("analysis.review", "analysis", id, { status }); return a;
    }
    async history(pid) {
      const p = await this.getPatient(pid);
      const visits = this.db.visits.filter((v) => v.patient_id === pid).sort((a, b) => a.visit_date.localeCompare(b.visit_date)).map((v) => ({
        visit: v, scans: this.db.scans.filter((s) => s.visit_id === v.id), analyses: this.db.analyses.filter((a) => a.visit_id === v.id) }));
      return { patient: p, visits, referrals: this.db.referrals.filter((r) => r.patient_id === pid) };
    }
    decorate(r) { const p = this.db.patients.find((x) => x.id === r.patient_id), f = this.db.facilities.find((x) => x.id === r.to_facility_id);
      return { ...r, patient_name: p?.full_name, patient_study_id: p?.study_id, to_facility_name: f?.name }; }
    async listReferrals() { return this.db.referrals.map((r) => this.decorate(r)).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
    async createReferral(body) {
      const p = await this.getPatient(body.patient_id);
      const r = { id: uid(), ...body, created_by_id: this.user.id, from_facility_id: p.facility_id, status: "pending", outcome_notes: null, created_at: now(), updated_at: now() };
      this.db.referrals.unshift(r); await this.audit("referral.create", "referral", r.id, { urgency: r.urgency }); return this.decorate(r);
    }
    async updateReferral(id, status, notes) {
      const r = this.db.referrals.find((x) => x.id === id), old = r.status; r.status = status; r.updated_at = now(); if (notes) r.outcome_notes = notes;
      await this.audit("referral.update", "referral", id, { from: old, to: status }); return this.decorate(r);
    }
    async facilities() { return this.db.facilities; }
    async users() { return this.db.users; }
    async auditLog() { return this.db.audit; }
    async models() { return this.db.models; }
    async dashboard() {
      const latest = this.db.patients.map((p) => this.latest(p.id)).filter(Boolean), dist = {};
      latest.forEach((a) => (dist[a.category] = (dist[a.category] || 0) + 1));
      const refs = {}; this.db.referrals.forEach((r) => (refs[r.status] = (refs[r.status] || 0) + 1));
      return { patients: this.db.patients.length, visits: this.db.visits.length, scans: this.db.scans.length, analyses: this.db.analyses.length,
        risk_distribution: dist, referrals_by_status: refs, pending_reviews: this.db.analyses.filter((a) => a.review_status === "pending").length };
    }
  }

  /* ------------------------------ HTTP adapter ------------------------------ */
  class HttpAdapter {
    constructor(base) { this.kind = "api"; this.base = base.replace(/\/$/, ""); this.token = null; this.user = null; }
    async req(path, opts = {}) {
      const headers = opts.headers || {}; if (this.token) headers.Authorization = "Bearer " + this.token;
      if (opts.json) { headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(opts.json); }
      const r = await fetch(this.base + path, { ...opts, headers });
      if (!r.ok) { let d = r.statusText; try { d = (await r.json()).detail || d; } catch { /* keep */ } throw new Error(typeof d === "string" ? d : JSON.stringify(d)); }
      return r.headers.get("content-type")?.includes("json") ? r.json() : r.text();
    }
    async login(email, password) {
      const body = new URLSearchParams({ username: email, password });
      const t = await this.req("/api/v1/auth/login", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      this.token = t.access_token; this.user = await this.req("/api/v1/auth/me"); return this.user;
    }
    listPatients(q) { return this.req("/api/v1/patients" + (q ? "?q=" + encodeURIComponent(q) : "")); }
    getPatient(id) { return this.req(`/api/v1/patients/${id}`); }
    createPatient(b) { const { _ph, ...body } = b; return this.req("/api/v1/patients", { method: "POST", json: body }); }
    createVisit(pid, b) { return this.req(`/api/v1/patients/${pid}/visits`, { method: "POST", json: b }); }
    async uploadScan(vid, capture, meta) {
      const blob = await (await fetch(capture.png)).blob(), fd = new FormData();
      fd.append("file", blob, "scan.png"); fd.append("source", meta.source || "simulator"); fd.append("device_model", meta.device_model || ""); fd.append("depth_cm", String(capture.depth_cm));
      const s = await this.req(`/api/v1/visits/${vid}/scans`, { method: "POST", body: fd }); s._capture = capture; return s;
    }
    runAnalysis(vid, scanId) { return this.req(`/api/v1/visits/${vid}/analyses`, { method: "POST", json: { scan_id: scanId || null, include_images: true } }); }
    getAnalysis(id) { return this.req(`/api/v1/analyses/${id}`); }
    review(id, status, note) { return this.req(`/api/v1/analyses/${id}/review`, { method: "POST", json: { review_status: status, review_note: note } }); }
    history(pid) { return this.req(`/api/v1/patients/${pid}/history`); }
    listReferrals() { return this.req("/api/v1/referrals"); }
    createReferral(b) { return this.req("/api/v1/referrals", { method: "POST", json: b }); }
    updateReferral(id, status, notes) { return this.req(`/api/v1/referrals/${id}`, { method: "PATCH", json: { status, outcome_notes: notes } }); }
    facilities() { return this.req("/api/v1/facilities"); }
    users() { return this.req("/api/v1/users"); }
    auditLog() { return this.req("/api/v1/audit?limit=200"); }
    models() { return this.req("/api/v1/admin/models"); }
    dashboard() { return this.req("/api/v1/dashboard/summary"); }
  }

  return { LocalAdapter, HttpAdapter, EXAMPLES, FACILITIES, USERS, uid };
})();
