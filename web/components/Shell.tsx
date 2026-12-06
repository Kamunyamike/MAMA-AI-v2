"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "./AppProvider";
import { Button, cx } from "./ui";
import type { Role } from "@/lib/types";

const P: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", about: "M12 8h.01M11 12h1v5h1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  register: "M12 5v14M5 12h14", chw: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6", scanner: "M4 20 12 4l8 16M8 13h8",
  patient: "M4 4h16v16H4zM8 9h8M8 13h5", history: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3", risk: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  referrals: "M5 12h14M13 6l6 6-6 6", admin: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4",
  analytics: "M3 3v18h18M7 15l4-4 3 3 5-6", research: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3",
};
const NAV: [string, [string, string, string][]][] = [
  ["Overview", [["/", "Landing", "home"], ["/about/", "About MAMA-AI", "about"]]],
  ["Field workflow", [["/register/", "Patient registration", "register"], ["/chw/", "CHW portal", "chw"], ["/scanner/", "Virtual scanner", "scanner"]]],
  ["Clinical", [["/patient/", "Patient dashboard", "patient"], ["/history/", "Patient history", "history"], ["/risk/", "Risk assessment", "risk"], ["/referrals/", "Referrals", "referrals"]]],
  ["Programme", [["/admin/", "Administrator", "admin"], ["/analytics/", "Analytics", "analytics"], ["/research/", "Research", "research"]]],
];
const Icon = ({ k }: { k: string }) => <svg viewBox="0 0 24 24" className="h-[17px] w-[17px] flex-none" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[k]} /></svg>;

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname() || "/";
  const { store, role, setRole, version } = useApp();
  const [pending, setPending] = useState(0);
  useEffect(() => { store.listReferrals().then((r) => setPending(r.filter((x) => x.status === "pending").length)).catch(() => setPending(0)); }, [store, version]);
  const dlg = useRef<HTMLDialogElement>(null);
  return (
    <div className="grid min-h-full grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)]">
      <aside aria-label="Primary" className="flex flex-col gap-4 border-b border-line bg-surface p-4 md:sticky md:top-0 md:h-screen md:overflow-y-auto md:border-b-0 md:border-r">
        <Link href="/" className="flex items-center gap-2.5 no-underline">
          <span aria-hidden className="grid h-9 w-9 flex-none place-items-center rounded-[9px] bg-accent text-accent-ink">
            <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M4 19 12 5l8 14" /><path d="M8.5 13.5c2.2 1.4 4.8 1.4 7 0" /></svg>
          </span>
          <span><span className="block font-display text-[19px] font-bold tracking-wide text-ink">MAMA-AI</span><span className="block text-[11px] leading-tight text-ink-3">Maternal Assessment &amp; Malaria Analytics</span></span>
        </Link>
        <nav className="flex gap-1 overflow-x-auto md:flex-col md:gap-0.5" aria-label="Pages">
          {NAV.map(([group, items]) => (
            <div key={group} className="contents md:block">
              <div className="hidden px-2.5 pb-1 pt-2.5 text-[11px] uppercase tracking-wider text-ink-3 md:block">{group}</div>
              {items.map(([href, label, icon]) => {
                const active = href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, ""));
                return (
                  <Link key={href} href={href} aria-current={active ? "page" : undefined}
                    className={cx("flex items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm no-underline", active ? "bg-accent-soft font-semibold text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}>
                    <Icon k={icon} /><span>{label}</span>
                    {href === "/referrals/" && pending > 0 && <span className="ml-auto rounded-full bg-crit px-1.5 text-[11px] font-bold leading-[18px] text-white">{pending}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2.5">
          <div className="text-xs text-ink-3">Acting as {store.user?.full_name}</div>
          <div role="group" aria-label="Demo role" className="grid grid-cols-4 gap-0.5 rounded-lg bg-surface-2 p-[3px]">
            {(["chw", "clinician", "admin", "researcher"] as Role[]).map((r) => (
              <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)}
                className={cx("rounded-md px-0.5 py-1.5 text-[11.5px] font-semibold", role === r ? "bg-surface text-accent shadow" : "text-ink-2")}>
                {r === "chw" ? "CHW" : r === "clinician" ? "Clinician" : r === "admin" ? "Admin" : "Research"}
              </button>
            ))}
          </div>
          <div className="rounded-md bg-warn-soft px-2 py-1.5 text-[11.5px] leading-snug text-warn">
            {store.kind === "demo" ? <><b>Demo mode.</b> Data lives in this browser tab. Patients are fictional.</> : <><b>Connected</b> to the MAMA-AI API as {store.user?.email}</>}
          </div>
          <Button size="sm" onClick={() => dlg.current?.showModal()}>{store.kind === "demo" ? "Connect to backend API" : "Connection settings"}</Button>
        </div>
      </aside>
      <main id="main" className="flex min-w-0 flex-col gap-5 px-4 pb-16 pt-6 md:px-8">{children}</main>
      <ConnectDialog ref={dlg} />
    </div>
  );
}

import { forwardRef } from "react";
const ConnectDialog = forwardRef<HTMLDialogElement>(function ConnectDialog(_, ref) {
  const { connect, disconnect, store } = useApp();
  const [url, setUrl] = useState(""); const [email, setEmail] = useState("chw@mama-ai.demo"); const [pw, setPw] = useState("MamaAI-demo-2026"); const [err, setErr] = useState("");
  useEffect(() => { setUrl(process.env.NEXT_PUBLIC_API_BASE || (typeof location !== "undefined" && location.protocol.startsWith("http") ? location.origin : "http://localhost:8080")); }, []);
  const close = () => (ref as React.RefObject<HTMLDialogElement>).current?.close();
  return (
    <dialog ref={ref} className="w-[min(520px,calc(100%-32px))] rounded-xl border border-line bg-surface p-5 text-ink">
      <form className="flex flex-col gap-3" onSubmit={async (e) => { e.preventDefault(); setErr(""); try { await connect(url, email, pw); close(); } catch (x) { setErr("Could not connect: " + (x as Error).message); } }}>
        <h2 className="text-xl font-semibold">Connect to the MAMA-AI API</h2>
        <p className="text-sm text-ink-3">Works when this app is served by the MAMA-AI stack (docker compose). Demo users share the password shown.</p>
        <label className="flex flex-col gap-1 text-sm font-semibold" htmlFor="c-url">API base URL<input id="c-url" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm font-semibold" htmlFor="c-email">Email<input id="c-email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm font-semibold" htmlFor="c-pw">Password<input id="c-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {err && <p role="alert" className="text-sm text-crit">{err}</p>}
        <div className="flex justify-between gap-2">
          <div className="flex gap-2"><Button onClick={close}>Cancel</Button>{store.kind === "api" && <Button onClick={() => { disconnect(); close(); }}>Back to demo</Button>}</div>
          <Button variant="primary" type="submit">Connect</Button>
        </div>
      </form>
    </dialog>
  );
});
