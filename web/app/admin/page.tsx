"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Histogram } from "@/components/charts";
import { PermTable } from "@/components/PermTable";
import { Button, Card, fmtTime, Kpi, PageHeader, Pill } from "@/components/ui";
import { Table } from "@/components/ui";
import type { AnalyticsSummary, AuditEntry, Dashboard, Facility, ModelVersion, User } from "@/lib/types";

export default function Admin() {
  const { store, version, can } = useApp();
  const [d, setD] = useState<Dashboard>(); const [users, setUsers] = useState<User[]>([]); const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [models, setModels] = useState<ModelVersion[]>([]); const [facs, setFacs] = useState<Facility[]>([]); const [an, setAn] = useState<AnalyticsSummary>(); const [chain, setChain] = useState<string>("");
  useEffect(() => { if (!can("admin")) return;
    Promise.all([store.dashboard(), store.users(), store.auditLog(), store.models(), store.facilities(), store.analytics()]).then(([a, b, c, m, f, g]) => { setD(a); setUsers(b); setLogs(c); setModels(m); setFacs(f); setAn(g); });
  }, [store, version, can]);
  if (!can("admin")) return <><PageHeader eyebrow="Administrator dashboard" title="Administrator role required" desc="Role-based access control blocks this page for your current role. Switch to Admin in the left rail." /><Card title="Permission matrix"><PermTable /></Card></>;
  return (
    <>
      <PageHeader eyebrow="Administrator dashboard" title="System overview" desc="Users, facilities, model registry, data quality and the tamper-evident audit trail." />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value={d?.patients ?? "-"} label="patients" /><Kpi value={d?.analyses ?? "-"} label="AI analyses" />
        <Kpi value={d?.pending_reviews ?? "-"} tone="warn" label="analyses awaiting clinician review" /><Kpi value={logs.length} tone="ok" label="audit events this session" />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Model registry">
          <Table head={["Model", "Version", "Mode", "Status"]}>{models.map((m) => <tr key={m.id}><td>{m.name}</td><td className="num text-xs">{m.version}</td><td>{m.mode}</td><td><Pill tone={m.status === "active" ? "low" : "neutral"}>{m.status}</Pill></td></tr>)}</Table>
          <p className="text-xs text-ink-3">Shadow models run alongside the active model without affecting outputs. Activation is an audited admin action.</p>
        </Card>
        <Card title="Data quality monitor">
          <p className="text-sm text-ink-3">Image quality of stored scans. A drift toward low quality flags training needs or device problems.</p>
          {an && <Histogram values={an.quality} aria="Scan quality distribution" />}
          <p className="text-sm">Image used in {an ? Math.round(an.image_use_rate * 100) : "-"}% of assessments.</p>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Users"><Table head={["Name", "Role", "Facility", "Last login"]}>{users.map((u) => <tr key={u.id}><td>{u.full_name}<div className="text-xs text-ink-3">{u.email}</div></td><td>{u.role}</td><td className="text-sm">{facs.find((f) => f.id === u.facility_id)?.name ?? "-"}</td><td className="text-sm">{fmtTime(u.last_login)}</td></tr>)}</Table></Card>
        <Card title="Facilities"><Table head={["Facility", "County", "Level", "Ultrasound"]}>{facs.map((f) => <tr key={f.id}><td>{f.name}</td><td>{f.county}</td><td className="num">{f.level}</td><td>{f.has_ultrasound ? "yes" : "no"}</td></tr>)}</Table></Card>
      </div>
      <Card title="Permission matrix"><PermTable /></Card>
      <Card title="Audit trail" aside={<span className="flex items-center gap-2">{chain && <Pill tone={chain.startsWith("valid") ? "low" : "high"}>{chain}</Pill>}<Button size="sm" onClick={async () => { const v = await store.verifyAudit(); setChain(v.valid ? `valid · ${v.entries_checked} ${v.entries_checked === 1 ? "entry" : "entries"}` : "chain broken"); }}>Verify hash chain</Button></span>}>
        <Table head={["Time", "Role", "Action", "Resource", "Detail", "Hash"]}>
          {logs.slice(0, 60).map((l) => <tr key={l.id}><td className="text-sm">{fmtTime(l.timestamp)}</td><td className="text-sm">{l.user_role}</td><td className="num text-xs">{l.action}</td><td className="text-sm">{l.resource_type}</td><td className="num max-w-[260px] truncate text-xs">{JSON.stringify(l.detail ?? {})}</td><td className="num text-xs text-ink-3">{String(l.hash).slice(0, 10)}</td></tr>)}
          {!logs.length && <tr><td colSpan={6} className="text-ink-3">No events yet. Register, scan or refer to generate entries.</td></tr>}
        </Table>
      </Card>
    </>
  );
}
