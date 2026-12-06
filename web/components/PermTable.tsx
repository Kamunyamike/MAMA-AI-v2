"use client";
import { Table } from "./ui";

export const PERMS: [string, number, number, number, number][] = [["Register mothers, record visits", 1, 1, 1, 0], ["Upload scans, run AI", 1, 1, 1, 0], ["Create referrals", 1, 1, 1, 0],
  ["Review AI results", 0, 1, 1, 0], ["Update referral status", 0, 1, 1, 0], ["Manage users and models", 0, 0, 1, 0], ["Read audit log", 0, 0, 1, 0],
  ["Manage studies, datasets, annotation", 0, 0, 1, 1], ["De-identified research export", 0, 0, 1, 1]];
export function PermTable() {
  return <Table head={["Action", "CHW", "Clinician", "Admin", "Researcher"]}>{PERMS.map(([a, ...r]) => <tr key={a}><td className="text-sm">{a}</td>{r.map((x, i) => <td key={i} className={x ? "text-ok" : "text-ink-3"}>{x ? "✓" : "–"}</td>)}</tr>)}</Table>;
}

