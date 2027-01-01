"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Finding, Scan } from "../../core/scan";
import { providerNames } from "../labels";
import { plural } from "../scene";
import { formatTime } from "../view";
import { Head } from "./head";
import { ServiceMark } from "./service-mark";
import { primaryButton, rows, secondaryButton, textLink } from "./styles";

type Entry = { item: Finding; index: number };
type Group = { id: string; account: string; entries: Entry[] };
const pageSize = 20;

const thing: Record<Finding["kind"], (item: Finding) => string> = {
  member: (i) => `Member of ${i.resource}`, invitation: (i) => `Invited to ${i.resource}`, outside: (i) => `Outside collaborator in ${i.resource}`,
  key: (i) => `Deploy key ${i.externalId} for ${i.resource}`, account: () => "App account", project: (i) => `Member of project ${i.resource}`, gap: (i) => i.externalId,
};

/** What was read about one thing, in words. Missing facts are said, not guessed. */
function facts(item: Finding, compared: boolean): string {
  const change = compared && item.change === "new" ? "New since the last scan. " : compared && item.change === "changed" ? "Changed since the last scan. " : "";
  if (item.kind === "invitation") return `${change}Not accepted yet.`;
  const use = item.lastUsedAt ? `Last used ${formatTime(item.lastUsedAt)}.` : "No record of use.";
  if (item.kind === "key") return `${change}${item.write === null ? "Write access unknown." : item.write ? "Can write." : "Read only."} ${use}`;
  return change + (item.kind === "account" ? item.evidence : item.write ? "Can write." : "");
}

/** One entry for each account, keeping the riskiest first. GitHub names ignore case. */
export function ghostAccounts(findings: Finding[]): Group[] {
  const groups = new Map<string, Group>();
  findings.forEach((item, index) => {
    if (item.status !== "ghost" || !item.accountId) return;
    const id = `${item.provider}:${item.provider === "github" ? item.accountId.toLowerCase() : item.accountId}`;
    const group = groups.get(id) ?? { id, account: item.accountId, entries: [] };
    group.entries.push({ item, index });
    groups.set(id, group);
  });
  return [...groups.values()];
}

/** Strings from the person to each thing. Rows share one height, so each string ends at its row. */
function Strings({ count }: { count: number }) {
  const line = { fill: "none", stroke: "#E8452C", strokeWidth: 5, strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <svg aria-hidden="true" viewBox={`0 0 100 ${count * 100}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
      <g className="sm:hidden">{Array.from({ length: count }, (_, i) => <path key={i} {...line} d={`M50 0V${i * 100 + 30}Q50 ${i * 100 + 50} 100 ${i * 100 + 50}`} />)}</g>
      <g className="max-sm:hidden">{Array.from({ length: count }, (_, i) => <path key={i} {...line} d={`M0 ${count * 50}C55 ${count * 50} 45 ${i * 100 + 50} 100 ${i * 100 + 50}`} />)}</g>
    </svg>
  );
}

function Ghost({ group, scan, historical }: { group: Group; scan: Scan; historical: boolean }) {
  const { account, entries } = group, first = entries[0]!;
  return (
    <li className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-y-1 py-5 [overflow-wrap:anywhere] sm:grid-cols-[13rem_6rem_minmax(0,1fr)_auto] sm:items-center lg:grid-cols-[15rem_9rem_minmax(0,1fr)_auto]">
      <div className="col-span-2 flex items-center gap-4 sm:col-span-1">
        <Head name={account} />
        <div className="min-w-0">
          <h3 className="text-xl leading-tight sm:text-2xl">{account}</h3>
          <p className="text-muted">{providerNames[first.item.provider]}</p>
        </div>
      </div>
      <div className="relative self-stretch"><Strings count={entries.length} /></div>
      <ul className="grid auto-rows-fr">
        {entries.map(({ item, index }) => (
          <li key={index} className="flex items-center gap-3 py-2">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full border-4 border-ink bg-surface"><ServiceMark provider={item.provider} className="size-4" /></span>
            <span><span className="block font-bold">{thing[item.kind](item)}</span>{facts(item, scan.previousId !== null)}</span>
          </li>
        ))}
      </ul>
      {!historical && <Link className={`${primaryButton} col-start-2 mt-1 justify-self-start sm:col-start-auto sm:mt-0 sm:ml-5`} aria-label={`Start an exit for ${account}`}
        href={`/cases/new?scan=${encodeURIComponent(scan.id)}&finding=${first.index}`}>Start exit</Link>}
    </li>
  );
}

/** Lists that are not the answer, kept short until asked for. */
function More({ title, note, open = false, children }: { title: string; note?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="rounded-3xl bg-surface px-5 [overflow-wrap:anywhere] sm:px-7">
      <summary className="min-h-14 py-3.5"><h2 className="ml-1 inline text-xl">{title}</h2></summary>
      <div className="pb-5">{note && <p className="mb-2 max-w-prose">{note}</p>}{children}</div>
    </details>
  );
}

function Evidence({ items }: { items: Finding[] }) {
  return (
    <ul className={rows}>
      {items.map((item, i) => (
        <li key={i} className="grid gap-x-6 py-3 sm:grid-cols-2">
          <p><strong className="block">{item.accountId ?? (item.kind === "gap" ? providerNames[item.provider] : "Owner unknown")}</strong>{thing[item.kind](item)}</p>
          <p>{item.reason} {item.evidence}{item.kind === "key" && <span className="block text-muted">{facts(item, false)}</span>}</p>
        </li>
      ))}
    </ul>
  );
}

export function ScanResults({ scan, historical }: { scan: Scan; historical: boolean }) {
  const [shown, setShown] = useState(pageSize);
  const ghosts = ghostAccounts(scan.findings);
  const pick = (status: Finding["status"]) => scan.findings.filter((f) => f.status === status);
  const unowned = pick("unknown_owner"), gaps = pick("not_checked"), active = pick("active"), found = pick("ghost");
  return (
    <div className="space-y-4">
      {historical && <p className="mx-auto max-w-2xl rounded-3xl bg-surface px-5 py-3 text-center">This scan is out of date. Use the latest one to start an exit.</p>}
      {ghosts.length > 0 && <section aria-labelledby="ghosts">
        <h2 id="ghosts" className="sr-only">Not on your team</h2>
        <ul className="divide-y-2 divide-line">{ghosts.slice(0, shown).map((group) => <Ghost key={group.id} group={group} scan={scan} historical={historical} />)}</ul>
        {ghosts.length > shown && <p className="text-center"><button type="button" className={secondaryButton} onClick={() => setShown(shown + pageSize)}>Show more ({ghosts.length - shown} left)</button></p>}
      </section>}
      {gaps.length > 0 && <More open title={`${plural(gaps.length, "place")} not checked`} note="This scan can’t say whether access ended there."><Evidence items={gaps} /></More>}
      {unowned.length > 0 && <More open title={`${unowned.length} with no known owner`} note="Ask who uses these before you touch them."><Evidence items={unowned} /></More>}
      {scan.resolved.length > 0 && <More title={`${scan.resolved.length} no longer listed since the last scan`} note="This is what the last scan saw."><Evidence items={scan.resolved} /></More>}
      {found.length > 0 && <More title={`Evidence for ${plural(ghosts.length, "account")}`}><Evidence items={found} /></More>}
      {active.length > 0 && <More title={`${active.length} on your team`}><Evidence items={active} /></More>}
      <p className="text-center"><Link className={`${textLink} inline-flex min-h-11 items-center`} href={`/scans/${encodeURIComponent(scan.id)}/paths`}>Access paths</Link></p>
    </div>
  );
}
