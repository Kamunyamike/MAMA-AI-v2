"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Bars, Funnel, Histogram } from "@/components/charts";
import { Card, Kpi, PageHeader, Table } from "@/components/ui";
import type { AnalyticsSummary } from "@/lib/types";

export default function Analytics() {
  const { store, version } = useApp(); const [a, setA] = useState<AnalyticsSummary>(); const [err, setErr] = useState("");
  useEffect(() => { setErr(""); store.analytics().then(setA).catch((x: Error) => setErr(x.message)); }, [store, version]);
  if (err) return <PageHeader eyebrow="Analytics dashboard" title="Analytics not available for this account" desc={`The server refused the request (${err}). Programme analytics are limited to clinicians, administrators and researchers.`} />;
  if (!a) return <PageHeader eyebrow="Analytics dashboard" title="Loading…" />;
  const total = Object.values(a.risk_distribution).reduce((s, v) => s + v, 0) || 1;
  const wk = (s: string) => new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return (
    <>
      <PageHeader eyebrow="Analytics dashboard" title="Programme performance" desc="Coverage, risk mix, referral completion and scan quality across the caseload. In demo mode these figures come from a fictional seeded caseload." />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={`${Math.round((100 * (a.risk_distribution.high ?? 0)) / total)}%`} tone="crit" label="of assessed mothers at high risk (latest)" />
        <Kpi value={`${Math.round(100 * a.image_use_rate)}%`} label="assessments that used an image" sub="seeded history is clinical-only; new scans raise this" />
        <Kpi value={a.turnaround_hours_median != null ? `${a.turnaround_hours_median.toFixed(0)} h` : "-"} tone="warn" label="median referral update time" />
        <Kpi value={a.funnel.at(-1)?.count ?? 0} tone="ok" label="referrals completed" />
      </section>
      <Card title="Referral cascade" aside="share = continued from previous stage"><Funnel stages={a.funnel} aria="Referral cascade from registration to completed referral" /></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Visits per week"><Bars aria="Visits per week" data={a.weekly.map((w) => ({ label: w.week, value: w.visits }))} fmt={wk} /></Card>
        <Card title="High-risk assessments per week"><Bars aria="High-risk assessments per week" color="rgb(var(--crit))" data={a.weekly.map((w) => ({ label: w.week, value: w.high }))} fmt={wk} /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="By county"><Table head={["County", "Mothers", "High risk share"]}>{a.by_county.map((c) => <tr key={c.county}><td>{c.county}</td><td className="num">{c.patients}</td>
          <td><div className="flex items-center gap-2"><div className="h-2 w-32 rounded bg-surface-2"><i className="block h-full rounded bg-crit" style={{ width: `${c.high_share * 100}%` }} /></div><span className="num text-sm">{Math.round(c.high_share * 100)}%</span></div></td></tr>)}</Table></Card>
        <Card title="Scan quality"><Histogram values={a.quality} aria="Scan quality distribution" /><p className="text-xs text-ink-3">Quality gate threshold for using the image: 0.45.</p></Card>
      </div>
    </>
  );
}
