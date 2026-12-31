import type { ReactNode } from "react";
import type { ReportView } from "../../core/api";
import { formatTime } from "../view";

/** Who approved, when, and what the checks do not cover. */
export function ReportRecord({ report, children }: { report: ReportView; children?: ReactNode }) {
  const lines = [
    { term: "Plan approved by", value: report.approvedBy ?? "No plan approval is recorded." },
    { term: "Approved on", value: report.approvedBy ? formatTime(report.approvedAt) : "Not recorded" },
    { term: "Report made", value: formatTime(report.generatedAt) },
  ];
  return (
    <section aria-labelledby="record" className="border-t-2 border-ink pt-6 break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="record">Record of {report.leaverName}’s exit</h2>
        {children}
      </div>
      <dl className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-8">
        {lines.map(({ term, value }) => (
          <div key={term} className="flex flex-col-reverse justify-end">
            <dt className="mt-2 text-sm text-muted">{term}</dt>
            <dd className="border-b border-ink pb-2 font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-8">What was checked</h3>
      <p className="max-w-prose text-muted">{report.scope}</p>
    </section>
  );
}
