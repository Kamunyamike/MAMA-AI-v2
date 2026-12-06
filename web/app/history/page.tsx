"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { LineChart } from "@/components/charts";
import { PatientPicker, usePatientId } from "@/components/PatientPicker";
import { Button, Card, catColor, Disclaimer, fmtDate, fmtP, PageHeader, Pill } from "@/components/ui";
import { REF } from "@/lib/analysis";
import type { History } from "@/lib/types";

function Inner() {
  const { store, version } = useApp();
  const [id, pts] = usePatientId(useSearchParams().get("id"));
  const [h, setH] = useState<History | null>(null);
  useEffect(() => { if (id) store.history(id).then(setH); }, [id, store, version]);
  if (!h) return <PageHeader eyebrow="Patient history" title="Loading…" />;
  const p = h.patient;
  const an = h.visits.flatMap((v) => v.analyses.map((a) => ({ a, ga: v.visit.gestational_age_weeks ?? 0 })));
  const risk = an.filter((x) => x.ga).map(({ a, ga }) => ({ x: ga, y: a.probability * 100, color: catColor(a.category), label: `${ga} wk: ${fmtP(a.probability)}` }));
  const hb = h.visits.filter((v) => v.visit.hemoglobin_g_dl && v.visit.gestational_age_weeks).map((v) => ({ x: v.visit.gestational_age_weeks!, y: v.visit.hemoglobin_g_dl! }));
  const th = an.filter(({ a }) => a.result.biomarkers?.thickness_mm).map(({ a, ga }) => ({ x: ga, y: a.result.biomarkers!.thickness_mm! }));
  const band = Array.from({ length: 27 }, (_, i) => ({ x: 14 + i, lo: 2 + i, hi: 26 + i }));
  const events = [
    ...h.visits.map((v) => ({ at: v.visit.visit_date, node: <>
      <b>ANC {v.visit.setting} visit</b> · GA {v.visit.gestational_age_weeks ?? "?"} wk
      <div className="num text-xs text-ink-3">Hb {v.visit.hemoglobin_g_dl ?? "-"} · RDT {v.visit.malaria_rdt} · IPTp {v.visit.iptp_doses} · ITN {v.visit.itn_use ? "yes" : "no"} · BP {v.visit.systolic_bp ?? "-"}/{v.visit.diastolic_bp ?? "-"} · SFH {v.visit.fundal_height_cm ?? "-"}</div>
      {v.scans.length > 0 && <div className="text-sm">{v.scans.length} scan(s) · quality {v.scans.map((s) => s.quality_score?.toFixed(2) ?? "-").join(", ")}</div>}
      {v.analyses.map((a) => <div key={a.id} className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Pill tone={a.category}>{a.category} · {fmtP(a.probability)}</Pill><span className="text-ink-3">{a.image_used ? "image + clinical" : "clinical only"} · review {a.review_status}</span><Button size="sm" variant="ghost" href={`/risk/?a=${a.id}`}>Open</Button></div>)}
    </> })),
    ...h.referrals.map((r) => ({ at: r.created_at, node: <><b>Referral</b> to {r.to_facility_name} <Pill tone={r.urgency === "urgent" ? "high" : r.urgency === "priority" ? "moderate" : "low"}>{r.urgency}</Pill> <Pill>{r.status.replace("_", " ")}</Pill>
      <div className="text-sm text-ink-3">{r.reason}{r.outcome_notes ? ` · outcome: ${r.outcome_notes}` : ""}</div></> })),
  ].sort((x, y) => y.at.localeCompare(x.at));
  return (
    <>
      <PageHeader eyebrow="Patient history" title={<>{p.full_name} <span className="num text-base font-normal text-ink-3">{p.study_id}</span></>}
        desc={`G${p.gravidity}P${p.parity} · ${p.endemicity} transmission · registered ${fmtDate(p.created_at)}`}
        actions={<><PatientPicker pts={pts} id={id} path="/history/" /><Button href={`/register/?patient=${p.id}`} variant="primary">New visit + scan</Button></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Risk across visits"><LineChart aria="Risk by gestational age" series={[{ color: "rgb(var(--accent))", pts: risk }]} yMin={0} yMax={100} xLabel="gestational age (weeks)" yFmt={(v) => v.toFixed(0) + "%"}
          hlines={[{ y: REF.risk_thresholds.high * 100, label: "high", color: "rgb(var(--crit))" }, { y: REF.risk_thresholds.moderate * 100, label: "moderate", color: "rgb(var(--warn))" }]} /></Card>
        <Card title="Haemoglobin"><LineChart aria="Haemoglobin trend" series={[{ color: "rgb(var(--accent))", pts: hb }]} yMin={5} yMax={15} xLabel="gestational age (weeks)"
          hlines={[{ y: 11, label: "anaemia < 11", color: "rgb(var(--warn))" }, { y: 7, label: "severe < 7", color: "rgb(var(--crit))" }]} /></Card>
        <Card title="Placental thickness">{th.length ? <LineChart aria="Placental thickness vs gestational age" series={[{ color: "rgb(var(--accent))", pts: th }]} yMin={0} yMax={70} xMin={14} xMax={40} xLabel="gestational age (weeks)" band={band} />
          : <p className="text-sm text-ink-3">No scans yet.</p>}<p className="text-xs text-ink-3">Band: GA in mm ± 2 SD (rule-of-thumb reference)</p></Card>
      </div>
      <Card title="Timeline">
        <ol className="flex flex-col">{events.map((e, i) => <li key={i} className="grid grid-cols-[110px_14px_minmax(0,1fr)] gap-2.5 pb-4"><span className="text-sm text-ink-3">{fmtDate(e.at)}</span><span className="mt-1.5 h-3 w-3 rounded-full bg-accent" /><div>{e.node}</div></li>)}</ol>
      </Card>
      <Disclaimer />
    </>
  );
}
export default function HistoryPage() { return <Suspense><Inner /></Suspense>; }
