"use client";
import Link from "next/link";
import { useState } from "react";
import type { Finding, Scan } from "../../core/scan";
import { providerNames } from "../labels";
import { formatTime } from "../view";
import { panel, rows, textLink } from "./styles";

const labels = {
  ghost: "Ghost", active: "Active", unknown_owner: "Unknown owner", not_checked: "Not checked",
};
const colours = {
  ghost: "text-open bg-open-soft", active: "text-action bg-info-soft",
  unknown_owner: "text-unknown bg-unknown-soft", not_checked: "text-unknown bg-unknown-soft",
};
const changeLabels = { new: "New", changed: "Changed", unchanged: "Unchanged", unconfirmed: "Unconfirmed" };
const kinds = {
  member: "Organization member", invitation: "Pending invitation", outside: "Outside collaborator",
  key: "Deploy key", account: "Account", project: "Project member", gap: "Coverage gap",
};

function Item({ item, href, resolved = false }: { item: Finding; href?: string; resolved?: boolean }) {
  return (
    <li className="grid gap-2 p-4 [overflow-wrap:anywhere] sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6 sm:p-5">
      <div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={`rounded-md px-2 py-1 font-semibold ${resolved ? "bg-info-soft" : colours[item.status]}`}>
            {resolved ? "Resolved" : labels[item.status]}
          </span>
          {!resolved && <span className="text-muted">{changeLabels[item.change]}</span>}
          <span>{providerNames[item.provider]} · {kinds[item.kind]}</span>
        </div>
        <h3 className="mt-2">{item.resource} · {item.accountId ?? "Owner unavailable"}</h3>
        <p className="mt-1 text-muted">{resolved ? "Absent from this scan. Previous evidence is shown below." : item.reason}</p>
        <p className="mt-2 text-sm">{item.evidence}</p>
        <p className="mt-1 text-sm text-muted">
          ID {item.externalId} · {item.write === null ? "Write permission unknown" : item.write ? "Can write" : "Read only"}
          {" · "}{item.lastUsedAt ? `Last used ${formatTime(item.lastUsedAt)}` : "Last use unknown"}
        </p>
      </div>
      {!resolved && item.status !== "not_checked" && <div className="sm:text-right">
        <p className="font-semibold">Score {item.score}</p>
        {href && <Link className={`${textLink} inline-flex min-h-11 items-center`} href={href}
          aria-label={`Open offboarding for ${item.accountId ?? item.resource}`}>Open offboarding</Link>}
      </div>}
    </li>
  );
}

export function ScanResults({ scan, historical }: { scan: Scan; historical: boolean }) {
  const [filter, setFilter] = useState("all");
  const matches = scan.findings.map((item, index) => ({ item, index }))
    .filter(({ item }) => filter === "all" || item.status === filter || item.change === filter);
  return (
    <section aria-labelledby="evidence-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="evidence-heading">Access evidence</h2>
        <Link className={`${textLink} inline-flex min-h-11 items-center`} href={`/scans/${encodeURIComponent(scan.id)}/paths`}>Explore access paths</Link>
      </div>
      <p className="text-muted">{scan.mode === "live" ? "Live" : "Simulated"} · Checked {formatTime(scan.createdAt)}</p>
      {historical && <p className="rounded-lg bg-info-soft p-4">Historical scan. Select the latest scan or run a new one before opening an offboarding.</p>}
      {scan.gaps > 0 && <p className="rounded-lg bg-unknown-soft p-4 text-unknown" role="status">
        {scan.gaps} {scan.gaps === 1 ? "coverage gap" : "coverage gaps"}. Missing evidence cannot confirm that access ended. Review the items marked “Not checked”.
      </p>}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Object.entries(labels).map(([key, name]) => (
          <div key={key} className={`${panel} p-4`}>
            <dt className="text-sm text-muted">{name}</dt>
            <dd className="text-2xl font-bold">{scan.findings.filter(f => f.status === key).length}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">{scan.previousId
        ? `Compared with the preceding scan. ${scan.resolved.length} resolved.`
        : "First scan. Run another scan to compare findings."}</p>
      <details className="text-sm">
        <summary className="font-medium">How scores work</summary>
        <p className="mt-2">Ghost accounts start at 50 points and unknown owners at 25. Write access adds 30 and use in the past 30 days adds 20. Check the roster and evidence before starting a case.</p>
      </details>
      <label className="flex flex-wrap items-center gap-3 font-medium">
        Show
        <select value={filter} onChange={event => setFilter(event.target.value)} className="min-h-11 rounded-lg border border-muted bg-surface px-3">
          <option value="all">All findings</option>
          {Object.entries({ ...labels, ...changeLabels }).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      {!matches.length ? <p role="status">No matching findings.</p> : (
        <ul className={`${panel} ${rows}`}>
          {matches.map(({ item, index }) => <Item key={index} item={item}
            href={!historical && item.status === "ghost" && item.accountId
              ? `/cases/new?scan=${encodeURIComponent(scan.id)}&finding=${index}` : undefined} />)}
        </ul>
      )}
      {scan.resolved.length > 0 && <section aria-labelledby="resolved-heading">
        <h2 className="mb-3" id="resolved-heading">Resolved since the preceding scan</h2>
        <ul className={`${panel} ${rows}`}>{scan.resolved.map((item, index) => <Item key={index} item={item} resolved />)}</ul>
      </section>}
    </section>
  );
}
