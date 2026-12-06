"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Button, Card, Disclaimer, fmtDate, fmtP, Kpi, PageHeader, Pill, Table } from "@/components/ui";
import type { Patient, Referral } from "@/lib/types";

export default function CHWPortal() {
  const { store, version } = useApp();
  const [pts, setPts] = useState<Patient[]>([]); const [refs, setRefs] = useState<Referral[]>([]); const [q, setQ] = useState("");
  useEffect(() => { store.listPatients().then(setPts); store.listReferrals().then(setRefs).catch(() => setRefs([])); }, [store, version]);
  const order: Record<string, number> = { high: 0, moderate: 1, low: 2 };
  const list = useMemo(() => pts.filter((p) => !q || (p.full_name + p.study_id).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (order[a.latest_risk ?? ""] ?? 3) - (order[b.latest_risk ?? ""] ?? 3) || (b._example ? 1 : 0) - (a._example ? 1 : 0)), [pts, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = refs.filter((r) => ["pending", "acknowledged", "in_transit"].includes(r.status));
  return (
    <>
      <PageHeader eyebrow="Community health worker portal" title={`Habari, ${(store.user?.full_name ?? "").split(" ")[0]}`}
        desc="Your caseload ordered by most recent risk. Start a home visit from any row."
        actions={<><Button href="/register/">Register mother</Button><Button variant="primary" href="/scanner/">Start scan</Button></>} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={pts.length} label="mothers in your caseload" />
        <Kpi value={pts.filter((p) => p.latest_risk === "high").length} tone="crit" label="high risk at last assessment" />
        <Kpi value={open.length} tone="warn" label="referrals still open" />
        <Kpi value={0} tone="ok" label="items waiting to sync (online)" />
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Visit list" aside={<input aria-label="Search mothers" placeholder="Search name or study ID" value={q} onChange={(e) => setQ(e.target.value)} />} className="lg:col-span-2">
          <Table head={["Mother", "Pregnancy / area", "Last risk", "Last assessed", ""]}>
            {list.slice(0, 40).map((p) => (
              <tr key={p.id}>
                <td><Link href={`/patient/?id=${p.id}`} className="font-semibold text-ink">{p.full_name}</Link><div className="num text-xs text-ink-3">{p.study_id}</div></td>
                <td className="text-sm">G{p.gravidity}P{p.parity} · {p.village || p.county}<div className="text-xs text-ink-3">{p.endemicity} transmission</div></td>
                <td>{p.latest_risk ? <Pill tone={p.latest_risk}>{p.latest_risk} · {fmtP(p.latest_probability)}</Pill> : <Pill>not assessed</Pill>}</td>
                <td className="text-sm">{fmtDate(p.latest_at ?? p.created_at)}</td>
                <td><Button size="sm" href={`/register/?patient=${p.id}`}>Visit + scan</Button></td>
              </tr>
            ))}
          </Table>
          {list.length > 40 && <p className="text-xs text-ink-3">Showing 40 of {list.length}. Search to narrow.</p>}
        </Card>
        <Card title="Alerts">
          <div className="flex flex-col gap-2">
            {pts.filter((p) => p.latest_risk === "high").slice(0, 6).map((p) => <div key={p.id} className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit"><b>High risk</b> {p.full_name}: arrange referral if not done.</div>)}
            {refs.filter((r) => r.status === "pending").slice(0, 4).map((r) => <div key={r.id} className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Referral for {r.patient_name} not yet acknowledged by {r.to_facility_name}.</div>)}
            {!pts.some((p) => p.latest_risk === "high") && <p className="text-sm text-ink-3">No alerts.</p>}
          </div>
        </Card>
      </div>
      <Disclaimer />
    </>
  );
}
