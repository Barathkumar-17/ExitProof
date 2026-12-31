import Link from "next/link";
import type { CaseSummary } from "../../core/api";
import { caseStatusStyles, nextStepLabels } from "../labels";
import { formatTime } from "../view";
import { StatusBadge } from "./status-badge";
import { panel, rows } from "./styles";

/** The sample cases share one name, so say which state each one shows. */
const example = (id: string) => (id.startsWith("example-") ? `Example: ${id.slice(8)}` : null);

/** Lower comes first: the ones waiting for the admin. */
const urgency: Record<CaseSummary["status"], number> = {
  paused: 0, awaiting_approval: 1, complete_with_gaps: 2, draft: 3, running: 4, verifying: 5, discovering: 6, complete: 7,
};

export function CasesList({ cases }: { cases: CaseSummary[] }) {
  if (cases.length === 0) return <p className={`${panel} mt-2 p-6 text-muted`}>No one is being offboarded yet. Choose “Offboard someone” to start.</p>;
  return (
    <ul className={`${panel} ${rows} mt-2`}>
      {[...cases].sort((a, b) => urgency[a.status] - urgency[b.status]).map((item) => (
        <li key={item.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[1fr_14rem_11rem] sm:items-center sm:gap-6">
          <div>
            <p className="font-semibold">{item.leaverName}</p>
            <p className="text-sm text-muted">{example(item.id) ?? `Started ${formatTime(item.createdAt)}`}</p>
          </div>
          <div>
            <StatusBadge status={caseStatusStyles[item.status]} />
            {item.lastCheckedAt && <p className="mt-1 text-sm text-muted">{item.openGaps} {item.openGaps === 1 ? "item" : "items"} not proven closed, checked {formatTime(item.lastCheckedAt)}</p>}
          </div>
          <Link href={`/cases/${encodeURIComponent(item.id)}`} className="inline-block py-1 font-semibold text-action underline underline-offset-2 sm:justify-self-end">
            {nextStepLabels[item.status]}<span className="sr-only"> for {item.leaverName}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
