"use client";
import { useEffect, useRef } from "react";
import type { CaseView } from "../../core/api";
import { caseStatusHelp, caseStatusStyles } from "../labels";
import { screenFor } from "../view";
import { PlanReview } from "./plan-review";
import { ProgressSteps } from "./progress-steps";
import { ReportScreen } from "./report-screen";
import { RunView } from "./run-view";
import { StatusBadge } from "./status-badge";
import { client, useCase } from "./use-case";

const titles = { review: "Review", run: "Progress", report: "Report" };

export function CaseScreen({ initial }: { initial: CaseView }) {
  const actions = useCase(initial);
  const { view, error, stale } = actions;
  const screen = screenFor(view.status);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(screen);

  // The pressed button disappears when the screen changes, so keyboard focus moves to the new title.
  useEffect(() => {
    document.title = `${titles[screen]}: ${view.leaver.name} | ExitProof`;
    if (shown.current !== screen) heading.current?.focus();
    shown.current = screen;
  }, [screen, view.leaver.name]);
  return (
    <div className="space-y-6">
      <ProgressSteps current={screen} />
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 ref={heading} tabIndex={-1}>Offboarding {view.leaver.name}</h1>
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
