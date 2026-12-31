import { reportFacts } from "../../ai/facts";
import type { ReportView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { actionLabels, providerNames, verdictStyles } from "../labels";
import { checkReasonText, formatTime, sortByVerdict } from "../view";
import { Explanation } from "./explanation";
import { StatusBadge } from "./status-badge";
import { panel, rows } from "./styles";

export function ReportBody({ report }: { report: ReportView }) {
  const gaps = report.counts.still_open + report.counts.unknown;
  return (
    <>
      <p className="text-lg font-semibold">
        {gaps === 0 ? "Every item is closed." : `${gaps} ${gaps === 1 ? "item is" : "items are"} not proven closed.`}
      </p>
      <dl className="grid grid-cols-3 gap-2 sm:max-w-xl">
        {(["still_open", "unknown", "closed"] as const).map((verdict) => (
          <div key={verdict} className={`${panel} p-4`}>
            <dt><StatusBadge status={verdictStyles[verdict]} /></dt>
            <dd className="mt-2 text-3xl font-bold tabular-nums">{report.counts[verdict]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted">
        {report.approvedBy ? `Approved by ${report.approvedBy} on ${formatTime(report.approvedAt)}.` : "No plan approval is recorded."}
      </p>
      <Explanation facts={reportFacts(report)} request={explainFacts} />
      <ul className={`${panel} ${rows}`}>
        {sortByVerdict(report.items).map((item) => (
          <li key={item.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[1fr_1fr_8rem] sm:items-start">
            <div>
              <p className="font-medium">{item.label}</p>
              <p className="text-sm text-muted">{providerNames[item.provider]}: {actionLabels[item.actionId]}</p>
            </div>
            <div className="text-sm">
              {item.result ? (
                <>
                  <p>{checkReasonText(item.result.reason)}</p>
                  <p className="text-muted">Evidence: {item.result.evidence || "none"}</p>
                  <p className="text-muted">Checked {formatTime(item.result.checkedAt)}</p>
                </>
              ) : <p className="text-muted">Not checked yet.</p>}
            </div>
            <div className="sm:justify-self-end"><StatusBadge status={verdictStyles[item.result?.verdict ?? "unknown"]} /></div>
          </li>
        ))}
      </ul>
      <p className="max-w-prose text-sm text-muted">{report.scope}</p>
    </>
  );
}
