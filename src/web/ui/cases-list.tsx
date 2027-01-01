import Link from "next/link";
import type { CaseSummary } from "../../core/api";
import { caseStatusStyles, nextStepLabels } from "../labels";
import { formatTime } from "../view";
import { Head } from "./head";
import { StatusBadge } from "./status-badge";
import { textLink } from "./styles";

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

const order = groups.flatMap((g) => g.statuses);
export const byUrgency = (cases: CaseSummary[]) => [...cases].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));

function gapsText({ status, openGaps, lastCheckedAt }: CaseSummary): string | null {
  if (!lastCheckedAt) return null;
  const gaps = status === "complete" && openGaps === 0 ? "Every item proven closed" : `${openGaps} ${openGaps === 1 ? "item" : "items"} not proven closed`;
  return `${gaps}, checked ${formatTime(lastCheckedAt)}`;
}

function Row({ item }: { item: CaseSummary }) {
  const gaps = gapsText(item);
  return (
    <li className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-2 rounded-3xl bg-surface px-5 py-4 [overflow-wrap:anywhere] sm:px-6 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,18rem)_13rem]">
      <Head name={item.leaverName} className="w-12" />
      <div>
        <h3 className="text-xl">{item.leaverName}</h3>
        <p className="text-base text-muted">{example(item.id) ?? `Started ${formatTime(item.createdAt)}`}</p>
      </div>
      <div className="col-start-2 md:col-start-3">
        <StatusBadge status={caseStatusStyles[item.status]} />
        {gaps && <p className="mt-1 text-base text-muted">{gaps}</p>}
      </div>
      {/* The link covers the whole row, so there is one target and one focus outline. */}
      <Link href={`/cases/${encodeURIComponent(item.id)}`} className={`${textLink} col-start-2 after:absolute after:inset-0 after:rounded-3xl hover:after:bg-ink/5 focus-visible:outline-none focus-visible:after:outline-4 focus-visible:after:outline-offset-2 focus-visible:after:outline-[#2f4fe0] md:col-start-4 md:justify-self-end`}>
        {nextStepLabels[item.status]}<span className="sr-only"> for {item.leaverName}</span>
      </Link>
    </li>
  );
}

export function CasesList({ cases }: { cases: CaseSummary[] }) {
  return groups.map(({ title, statuses }) => {
    const list = byUrgency(cases.filter((c) => statuses.includes(c.status)));
    return list.length > 0 && (
      <section key={title} className="mt-10 first-of-type:mt-0">
        <h2>{title} <span className="font-normal text-muted">({list.length})</span></h2>
        <ul className="mt-3 space-y-2">{list.map((item) => <Row key={item.id} item={item} />)}</ul>
      </section>
    );
  });
}
