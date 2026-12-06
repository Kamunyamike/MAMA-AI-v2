"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Button, Disclaimer, fmtTime, Kpi, PageHeader, Pill } from "@/components/ui";
import { simulateOutcome } from "@/lib/store";
import type { Referral, ReferralStatus } from "@/lib/types";

const COLS: [ReferralStatus, string][] = [["pending", "Pending"], ["acknowledged", "Acknowledged"], ["in_transit", "In transit"], ["arrived", "Arrived"], ["completed", "Completed"]];
const NEXT: Partial<Record<ReferralStatus, ReferralStatus>> = { pending: "acknowledged", acknowledged: "in_transit", in_transit: "arrived", arrived: "completed" };
const border = { urgent: "border-l-crit", priority: "border-l-warn", routine: "border-l-ok" };

export default function Referrals() {
  const { store, version, bump, can } = useApp();
  const [refs, setRefs] = useState<Referral[]>([]); const [urg, setUrg] = useState("all");
  useEffect(() => { store.listReferrals().then(setRefs); }, [store, version]);
  const shown = refs.filter((r) => urg === "all" || r.urgency === urg);
  const open = refs.filter((r) => !["completed", "cancelled"].includes(r.status));
  const ack = refs.filter((r) => r.status !== "pending").map((r) => (new Date(r.updated_at).getTime() - new Date(r.created_at).getTime()) / 36e5).sort((a, b) => a - b);
  const advance = async (r: Referral) => {
    const to = NEXT[r.status]!;
    if (to === "completed") { const a = r.analysis_id ? await store.getAnalysis(r.analysis_id) : undefined; await store.updateReferral(r.id, to, "Seen at receiving facility", simulateOutcome(r, a)); }
    else await store.updateReferral(r.id, to);
    bump();
  };
  return (
    <>
      <PageHeader eyebrow="Referral dashboard" title="Referrals" desc={can("referralUpdate") ? "Move each mother along as she reaches care. Every change is written to the audit log; completing one records a simulated outcome." : "Track referrals. Receiving clinicians update the status (switch to the Clinician role)."}
        actions={<select aria-label="Filter by urgency" value={urg} onChange={(e) => setUrg(e.target.value)}><option value="all">All urgencies</option><option value="urgent">Urgent</option><option value="priority">Priority</option><option value="routine">Routine</option></select>} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={open.filter((r) => r.urgency === "urgent").length} tone="crit" label="urgent and still open" />
        <Kpi value={open.length} tone="warn" label="open referrals" />
        <Kpi value={ack.length ? ack[Math.floor(ack.length / 2)].toFixed(0) + " h" : "-"} label="median time to last update" />
        <Kpi value={refs.filter((r) => r.status === "completed").length} tone="ok" label="completed" />
      </section>
      <section className="grid gap-3 overflow-x-auto pb-1.5 [grid-template-columns:repeat(5,minmax(210px,1fr))]">
        {COLS.map(([k, l]) => { const list = shown.filter((r) => r.status === k); return (
          <div key={k} className="flex min-h-[160px] flex-col gap-2.5 rounded-card bg-surface-2 p-2.5">
            <h3 className="flex justify-between text-[13px] font-semibold uppercase tracking-wide text-ink-2">{l}<span className="num">{list.length}</span></h3>
            {list.slice(0, 12).map((r) => (
              <div key={r.id} className={`flex flex-col gap-1.5 rounded-lg border border-l-4 border-line bg-surface p-2.5 text-[13px] ${border[r.urgency]}`}>
                <div className="flex items-start justify-between gap-2"><b>{r.patient_name ?? r.patient_study_id}</b><Pill tone={r.urgency === "urgent" ? "high" : r.urgency === "priority" ? "moderate" : "low"}>{r.urgency}</Pill></div>
                <div className="text-xs text-ink-3">{r.patient_study_id} → {r.to_facility_name}</div><div>{r.reason}</div>
                {r.outcome && <div className="rounded bg-accent-soft p-1.5 text-xs text-accent">Simulated outcome: {r.outcome.disposition}</div>}
                {!r.outcome && r.outcome_notes && <div className="text-xs">Outcome: {r.outcome_notes}</div>}
                <div className="text-xs text-ink-3">sent {fmtTime(r.created_at)}</div>
                {NEXT[r.status] && <div><Button size="sm" disabled={!can("referralUpdate")} title={can("referralUpdate") ? undefined : "Clinician role required"} onClick={() => advance(r)}>Mark {NEXT[r.status]!.replace("_", " ")}</Button></div>}
              </div>
            ))}
            {list.length > 12 && <span className="text-xs text-ink-3">+{list.length - 12} more</span>}
            {!list.length && <span className="text-xs text-ink-3">None</span>}
          </div>); })}
      </section>
      <Disclaimer />
    </>
  );
}
