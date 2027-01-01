"use client";
import { useEffect, useState } from "react";
import type { CaseView, ReportView } from "../../core/api";
import { ReportBody } from "./report-body";
import { EvidenceDownload, type ExportMode } from "./evidence-download";
import { stalePrediction } from "./simulation";
import { client } from "./use-case";
import { keyItems } from "../view";

type Props = { view: CaseView; exportMode: ExportMode };

export function ReportScreen({ view, exportMode }: Props) {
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
      <div role="alert" className="space-y-4 text-center">
        <p>The record did not load. What was saved has not changed.</p>
        <button type="button" className="pill small" onClick={() => setAttempt((n) => n + 1)}>Load again</button>
      </div>
    );
  }
  if (!report) return <p role="status" className="text-center text-muted">Loading the record.</p>;
  const { plan } = view, stale = plan !== null && stalePrediction(plan), expected = stale ? undefined : plan?.simulation?.choices[0];
  return (
    <div className="space-y-8 print:space-y-4">
      <ReportBody report={report} successor={view.successor.name}
        keptKeyIds={plan ? keyItems(view).filter((k) => !plan.selectedKeyIds.includes(k.id)).map((k) => k.id) : []}
        predictions={expected && new Map(expected.outcomes.map((o) => [o.itemId, o.prediction]))} />
      {stale && plan.simulation && <p>The saved prediction is out of date, so it is left out.</p>}
      <EvidenceDownload caseId={view.id} mode={exportMode}><button type="button" className="pill small soft !bg-info-soft" onClick={() => window.print()}>Print or save as PDF</button></EvidenceDownload>
    </div>
  );
}
