import type { ReportView } from "../../core/api";
import { formatTime } from "../view";

/** Who approved this, and when. */
export function ReportRecord({ report }: { report: ReportView }) {
  const lines = [
    ["Approved by", report.approvedBy ?? "No plan approval is recorded."],
    ["Approved on", report.approvedBy ? formatTime(report.approvedAt) : "Not recorded"],
    ["Report made", formatTime(report.generatedAt)],
  ];
  return (
    <dl className="grid gap-x-8 gap-y-2 rounded-3xl bg-info-soft px-6 py-4 break-inside-avoid sm:grid-cols-3 print:px-0 print:py-0">
      {lines.map(([term, value]) => <div key={term}><dt className="text-[.94em] text-muted">{term}</dt><dd className="font-bold [overflow-wrap:anywhere]">{value}</dd></div>)}
    </dl>
  );
}

/** What the reads cover, with what they miss in plain view. */
export function ReportScope({ scope }: { scope: string }) {
  const sentences = scope.split(/(?<=\.)\s+/), missed = sentences.filter((s) => s.includes("not checked"));
  return (
    <section aria-labelledby="scope" className="space-y-2 rounded-3xl bg-unknown-soft px-6 py-5 break-inside-avoid print:border-2 print:border-unknown print:bg-transparent print:py-3">
      <h2 id="scope">{missed.length ? "Not checked" : "What was checked"}</h2>
      {missed.length > 0 && <ul className="list-disc space-y-1 pl-5 font-bold">{missed.map((s) => <li key={s}>{s}</li>)}</ul>}
      <p>{sentences.filter((s) => !missed.includes(s)).join(" ")} Each result is true for the moment it was read. Access can come back later.</p>
    </section>
  );
}
