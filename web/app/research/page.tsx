"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Button, Card, Disclaimer, fmtDate, Kpi, PageHeader, Pill, Table } from "@/components/ui";
import type { AnnotationTask, DatasetEntry, Enrolment, ModelEvaluation, Patient, Study } from "@/lib/types";

const accessTone = { open: "low", registration: "accent", request: "moderate", restricted: "high" } as const;

export default function Research() {
  const { store, version, can, toast, bump } = useApp();
  const [studies, setStudies] = useState<Study[]>([]); const [sel, setSel] = useState<string>(""); const [enr, setEnr] = useState<Enrolment[]>([]);
  const [ds, setDs] = useState<DatasetEntry[]>([]); const [tasks, setTasks] = useState<AnnotationTask[]>([]); const [ev, setEv] = useState<ModelEvaluation[]>([]); const [pts, setPts] = useState<Patient[]>([]);
  const [enrolPid, setEnrolPid] = useState("");
  useEffect(() => { if (!can("research")) return;
    Promise.all([store.studies(), store.datasets(), store.annotationTasks(), store.evaluations(), store.listPatients().catch(() => [])]).then(([s, d, t, e, p]) => { setStudies(s); setDs(d); setTasks(t); setEv(e); setPts(p); if (s[0] && !s.find((x) => x.id === sel)) setSel(s[0].id); });
  }, [store, version, can]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (can("research") && sel) store.enrolments(sel).then(setEnr).catch(() => setEnr([])); }, [sel, store, version, can]);
  if (!can("research")) return <PageHeader eyebrow="Research dashboard" title="Researcher or admin role required" desc="Switch to Research in the left rail. Researchers see de-identified data only." />;
  const study = studies.find((s) => s.id === sel);
  const tCount = (s: AnnotationTask["status"]) => tasks.filter((t) => t.status === s).length;
  const agree = tasks.map((t) => t.agreement).filter((x): x is number => x != null);
  const test = ev.filter((e) => e.split === "test"), shift = ev.filter((e) => e.split === "shift");
  return (
    <>
      <PageHeader eyebrow="Research dashboard" title="Studies, data and models" desc="Study enrolment, the ranked dataset registry, annotation progress and model evaluations. Everything the thesis and the KEMRI study need to stay reproducible." />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={studies.length} label="studies registered" />
        <Kpi value={study ? `${study.enrolled ?? enr.length} / ${study.target_enrolment}` : "-"} label={`enrolled in ${study?.code ?? ""}`} />
        <Kpi value={`${tCount("adjudicated")} / ${tasks.length}`} tone="ok" label="annotation tasks adjudicated" sub={agree.length ? `mean inter-rater Dice ${(agree.reduce((a, b) => a + b, 0) / agree.length).toFixed(2)}` : undefined} />
        <Kpi value={ds.filter((d) => d.status === "approved").length} tone="warn" label="datasets approved for use" />
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Studies" className="lg:col-span-2">
          <Table head={["Code", "Title", "Status", "Enrolment", "Start"]}>{studies.map((s) => (
            <tr key={s.id} className={s.id === sel ? "bg-accent-soft/60" : "cursor-pointer"} onClick={() => setSel(s.id)}>
              <td className="num text-xs font-semibold">{s.code}</td><td className="text-sm">{s.title}<div className="text-xs text-ink-3">PI: {s.pi_name} · ethics: {s.ethics_ref ?? "not yet submitted"}</div></td>
              <td><Pill tone={s.status === "recruiting" ? "low" : s.status === "approved" ? "accent" : "neutral"}>{s.status}</Pill></td>
              <td><div className="h-2 w-24 rounded bg-surface-2"><i className="block h-full rounded bg-accent" style={{ width: `${Math.min(100, (100 * (s.enrolled ?? 0)) / s.target_enrolment)}%` }} /></div><span className="num text-xs">{s.enrolled ?? 0}/{s.target_enrolment}</span></td>
              <td className="text-sm">{fmtDate(s.start_date)}</td></tr>))}
          </Table>
        </Card>
        <Card title={`Enrol into ${study?.code ?? ""}`}>
          <p className="text-sm text-ink-3">Requires recorded study-specific consent (version shown). Enrolment is audited.</p>
          <select aria-label="Mother to enrol" value={enrolPid} onChange={(e) => setEnrolPid(e.target.value)}><option value="">Choose a mother…</option>{pts.filter((p) => !enr.some((e) => e.patient_id === p.id)).slice(0, 40).map((p) => <option key={p.id} value={p.id}>{p.study_id}</option>)}</select>
          <div><Button variant="primary" disabled={!enrolPid} onClick={async () => { try { await store.enrol(sel, enrolPid, "v1.0-2026-11"); toast("Enrolled"); setEnrolPid(""); bump(); } catch (x) { toast((x as Error).message); } }}>Enrol (consent v1.0)</Button></div>
          <p className="text-xs text-ink-3">{enr.length} enrolled · {enr.filter((e) => e.status === "withdrawn").length} withdrawn</p>
        </Card>
      </div>
      <Card title="Dataset registry" aside="ranked 1 = most suitable for MAMA-AI">
        <Table head={["#", "Dataset", "Modality / labels", "Size", "Access", "Licence", "Role", "Status"]}>{ds.map((d) => (
          <tr key={d.id}><td className="num font-semibold">{d.rank}</td>
            <td className="text-sm">{d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="font-semibold">{d.name}</a> : <b>{d.name}</b>}<div className="text-xs text-ink-3">{d.source}</div></td>
            <td className="text-xs">{d.modality}<div className="text-ink-3">{d.labels}</div></td>
            <td className="num text-xs">{d.images ? `${d.images.toLocaleString()} img` : ""}{d.records ? <div>{d.records.toLocaleString()} rec</div> : null}{!d.images && !d.records ? "see report" : ""}</td>
            <td><Pill tone={accessTone[d.access]}>{d.access}</Pill></td><td className="text-xs">{d.licence}</td><td className="text-xs">{d.role}</td>
            <td><Pill tone={d.status === "approved" || d.status === "in_use" ? "low" : d.status === "rejected" ? "high" : "neutral"}>{d.status}</Pill></td></tr>))}
        </Table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Annotation workflow" aside="placental masks, two annotators + adjudication">
          <div className="grid grid-cols-4 gap-2 text-center text-sm">{(["open", "in_progress", "submitted", "adjudicated"] as const).map((s) => <div key={s} className="rounded-lg bg-surface-2 p-2"><div className="num text-xl font-semibold">{tCount(s)}</div><div className="text-xs text-ink-3">{s.replace("_", " ")}</div></div>)}</div>
          <Table head={["Scan", "Task", "Assignee", "Status", "Dice"]}>{tasks.slice(0, 8).map((t) => <tr key={t.id}><td className="num text-xs">{t.patient_study_id}</td><td className="text-xs">{t.task_type.replace("_", " ")}</td><td className="text-xs">{t.assignee ?? "unassigned"}</td><td><Pill>{t.status.replace("_", " ")}</Pill></td><td className="num text-xs">{t.agreement ?? "-"}</td></tr>)}</Table>
        </Card>
        <Card title="Model evaluations" aside={<Pill tone="moderate">synthetic data only</Pill>}>
          <Table head={["Model", "Test AUROC", "95% CI", "ECE", "Shifted site"]}>{test.map((e) => { const s = shift.find((x) => x.model_name === e.model_name); const ci = e.metrics.auroc_ci95 as unknown as number[] | undefined; return (
            <tr key={e.id}><td className="text-sm">{e.model_name.replace(/_/g, " ")}</td><td className="num">{e.metrics.auroc.toFixed(3)}</td><td className="num text-xs">{ci ? `${ci[0].toFixed(2)}–${ci[1].toFixed(2)}` : "-"}</td><td className="num">{e.metrics.ece.toFixed(3)}</td><td className="num">{s?.metrics.auroc.toFixed(3) ?? "-"}</td></tr>); })}</Table>
          <p className="text-xs text-ink-3">The generator was built to contain this signal, so these numbers verify the pipeline, not clinical accuracy. Real evaluations will be registered here per dataset and split.</p>
        </Card>
      </div>
      <Disclaimer />
    </>
  );
}
