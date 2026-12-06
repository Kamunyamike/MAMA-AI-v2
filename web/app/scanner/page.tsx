"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { ReferralForm } from "@/components/ReferralForm";
import { RiskDetail, RiskSummary } from "@/components/RiskResult";
import { PhenotypeThumb, ScannerConsole } from "@/components/ScannerConsole";
import { Button, Card, cx, Disclaimer, PageHeader, Pill, Stepper } from "@/components/ui";
import { simulateOutcome } from "@/lib/store";
import type { Analysis, CaptureRecord, History, Patient, Referral } from "@/lib/types";
import { LIBRARY, type Phenotype } from "@/lib/ultrasound";

const PIPE = ["Package frame + SHA-256 checksum", "Encrypted transfer (TLS 1.3)", "Store in image layer (content-addressed)", "Standardise: crop, normalise, despeckle",
  "Image quality gate", "Placenta segmentation (ROI)", "Quantitative biomarkers", "Multimodal risk model", "Red-flag rules + recommendation"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ScannerPage() {
  const { store, sim, setSim, toast, bump, version, can } = useApp();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [hist, setHist] = useState<History | null>(null);
  const [pipe, setPipe] = useState<{ k: number; notes: Record<number, string> } | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [referral, setReferral] = useState<Referral | null>(null);
  const [outcomeBusy, setOutcomeBusy] = useState(false);

  useEffect(() => { store.listPatients().then((p) => { const ex = p.filter((x) => store.kind === "api" || !x.id.startsWith("b") || x.id === sim.patientId); setPatients(ex.length ? ex : p); if (!sim.patientId && p[0]) setSim({ patientId: p[0].id }); }); }, [store, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const patient = patients.find((p) => p.id === sim.patientId) ?? null;
  useEffect(() => { if (patient) store.history(patient.id).then(setHist); else setHist(null); }, [patient, store, version]);
  const lastVisit = hist?.visits.slice(-1)[0]?.visit;
  const ga = lastVisit?.gestational_age_weeks ?? 28;

  const phenotype: Phenotype = useMemo(() => {
    if (sim.preset !== "patient") return { ...LIBRARY.find((l) => l.id === sim.preset)!.ph };
    if (patient?._ph) return { ...patient._ph };
    const seed = [...(patient?.id ?? "x")].reduce((a, c) => a + c.charCodeAt(0), 0);
    return { thickness_mm: Math.round(ga), heterogeneity: 0.3, calcification_density: 0.3, lesion_burden: 0.02, seed };
  }, [sim.preset, patient, ga]);

  const caps = sim.captures.filter((c) => c.patientId === sim.patientId);
  const selected = caps.find((c) => c.id === sim.selectedCapture) ?? caps.slice(-1)[0];
  const step = referral?.outcome ? 7 : referral ? 7 : analysis ? 6 : pipe ? 3 : caps.length ? 3 : 2;

  const onCapture = useCallback((c: CaptureRecord) => { setSim({ captures: [...sim.captures, c], selectedCapture: c.id }); toast(`Captured frame (quality ${c.quality.toFixed(2)})`); }, [sim.captures, setSim, toast]);

  const run = async (cap: CaptureRecord) => {
    if (!patient) return;
    setAnalysis(null); setReferral(null);
    const notes: Record<number, string> = {};
    let vid = lastVisit?.id;
    if (!vid) vid = (await store.createVisit(patient.id, { gestational_age_weeks: 28 })).id;
    setPipe({ k: 0, notes }); await wait(350); notes[0] = `${Math.round(cap.png.length / 1365)} KB`;
    setPipe({ k: 1, notes: { ...notes } });
    const scan = await store.uploadScan(vid, cap); await wait(400);
    notes[1] = "ok"; notes[2] = scan.sha256.slice(0, 10) + "…"; setPipe({ k: 3, notes: { ...notes } }); await wait(300);
    const a = await store.runAnalysis(vid, scan.id), r = a.result;
    notes[3] = `${r.standardization?.steps.length ?? 0} steps`; setPipe({ k: 4, notes: { ...notes } }); await wait(280);
    notes[4] = `q ${(r.image_quality ?? 0).toFixed(2)} ${r.image_used ? "pass" : "fail"}`; setPipe({ k: 5, notes: { ...notes } }); await wait(280);
    notes[5] = r.biomarkers?.roi_found ? `area ${Math.round((r.biomarkers.area_fraction ?? 0) * 100)}% of sector` : "not found"; setPipe({ k: 6, notes: { ...notes } }); await wait(250);
    notes[6] = r.biomarkers?.thickness_mm ? `${r.biomarkers.thickness_mm} mm` : "-"; setPipe({ k: 7, notes: { ...notes } }); await wait(280);
    notes[7] = `${Math.round(a.probability * 100)}%`; notes[8] = a.recommendation_level.replace(/_/g, " "); setPipe({ k: 9, notes: { ...notes } });
    setAnalysis(a); setSim({ lastAnalysisId: a.id }); bump();
    setTimeout(() => document.getElementById("risk")?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const onFile = async (f: File) => {
    const url = URL.createObjectURL(f), im = new Image(); im.src = url; await im.decode();
    const n = 384, c = document.createElement("canvas"); c.width = c.height = n;
    const cx2 = c.getContext("2d")!; cx2.fillStyle = "#000"; cx2.fillRect(0, 0, n, n);
    const s = Math.min(n / im.width, n / im.height); cx2.drawImage(im, (n - im.width * s) / 2, (n - im.height * s) / 2, im.width * s, im.height * s);
    const d = cx2.getImageData(0, 0, n, n).data, img = new Float32Array(n * n), sector = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) { const r = d[4 * i], g = d[4 * i + 1], b = d[4 * i + 2]; img[i] = Math.max(Math.abs(r - g), Math.abs(g - b)) > 40 ? 0 : (r + g + b) / 765; sector[i] = img[i] > 0.02 ? 1 : 0; }
    const cap: CaptureRecord = { id: crypto.randomUUID(), img, N: n, sector, depth_cm: 16, png: c.toDataURL("image/png"), quality: 0, patientId: sim.patientId!, label: "file", at: new Date().toISOString(), device_model: "file upload" };
    setSim({ captures: [...sim.captures, cap], selectedCapture: cap.id }); toast("Image loaded. Upload and analyse it below.");
  };

  const simulateReferralOutcome = async () => {
    if (!referral) return;
    setOutcomeBusy(true);
    const outcome = simulateOutcome(referral, analysis ?? undefined);
    for (const st of ["acknowledged", "in_transit", "arrived"] as const) { await store.updateReferral(referral.id, st); setReferral({ ...referral, status: st }); await wait(450); }
    const done = await store.updateReferral(referral.id, "completed", "Seen at receiving facility (simulated)", outcome);
    setReferral({ ...done, outcome }); setOutcomeBusy(false); bump();
  };

  return (
    <>
      <PageHeader eyebrow="Virtual ultrasound simulator" title="Scan-to-Insight simulation"
        desc="Mimics a handheld convex probe on a phone. Select a mother and an image source, sweep until the quality bar is green, then upload. The AI analysis, risk assessment, recommendation and a simulated referral outcome follow." />
      <Stepper current={step} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="1 · Select patient">
          <select aria-label="Select patient" value={sim.patientId ?? ""} onChange={(e) => { setSim({ patientId: e.target.value }); setAnalysis(null); setPipe(null); setReferral(null); }}>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.study_id}</option>)}
          </select>
          {patient && <div className="text-sm">
            {patient._story && <p>{patient._story}</p>}
            <p className="text-ink-3">G{patient.gravidity}P{patient.parity} · {patient.endemicity} transmission · HIV {patient.hiv_status}</p>
            {lastVisit ? <p className="num mt-1.5 text-xs">GA {lastVisit.gestational_age_weeks ?? "?"} wk · Hb {lastVisit.hemoglobin_g_dl ?? "?"} · RDT {lastVisit.malaria_rdt} · IPTp {lastVisit.iptp_doses}</p>
              : <p className="text-xs text-warn">No visit recorded yet; one is created at upload.</p>}
          </div>}
        </Card>
        <Card title="2 · Select ultrasound image" aside="simulated anatomy" className="lg:col-span-2">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5">
            {[{ id: "patient", name: "This mother's placenta", note: "Hidden phenotype of the selected example", ph: phenotype }, ...LIBRARY].map((d) => (
              <button key={d.id} type="button" aria-pressed={sim.preset === d.id} onClick={() => setSim({ preset: d.id })}
                className={cx("flex flex-col gap-1.5 rounded-lg border bg-surface p-2 text-left text-[12.5px]", sim.preset === d.id ? "border-accent ring-2 ring-accent-soft" : "border-line")}>
                <PhenotypeThumb ph={d.id === "patient" ? phenotype : d.ph} /><b>{d.name}</b><span className="text-[11.5px] text-ink-3">{d.note}{"ga" in d ? ` · ${d.ga} wk` : ""}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>
      {!patient && patients.length === 0 && <Card title="3 · Perform scan"><p className="text-sm text-ink-2">No mothers are registered on this server yet. <Link href="/register/" className="font-semibold">Register a mother</Link> first; she will be selected here automatically.</p></Card>}
      {patient && <ScannerConsole phenotype={phenotype} ga={ga} patientLabel={patient.study_id} patientId={patient.id} onCapture={onCapture}
        captures={sim.captures} selected={selected?.id ?? null} onSelect={(id) => setSim({ selectedCapture: id })} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="4 · Upload scan">
          <p className="text-sm text-ink-2">{selected ? `Selected frame: ${selected.label}, quality ${selected.quality.toFixed(2)}` : "Capture a frame first, or load an image file."}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!selected || !can("scan")} onClick={() => selected && run(selected)} testId="upload-analyse">Upload and run AI analysis</Button>
          </div>
          <label htmlFor="file" className="flex flex-col gap-1 text-[13px] font-semibold text-ink-2">Or load an image file (PNG/JPEG)
            <input id="file" type="file" accept="image/png,image/jpeg" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <span className="font-normal text-ink-3">Real images go through reference heuristics tuned on simulated anterior placentas; treat any output as a software demonstration.</span></label>
        </Card>
        <Card title="5 · AI pipeline">
          <ol className="flex flex-col gap-1.5 text-[13px]" data-testid="pipeline">
            {PIPE.map((s, i) => {
              const k = pipe?.k ?? -1, state = i < k ? "done" : i === k ? "run" : "todo";
              return <li key={s} className={cx("grid grid-cols-[18px_1fr_auto] items-center gap-2", state === "todo" ? "text-ink-3" : state === "run" ? "font-semibold text-accent" : "text-ink")}>
                <span className={cx("h-4 w-4 rounded-full border-2", state === "done" ? "border-ok bg-ok" : state === "run" ? "animate-[spin_.8s_linear_infinite] border-current border-t-transparent" : "border-current")} />
                <span>{s}</span><span className="num text-[11.5px] text-ink-3">{pipe?.notes[i] ?? ""}</span></li>;
            })}
          </ol>
        </Card>
      </div>
      {analysis && (
        <div id="risk" className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">6 · Risk assessment</h2>
          <RiskSummary a={analysis} />
          <RiskDetail a={analysis} />
          <h2 className="text-xl font-semibold">7 · Recommendation and referral</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={referral ? "Referral sent" : analysis.recommendation_level === "routine" ? "No referral needed" : "Create referral"}>
              {referral ? <div className="text-sm"><p><b>{referral.to_facility_name}</b> · <Pill tone={referral.urgency === "urgent" ? "high" : referral.urgency === "priority" ? "moderate" : "low"}>{referral.urgency}</Pill> · status <b data-testid="ref-status">{referral.status.replace("_", " ")}</b></p><p className="mt-1 text-ink-3">{referral.reason}</p></div>
                : analysis.recommendation_level === "routine" ? <div className="flex flex-col gap-2 text-sm"><p>Routine follow-up at the next ANC contact. You can still refer if your judgement differs.</p><details><summary className="cursor-pointer">Refer anyway</summary><div className="mt-2"><ReferralForm patient={patient!} analysis={analysis} onDone={setReferral} /></div></details></div>
                  : <ReferralForm patient={patient!} analysis={analysis} onDone={setReferral} />}
            </Card>
            <Card title="8 · Referral outcome">
              {!referral ? <p className="text-sm text-ink-3">Send a referral to simulate what happens at the receiving facility.</p>
                : !referral.outcome ? <div className="flex flex-col gap-2 text-sm"><p>Walk the referral through acknowledgement, transport and arrival, then generate a simulated facility outcome.</p>
                  <div><Button variant="primary" disabled={outcomeBusy} onClick={simulateReferralOutcome} testId="simulate-outcome">{outcomeBusy ? "Simulating…" : "Simulate referral outcome"}</Button></div></div>
                : <div className="flex flex-col gap-2 text-sm" data-testid="outcome">
                    <Pill tone="accent">SIMULATED OUTCOME, not clinical data</Pill>
                    <p><b>{referral.outcome.disposition}</b> · seen by {referral.outcome.seen_by} · arrived after {referral.outcome.days_to_arrival} day(s)</p>
                    <div><b>Tests:</b> {referral.outcome.tests.join("; ")}</div>
                    <div><b>Findings:</b> {referral.outcome.findings.join("; ")}</div>
                    <div><b>Management:</b> {referral.outcome.management.join("; ")}</div>
                    <p className="text-ink-3">In the clinical study this step is replaced by the clinician&apos;s real outcome entry, which becomes a training and monitoring label.</p>
                  </div>}
            </Card>
          </div>
        </div>
      )}
      <Disclaimer />
    </>
  );
}
