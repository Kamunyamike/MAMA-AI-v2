"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Button, Disclaimer, Field, PageHeader } from "@/components/ui";
import { uid } from "@/lib/store";
import type { Patient } from "@/lib/types";

type F = Record<string, string | boolean>;
const blank: F = { consent: false, full_name: "", dob: "", phone: "", village: "", county: "Kisumu", endemicity: "moderate", gravidity: "1", parity: "0", hiv: "unknown", prevadv: false,
  ga: "", sfh: "", hb: "", rdt: "not_done", iptp: "0", muac: "", sbp: "", dbp: "", fever: false, itn: false };
const EXAMPLE: F = { ...blank, consent: true, full_name: "Rose A. (example)", dob: new Date(Date.now() - 18.5 * 365.25 * 864e5).toISOString().slice(0, 10), village: "Nyakach", endemicity: "high",
  gravidity: "1", parity: "0", hiv: "negative", ga: "28", sfh: "24.5", hb: "9.1", rdt: "positive", iptp: "0", muac: "22.6", sbp: "114", dbp: "72" };

function Inner() {
  const { store, toast, setSim, bump } = useApp();
  const router = useRouter(), params = useSearchParams(), followId = params.get("patient");
  const [follow, setFollow] = useState<Patient | null>(null);
  const [f, setF] = useState<F>(blank); const [err, setErr] = useState("");
  const set = (k: string, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  useEffect(() => { if (!followId) { setFollow(null); return; }
    store.getPatient(followId).then((p) => { setFollow(p ?? null); if (p) store.history(p.id).then((h) => { const lv = h.visits.slice(-1)[0]?.visit;
      if (lv) setF((s) => ({ ...s, iptp: String(lv.iptp_doses), itn: lv.itn_use, ga: String((lv.gestational_age_weeks ?? 20) + 4) })); }); }); }, [followId, store]);
  const n = (k: string) => (f[k] === "" ? null : Number(f[k]));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (!n("ga")) return setErr("Enter the gestational age in weeks.");
    try {
      let p = follow;
      if (!p) {
        if (!f.consent) return setErr("Record consent before registering. Without consent, do not scan or store data.");
        if (String(f.full_name).trim().length < 2) return setErr("Enter the mother's name.");
        p = await store.createPatient({ full_name: String(f.full_name).trim(), date_of_birth: (f.dob as string) || null, phone: (f.phone as string) || null, village: (f.village as string) || null,
          county: f.county as string, endemicity: f.endemicity as Patient["endemicity"], gravidity: n("gravidity") ?? 1, parity: n("parity") ?? 0, hiv_status: f.hiv as Patient["hiv_status"],
          previous_adverse_outcome: !!f.prevadv, consent_given: true });
      }
      const v = await store.createVisit(p.id, { setting: "home", gestational_age_weeks: n("ga"), fundal_height_cm: n("sfh"), hemoglobin_g_dl: n("hb"), malaria_rdt: f.rdt as "positive",
        iptp_doses: n("iptp") ?? 0, muac_cm: n("muac"), systolic_bp: n("sbp"), diastolic_bp: n("dbp"), fever_last_7d: !!f.fever, itn_use: !!f.itn, client_uuid: uid() });
      setSim({ patientId: p.id, visitId: v.id, preset: "patient" }); bump();
      toast(follow ? "Visit saved" : `Registered ${p.study_id}`); router.push("/scanner/");
    } catch (x) { setErr((x as Error).message); }
  };
  const inp = (k: string, type = "text", extra: Record<string, string | number> = {}) => <input id={k} type={type} value={String(f[k])} onChange={(e) => set(k, e.target.value)} {...extra} />;
  const fs = "grid gap-3 rounded-card border border-line bg-surface p-4 [grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]";
  return (
    <>
      <PageHeader eyebrow={follow ? "Follow-up visit" : "Patient registration"} title={follow ? `New visit for ${follow.full_name}` : "Register a pregnant mother"}
        desc={follow ? "Record today's measurements, then scan." : "Consent first, then demographics and today's ANC measurements."}
        actions={follow ? <Button href="/register/">Register someone new instead</Button> : <Button onClick={() => setF(EXAMPLE)}>Fill with example data</Button>} />
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {!follow && <>
          <fieldset className={fs}><legend className="px-1.5 font-display font-semibold">Consent</legend>
            <label className="col-span-full flex items-start gap-2 text-sm" htmlFor="consent"><input id="consent" type="checkbox" checked={!!f.consent} onChange={(e) => set("consent", e.target.checked)} className="mt-1" />
              <span>The mother has received the study information sheet in her language (English, Kiswahili or Dholuo), had her questions answered, and agrees to an ultrasound scan, storage of her images, and use of de-identified data for research.</span></label>
          </fieldset>
          <fieldset className={fs}><legend className="px-1.5 font-display font-semibold">Mother</legend>
            <Field label="Full name" htmlFor="full_name">{inp("full_name", "text", { autoComplete: "off" })}</Field>
            <Field label="Date of birth" htmlFor="dob">{inp("dob", "date")}</Field>
            <Field label="Phone" hint="optional" htmlFor="phone">{inp("phone", "tel")}</Field>
            <Field label="Village" htmlFor="village">{inp("village")}</Field>
            <Field label="County" htmlFor="county"><select id="county" value={String(f.county)} onChange={(e) => set("county", e.target.value)}>{["Kisumu", "Migori", "Homa Bay", "Siaya", "Busia", "Kakamega", "Kilifi", "Nairobi"].map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Malaria transmission" htmlFor="endemicity"><select id="endemicity" value={String(f.endemicity)} onChange={(e) => set("endemicity", e.target.value)}><option value="high">High (lake / coast endemic)</option><option value="moderate">Moderate (seasonal)</option><option value="low">Low</option></select></Field>
            <Field label="Gravidity" htmlFor="gravidity">{inp("gravidity", "number", { min: 1, max: 20 })}</Field>
            <Field label="Parity" htmlFor="parity">{inp("parity", "number", { min: 0, max: 20 })}</Field>
            <Field label="HIV status" htmlFor="hiv"><select id="hiv" value={String(f.hiv)} onChange={(e) => set("hiv", e.target.value)}><option value="unknown">Unknown / not disclosed</option><option value="negative">Negative</option><option value="positive">Positive</option></select></Field>
            <label className="flex items-center gap-2 text-sm" htmlFor="prevadv"><input id="prevadv" type="checkbox" checked={!!f.prevadv} onChange={(e) => set("prevadv", e.target.checked)} /> Previous stillbirth or low-birthweight baby</label>
          </fieldset>
        </>}
        <fieldset className={fs}><legend className="px-1.5 font-display font-semibold">Today&apos;s antenatal measurements</legend>
          <Field label="Gestational age (weeks)" htmlFor="ga">{inp("ga", "number", { step: 0.5, min: 6, max: 42 })}</Field>
          <Field label="Fundal height (cm)" htmlFor="sfh">{inp("sfh", "number", { step: 0.5 })}</Field>
          <Field label="Haemoglobin (g/dL)" hint="point-of-care" htmlFor="hb">{inp("hb", "number", { step: 0.1 })}</Field>
          <Field label="Malaria RDT" htmlFor="rdt"><select id="rdt" value={String(f.rdt)} onChange={(e) => set("rdt", e.target.value)}><option value="not_done">Not done</option><option value="negative">Negative</option><option value="positive">Positive</option></select></Field>
          <Field label="IPTp-SP doses so far" htmlFor="iptp">{inp("iptp", "number", { min: 0, max: 6 })}</Field>
          <Field label="MUAC (cm)" htmlFor="muac">{inp("muac", "number", { step: 0.1 })}</Field>
          <Field label="Systolic BP" htmlFor="sbp">{inp("sbp", "number")}</Field>
          <Field label="Diastolic BP" htmlFor="dbp">{inp("dbp", "number")}</Field>
          <label className="flex items-center gap-2 text-sm" htmlFor="fever"><input id="fever" type="checkbox" checked={!!f.fever} onChange={(e) => set("fever", e.target.checked)} /> Fever in the last 7 days</label>
          <label className="flex items-center gap-2 text-sm" htmlFor="itn"><input id="itn" type="checkbox" checked={!!f.itn} onChange={(e) => set("itn", e.target.checked)} /> Slept under an ITN last night</label>
        </fieldset>
        {err && <p role="alert" className="text-sm text-crit">{err}</p>}
        <div className="flex gap-2"><Button variant="primary" type="submit" testId="register-submit">{follow ? "Save visit and go to scanner" : "Register and go to scanner"}</Button><Button variant="ghost" href="/chw/">Cancel</Button></div>
      </form>
      <Disclaimer />
    </>
  );
}
export default function RegisterPage() { return <Suspense><Inner /></Suspense>; }
