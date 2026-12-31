"use client";
import { useEffect, useState } from "react";
import type { CaseView, ReportView } from "../../core/api";
import { ReportBody } from "./report-body";
import { secondaryButton } from "./styles";
import { client } from "./use-case";

type Props = { view: CaseView; busy: boolean; onVerify: () => void };

export function ReportScreen({ view, busy, onVerify }: Props) {
  const [report, setReport] = useState<ReportView | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setFailed(false);
    client.report(view.id).then((next) => current && setReport(next), () => current && setFailed(true));
    return () => { current = false; };
  }, [view.id, view.updatedAt, attempt]);

  if (failed) {
    return (
      <div role="alert">
        <p>The report did not load.</p>
        <button type="button" className={`${secondaryButton} mt-2`} onClick={() => setAttempt((n) => n + 1)}>Load again</button>
      </div>
    );
  }
  if (!report) return <p role="status" className="text-muted">Loading the report.</p>;
  return (
    <div className="space-y-6">
      <ReportBody report={report} />
      <button type="button" className={secondaryButton} aria-disabled={busy} onClick={onVerify}>Check every item again</button>
    </div>
  );
}
