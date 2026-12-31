import type { ReactNode } from "react";
import { reportFacts } from "../../ai/facts";
import type { ReportView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { isWork } from "../items";
import { sortByVerdict } from "../view";
import { Explanation } from "./explanation";
import { ClosedList, GapList } from "./report-items";
import { ReportRecord } from "./report-record";
import { ReportVerdict } from "./report-verdict";
import { primaryButton } from "./styles";

type Props = {
  report: ReportView;
  successor?: string;
  /** Deploy keys the admin chose not to delete. */
  keptKeyIds?: string[];
  onVerify?: () => void;
  busy?: boolean;
  /** Extra controls for the record, such as printing. */
  recordActions?: ReactNode;
};

export function ReportBody({ report, successor, keptKeyIds = [], onVerify, busy = false, recordActions }: Props) {
  const items = sortByVerdict(report.items);
  const closed = items.filter((i) => i.result?.verdict === "closed");
  return (
    <>
      <ReportVerdict leaverName={report.leaverName} items={items}>
        {onVerify && <button type="button" className={`${primaryButton} print:hidden`} aria-disabled={busy} onClick={onVerify}>Check every item again</button>}
      </ReportVerdict>
      <GapList items={items.filter((i) => i.result?.verdict !== "closed")} keptKeyIds={keptKeyIds} />
      <Explanation facts={reportFacts(report, keptKeyIds.length)} request={explainFacts} />
      <ClosedList id="closed-access" title="Access proven closed" items={closed.filter((i) => !isWork(i))} keptKeyIds={keptKeyIds} />
      <ClosedList id="closed-work" title={`Work handed over${successor ? ` to ${successor}` : ""}`} items={closed.filter(isWork)} keptKeyIds={keptKeyIds} />
      <ReportRecord report={report}>{recordActions}</ReportRecord>
    </>
  );
}
