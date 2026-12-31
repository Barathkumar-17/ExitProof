"use client";
import type { CaseView } from "../../core/api";
import { caseStatusHelp, caseStatusStyles } from "../labels";
import { screenFor } from "../view";
import { PlanReview } from "./plan-review";
import { ReportScreen } from "./report-screen";
import { RunView } from "./run-view";
import { StatusBadge } from "./status-badge";
import { client, useCase } from "./use-case";

const titles = { review: "Plan review", run: "Run", report: "Report" };

export function CaseScreen({ initial }: { initial: CaseView }) {
  const actions = useCase(initial);
  const { view, error, stale } = actions;
  const screen = screenFor(view.status);
  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1>{titles[screen]}: {view.leaver.name}</h1>
          <span role="status"><StatusBadge status={caseStatusStyles[view.status]} /></span>
        </div>
        <p className="mt-1 text-muted">
          {view.leaver.email} is leaving. {view.successor.name} takes over their work.
        </p>
        <p className="mt-2">{caseStatusHelp[view.status]}</p>
      </div>
      {error && <p role="alert" className="rounded-md bg-open-soft px-4 py-3 text-open">{error}</p>}
      {stale && <p role="status" className="rounded-md bg-unknown-soft px-4 py-3 text-unknown">Could not refresh. This is the last known state. Trying again.</p>}
      {screen === "review" && <PlanReview actions={actions} />}
      {screen === "run" && <RunView actions={actions} />}
      {screen === "report" && <ReportScreen view={view} busy={actions.busy} onVerify={() => actions.run(() => client.verify(view.id))} />}
    </div>
  );
}
