"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiStore, DemoStore, type DataStore } from "@/lib/store";
import type { CaptureRecord, Role } from "@/lib/types";

interface SimState { patientId: string | null; visitId: string | null; captures: CaptureRecord[]; selectedCapture: string | null; lastAnalysisId: string | null; preset: string }
interface Ctx {
  store: DataStore; role: Role; setRole: (r: Role) => void; version: number; bump: () => void;
  sim: SimState; setSim: (p: Partial<SimState>) => void; toast: (m: string) => void;
  connect: (base: string, email: string, password: string) => Promise<void>; disconnect: () => void;
  can: (perm: "review" | "referralUpdate" | "admin" | "research" | "scan") => boolean;
}
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("useApp outside provider"); return c; };

const PERMS: Record<string, Role[]> = { review: ["clinician", "admin"], referralUpdate: ["clinician", "admin"], admin: ["admin"], research: ["researcher", "admin"], scan: ["chw", "clinician", "admin"] };

export function AppProvider({ children }: { children: ReactNode }) {
  const demo = useRef<DemoStore | null>(null);
  if (!demo.current) demo.current = new DemoStore();
  const [store, setStore] = useState<DataStore>(demo.current);
  const [role, setRoleState] = useState<Role>("chw");
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; m: string }[]>([]);
  const [sim, setSimState] = useState<SimState>({ patientId: "p1", visitId: null, captures: [], selectedCapture: null, lastAnalysisId: null, preset: "patient" });
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const toast = useCallback((m: string) => { const id = Date.now() + Math.random(); setToasts((t) => [...t, { id, m }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800); }, []);
  const setRole = useCallback((r: Role) => {
    if (store.kind !== "demo") { toast("Your role comes from your login when connected to the API."); return; }
    store.setRole?.(r); setRoleState(r); bump(); toast(`Now acting as ${store.user?.full_name}`);
  }, [store, toast, bump]);
  const setSim = useCallback((p: Partial<SimState>) => setSimState((s) => ({ ...s, ...p })), []);
  const connect = useCallback(async (base: string, email: string, password: string) => {
    const a = new ApiStore(base); const u = await a.login(email, password);
    setStore(a); setRoleState(u.role); setSimState((s) => ({ ...s, patientId: null, visitId: null })); bump(); toast(`Connected as ${u.email}`);
  }, [bump, toast]);
  const disconnect = useCallback(() => { setStore(demo.current!); setRoleState(demo.current!.user?.role ?? "chw"); bump(); }, [bump]);
  const can = useCallback((perm: keyof typeof PERMS) => PERMS[perm].includes((store.user?.role ?? role) as Role), [store, role]);
  useEffect(() => { try { const r = localStorage.getItem("mama-role") as Role | null; if (r && store.kind === "demo") { store.setRole?.(r); setRoleState(r); } } catch { /* storage unavailable */ } }, [store]);
  /* In API mode a page may request data the signed-in role cannot see (403) or the server may be unreachable.
     Surface that as a message instead of an uncaught error; pages keep their empty state. */
  useEffect(() => {
    const onRej = (e: PromiseRejectionEvent) => { e.preventDefault(); toast("Server: " + ((e.reason as Error)?.message ?? String(e.reason))); };
    window.addEventListener("unhandledrejection", onRej); return () => window.removeEventListener("unhandledrejection", onRej);
  }, [toast]);
  useEffect(() => { try { localStorage.setItem("mama-role", role); } catch { /* storage unavailable */ } }, [role]);
  const value = useMemo(() => ({ store, role, setRole, version, bump, sim, setSim, toast, connect, disconnect, can }), [store, role, setRole, version, bump, sim, setSim, toast, connect, disconnect, can]);
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => <div key={t.id} className="max-w-sm rounded-lg bg-ink px-3.5 py-2.5 text-sm text-bg shadow-lg">{t.m}</div>)}
      </div>
    </AppCtx.Provider>
  );
}
