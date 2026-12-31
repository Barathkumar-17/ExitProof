import { reportFacts } from "../../ai/facts";
import type { ReportView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { actionLabels, providerNames, verdictStyles } from "../labels";
import { checkReasonText, formatTime, sortByVerdict } from "../view";
import { Explanation } from "./explanation";
import { StatusBadge } from "./status-badge";
import { panel, primaryButton, rows } from "./styles";

type Item = ReportView["items"][number];

type Props = {
  report: ReportView;
  successor?: string;
  /** Deploy keys the admin chose not to delete. */
  keptKeyIds?: string[];
  onVerify?: () => void;
  busy?: boolean;
};

export function ReportBody({ report, successor, keptKeyIds = [], onVerify, busy = false }: Props) {
  const items = sortByVerdict(report.items);
  const open = items.filter((i) => i.result?.verdict !== "closed");
  const closed = items.filter((i) => i.result?.verdict === "closed");
  const work = closed.filter((i) => i.kind === "issue" || i.kind === "task");
  const { still_open, unknown } = report.counts;
  const gaps = still_open + unknown;
  return (
    <>
      <div className={`rounded-lg border-2 p-4 sm:p-6 ${gaps === 0 ? "border-closed bg-closed-soft" : "border-open bg-open-soft"}`}>
        <p className="text-2xl font-bold">{gaps === 0 ? "Every item is closed." : `${gaps} ${gaps === 1 ? "item is" : "items are"} not proven closed.`}</p>
        <p className="mt-1">{report.counts.closed} closed, {still_open} still open, {unknown} unknown.</p>
        {gaps > 0 && <p className="mt-1">Deal with the items under “Needs your attention”, then check again.</p>}
        {onVerify && <button type="button" className={`${primaryButton} mt-3`} aria-disabled={busy} onClick={onVerify}>Check every item again</button>}
      </div>
      <Explanation facts={reportFacts(report, keptKeyIds.length)} request={explainFacts} />
      <Rows title="Needs your attention" items={open} keptKeyIds={keptKeyIds} />
      <Rows title="Access proven closed" items={closed.filter((i) => !work.includes(i))} keptKeyIds={keptKeyIds} />
      <Rows title={`Work handed over${successor ? ` to ${successor}` : ""}`} items={work} keptKeyIds={keptKeyIds} />
      <p className="text-muted">
        {report.approvedBy ? `Approved by ${report.approvedBy} on ${formatTime(report.approvedAt)}.` : "No plan approval is recorded."}
      </p>
      <p className="max-w-prose text-sm text-muted">{report.scope}</p>
    </>
  );
}

function Rows({ title, items, keptKeyIds }: { title: string; items: Item[]; keptKeyIds: string[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul className={`${panel} ${rows} mt-2`}>
        {items.map((item) => (
          <li key={item.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_1.4fr_8rem] sm:gap-4">
            <div>
              <p className="font-medium">{item.label}</p>
              <p className="text-sm text-muted">{providerNames[item.provider]}: {keptKeyIds.includes(item.id) ? "Deploy key you kept" : actionLabels[item.actionId]}</p>
              {keptKeyIds.includes(item.id) && item.result?.verdict !== "closed" && (
                <p className="mt-1 text-sm">You did not tick this key, so it was not deleted. If nobody needs it, delete it in GitHub under the repository’s Settings, Deploy keys, then check again.</p>
              )}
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
    </section>
  );
}
