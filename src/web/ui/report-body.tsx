import { reportFacts } from "../../ai/facts";
import type { ReportView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { isWork } from "../items";
import { sortByVerdict } from "../view";
import { Explanation } from "./explanation";
import { ClosedList, GapList, type Predictions } from "./report-items";
import { ReportRecord, ReportScope } from "./report-record";
import { ReportVerdict } from "./report-verdict";

type Props = {
  report: ReportView;
  successor?: string;
  /** Deploy keys the admin chose not to delete. */
  keptKeyIds?: string[];
  predictions?: Predictions;
};

/** The record, in the order a reader needs it: answer, approval, gaps, proof, limits. */
export function ReportBody({ report, successor, keptKeyIds = [], predictions }: Props) {
  const items = sortByVerdict(report.items);
  const closed = items.filter((i) => i.result?.verdict === "closed"), work = closed.some(isWork);
  return (
    <>
      <ReportVerdict leaverName={report.leaverName} items={items}><Explanation facts={reportFacts(report, keptKeyIds.length)} request={explainFacts} /></ReportVerdict>
      <ReportRecord report={report} />
      <GapList items={items.filter((i) => i.result?.verdict !== "closed")} keptKeyIds={keptKeyIds} predictions={predictions} />
      <ClosedList title={work ? `Proven closed or handed over${successor ? ` to ${successor}` : ""}` : "Proven closed"}
        items={[...closed.filter((i) => !isWork(i)), ...closed.filter(isWork)]} keptKeyIds={keptKeyIds} predictions={predictions} />
      <ReportScope scope={report.scope} />
    </>
  );
}
