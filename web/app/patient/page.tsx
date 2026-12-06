"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { PatientPicker, usePatientId } from "@/components/PatientPicker";
import { Button, Card, Disclaimer, fmtDate, fmtP, Kpi, PageHeader, Pill } from "@/components/ui";
import type { Analysis, History } from "@/lib/types";

function Inner() {
  const { store, version } = useApp();
  const [id, pts] = usePatientId(useSearchParams().get("id"));
  const [h, setH] = useState<History | null>(null); const [a, setA] = useState<Analysis | undefined>();
  useEffect(() => { if (id) { store.history(id).then(setH); store.latestAnalysis(id).then(setA); } }, [id, store, version]);
  if (!h) return <PageHeader eyebrow="Patient dashboard" title="Loading…" />;
  const p = h.patient, v = h.visits.slice(-1)[0]?.visit, scans = h.visits.flatMap((x) => x.scans), open = h.referrals.filter((r) => !["completed", "cancelled"].includes(r.status));
  const next: string[] = [];
  if (!a || !a.image_used) next.push("Complete a placental scan at this visit");
  if (v && v.iptp_doses < 3 && (v.gestational_age_weeks ?? 0) >= 13) next.push(`IPTp-SP dose ${v.iptp_doses + 1} due if not given in the last 4 weeks`);
  if (v && !v.itn_use) next.push("ITN counselling: ensure nightly use");
  if (a && a.category !== "low" && !open.length && !h.referrals.length) next.push("Discuss referral (latest risk " + a.category + ")");
  a?.result.red_flags.forEach((f) => next.push(f.text));
  return (
    <>
      <PageHeader eyebrow="Patient dashboard" title={<>{p.full_name} <span className="num text-base font-normal text-ink-3">{p.study_id}</span></>}
        desc={`G${p.gravidity}P${p.parity} · ${p.village ?? ""} ${p.county ?? ""} · ${p.endemicity} transmission · HIV ${p.hiv_status} · consent ${p.consent_given ? "recorded" : "missing"}`}
        actions={<><PatientPicker pts={pts} id={id} path="/patient/" /><Button href={`/register/?patient=${p.id}`} variant="primary">New visit + scan</Button></>} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={a ? fmtP(a.probability) : "-"} tone={a?.category === "high" ? "crit" : a?.category === "moderate" ? "warn" : "ok"} label={`latest risk${a ? " (" + a.category + ")" : ""}`} sub={a ? fmtDate(a.created_at) : undefined} />
        <Kpi value={v?.gestational_age_weeks ?? "-"} label="gestational age (weeks)" />
        <Kpi value={v?.hemoglobin_g_dl ?? "-"} tone={(v?.hemoglobin_g_dl ?? 12) < 11 ? "warn" : "accent"} label="haemoglobin (g/dL)" />
        <Kpi value={`${v?.iptp_doses ?? 0} / 3`} label="IPTp-SP doses" />
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Next actions">
          <ul className="flex flex-col gap-1.5 text-sm">{next.length ? next.map((n) => <li key={n} className="rounded-lg bg-surface-2 px-3 py-2">{n}</li>) : <li className="text-ink-3">Nothing outstanding.</li>}</ul>
        </Card>
        <Card title="Latest assessment">
          {a ? <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2"><Pill tone={a.category}>{a.category} · {fmtP(a.probability)}</Pill><span className="text-ink-3">{a.image_used ? "image + clinical" : "clinical only"}</span></div>
            <p>{a.result.recommendation.action}</p>
            <p className="text-ink-3">Clinician review: {a.review_status}</p>
            <div><Button size="sm" href={`/risk/?a=${a.id}`}>Open risk assessment</Button></div>
          </div> : <p className="text-sm text-ink-3">Not yet assessed.</p>}
        </Card>
        <Card title="Referrals">
          {h.referrals.length ? h.referrals.map((r) => <div key={r.id} className="text-sm"><b>{r.to_facility_name}</b> <Pill>{r.status.replace("_", " ")}</Pill><div className="text-ink-3">{r.reason}</div></div>)
            : <p className="text-sm text-ink-3">No referrals.</p>}
          <Link href="/referrals/" className="text-sm">Referral board</Link>
        </Card>
      </div>
      <Card title="Scans" aside={`${scans.length} total`}>
        <div className="flex flex-wrap gap-2.5">
          {scans.length ? scans.map((s) => <div key={s.id} className="flex w-[120px] flex-col gap-1 text-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s._capture ? <img src={s._capture.png} alt="Scan" className="aspect-square w-full rounded-md bg-black" /> : <div className="grid aspect-square w-full place-items-center rounded-md bg-console text-[11px] text-[#8fb5b2]">image stored</div>}
            <span className="num">q {s.quality_score?.toFixed(2) ?? "-"}</span><span className="text-ink-3">{fmtDate(s.created_at)}</span></div>) : <p className="text-sm text-ink-3">No scans yet.</p>}
        </div>
      </Card>
      <div className="flex gap-2"><Button href={`/history/?id=${p.id}`}>Full history</Button></div>
      <Disclaimer />
    </>
  );
}
export default function PatientPage() { return <Suspense><Inner /></Suspense>; }
