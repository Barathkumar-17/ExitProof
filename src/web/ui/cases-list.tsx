import Link from "next/link";
import type { CaseSummary } from "../../core/api";
import { caseStatusStyles, nextStepLabels } from "../labels";
import { formatTime } from "../view";
import { StatusBadge } from "./status-badge";
import { panel, rows, textLink } from "./styles";

/** The sample cases share one name, so say what each one shows. */
const examples: Record<string, string> = {
  "example-paused": "Example: a step is stuck",
  "example-mixed": "Example: changes at different stages",
  "example-uncertain": "Example: an account needs confirming",
};
const example = (id: string) => (id.startsWith("example-") ? examples[id] ?? `Example: ${id.slice(8).replaceAll("-", " ")}` : null);

/** Most urgent first, in the groups and inside each one. */
const groups: { title: string; statuses: CaseSummary["status"][] }[] = [
  { title: "Needs you", statuses: ["paused", "awaiting_approval", "complete_with_gaps", "draft"] },
  { title: "Working", statuses: ["running", "verifying", "discovering"] },
  { title: "Finished", statuses: ["complete"] },
];

function gapsText({ status, openGaps, lastCheckedAt }: CaseSummary): string | null {
  if (!lastCheckedAt) return null;
  const gaps = status === "complete" && openGaps === 0 ? "Every item proven closed" : `${openGaps} ${openGaps === 1 ? "item" : "items"} not proven closed`;
  return `${gaps}, checked ${formatTime(lastCheckedAt)}`;
}

function Row({ item }: { item: CaseSummary }) {
  const gaps = gapsText(item);
  return (
    <li className="relative grid gap-3 px-5 py-4 first:rounded-t-xl last:rounded-b-xl hover:bg-ground/60 sm:grid-cols-[1fr_16rem_12rem] sm:items-center sm:gap-6">
      <div>
        <p className="font-semibold">{item.leaverName}</p>
        <p className="text-sm text-muted">{example(item.id) ?? `Started ${formatTime(item.createdAt)}`}</p>
      </div>
      <div>
        <StatusBadge status={caseStatusStyles[item.status]} />
        {gaps && <p className="mt-1 text-sm text-muted">{gaps}</p>}
      </div>
      {/* The link covers the whole row, so there is one target and one focus outline. */}
      <Link href={`/cases/${encodeURIComponent(item.id)}`} className={`${textLink} after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-action sm:justify-self-end`}>
        {nextStepLabels[item.status]}<span className="sr-only"> for {item.leaverName}</span>
      </Link>
    </li>
  );
}

export function CasesList({ cases }: { cases: CaseSummary[] }) {
  if (cases.length === 0) return <p className="mt-2 text-muted">No one is being offboarded yet. Choose “Offboard someone” to start.</p>;
  return groups.map(({ title, statuses }) => {
    const list = cases.filter((c) => statuses.includes(c.status)).sort((a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status));
    return list.length > 0 && (
      <section key={title} className="mt-6 first-of-type:mt-3">
        <h3>{title} <span className="font-normal text-muted">({list.length})</span></h3>
        <ul className={`${panel} ${rows} mt-2`}>{list.map((item) => <Row key={item.id} item={item} />)}</ul>
      </section>
    );
  });
}
