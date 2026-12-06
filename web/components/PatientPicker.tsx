"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Patient } from "@/lib/types";
import { useApp } from "./AppProvider";

/** Picks a patient; keeps selection in the URL (?id=) so pages can be bookmarked. */
export function usePatientId(param: string | null): [string | null, Patient[]] {
  const { store, sim, version } = useApp(); const [pts, setPts] = useState<Patient[]>([]);
  useEffect(() => { store.listPatients().then(setPts); }, [store, version]);
  return [param ?? sim.patientId ?? pts[0]?.id ?? null, pts];
}
export function PatientPicker({ pts, id, path }: { pts: Patient[]; id: string | null; path: string }) {
  const router = useRouter(); const { setSim } = useApp();
  const shown = pts.filter((p) => p._example || p.id === id).length ? pts.filter((p) => p._example || p.id === id || !p.id.startsWith("b")) : pts;
  return (
    <select aria-label="Choose mother" value={id ?? ""} onChange={(e) => { setSim({ patientId: e.target.value }); router.push(`${path}?id=${e.target.value}`); }}>
      {shown.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      {pts.some((p) => p.id.startsWith("b")) && <optgroup label="Background caseload">{pts.filter((p) => p.id.startsWith("b")).slice(0, 30).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</optgroup>}
    </select>
  );
}
