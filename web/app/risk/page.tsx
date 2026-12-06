"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { ReferralForm } from "@/components/ReferralForm";
import { RiskDetail, RiskSummary } from "@/components/RiskResult";
import { Button, Card, Disclaimer, fmtTime, PageHeader, Pill } from "@/components/ui";
import type { Analysis, Patient } from "@/lib/types";

function Inner() {
  const { store, sim, version, can, toast, bump } = useApp();
  const aid = useSearchParams().get("a") ?? sim.lastAnalysisId;
  const [a, setA] = useState<Analysis | undefined>(); const [p, setP] = useState<Patient | undefined>(); const [note, setNote] = useState(""); const [refer, setRefer] = useState(false);
  useEffect(() => { (aid ? store.getAnalysis(aid) : store.latestAnalysis()).then(async (x) => { setA(x); if (x) { setP(await store.getPatient(x.patient_id)); setNote(x.review_note ?? ""); } }); }, [aid, store, version]);
  if (!a || !p) return <><PageHeader eyebrow="Risk assessment dashboard" title="No assessment yet" desc="Run a scan in the simulator first." /><div><Button variant="primary" href="/scanner/">Go to simulator</Button></div></>;
  const review = async (s: "agree" | "disagree") => { await store.review(a.id, s, note); toast("Review saved"); bump(); };
  return (
    <>
      <PageHeader eyebrow="Risk assessment dashboard" title={<>{p.full_name} <span className="num text-base font-normal text-ink-3">{p.study_id}</span></>}
        desc={`Assessment ${fmtTime(a.created_at)} · model ${a.model_version} (${a.model_mode})`}
        actions={<><Button href={`/patient/?id=${p.id}`}>Patient dashboard</Button><Button variant="primary" onClick={() => setRefer((r) => !r)}>Create referral</Button></>} />
      {refer && <Card title="New referral"><ReferralForm patient={p} analysis={a} onDone={() => setRefer(false)} /></Card>}
      <RiskSummary a={a} />
      <RiskDetail a={a} />
      <Card title="Clinician review" aside={<Pill tone={a.review_status === "agree" ? "low" : a.review_status === "disagree" ? "high" : "neutral"}>{a.review_status}</Pill>}>
        <p className="text-sm">Reviews are stored with the assessment and become labels for model monitoring. {can("review") ? "" : "Switch to the Clinician role to review."}</p>
        <div className="flex flex-wrap gap-2"><input aria-label="Review note" placeholder="Note (optional)" className="min-w-[200px] flex-1" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button disabled={!can("review")} onClick={() => review("agree")}>Agree</Button><Button variant="danger" disabled={!can("review")} onClick={() => review("disagree")}>Disagree</Button></div>
      </Card>
      <Disclaimer />
    </>
  );
}
export default function RiskPage() { return <Suspense><Inner /></Suspense>; }
