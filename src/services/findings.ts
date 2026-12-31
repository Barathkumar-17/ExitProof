import { providers } from "../core/contracts";
import type { Finding, InventoryRow, PersonRow, Scan } from "../core/scan";

const identity = (r: InventoryRow) => JSON.stringify([r.provider, r.kind, r.resource, r.externalId]);
const account = (p: string, id: string) => p + ":" + (p === "github" ? id.toLowerCase() : id);
export function compareScan(rows: InventoryRow[], roster: PersonRow[], previous: Scan | null, createdAt: string, checked: Set<string>) {
  const active = new Map<string, string>();
  for (const person of roster) for (const p of providers) if (person[p]) active.set(account(p, person[p]), person.name);
  const old = new Map(previous?.findings.filter(f => f.kind !== "gap").map(f => [identity(f), f]));
  const gaps = new Set(rows.filter(r => r.kind === "gap").map(r => r.provider));
  const findings = rows.map((row): Finding => {
    const name = row.accountId && active.get(account(row.provider, row.accountId));
    const status = row.kind === "gap" ? "not_checked" : !row.accountId ? "unknown_owner" : name ? "active" : "ghost";
    const reason = status === "not_checked" ? "Source incomplete. Verify access manually."
      : status === "unknown_owner" ? "The provider supplied no usable owner ID."
      : name ? `Account belongs to ${name} on the current roster.` : "Account ID missing from the current roster. Confirm before offboarding.";
    const age = row.lastUsedAt ? Date.parse(createdAt) - Date.parse(row.lastUsedAt) : Infinity;
    const score = row.kind === "gap" ? 0 : (status === "ghost" ? 50 : status === "unknown_owner" ? 25 : 0)
      + (row.write ? 30 : 0) + (age >= 0 && age <= 30 * 86400000 ? 20 : 0);
    const prior = old.get(identity(row));
    old.delete(identity(row));
    const change = !prior ? "new" : prior.status === status && prior.accountId === row.accountId &&
      prior.score === score && prior.lastUsedAt === row.lastUsedAt && prior.write === row.write ? "unchanged" : "changed";
    return { ...row, reason, score, status, change };
  });
  const resolved: Finding[] = [];
  for (const prior of old.values()) {
    if (gaps.has(prior.provider) || (prior.kind === "key" && !checked.has(prior.resource))) {
      findings.push({ ...prior, change: "unconfirmed", status: "not_checked", score: 0,
        evidence: `Last recorded in scan ${previous?.id}.`, reason: "Provider coverage incomplete. Prior finding remains unconfirmed." });
    } else resolved.push(prior);
  }
  findings.sort((a, b) => b.score - a.score || identity(a).localeCompare(identity(b)));
  return { findings, resolved, count: findings.length, gaps: findings.filter(f => f.status === "not_checked").length };
}
