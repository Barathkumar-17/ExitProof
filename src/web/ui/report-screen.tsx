"use client";
import { useEffect, useState } from "react";
import type { CaseView, ReportView } from "../../core/api";
import { ReportBody } from "./report-body";
import { EvidenceDownload, type ExportMode } from "./evidence-download";
import { SimulationResults, stalePrediction } from "./simulation";
import { secondaryButton } from "./styles";
import { client } from "./use-case";
import { keyItems } from "../view";

type Props = { view: CaseView; exportMode: ExportMode; busy: boolean; onVerify: () => void };

export function ReportScreen({ view, exportMode, busy, onVerify }: Props) {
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
  if (!report) return <p role="status" className="text-muted">Loading the proof.</p>;
  return (
    <div className="space-y-12 print:space-y-6">
      <ReportBody report={report} successor={view.successor.name} busy={busy} onVerify={onVerify}
        recordActions={<button type="button" className={`${secondaryButton} print:hidden`} onClick={() => window.print()}>Print or save as PDF</button>}
        keptKeyIds={view.plan ? keyItems(view).filter((k) => !view.plan!.selectedKeyIds.includes(k.id)).map((k) => k.id) : []} />
      <EvidenceDownload caseId={view.id} mode={exportMode} />
      <a className={`${secondaryButton} print:hidden`} href={`/monitoring#case-${encodeURIComponent(view.id)}`}>Monitor this case</a>
      {view.plan?.simulation && (stalePrediction(view.plan)
        ? <p role="status">The saved simulation is out of date. Use the verified report above.</p>
        : <SimulationResults simulation={view.plan.simulation} report={report} />)}
    </div>
  );
}
