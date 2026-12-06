/* ============================================================================
 * MAMA-AI web platform: router, shell and the nine pages.
 * ========================================================================== */
const esc = Charts.esc;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fmtP = (p) => (p == null ? "n/a" : (p * 100).toFixed(p < 0.1 ? 1 : 0) + "%");
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
const fmtTime = (s) => (s ? new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const LABELS = {
  "clinical:primigravida": "First pregnancy", "clinical:age_under_20": "Age under 20", "clinical:malaria_rdt_positive": "Positive malaria RDT",
  "clinical:fever_last_7d": "Fever in last 7 days", "clinical:iptp_doses": "IPTp-SP doses", "clinical:itn_use": "Sleeps under ITN",
  "clinical:hiv_positive": "HIV positive", "clinical:hb_deficit": "Haemoglobin deficit", "clinical:high_endemicity": "High-transmission area",
  "clinical:moderate_endemicity": "Moderate-transmission area", "clinical:muac_low": "MUAC under 23 cm", "clinical:sfh_lag_cm": "Fundal height lag",
  "image:thickness_z": "Placental thickness", "image:heterogeneity_z": "Echotexture heterogeneity", "image:calcification_z": "Calcification foci", "image:lesion_z": "Hypoechoic lesions",
};
const lab = (k) => LABELS[k] || k.replace(/^(clinical|image):/, "").replace(/_/g, " ");

const App = {
  adapter: new Store.LocalAdapter(),
  role: "chw",
  state: { patientId: "p1", visitId: null, captures: [], selectedCapture: null, lastAnalysisId: null, followUp: null, preset: null },
  cleanup: null,
  toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; $("#toasts").appendChild(t); setTimeout(() => t.remove(), 3800); },
  can(perm) {
    const r = this.adapter.user?.role || this.role;
    const P = { review: ["clinician", "admin"], referralUpdate: ["clinician", "admin"], admin: ["admin"], scan: ["chw", "clinician", "admin"] };
    return (P[perm] || []).includes(r);
  },
};

/* ------------------------------------------------------------------ icons */
const I = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  chw: '<circle cx="12" cy="7" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  register: '<path d="M12 5v14M5 12h14"/>',
  scanner: '<path d="M4 20 12 4l8 16"/><path d="M8 13h8"/>',
  upload: '<path d="M12 16V4m0 0-5 5m5-5 5 5"/><path d="M4 20h16"/>',
  results: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  referrals: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
const NAV = [
  ["Overview", [["home", "Landing"]]],
  ["Field workflow", [["chw", "CHW portal"], ["register", "Patient registration"], ["scanner", "Virtual scanner"], ["upload", "Scan upload"], ["results", "AI results"]]],
  ["Care coordination", [["history", "Patient history"], ["referrals", "Referrals"]]],
  ["System", [["admin", "Administrator"]]],
];

