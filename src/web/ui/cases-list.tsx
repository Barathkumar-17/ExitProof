import Link from "next/link";
import type { CaseSummary } from "../../core/api";
import { caseStatusStyles } from "../labels";
import { formatTime } from "../view";
import { StatusBadge } from "./status-badge";
import { panel, rows } from "./styles";

export function CasesList({ cases }: { cases: CaseSummary[] }) {
  if (cases.length === 0) return <p className={`${panel} mt-6 p-6 text-muted`}>No cases yet. Start one when someone is leaving.</p>;
  return (
    <ul className={`${panel} ${rows} mt-6`}>
      {cases.map((item) => (
        <li key={item.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[1fr_auto_8rem_14rem] sm:items-center sm:gap-6">
          <div>
            <Link href={`/cases/${encodeURIComponent(item.id)}`} className="font-semibold text-action underline underline-offset-2">{item.leaverName}</Link>
            <p className="text-sm text-muted">{item.id}</p>
          </div>
          <StatusBadge status={caseStatusStyles[item.status]} />
          <p className="text-sm">{item.lastCheckedAt ? `${item.openGaps} open ${item.openGaps === 1 ? "gap" : "gaps"}` : "Not checked"}</p>
          <p className="text-sm text-muted">Last check: {formatTime(item.lastCheckedAt)}</p>
        </li>
      ))}
    </ul>
  );
}
