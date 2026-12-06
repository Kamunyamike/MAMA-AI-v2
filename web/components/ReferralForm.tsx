"use client";
import { useEffect, useState } from "react";
import type { Analysis, Facility, Patient, Referral } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Button, Field, fmtP } from "./ui";

export function ReferralForm({ patient, analysis, onDone }: { patient: Patient; analysis?: Analysis | null; onDone: (r: Referral) => void }) {
  const { store, toast, bump } = useApp();
  const [facs, setFacs] = useState<Facility[]>([]);
  const urg0 = analysis?.recommendation_level === "urgent_referral" ? "urgent" : analysis?.category === "high" ? "priority" : "routine";
  const reason0 = analysis ? `AI ${analysis.category} risk (${fmtP(analysis.probability)})` + (analysis.result.red_flags.length ? "; " + analysis.result.red_flags.map((f) => f.code.toLowerCase().replace(/_/g, " ")).join(", ") : "") : "";
  const [to, setTo] = useState(""); const [urg, setUrg] = useState<Referral["urgency"]>(urg0); const [reason, setReason] = useState(reason0);
  useEffect(() => { store.facilities().then((f) => { const u = f.filter((x) => x.has_ultrasound); setFacs(u); setTo(u[0]?.id ?? ""); }); }, [store]);
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await store.createReferral({ patient_id: patient.id, analysis_id: analysis?.id ?? null, to_facility_id: to, urgency: urg, reason }); toast("Referral sent. The receiving facility sees it on its referral board."); bump(); onDone(r); }}>
      <Field label="Receiving facility (with ultrasound)" htmlFor="rf-to"><select id="rf-to" value={to} onChange={(e) => setTo(e.target.value)}>{facs.map((f) => <option key={f.id} value={f.id}>{f.name} · level {f.level}</option>)}</select></Field>
      <Field label="Urgency" htmlFor="rf-u"><select id="rf-u" value={urg} onChange={(e) => setUrg(e.target.value as Referral["urgency"])}><option value="urgent">Urgent (same day)</option><option value="priority">Priority (within 72 h)</option><option value="routine">Routine</option></select></Field>
      <Field label="Reason" htmlFor="rf-r"><textarea id="rf-r" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <div><Button variant="primary" type="submit" testId="send-referral">Send referral</Button></div>
    </form>
  );
}
