"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { DISCLAIMER, type Category } from "@/lib/analysis";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function PageHeader({ eyebrow, title, desc, actions }: { eyebrow: string; title: ReactNode; desc?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-accent">{eyebrow}</div>
        <h1 className="text-[28px] font-semibold">{title}</h1>
        {desc && <p className="mt-1.5 max-w-[70ch] text-ink-2">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4", className)}>
      {(title || aside) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {aside && <div className="text-sm text-ink-3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const tone = { low: "bg-ok-soft text-ok", moderate: "bg-warn-soft text-warn", high: "bg-crit-soft text-crit", urgent: "bg-crit-soft text-crit", neutral: "bg-surface-2 text-ink-2", accent: "bg-accent-soft text-accent" } as const;
export type Tone = keyof typeof tone;
export function Pill({ tone: t = "neutral", children }: { tone?: Tone | Category | null; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", tone[(t ?? "neutral") as Tone])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function Kpi({ value, label, tone: t = "accent", sub }: { value: ReactNode; label: string; tone?: "accent" | "crit" | "warn" | "ok"; sub?: string }) {
  const border = { accent: "border-l-accent", crit: "border-l-crit", warn: "border-l-warn", ok: "border-l-ok" }[t];
  return (
    <div className={cx("flex flex-col gap-0.5 rounded-card border border-l-4 border-line bg-surface px-4 py-3", border)}>
      <span className="num text-2xl font-semibold">{value}</span>
      <span className="text-[13px] text-ink-3">{label}</span>
      {sub && <span className="text-[11px] text-ink-3">{sub}</span>}
    </div>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => void; variant?: "primary" | "default" | "ghost" | "danger"; size?: "sm" | "md"; disabled?: boolean; type?: "button" | "submit"; href?: string; title?: string; testId?: string };
export function Button({ children, onClick, variant = "default", size = "md", disabled, type = "button", href, title, testId }: BtnProps) {
  const cls = cx(
    "inline-flex items-center gap-2 whitespace-nowrap rounded-lg border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
    size === "sm" ? "px-2.5 py-1 text-[13px]" : "px-3.5 py-2 text-sm",
    variant === "primary" && "border-accent bg-accent text-accent-ink hover:brightness-110",
    variant === "default" && "border-line bg-surface text-ink hover:border-ink-3",
    variant === "ghost" && "border-transparent bg-transparent text-accent",
    variant === "danger" && "border-crit bg-surface text-crit",
  );
  if (href) return <Link href={href} className={cls} title={title} data-testid={testId}>{children}</Link>;
  return <button type={type} className={cls} onClick={onClick} disabled={disabled} title={title} data-testid={testId}>{children}</button>;
}

export function Disclaimer() {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface px-4 py-2.5 text-[12.5px] text-ink-2">
      <b>Research prototype.</b> {DISCLAIMER} Simulated images and fictional example patients only.
    </div>
  );
}

export const SIM_STEPS = ["Select patient", "Select image", "Perform scan", "Upload", "AI analysis", "Risk assessment", "Recommendation", "Referral outcome"];
export function Stepper({ current, steps = SIM_STEPS }: { current: number; steps?: string[] }) {
  return (
    <nav aria-label="Simulation steps" className="flex overflow-x-auto rounded-card border border-line bg-surface">
      {steps.map((s, i) => (
        <div key={s} aria-current={i === current ? "step" : undefined}
          className={cx("flex flex-none items-center gap-2 border-r border-line px-3.5 py-2.5 text-[13px] last:border-r-0",
            i < current ? "text-ink-2" : i === current ? "bg-accent-soft font-semibold text-accent" : "text-ink-3")}>
          <span className={cx("num grid h-[22px] w-[22px] place-items-center rounded-full text-xs font-semibold",
            i < current ? "bg-accent-soft text-accent" : i === current ? "bg-accent text-accent-ink" : "bg-surface-2")}>{i + 1}</span>
          {s}
        </div>
      ))}
    </nav>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1 text-[13px] font-semibold text-ink-2">
      <span>{label} {hint && <span className="font-normal text-ink-3">{hint}</span>}</span>
      {children}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-card border border-dashed border-line p-6 text-center text-ink-3">{children}</div>;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead><tr>{head.map((h, i) => <th key={i} className="border-b border-line px-2.5 py-2 text-left text-xs font-semibold uppercase tracking-wide text-ink-3">{h}</th>)}</tr></thead>
        <tbody className="[&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2 [&_td]:align-middle">{children}</tbody>
      </table>
    </div>
  );
}

export const fmtP = (p?: number | null) => (p == null ? "n/a" : (p * 100).toFixed(p < 0.1 ? 1 : 0) + "%");
export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
export const fmtTime = (s?: string | null) => (s ? new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
export const catColor = (c?: string | null) => (c === "high" ? "rgb(var(--crit))" : c === "moderate" ? "rgb(var(--warn))" : "rgb(var(--ok))");