function renderShell() {
  $("#nav").innerHTML = NAV.map(([g, items]) => `<div class="nav-label">${g}</div>` + items.map(([k, l]) =>
    `<a href="#${k}" data-route="${k}">${icon(k)}<span>${l}</span>${k === "referrals" ? '<span class="badge" id="refBadge" hidden></span>' : ""}</a>`).join("")).join("");
  $$(".role-switch button").forEach((b) => b.addEventListener("click", () => {
    if (App.adapter.kind !== "demo") return App.toast("Role comes from your login when connected to the API.");
    App.role = b.dataset.role; App.adapter.setRole(App.role); updateRail(); route();
    App.toast(`Now acting as ${App.adapter.user.full_name}`);
  }));
  $("#connectBtn").addEventListener("click", connectDialog);
  updateRail();
}
async function updateRail() {
  $$(".role-switch button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.role === (App.adapter.user?.role || App.role))));
  $("#modeChip").innerHTML = App.adapter.kind === "demo"
    ? "<b>Demo mode.</b> Data lives in this browser tab. Patients are fictional examples."
    : `<b>Connected</b> to ${esc(App.adapter.base || location.origin)} as ${esc(App.adapter.user?.email)}`;
  try { const refs = await App.adapter.listReferrals(); const n = refs.filter((r) => r.status === "pending").length; const b = $("#refBadge"); if (b) { b.hidden = !n; b.textContent = n; } } catch { /* role may lack access */ }
}

function connectDialog() {
  const d = $("#dlg");
  d.innerHTML = `<form method="dialog" class="stack" id="cf"><h2>Connect to the MAMA-AI API</h2>
    <p class="small muted">Works when this page is served by the MAMA-AI stack (docker compose). Inside claude.ai the page cannot reach other servers, so demo mode is used.</p>
    <label class="field" for="c-url">API base URL<input id="c-url" value="${esc(location.origin.startsWith("http") ? location.origin : "http://localhost:8080")}"></label>
    <label class="field" for="c-email">Email<input id="c-email" value="chw@mama-ai.demo"></label>
    <label class="field" for="c-pw">Password<input id="c-pw" type="password" value="MamaAI-demo-2026"></label>
    <p class="small" id="c-err" style="color:var(--crit)"></p>
    <div class="row between"><button class="btn" value="cancel">Cancel</button><button class="btn primary" id="c-go" value="go">Connect</button></div></form>`;
  d.showModal();
  $("#c-go").addEventListener("click", async (e) => {
    e.preventDefault();
    const a = new Store.HttpAdapter($("#c-url").value);
    try { await a.login($("#c-email").value, $("#c-pw").value); App.adapter = a; d.close(); App.state.patientId = null; updateRail(); route(); App.toast("Connected to API"); }
    catch (err) { $("#c-err").textContent = "Could not connect: " + err.message; }
  });
}

/* ------------------------------------------------------------------ router */
const ROUTES = {};
function route() {
  if (App.cleanup) { App.cleanup(); App.cleanup = null; }
  const name = (location.hash || "#home").slice(1);
  const fn = ROUTES[name] || ROUTES.home;
  $$("#nav a").forEach((a) => { if (a.dataset.route !== name) a.removeAttribute("aria-current"); else a.setAttribute("aria-current", "page"); });
  const main = $("#main"); main.innerHTML = ""; main.scrollTop = 0; window.scrollTo(0, 0);
  Promise.resolve(fn(main)).catch((e) => { main.innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(e.message)}</p></div>`; console.error(e); });
}
const head = (eyebrow, title, desc, actions = "") => `<header class="page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ""}</div><div class="row">${actions}</div></header>`;
const pill = (cat, txt) => `<span class="pill ${cat || "neutral"}">${esc(txt || cat || "not assessed")}</span>`;
const DISC = `<div class="disclaimer"><b>Research prototype.</b> ${esc(AI.DISCLAIMER)} Simulated images and example patients only.</div>`;

/* ================================================================== 1. Landing */
ROUTES.home = async (m) => {
  m.innerHTML = `
  <section class="hero">
    <div class="stack">
      <div class="eyebrow" style="color:var(--accent);font-weight:600;font-size:12px;letter-spacing:.08em;text-transform:uppercase">Maternal Assessment and Malaria Analytics using AI</div>
      <h1>Point-of-care placental screening for antenatal visits at home</h1>
      <p class="lede">A community health promoter scans with a handheld probe. MAMA-AI standardises the image, segments the placenta, combines what it sees with the mother's clinical record and returns a placental-malaria risk estimate with a referral recommendation.</p>
      <div class="row" style="margin-top:8px"><a class="btn primary" href="#scanner">Start the scan simulation</a><a class="btn" href="#chw">Open CHW portal</a></div>
      <p class="small muted" style="margin-top:6px">Everything on this page runs on simulated ultrasound and fictional example patients. Nothing here is a clinical result.</p>
    </div>
    <div class="hero-figure"><canvas id="heroCv" width="384" height="384" aria-label="Live simulated ultrasound of an anterior placenta"></canvas><div class="cap">SIMULATED · convex probe · OB preset</div></div>
  </section>
  <section class="grid g4">
    <div class="kpi"><span class="v">12.7 M</span><span class="l">pregnancies exposed to malaria in 2022</span><span class="stat-src">WHO World Malaria Report 2023</span></div>
    <div class="kpi warn"><span class="v">~20%</span><span class="l">of low birthweight in Africa attributed to malaria in pregnancy</span><span class="stat-src">cited in WMR 2025 commentary</span></div>
    <div class="kpi ok"><span class="v">80%</span><span class="l">Kenya's IPTp-SP3 coverage target, still unmet</span><span class="stat-src">Revive-IPTp, Population Council Kenya</span></div>
    <div class="kpi crit"><span class="v">0</span><span class="l">public datasets pairing placental ultrasound with malaria labels</span><span class="stat-src">MAMA-AI dataset review, Nov 2026</span></div>
  </section>
  <section class="card"><div class="card-head"><h2>System architecture</h2><span class="small muted">Data flows left to right; the clinical record joins at the risk model</span></div>
    <div class="arch">${archSVG()}</div></section>
  <section class="grid g3">
    <div class="card"><h3>1 · Acquire</h3><p class="small">Handheld probe (Butterfly iQ, Philips Lumify class) on a phone. A guided sweep picks the best placental frame and checks quality before upload. Works offline; syncs when there is signal.</p></div>
    <div class="card"><h3>2 · Analyse</h3><p class="small">Standardisation removes device differences. A U-Net finds the placenta; biomarkers (thickness, echotexture, calcification, lesions) and an image embedding are fused with clinical risk factors in a gated network.</p></div>
    <div class="card"><h3>3 · Act</h3><p class="small">Risk category with reasons, red-flag rules that override the model, a referral to the nearest facility with ultrasound, and clinician review that becomes new training labels.</p></div>
  </section>
  ${DISC}`;
  // live hero scanner
  const cv = $("#heroCv"), ctx = cv.getContext("2d"), N = 384, bank = US.makeSpeckleBank(N, 4, 7);
  const anat = US.buildAnatomy({ thickness_mm: 38, heterogeneity: 0.6, calcification_density: 0.9, lesion_burden: 0.1, seed: 9 }, { lateral: 0, depth_cm: 16 }, N);
  let f = 0, raf = 0, last = 0; const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const loop = (t) => { if (t - last > 70) { last = t; const img = US.renderFrame(anat, bank, { gain: 1, tgc: [1, 1, 1.05], frame: f++ }); ctx.putImageData(US.toImageData(ctx, img, N), 0, 0); } if (!reduce) raf = requestAnimationFrame(loop); };
  loop(100); App.cleanup = () => cancelAnimationFrame(raf);
};

function archSVG() {
  const boxes = [["Portable ultrasound", "probe + phone"], ["Mobile app", "capture · consent · offline queue"], ["Standardisation", "crop · normalise · quality gate"], ["Cloud upload", "TLS · checksum · object store"],
    ["AI engine", "U-Net ROI · CNN · LightGBM"], ["Risk layer", "gated fusion · red flags · calibration"], ["Clinical dashboard", "review · referral handling"], ["CHW dashboard", "result · advice · follow-up"]];
  const w = 118, h = 66, gap = 14, y = 40;
  let s = `<svg viewBox="0 0 ${boxes.length * (w + gap) + 10} 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Architecture pipeline from ultrasound device to dashboards">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--ink-3)"/></marker></defs>`;
  boxes.forEach(([t, d], i) => {
    const x = 6 + i * (w + gap), hot = i === 4 || i === 5;
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${hot ? "var(--accent-soft)" : "var(--surface-2)"}" stroke="${hot ? "var(--accent)" : "var(--line)"}"/>
      <text x="${x + w / 2}" y="${y + 26}" text-anchor="middle" style="fill:var(--ink);font:600 12px var(--font-body)">${t}</text>
      <text x="${x + w / 2}" y="${y + 44}" text-anchor="middle" style="fill:var(--ink-3);font:10px var(--font-body)">${d.split(" · ").slice(0, 2).join(" · ")}</text>`;
    if (i < boxes.length - 1) s += `<line x1="${x + w}" y1="${y + h / 2}" x2="${x + w + gap - 2}" y2="${y + h / 2}" stroke="var(--ink-3)" marker-end="url(#ar)"/>`;
  });
  const cx = 6 + 4 * (w + gap) + w; // clinical record joins the risk layer
  s += `<rect x="${cx - 40}" y="140" width="150" height="36" rx="8" fill="var(--surface)" stroke="var(--ochre)" stroke-dasharray="4 3"/>
    <text x="${cx + 35}" y="162" text-anchor="middle" style="fill:var(--ink-2);font:11px var(--font-body)">Maternal clinical record</text>
    <line x1="${cx + 35}" y1="140" x2="${cx + 35}" y2="${y + h + 2}" stroke="var(--ochre)" marker-end="url(#ar)"/>
    <text x="6" y="22" style="fill:var(--ink-3);font:11px var(--font-mono)">FIELD (offline-capable)</text>
    <text x="${6 + 3 * (w + gap)}" y="22" style="fill:var(--ink-3);font:11px var(--font-mono)">CLOUD / COUNTY SERVER</text>
    <text x="${6 + 6 * (w + gap)}" y="22" style="fill:var(--ink-3);font:11px var(--font-mono)">USERS</text></svg>`;
  return s;
}

/* ================================================================== 2. CHW portal */
ROUTES.chw = async (m) => {
  const [pts, refs, dash] = await Promise.all([App.adapter.listPatients(), App.adapter.listReferrals().catch(() => []), App.adapter.dashboard()]);
  const order = { high: 0, moderate: 1, low: 2, undefined: 3 };
  pts.sort((a, b) => (order[a.latest_risk] ?? 3) - (order[b.latest_risk] ?? 3));
  const high = pts.filter((p) => p.latest_risk === "high").length;
  const pending = refs.filter((r) => ["pending", "acknowledged", "in_transit"].includes(r.status)).length;
  const user = App.adapter.user;
  m.innerHTML = head("Community health worker portal", `Habari, ${esc((user?.full_name || "").split(" ")[0])}`, "Your mothers ordered by most recent risk. Start a home visit from any row.",
    `<a class="btn" href="#register">${icon("register")} Register mother</a><a class="btn primary" href="#scanner">${icon("scanner")} Start scan</a>`) + `
  <section class="grid g4">
    <div class="kpi"><span class="v">${pts.length}</span><span class="l">mothers in your caseload</span></div>
    <div class="kpi crit"><span class="v">${high}</span><span class="l">high risk at last assessment</span></div>
    <div class="kpi warn"><span class="v">${pending}</span><span class="l">referrals still open</span></div>
    <div class="kpi ok"><span class="v">0</span><span class="l">items waiting to sync (online)</span></div>
  </section>
  <section class="grid g3">
    <div class="card span2"><div class="card-head"><h2>Visit list</h2><input id="q" placeholder="Search name or study ID" aria-label="Search mothers" style="max-width:240px"></div>
      <div class="table-wrap"><table><thead><tr><th>Mother</th><th>GA / area</th><th>Last risk</th><th>Last assessed</th><th></th></tr></thead><tbody id="rows"></tbody></table></div></div>
    <div class="card"><h2>Alerts</h2><div class="stack" id="alerts"></div></div>
  </section>${DISC}`;
  const rows = (list) => list.map((p) => `<tr class="clickable" data-id="${p.id}"><td><b>${esc(p.full_name)}</b><div class="tiny muted mono">${esc(p.study_id)}</div></td>
    <td class="small">G${p.gravidity}P${p.parity} · ${esc(p.village || p.county || "")}<div class="tiny muted">${esc(p.endemicity)} transmission</div></td>
    <td>${pill(p.latest_risk, p.latest_risk ? `${p.latest_risk} · ${fmtP(p.latest_probability)}` : null)}</td><td class="small">${fmtDate(p.latest_at || p.created_at)}</td>
    <td><button class="btn sm" data-scan="${p.id}">Visit + scan</button></td></tr>`).join("");
  $("#rows").innerHTML = rows(pts);
  $("#q").addEventListener("input", async (e) => { $("#rows").innerHTML = rows(await App.adapter.listPatients(e.target.value)); });
  $("#rows").addEventListener("click", (e) => {
    const s = e.target.closest("[data-scan]"); if (s) { App.state.patientId = s.dataset.scan; App.state.followUp = s.dataset.scan; location.hash = "register"; return; }
    const r = e.target.closest("tr[data-id]"); if (r) { App.state.patientId = r.dataset.id; location.hash = "history"; }
  });
  const alerts = [];
  for (const p of pts.slice(0, 12)) {
    if (p.latest_risk === "high") alerts.push(`<div class="flag urgent"><b>High risk</b> ${esc(p.full_name)}: arrange referral if not done.</div>`);
  }
  refs.filter((r) => r.status === "pending").forEach((r) => alerts.push(`<div class="flag warning">Referral for ${esc(r.patient_name)} not yet acknowledged by ${esc(r.to_facility_name)}.</div>`));
  if (!alerts.length) alerts.push(`<div class="empty">No alerts. Mothers due this week appear here.</div>`);
  alerts.push(`<p class="small muted">Model in use: ${esc(dash.model?.version || AI.REF.version)} (${esc(dash.model?.mode || "reference")})</p>`);
  $("#alerts").innerHTML = alerts.join("");
};

/* ================================================================== 3. Registration / visit */
ROUTES.register = async (m) => {
  const follow = App.state.followUp ? await App.adapter.getPatient(App.state.followUp) : null;
  const ex = Store.EXAMPLES[0];
  m.innerHTML = head(follow ? "Follow-up visit" : "Patient registration", follow ? `New visit for ${esc(follow.full_name)}` : "Register a pregnant mother",
    follow ? "Record today's measurements, then scan." : "Consent first, then demographics and today's ANC measurements. Fields marked optional can be left blank.",
    follow ? `<button class="btn" id="newInstead">Register someone new instead</button>` : `<button class="btn" id="fillEx">Fill with example data</button>`) + `
  <form id="rf" class="stack" novalidate>
    ${follow ? "" : `<fieldset><legend>Consent</legend>
      <label class="check" style="grid-column:1/-1"><input type="checkbox" id="consent"> <span>The mother has received the study information sheet in her language (English, Kiswahili or Dholuo), had her questions answered, and agrees to an ultrasound scan, storage of her images, and use of de-identified data for research.</span></label></fieldset>
    <fieldset><legend>Mother</legend>
      <label class="field" for="full_name">Full name<input id="full_name" required autocomplete="off"></label>
      <label class="field" for="dob">Date of birth<input id="dob" type="date"></label>
      <label class="field" for="phone">Phone <span class="hint">optional</span><input id="phone" inputmode="tel"></label>
      <label class="field" for="village">Village<input id="village"></label>
      <label class="field" for="county">County<select id="county"><option>Kisumu</option><option>Migori</option><option>Homa Bay</option><option>Siaya</option><option>Busia</option><option>Kakamega</option><option>Kilifi</option><option>Nairobi</option></select></label>
      <label class="field" for="endemicity">Malaria transmission<select id="endemicity"><option value="high">High (lake / coast endemic)</option><option value="moderate" selected>Moderate (seasonal)</option><option value="low">Low</option></select></label>
      <label class="field" for="gravidity">Gravidity<input id="gravidity" type="number" min="1" max="20" value="1"></label>
      <label class="field" for="parity">Parity<input id="parity" type="number" min="0" max="20" value="0"></label>
      <label class="field" for="hiv">HIV status<select id="hiv"><option value="unknown">Unknown / not disclosed</option><option value="negative">Negative</option><option value="positive">Positive</option></select></label>
      <label class="check" for="prevadv"><input id="prevadv" type="checkbox"> Previous stillbirth or low birthweight baby</label>
    </fieldset>`}
    <fieldset><legend>Today's antenatal measurements</legend>
      <label class="field" for="ga">Gestational age (weeks)<input id="ga" type="number" step="0.5" min="6" max="42" required></label>
      <label class="field" for="sfh">Fundal height (cm)<input id="sfh" type="number" step="0.5" min="8" max="45"></label>
      <label class="field" for="hb">Haemoglobin (g/dL) <span class="hint">point-of-care meter</span><input id="hb" type="number" step="0.1" min="3" max="18"></label>
      <label class="field" for="rdt">Malaria RDT<select id="rdt"><option value="not_done">Not done</option><option value="negative">Negative</option><option value="positive">Positive</option></select></label>
      <label class="field" for="iptp">IPTp-SP doses so far<input id="iptp" type="number" min="0" max="6" value="0"></label>
      <label class="field" for="muac">MUAC (cm)<input id="muac" type="number" step="0.1" min="15" max="40"></label>
      <label class="field" for="sbp">Systolic BP<input id="sbp" type="number" min="70" max="220"></label>
      <label class="field" for="dbp">Diastolic BP<input id="dbp" type="number" min="40" max="140"></label>
      <label class="check" for="fever"><input id="fever" type="checkbox"> Fever in the last 7 days</label>
      <label class="check" for="itn"><input id="itn" type="checkbox"> Slept under an ITN last night</label>
    </fieldset>
    <p id="ferr" class="small" style="color:var(--crit)" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">${follow ? "Save visit and go to scanner" : "Register and go to scanner"}</button><a class="btn ghost" href="#chw">Cancel</a></div>
  </form>`;
  const set = (id, v) => { const el = $("#" + id); if (!el) return; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; };
  $("#fillEx")?.addEventListener("click", () => {
    set("consent", true); set("full_name", "Rose A. (example)"); set("dob", new Date(Date.now() - 18.5 * 365.25 * 864e5).toISOString().slice(0, 10)); set("village", "Nyakach");
    set("endemicity", "high"); set("gravidity", 1); set("parity", 0); set("hiv", "negative");
    const v = ex.visit; set("ga", 28); set("sfh", 24.5); set("hb", 9.1); set("rdt", "positive"); set("iptp", 0); set("muac", 22.6); set("sbp", 114); set("dbp", 72); set("fever", false); set("itn", false);
  });
  $("#newInstead")?.addEventListener("click", () => { App.state.followUp = null; route(); });
  if (follow) { const h = await App.adapter.history(follow.id); const lv = h.visits.slice(-1)[0]?.visit; if (lv) { set("iptp", lv.iptp_doses); set("itn", lv.itn_use); set("ga", (lv.gestational_age_weeks || 20) + 4); } }
  $("#rf").addEventListener("submit", async (e) => {
    e.preventDefault(); const err = $("#ferr"); err.textContent = "";
    const num = (id) => { const v = $("#" + id)?.value; return v === "" || v == null ? null : +v; };
    if (!num("ga")) { err.textContent = "Enter the gestational age in weeks."; $("#ga").focus(); return; }
    try {
      let p = follow;
      if (!p) {
        if (!$("#consent").checked) { err.textContent = "Record consent before registering. Without consent, do not scan or store data."; $("#consent").focus(); return; }
        if ($("#full_name").value.trim().length < 2) { err.textContent = "Enter the mother's name."; $("#full_name").focus(); return; }
        p = await App.adapter.createPatient({ full_name: $("#full_name").value.trim(), date_of_birth: $("#dob").value || null, phone: $("#phone").value || null, village: $("#village").value || null,
          county: $("#county").value, endemicity: $("#endemicity").value, gravidity: num("gravidity") || 1, parity: num("parity") || 0, hiv_status: $("#hiv").value,
          previous_adverse_outcome: $("#prevadv").checked, consent_given: true });
      }
      const v = await App.adapter.createVisit(p.id, { setting: "home", gestational_age_weeks: num("ga"), fundal_height_cm: num("sfh"), hemoglobin_g_dl: num("hb"), malaria_rdt: $("#rdt").value,
        iptp_doses: num("iptp") || 0, muac_cm: num("muac"), systolic_bp: num("sbp"), diastolic_bp: num("dbp"), fever_last_7d: $("#fever").checked, itn_use: $("#itn").checked, client_uuid: Store.uid() });
      App.state.patientId = p.id; App.state.visitId = v.id; App.state.followUp = null; App.state.captures = [];
      App.toast(follow ? "Visit saved" : `Registered ${p.study_id}`); location.hash = "scanner";
    } catch (ex2) { err.textContent = ex2.message; }
  });
};

/* ================================================================== 4. Virtual scanner */
ROUTES.scanner = async (m) => {
  const pts = await App.adapter.listPatients();
  if (!App.state.patientId || !pts.find((p) => p.id === App.state.patientId)) App.state.patientId = pts[0]?.id;
  m.innerHTML = head("Virtual ultrasound scanner", "Scan the placenta", "Simulates a handheld convex probe on a phone. Choose a mother, choose the image source, then sweep the probe until the quality bar is green and capture.") + `
  <nav class="stepper" aria-label="Simulation steps" id="stepper"></nav>
  <section class="grid g3">
    <div class="card"><h3>1 · Mother</h3><select id="pSel" aria-label="Select mother">${pts.map((p) => `<option value="${p.id}">${esc(p.full_name)} · ${esc(p.study_id)}</option>`).join("")}</select><div id="pInfo" class="small"></div></div>
    <div class="card span2"><div class="card-head"><h3>2 · Image source</h3><span class="small muted">Simulated anatomy only</span></div><div class="preset-list" id="presets"></div></div>
  </section>
  <section class="console" aria-label="Scanner console">
    <div class="screen"><canvas id="us" width="384" height="384" aria-label="Live simulated B-mode image"></canvas></div>
    <div class="panel">
      <h3>3 · Scan</h3>
      <label for="lat">Probe position (slide left / right)<input id="lat" type="range" min="-1" max="1" step="0.05" value="0.6"></label>
      <label for="depth">Depth <span id="depthV" class="mono"></span><input id="depth" type="range" min="10" max="20" step="1" value="16"></label>
      <label for="gain">Gain <span id="gainV" class="mono"></span><input id="gain" type="range" min="0.4" max="1.8" step="0.05" value="1"></label>
      <label for="tgcF">Far-field TGC<input id="tgcF" type="range" min="0.6" max="1.6" step="0.05" value="1"></label>
      <div><div class="row between small"><span>Frame quality</span><span id="qv" class="mono">-</span></div><div class="qbar"><i id="qb" style="width:0%"></i></div><div class="tiny" id="qhint" style="margin-top:4px;color:#8fb5b2"></div></div>
      <div class="row"><button class="btn" id="freeze">Freeze</button><button class="btn" id="cap">Capture frame</button></div>
      <button class="btn primary" id="sweep">Guided sweep + auto-capture</button>
      <div class="readout" id="ro"></div>
      <h3>Captured frames</h3><div class="thumbs" id="thumbs"><span class="tiny" style="color:#8fb5b2">None yet</span></div>
      <button class="btn primary" id="toUpload" disabled>4 · Upload and analyse</button>
    </div>
  </section>${DISC}`;
  const cv = $("#us"), ctx = cv.getContext("2d"), N = 384, bank = US.makeSpeckleBank(N, 5, 11);
  let anat = null, frame = 0, frozen = false, raf = 0, lastT = 0, fpsT = performance.now(), fpsN = 0, fps = 0, curImg = new Float32Array(N * N), lastQ = null;
  const presetDefs = [{ id: "patient", name: "This mother's placenta", note: "Hidden phenotype of the selected example", ph: null }, ...US.LIBRARY];
  const S = App.state;
  const cur = () => pts.find((p) => p.id === S.patientId);
  const phenotype = () => {
    const p = cur(); if (S.preset && S.preset !== "patient") { const L = US.LIBRARY.find((x) => x.id === S.preset); return { ...L.ph }; }
    if (p?._ph) return { ...p._ph };
    const seed = [...(p?.id || "x")].reduce((a, c) => a + c.charCodeAt(0), 0);
    return { thickness_mm: 28, heterogeneity: 0.3, calcification_density: 0.3, lesion_burden: 0.02, seed };
  };
  const steps = ["Select mother", "Select image", "Scan", "Upload", "AI analysis", "Risk detection", "Recommendation"];
  const setStep = (k) => { $("#stepper").innerHTML = steps.map((s, i) => `<div class="st ${i < k ? "done" : i === k ? "now" : ""}"><span class="n">${i + 1}</span>${s}</div>`).join(""); };
  setStep(S.captures.length ? 3 : 2);
  const info = async () => {
    const p = cur(); if (!p) return;
    const h = await App.adapter.history(p.id); const v = h.visits.slice(-1)[0]?.visit;
    if (!S.visitId || !h.visits.find((x) => x.visit.id === S.visitId)) S.visitId = v?.id || null;
    $("#pInfo").innerHTML = `<div>${p._story ? esc(p._story) + "<br>" : ""}<span class="muted">G${p.gravidity}P${p.parity} · ${esc(p.endemicity)} transmission · HIV ${esc(p.hiv_status)}</span></div>` +
      (v ? `<div class="mono tiny" style="margin-top:6px">GA ${v.gestational_age_weeks ?? "?"} wk · Hb ${v.hemoglobin_g_dl ?? "?"} · RDT ${v.malaria_rdt} · IPTp ${v.iptp_doses}</div>` : `<div class="tiny" style="color:var(--warn)">No visit recorded yet. A visit will be created at upload.</div>`);
  };
  const ga = () => +(($("#pInfo").textContent.match(/GA ([\d.]+)/) || [])[1] || 28);
  const rebuild = () => { anat = US.buildAnatomy(phenotype(), { lateral: +$("#lat").value, depth_cm: +$("#depth").value }, N); };
  const renderPresets = () => {
    $("#presets").innerHTML = presetDefs.map((d) => `<button class="preset" type="button" data-id="${d.id}" aria-pressed="${(S.preset || "patient") === d.id}"><canvas width="96" height="96"></canvas><b>${esc(d.name)}</b><span class="tiny muted">${esc(d.note)}${d.ga ? ` · ${d.ga} wk` : ""}</span></button>`).join("");
    $$("#presets .preset").forEach((b) => {
      const d = presetDefs.find((x) => x.id === b.dataset.id), c = b.querySelector("canvas"), cx = c.getContext("2d");
      const ph = d.ph ? { ...d.ph } : phenotype(); const a = US.buildAnatomy(ph, { lateral: 0, depth_cm: 16 }, 96);
      const img = US.renderFrame(a, US.makeSpeckleBank(96, 1, 3), { gain: 1.05, frame: 1 }); cx.putImageData(US.toImageData(cx, img, 96), 0, 0);
      b.addEventListener("click", () => { S.preset = d.id; renderPresets(); rebuild(); setStep(2); });
    });
  };
  const q = () => {
    const r = AI.analyse({ img: curImg, N, sector: anat.sector, depth_cm: +$("#depth").value }, { gestational_age_weeks: ga() });
    lastQ = r; const qq = r.image_quality, c = r.quality_components || {};
    $("#qv").textContent = qq.toFixed(2); $("#qb").style.width = (qq * 100).toFixed(0) + "%";
    $("#qhint").textContent = c.target_visibility < 0.6 ? "Placenta partly out of view: slide the probe." : c.saturation > 0.04 ? "Image too bright: lower the gain." : c.contrast < 0.5 ? "Low contrast: raise gain or far-field TGC." : qq >= 0.75 ? "Good frame: capture now." : "Adjust slightly for a clearer view.";
    return qq;
  };
  const draw = (t) => {
    if (!frozen && t - lastT > 55) {
      lastT = t; US.renderFrame(anat, bank, { gain: +$("#gain").value, tgc: [1, 1, +$("#tgcF").value], frame: frame++ }, curImg);
      ctx.putImageData(US.toImageData(ctx, curImg, N), 0, 0);
      fpsN++; if (t - fpsT > 1000) { fps = fpsN * 1000 / (t - fpsT); fpsN = 0; fpsT = t; }
      const p = cur(); US.drawOverlay(ctx, anat, { depth_cm: +$("#depth").value, gain: +$("#gain").value, fps, stamp: new Date().toLocaleString(), patient: p?.study_id, frozen });
      if (frame % 12 === 0) q();
    }
    raf = requestAnimationFrame(draw);
  };
  const capture = (label) => {
    const off = document.createElement("canvas"); off.width = off.height = N; const oc = off.getContext("2d"); oc.putImageData(US.toImageData(oc, curImg, N), 0, 0);
    const c = { id: Store.uid(), img: Float32Array.from(curImg), N, sector: anat.sector, depth_cm: +$("#depth").value, png: off.toDataURL("image/png"),
      quality: lastQ ? lastQ.image_quality : q(), patientId: S.patientId, label: label || "manual", at: new Date().toISOString(), device_model: "Virtual C5-2 convex (simulator)" };
    S.captures.push(c); S.selectedCapture = c.id; renderThumbs(); setStep(3); App.toast(`Captured frame (quality ${c.quality.toFixed(2)})`);
  };
  const renderThumbs = () => {
    const mine = S.captures.filter((c) => c.patientId === S.patientId);
    $("#thumbs").innerHTML = mine.length ? mine.map((c) => `<img src="${c.png}" alt="Captured frame, quality ${c.quality.toFixed(2)}" data-id="${c.id}" class="${c.id === S.selectedCapture ? "sel" : ""}" title="${c.label} · q ${c.quality.toFixed(2)}">`).join("") : `<span class="tiny" style="color:#8fb5b2">None yet</span>`;
    $$("#thumbs img").forEach((im) => im.addEventListener("click", () => { S.selectedCapture = im.dataset.id; renderThumbs(); }));
    $("#toUpload").disabled = !mine.length;
  };
  const ro = () => { $("#depthV").textContent = $("#depth").value + " cm"; $("#gainV").textContent = Math.round(+$("#gain").value * 50) + "%";
    $("#ro").innerHTML = `<span>Probe</span><span>convex 2-5 MHz (virtual)</span><span>Preset</span><span>OB / placenta</span><span>Frame</span><span>${frame}</span>`; };
  $("#pSel").value = S.patientId;
  $("#pSel").addEventListener("change", async (e) => { S.patientId = e.target.value; S.visitId = null; await info(); renderPresets(); rebuild(); renderThumbs(); setStep(1); });
  ["lat", "depth"].forEach((id) => $("#" + id).addEventListener("input", () => { rebuild(); ro(); }));
  ["gain", "tgcF"].forEach((id) => $("#" + id).addEventListener("input", ro));
  $("#freeze").addEventListener("click", (e) => { frozen = !frozen; e.target.textContent = frozen ? "Unfreeze" : "Freeze"; });
  $("#cap").addEventListener("click", () => capture("manual"));
  $("#sweep").addEventListener("click", async (e) => {
    const b = e.target; b.disabled = true; frozen = false; let best = { q: -1, lat: 0 };
    for (let l = -0.9; l <= 0.91; l += 0.15) {
      $("#lat").value = l.toFixed(2); rebuild(); await new Promise((r) => setTimeout(r, 160));
      US.renderFrame(anat, bank, { gain: +$("#gain").value, tgc: [1, 1, +$("#tgcF").value], frame: frame++ }, curImg); const qq = q(); if (qq > best.q) best = { q: qq, lat: l };
    }
    $("#lat").value = best.lat.toFixed(2); rebuild(); await new Promise((r) => setTimeout(r, 250));
    US.renderFrame(anat, bank, { gain: +$("#gain").value, tgc: [1, 1, +$("#tgcF").value], frame: frame++ }, curImg); q(); capture("guided sweep (best of 13)"); b.disabled = false;
  });
  $("#toUpload").addEventListener("click", () => { location.hash = "upload"; });
  await info(); renderPresets(); rebuild(); ro(); renderThumbs(); raf = requestAnimationFrame(draw);
  App.cleanup = () => cancelAnimationFrame(raf);
};

/* ================================================================== 5. Upload & pipeline */
ROUTES.upload = async (m) => {
  const S = App.state, caps = S.captures.filter((c) => c.patientId === S.patientId);
  const p = S.patientId ? await App.adapter.getPatient(S.patientId) : null;
  m.innerHTML = head("Scan upload", "Upload and analyse", "Frames are checksummed, sent over an encrypted connection, stored, standardised and passed to the AI engine. You can also drop in an image file to see how the pipeline handles it.") + `
  <nav class="stepper" id="stepper"></nav>
  <section class="grid g2">
    <div class="card"><div class="card-head"><h2>Queue</h2><span class="small muted">${p ? esc(p.full_name) + " · " + esc(p.study_id) : "No mother selected"}</span></div>
      <div class="thumbs" id="q" style="flex-wrap:wrap"></div>
      <label class="field" for="file">Or analyse an image file (PNG/JPEG)<input id="file" type="file" accept="image/png,image/jpeg"><span class="hint">Real images go through the reference heuristics, which were tuned on simulated anterior placentas. Treat any output as a software demonstration.</span></label>
      <div class="row"><button class="btn primary" id="go" ${caps.length ? "" : "disabled"}>Upload selected frame and run AI</button><a class="btn" href="#scanner">Back to scanner</a></div>
    </div>
    <div class="card"><h2>Pipeline</h2><div class="pipeline" id="pl"></div><div id="std" class="img-pair" hidden></div></div>
  </section>${DISC}`;
  const steps = ["Select mother", "Select image", "Scan", "Upload", "AI analysis", "Risk detection", "Recommendation"];
  const setStep = (k) => { $("#stepper").innerHTML = steps.map((s, i) => `<div class="st ${i < k ? "done" : i === k ? "now" : ""}"><span class="n">${i + 1}</span>${s}</div>`).join(""); };
  setStep(3);
  const PL = ["Package frame + SHA-256 checksum", "Encrypted transfer (TLS 1.3)", "Store in image layer (content-addressed)", "Standardise: crop, normalise, despeckle", "Image quality gate",
    "Placenta segmentation (ROI)", "Quantitative biomarkers", "Multimodal risk model", "Red-flag rules + recommendation"];
  const plRender = (k, notes = {}) => { $("#pl").innerHTML = PL.map((s, i) => `<div class="ps ${i < k ? "done" : i === k ? "run" : ""}"><span class="ic"></span><span>${s}</span><span class="tiny mono muted">${esc(notes[i] || "")}</span></div>`).join(""); };
  plRender(-1);
  const renderQ = () => {
    $("#q").innerHTML = caps.length ? caps.map((c) => `<img src="${c.png}" alt="Frame quality ${c.quality.toFixed(2)}" data-id="${c.id}" class="${c.id === S.selectedCapture ? "sel" : ""}" style="width:110px;height:110px">`).join("") : `<div class="empty" style="width:100%">No captured frames for this mother. Capture one in the scanner.</div>`;
    $$("#q img").forEach((im) => im.addEventListener("click", () => { S.selectedCapture = im.dataset.id; renderQ(); }));
  };
  renderQ();
  const run = async (capture) => {
    $("#go").disabled = true; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const notes = {};
    if (!p) { App.toast("Select a mother in the scanner first."); return; }
    let vid = S.visitId;
    if (!vid) { const h = await App.adapter.history(p.id); vid = h.visits.slice(-1)[0]?.visit.id; }
    if (!vid) { const v = await App.adapter.createVisit(p.id, { gestational_age_weeks: 28 }); vid = v.id; }
    plRender(0); await wait(350); notes[0] = (capture.png.length / 1365).toFixed(0) + " KB";
    plRender(1, notes); const scan = await App.adapter.uploadScan(vid, capture, { source: capture.label === "file" ? "upload" : "simulator", device_model: capture.device_model }); await wait(450);
    notes[1] = "ok"; notes[2] = scan.sha256.slice(0, 10) + "…"; plRender(3, notes); await wait(300);
    const a = await App.adapter.runAnalysis(vid, scan.id);
    const r = a.result; notes[3] = (r.standardization?.steps?.length || 0) + " steps"; plRender(4, notes); await wait(300);
    notes[4] = "q " + (+r.image_quality).toFixed(2) + (r.image_used ? " pass" : " fail"); plRender(5, notes); await wait(300);
    notes[5] = r.biomarkers?.roi_found ? "area " + (r.biomarkers.area_fraction * 100).toFixed(0) + "% of sector" : "not found"; plRender(6, notes); await wait(250);
    notes[6] = r.biomarkers?.thickness_mm ? r.biomarkers.thickness_mm + " mm" : "-"; plRender(7, notes); await wait(300);
    notes[7] = fmtP(a.probability); notes[8] = a.recommendation_level.replace(/_/g, " "); plRender(9, notes); setStep(6);
    const std = $("#std"); std.hidden = false;
    std.innerHTML = `<figure><img src="${capture.png}" alt="Uploaded frame"><figcaption>Uploaded frame</figcaption></figure><figure><canvas id="ov"></canvas><figcaption>Standardised + placenta ROI + attention</figcaption></figure>`;
    if (a._st) AI.drawOverlay($("#ov"), a._st, a._mask); else if (r.images?.overlay_png) $("#ov").replaceWith(Object.assign(new Image(), { src: "data:image/png;base64," + r.images.overlay_png, alt: "Overlay" }));
    App.state.lastAnalysisId = a.id; S.visitId = null;
    const go = document.createElement("a"); go.className = "btn primary"; go.href = "#results"; go.textContent = "Open AI results"; $("#pl").appendChild(go);
  };
  $("#go").addEventListener("click", () => { const c = caps.find((x) => x.id === S.selectedCapture) || caps.slice(-1)[0]; if (c) run(c); });
  $("#file").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return; const url = URL.createObjectURL(f), im = new Image(); im.src = url; await im.decode();
    const N = 384, c = document.createElement("canvas"); c.width = c.height = N; const cx = c.getContext("2d"); cx.fillStyle = "#000"; cx.fillRect(0, 0, N, N);
    const s = Math.min(N / im.width, N / im.height); cx.drawImage(im, (N - im.width * s) / 2, (N - im.height * s) / 2, im.width * s, im.height * s);
    const d = cx.getImageData(0, 0, N, N).data, img = new Float32Array(N * N), sector = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) { const r = d[4 * i], g = d[4 * i + 1], b = d[4 * i + 2]; const chroma = Math.max(Math.abs(r - g), Math.abs(g - b)); img[i] = chroma > 40 ? 0 : (r + g + b) / 765; sector[i] = img[i] > 0.02 ? 1 : 0; }
    const bl = US.boxBlur(Float32Array.from(sector), N, N, 3); for (let i = 0; i < N * N; i++) sector[i] = bl[i] > 0.3 ? 1 : 0;
    const cap = { id: Store.uid(), img, N, sector, depth_cm: 16, png: c.toDataURL("image/png"), quality: 0, patientId: S.patientId, label: "file", at: new Date().toISOString(), device_model: "file upload" };
    S.captures.push(cap); caps.push(cap); S.selectedCapture = cap.id; renderQ(); $("#go").disabled = false; App.toast("Image loaded. Press upload to analyse.");
  });
};

/* ================================================================== 6. Results */
ROUTES.results = async (m) => {
  let a = App.state.lastAnalysisId ? await App.adapter.getAnalysis(App.state.lastAnalysisId) : null;
  if (!a && App.adapter.kind === "demo") a = App.adapter.db.analyses.slice().sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  if (!a) { m.innerHTML = head("AI results", "No analysis yet", "Run a scan first.") + `<a class="btn primary" href="#scanner">Go to scanner</a>`; return; }
  const p = await App.adapter.getPatient(a.patient_id), r = a.result, t = AI.REF.risk_thresholds, b = r.biomarkers;
  const contrib = Object.entries(r.contributions || {}), maxC = Math.max(0.3, ...contrib.map(([, v]) => Math.abs(v)));
  const scoreRow = (lbl, v) => `<div class="bar-row"><span>${lbl}</span><div class="bar-track"><i style="left:0;width:${v == null ? 0 : (v * 100).toFixed(1)}%;background:${Charts.catColor(AI.category(v || 0))}"></i></div><span class="mono">${v == null ? "n/a" : fmtP(v)}</span></div>`;
  const zRow = (lbl, z, raw, unit) => { const pos = Math.max(0, Math.min(100, 50 + (z || 0) * 12.5)); return `<div class="zref"><span>${lbl}<div class="tiny muted mono">${raw ?? "-"}${unit || ""}</div></span><div class="zscale" title="z = ${z}"><b style="left:${pos}%"></b></div><span class="mono">z ${z == null ? "-" : (z > 0 ? "+" : "") + (+z).toFixed(1)}</span></div>`; };
  m.innerHTML = head("AI results dashboard", `${esc(p?.full_name || "")} <span class="mono muted" style="font-size:16px">${esc(p?.study_id || "")}</span>`, `Analysis ${fmtTime(a.created_at)} · model ${esc(a.model_version)} (${esc(a.model_mode)})`,
    `<a class="btn" href="#history">Patient history</a><button class="btn primary" id="refer">Create referral</button>`) + `
  <nav class="stepper">${["Select mother", "Select image", "Scan", "Upload", "AI analysis", "Risk detection", "Recommendation"].map((s, i) => `<div class="st ${i < 6 ? "done" : "now"}"><span class="n">${i + 1}</span>${s}</div>`).join("")}</nav>
  <section class="card"><div class="result-hero"><div style="text-align:center">${Charts.gauge(a.probability, a.category, t)}<div class="gauge-num">${fmtP(a.probability)}</div>${pill(a.category, a.category + " risk")}</div>
    <div class="stack"><div class="small muted">Estimated probability of placental abnormality consistent with placental malaria</div>
      <div class="reco ${a.recommendation_level}"><h3>${esc(r.recommendation.level.replace(/_/g, " "))}</h3><p>${esc(r.recommendation.action)}</p>${r.recommendation.notes.map((n) => `<p class="small" style="margin-top:6px">${esc(n)}</p>`).join("")}</div>
      ${(r.red_flags || []).map((f) => `<div class="flag ${f.severity}"><b>${esc(f.code.replace(/_/g, " ").toLowerCase())}</b><span>${esc(f.text)}</span></div>`).join("")}
    </div></div></section>
  <section class="grid g2">
    <div class="card"><div class="card-head"><h2>Image findings</h2><span class="small muted">quality ${(+r.image_quality || 0).toFixed(2)} · ${r.image_used ? "used in estimate" : "not used"}</span></div>
      <div class="img-pair"><figure><canvas id="raw"></canvas><figcaption>Standardised frame</figcaption></figure><figure><canvas id="ov"></canvas><figcaption>Placenta ROI (green) · attention (red)</figcaption></figure></div>
      ${b && b.roi_found ? `<div class="stack">${zRow("Placental thickness", b.thickness_z, b.thickness_mm, " mm")}${zRow("Echotexture heterogeneity", b.heterogeneity_z, b.heterogeneity)}${zRow("Calcification foci", b.calcification_z, b.calcification_fraction)}${zRow("Hypoechoic lesions", b.lesion_z, b.lesion_fraction)}
        <p class="tiny muted">Green band = within ±2 SD of reference. Reference ranges come from simulated normal placentas and must be replaced with population norms.</p></div>` : `<div class="empty">No placental ROI found. The estimate uses clinical data only.</div>`}
    </div>
    <div class="card"><h2>How the estimate was built</h2>
      <div class="stack">${scoreRow("Clinical data only", r.risk.scores.clinical_only)}${scoreRow("Image biomarkers only", r.risk.scores.image_only)}${scoreRow("Fused estimate", r.risk.scores.fusion)}</div>
      <h3 style="margin-top:6px">Main contributors <span class="small muted">(log-odds; right raises risk)</span></h3>
      <div class="stack">${contrib.length ? contrib.map(([k, v]) => `<div class="bar-row"><span>${esc(lab(k))}</span><div class="bar-track"><span class="mid"></span><i style="${v >= 0 ? `left:50%;width:${(v / maxC * 50).toFixed(1)}%;background:var(--crit)` : `left:${(50 + v / maxC * 50).toFixed(1)}%;width:${(-v / maxC * 50).toFixed(1)}%;background:var(--ok)`}"></i></div><span class="mono">${v > 0 ? "+" : ""}${v.toFixed(2)}</span></div>`).join("") : `<p class="muted small">No contributions recorded.</p>`}</div>
      <details><summary class="small">Standardisation and provenance</summary><div class="code">${esc([...(r.standardization?.steps || []), `model: ${a.model_name} ${a.model_version} (${a.model_mode})`, `latency: ${r.latency_ms} ms`].join("\n"))}</div></details>
    </div>
  </section>
  <section class="card"><div class="card-head"><h2>Clinician review</h2>${pill(a.review_status === "agree" ? "low" : a.review_status === "disagree" ? "high" : "neutral", a.review_status)}</div>
    <p class="small">Reviews are stored with the analysis and become labels for model monitoring. ${App.can("review") ? "" : "Switch to the Clinician role to review."}</p>
    <div class="row"><input id="rnote" placeholder="Note (optional)" aria-label="Review note" style="flex:1;min-width:200px" value="${esc(a.review_note || "")}"><button class="btn" id="agree" ${App.can("review") ? "" : "disabled"}>Agree</button><button class="btn danger" id="disagree" ${App.can("review") ? "" : "disabled"}>Disagree</button></div></section>
  ${DISC}`;
  // images
  if (a._st) {
    const raw = $("#raw"), M = a._st.M; raw.width = raw.height = M; const rc = raw.getContext("2d"), id = rc.createImageData(M, M);
    a._st.img.forEach((v, i) => { id.data[4 * i] = id.data[4 * i + 1] = id.data[4 * i + 2] = v * 255; id.data[4 * i + 3] = 255; }); rc.putImageData(id, 0, 0);
    AI.drawOverlay($("#ov"), a._st, a._mask);
  } else if (r.images) {
    $("#raw").replaceWith(Object.assign(new Image(), { src: "data:image/png;base64," + r.images.standardized_png, alt: "Standardised" }));
    $("#ov").replaceWith(Object.assign(new Image(), { src: "data:image/png;base64," + r.images.overlay_png, alt: "Overlay" }));
  } else { $(".img-pair").innerHTML = `<div class="empty" style="grid-column:1/-1">No image for this assessment (clinical-only).</div>`; }
  const doReview = async (st) => { await App.adapter.review(a.id, st, $("#rnote").value); App.toast("Review saved"); route(); };
  $("#agree").addEventListener("click", () => doReview("agree")); $("#disagree").addEventListener("click", () => doReview("disagree"));
  $("#refer").addEventListener("click", () => referralDialog(p, a));
};

async function referralDialog(p, a) {
  const facs = (await App.adapter.facilities()).filter((f) => f.has_ultrasound), d = $("#dlg");
  const urg = a?.recommendation_level === "urgent_referral" ? "urgent" : a?.category === "high" ? "priority" : "routine";
  const reason = a ? `AI ${a.category} risk (${fmtP(a.probability)})` + ((a.result?.red_flags || []).length ? "; " + a.result.red_flags.map((f) => f.code.toLowerCase().replace(/_/g, " ")).join(", ") : "") : "";
  d.innerHTML = `<form class="stack" id="rfm"><h2>Refer ${esc(p.full_name)}</h2>
    <label class="field" for="rf-to">Receiving facility (with ultrasound)<select id="rf-to">${facs.map((f) => `<option value="${f.id}">${esc(f.name)} · level ${f.level}</option>`).join("")}</select></label>
    <label class="field" for="rf-u">Urgency<select id="rf-u"><option value="urgent">Urgent (same day)</option><option value="priority">Priority (within 72 h)</option><option value="routine">Routine</option></select></label>
    <label class="field" for="rf-r">Reason<textarea id="rf-r" rows="3">${esc(reason)}</textarea></label>
    <div class="row between"><button class="btn" type="button" id="rf-x">Cancel</button><button class="btn primary" type="submit">Send referral</button></div></form>`;
  $("#rf-u").value = urg; d.showModal();
  $("#rf-x").addEventListener("click", () => d.close());
  $("#rfm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await App.adapter.createReferral({ patient_id: p.id, analysis_id: a?.id || null, to_facility_id: $("#rf-to").value, urgency: $("#rf-u").value, reason: $("#rf-r").value });
    d.close(); App.toast("Referral sent. The receiving facility sees it on their referral board."); updateRail();
  });
}

/* ================================================================== 7. Patient history */
ROUTES.history = async (m) => {
  const pts = await App.adapter.listPatients();
  if (!App.state.patientId || !pts.find((p) => p.id === App.state.patientId)) App.state.patientId = pts[0]?.id;
  if (!App.state.patientId) { m.innerHTML = head("Patient history", "No patients yet", "") ; return; }
  const h = await App.adapter.history(App.state.patientId), p = h.patient;
  const an = h.visits.flatMap((v) => v.analyses.map((a) => ({ ...a, ga: v.visit.gestational_age_weeks, visit: v.visit })));
  const riskPts = an.filter((a) => a.ga).map((a) => ({ x: a.ga, y: a.probability * 100, color: Charts.catColor(a.category), label: `${a.ga} wk: ${fmtP(a.probability)} (${a.category})` }));
  const hbPts = h.visits.filter((v) => v.visit.hemoglobin_g_dl && v.visit.gestational_age_weeks).map((v) => ({ x: v.visit.gestational_age_weeks, y: v.visit.hemoglobin_g_dl, label: `${v.visit.gestational_age_weeks} wk: Hb ${v.visit.hemoglobin_g_dl}` }));
  const thPts = an.filter((a) => (a.result?.biomarkers || a.biomarkers)?.thickness_mm).map((a) => { const bb = a.result?.biomarkers || a.biomarkers; return { x: a.ga, y: bb.thickness_mm, label: `${a.ga} wk: ${bb.thickness_mm} mm` }; });
  const band = Array.from({ length: 27 }, (_, i) => ({ x: 14 + i, lo: 14 + i - 12, hi: 14 + i + 12 }));
  m.innerHTML = head("Patient history", `${esc(p.full_name)} <span class="mono muted" style="font-size:16px">${esc(p.study_id)}</span>`,
    `G${p.gravidity}P${p.parity} · ${esc(p.village || "")} ${esc(p.county || "")} · ${esc(p.endemicity)} transmission · HIV ${esc(p.hiv_status)} · registered ${fmtDate(p.created_at)}`,
    `<select id="pSel" aria-label="Choose mother">${pts.map((x) => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>${esc(x.full_name)}</option>`).join("")}</select><button class="btn primary" id="nv">New visit + scan</button>`) + `
  <section class="grid g3">
    <div class="card"><h3>Risk across visits</h3><div class="chart">${Charts.line([{ color: "var(--accent)", pts: riskPts }], { yMin: 0, yMax: 100, xLabel: "gestational age (weeks)", yFmt: (v) => v.toFixed(0) + "%", hlines: [{ y: AI.REF.risk_thresholds.high * 100, label: "high", color: "var(--crit)" }, { y: AI.REF.risk_thresholds.moderate * 100, label: "moderate", color: "var(--warn)" }], aria: "Risk by gestational age" })}</div></div>
    <div class="card"><h3>Haemoglobin</h3><div class="chart">${Charts.line([{ color: "var(--accent)", pts: hbPts }], { yMin: 5, yMax: 15, xLabel: "gestational age (weeks)", hlines: [{ y: 11, label: "anaemia < 11", color: "var(--warn)" }, { y: 7, label: "severe < 7", color: "var(--crit)" }], aria: "Haemoglobin trend" })}</div></div>
    <div class="card"><h3>Placental thickness</h3><div class="chart">${thPts.length ? Charts.line([{ color: "var(--accent)", pts: thPts }], { yMin: 0, yMax: 70, xMin: 14, xMax: 40, xLabel: "gestational age (weeks)", band, aria: "Placental thickness vs gestational age" }) : `<div class="empty">No scans yet</div>`}</div><p class="tiny muted">Band: GA in mm ± 2 SD (rule-of-thumb reference)</p></div>
  </section>
  <section class="card"><h2>Timeline</h2><div class="timeline">${[
    ...h.visits.map((v) => ({ at: v.visit.visit_date, html: `<b>ANC ${esc(v.visit.setting)} visit</b> · GA ${v.visit.gestational_age_weeks ?? "?"} wk<div class="small mono muted">Hb ${v.visit.hemoglobin_g_dl ?? "-"} · RDT ${v.visit.malaria_rdt} · IPTp ${v.visit.iptp_doses} · ITN ${v.visit.itn_use ? "yes" : "no"} · BP ${v.visit.systolic_bp ?? "-"}/${v.visit.diastolic_bp ?? "-"} · SFH ${v.visit.fundal_height_cm ?? "-"}</div>
      ${v.scans.length ? `<div class="small">${v.scans.length} scan(s) · quality ${v.scans.map((s) => s.quality_score == null ? "-" : (+s.quality_score).toFixed(2)).join(", ")}</div>` : ""}
      ${v.analyses.map((a) => `<div class="row small" style="margin-top:4px">${pill(a.category, `${a.category} · ${fmtP(a.probability)}`)} <span class="muted">${a.image_used ? "image + clinical" : "clinical only"} · review: ${a.review_status}</span> <button class="btn sm ghost" data-a="${a.id}">Open</button></div>`).join("")}` })),
    ...h.referrals.map((r) => ({ at: r.created_at, html: `<b>Referral</b> to ${esc(r.to_facility_name || "")} ${pill(r.urgency === "urgent" ? "high" : r.urgency === "priority" ? "moderate" : "low", r.urgency)} <span class="pill neutral">${esc(r.status)}</span><div class="small muted">${esc(r.reason)}${r.outcome_notes ? " · outcome: " + esc(r.outcome_notes) : ""}</div>` })),
  ].sort((x, y) => String(y.at).localeCompare(String(x.at))).map((e) => `<div class="tl-item"><span class="small muted">${fmtDate(e.at)}</span><span class="dot"></span><div class="body">${e.html}</div></div>`).join("")}</div></section>${DISC}`;
  $("#pSel").addEventListener("change", (e) => { App.state.patientId = e.target.value; route(); });
  $("#nv").addEventListener("click", () => { App.state.followUp = p.id; location.hash = "register"; });
  $$("[data-a]").forEach((b) => b.addEventListener("click", () => { App.state.lastAnalysisId = b.dataset.a; location.hash = "results"; }));
};

/* ================================================================== 8. Referrals */
ROUTES.referrals = async (m) => {
  const refs = await App.adapter.listReferrals();
  const cols = [["pending", "Pending"], ["acknowledged", "Acknowledged"], ["in_transit", "In transit"], ["arrived", "Arrived"], ["completed", "Completed"]];
  const next = { pending: "acknowledged", acknowledged: "in_transit", in_transit: "arrived", arrived: "completed" };
  const open = refs.filter((r) => !["completed", "cancelled"].includes(r.status));
  const ack = refs.filter((r) => r.status !== "pending").map((r) => (new Date(r.updated_at) - new Date(r.created_at)) / 36e5).sort((a, b) => a - b);
  m.innerHTML = head("Referral dashboard", "Referrals", App.can("referralUpdate") ? "Move each mother along as she reaches care. Every change is written to the audit log." : "Track referrals you sent. Receiving clinicians update the status.") + `
  <section class="grid g4"><div class="kpi crit"><span class="v">${open.filter((r) => r.urgency === "urgent").length}</span><span class="l">urgent and still open</span></div>
    <div class="kpi warn"><span class="v">${open.length}</span><span class="l">open referrals</span></div>
    <div class="kpi"><span class="v">${ack.length ? ack[Math.floor(ack.length / 2)].toFixed(0) + " h" : "-"}</span><span class="l">median time to last update</span></div>
    <div class="kpi ok"><span class="v">${refs.filter((r) => r.status === "completed").length}</span><span class="l">completed</span></div></section>
  <section class="kanban">${cols.map(([k, l]) => { const list = refs.filter((r) => r.status === k); return `<div class="col"><h3>${l}<span class="mono">${list.length}</span></h3>${list.map((r) => `
    <div class="rcard ${r.urgency}"><div class="row between"><b>${esc(r.patient_name || r.patient_study_id || "")}</b>${pill(r.urgency === "urgent" ? "high" : r.urgency === "priority" ? "moderate" : "low", r.urgency)}</div>
      <div class="tiny muted">${esc(r.patient_study_id || "")} → ${esc(r.to_facility_name || "")}</div><div>${esc(r.reason)}</div>${r.outcome_notes ? `<div class="tiny">Outcome: ${esc(r.outcome_notes)}</div>` : ""}
      <div class="tiny muted">sent ${fmtTime(r.created_at)}</div>
      ${next[k] ? `<button class="btn sm" data-r="${r.id}" data-s="${next[k]}" ${App.can("referralUpdate") ? "" : "disabled title='Clinician role required'"}>Mark ${next[k].replace("_", " ")}</button>` : ""}</div>`).join("") || `<div class="tiny muted">None</div>`}</div>`; }).join("")}</section>
  ${App.can("referralUpdate") ? "" : `<p class="small muted">Switch to the Clinician role in the left rail to update statuses.</p>`}`;
  $$("[data-r]").forEach((b) => b.addEventListener("click", async () => {
    let notes = null; if (b.dataset.s === "completed") notes = "Seen by clinician; plan documented in facility record";
    await App.adapter.updateReferral(b.dataset.r, b.dataset.s, notes); updateRail(); route();
  }));
};

/* ================================================================== 9. Administrator */
ROUTES.admin = async (m) => {
  if (!App.can("admin")) {
    m.innerHTML = head("Administrator dashboard", "Administrator role required", "Role-based access control blocks this page for your current role. Switch to Admin in the left rail to continue.") +
      `<div class="card"><h3>Permission matrix</h3>${permTable()}</div>`; return;
  }
  const [dash, users, logs, models, refs] = await Promise.all([App.adapter.dashboard(), App.adapter.users(), App.adapter.auditLog(), App.adapter.models(), App.adapter.listReferrals()]);
  const facs = await App.adapter.facilities();
  const qs = App.adapter.kind === "demo" ? App.adapter.db.scans.map((s) => s.quality_score).filter((x) => x != null) : [];
  const metrics = models.find((x) => x.metrics)?.metrics;
  m.innerHTML = head("Administrator dashboard", "System overview", "Users, model registry, data quality and the tamper-evident audit trail.") + `
  <section class="grid g4">
    <div class="kpi"><span class="v">${dash.patients}</span><span class="l">patients</span></div><div class="kpi"><span class="v">${dash.analyses}</span><span class="l">AI analyses</span></div>
    <div class="kpi warn"><span class="v">${dash.pending_reviews}</span><span class="l">analyses awaiting clinician review</span></div><div class="kpi ok"><span class="v">${logs.length}</span><span class="l">audit events</span></div></section>
  <section class="grid g2">
    <div class="card"><div class="card-head"><h2>Model registry</h2></div><div class="table-wrap"><table><thead><tr><th>Model</th><th>Version</th><th>Mode</th><th>Status</th></tr></thead><tbody>
      ${models.map((x) => `<tr><td>${esc(x.name)}</td><td class="mono small">${esc(x.version)}</td><td>${esc(x.mode)}</td><td>${pill(x.status === "active" ? "low" : "neutral", x.status)}</td></tr>`).join("")}</tbody></table></div>
      ${metrics ? `<h3>Shadow model, synthetic test set</h3><div class="table-wrap"><table><thead><tr><th>Model</th><th>AUROC</th><th>AUPRC</th><th>ECE</th><th>Shifted-site AUROC</th></tr></thead><tbody>${Object.entries(metrics.test).map(([k, v]) => `<tr><td class="small">${esc(k.replace(/_/g, " "))}</td><td class="mono">${v.auroc.toFixed(3)}</td><td class="mono">${v.auprc.toFixed(3)}</td><td class="mono">${v.ece.toFixed(3)}</td><td class="mono">${metrics.shift[k].auroc.toFixed(3)}</td></tr>`).join("")}</tbody></table></div>
      <p class="tiny muted">Synthetic data built to contain the signal, so these numbers only show the pipeline works end to end. They say nothing about clinical accuracy. Segmentation Dice ${metrics.seg_dice?.toFixed(3) ?? "-"}.</p>` : ""}</div>
    <div class="card"><h2>Data quality monitor</h2><p class="small muted">Image quality of scans uploaded in this session. A drift toward low quality flags training needs or device problems.</p>
      <div class="chart">${qs.length ? Charts.hist(qs, 10, 0, 1, "Scan quality distribution") : `<div class="empty">No scans uploaded in this session yet.</div>`}</div>
      <div class="small">Risk mix at last assessment: ${Object.entries(dash.risk_distribution).map(([k, v]) => pill(k, `${k} ${v}`)).join(" ")}</div>
      <div class="small">Referrals: ${Object.entries(dash.referrals_by_status).map(([k, v]) => `<span class="pill neutral">${esc(k)} ${v}</span>`).join(" ")}</div></div>
  </section>
  <section class="grid g2">
    <div class="card"><h2>Users</h2><div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Facility</th><th>Last login</th></tr></thead><tbody>
      ${users.map((u) => `<tr><td>${esc(u.full_name)}<div class="tiny muted">${esc(u.email)}</div></td><td>${esc(u.role)}</td><td class="small">${esc(facs.find((f) => f.id === u.facility_id)?.name || "-")}</td><td class="small">${fmtTime(u.last_login)}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><h2>Permission matrix</h2>${permTable()}</div>
  </section>
  <section class="card"><div class="card-head"><h2>Audit trail</h2><div class="row"><span id="chain" class="small"></span><button class="btn sm" id="verify">Verify hash chain</button></div></div>
    <div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Resource</th><th>Detail</th><th>Hash</th></tr></thead><tbody>
    ${logs.slice(0, 60).map((l) => `<tr><td class="small">${fmtTime(l.timestamp)}</td><td class="small">${esc(l.user_role || "")}</td><td class="mono small">${esc(l.action)}</td><td class="small">${esc(l.resource_type || "")}</td><td class="tiny mono">${esc(JSON.stringify(l.detail || {})).slice(0, 80)}</td><td class="hash">${esc(String(l.hash).slice(0, 10))}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">No events yet. Register, scan or refer to generate entries.</td></tr>`}</tbody></table></div></section>`;
  $("#verify").addEventListener("click", async () => {
    if (App.adapter.kind !== "demo") { try { const v = await App.adapter.req("/api/v1/audit/verify"); $("#chain").innerHTML = v.valid ? pill("low", `valid · ${v.entries_checked} entries`) : pill("high", "broken at " + v.broken_at_id); } catch (e) { $("#chain").textContent = e.message; } return; }
    const chain = App.adapter.db.audit.slice().reverse(); let prev = "0".repeat(16), ok = true;
    for (const e of chain) { const { hash, ...rest } = e; if (e.prev_hash !== prev || (await App.adapter.hash(JSON.stringify(rest))) !== hash) { ok = false; break; } prev = hash; }
    $("#chain").innerHTML = ok ? pill("low", `valid · ${chain.length} ${chain.length === 1 ? "entry" : "entries"}`) : pill("high", "chain broken");
  });
};
function permTable() {
  const rows = [["Register mothers, record visits", 1, 1, 1, 0], ["Upload scans, run AI", 1, 1, 1, 0], ["Create referrals", 1, 1, 1, 0], ["Review AI results", 0, 1, 1, 0], ["Update referral status", 0, 1, 1, 0],
    ["Manage users and models", 0, 0, 1, 0], ["Read audit log", 0, 0, 1, 0], ["De-identified research export", 0, 0, 1, 1]];
  return `<div class="table-wrap"><table><thead><tr><th>Action</th><th>CHW</th><th>Clinician</th><th>Admin</th><th>Researcher</th></tr></thead><tbody>${rows.map(([a, ...r]) => `<tr><td class="small">${a}</td>${r.map((x) => `<td>${x ? "✓" : "<span class='muted'>-</span>"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/* ------------------------------------------------------------------ boot */
window.addEventListener("hashchange", route);
renderShell(); route();
