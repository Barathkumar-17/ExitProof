"use client";
import { useEffect, useState } from "react";
import { pauseFacts } from "../../ai/facts";
import type { CaseView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { actionLabels, providerNames, stepStateHelp, stepStateStyles } from "../labels";
import { pausedProviders, reasonText, waitText } from "../view";
import { Explanation } from "./explanation";
import { StatusBadge } from "./status-badge";
import { panel, primaryButton, rows, secondaryButton } from "./styles";
import { client, type CaseActions } from "./use-case";

type Step = CaseView["steps"][number];

/** null on the server, so the first browser render matches it. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function RunView({ actions }: { actions: CaseActions }) {
  const { view, busy, run } = actions;
  const now = useNow();
  const finished = view.steps.filter((s) => s.state === "done" || s.state === "failed").length;
  const failed = view.steps.filter((s) => s.state === "failed").length;
  const paused = pausedProviders(view);
  const facts = pauseFacts(view);
  return (
    <div className="space-y-6">
      {paused.length > 0 && (
        <section aria-labelledby="help" className="rounded-lg border border-unknown/40 bg-unknown-soft p-4">
          <h2 id="help">Your help is needed</h2>
          <ul>
            {view.steps.filter((s) => s.state === "paused").map((s) => <li key={s.id}>{reasonText(s.reason, s.provider) ?? `${s.label} is stuck.`}</li>)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-3">
            {paused.map((provider, index) => (
              <button key={provider} type="button" className={index === 0 ? primaryButton : secondaryButton} aria-disabled={busy}
                onClick={() => run(() => client.resume(view.id, provider))}>
                Continue with {providerNames[provider]}
              </button>
            ))}
          </div>
        </section>
      )}
      <section aria-labelledby="steps">
        <h2 id="steps">Changes</h2>
        <p role="status" className="text-muted">{`${finished} of ${view.steps.length} changes finished.${failed ? ` ${failed} ${failed === 1 ? "was" : "were"} not completed.` : ""}`}</p>
        <ol className={`${panel} ${rows} mt-2`}>
          {view.steps.map((step) => (
            <StepRow key={step.id} step={step} now={now} busy={busy} onSkip={() => run(() => client.skip(step.id))} />
          ))}
        </ol>
      </section>
      {facts && <Explanation facts={facts} request={explainFacts} />}
    </div>
  );
}

function StepRow({ step, now, busy, onSkip }: { step: Step; now: number | null; busy: boolean; onSkip: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const reason = reasonText(step.reason, step.provider);
  return (
    <li className="px-4 py-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
        <div>
          <p className="font-medium">{step.label}</p>
          <p className="text-sm text-muted">
            {`${providerNames[step.provider]}: ${actionLabels[step.actionId]}.${step.attempts ? ` ${step.attempts} ${step.attempts === 1 ? "attempt" : "attempts"}.` : ""}`}
          </p>
          {!["pending", "done", "paused"].includes(step.state) && <p className="text-sm">{stepStateHelp[step.state]}</p>}
          {reason && step.state !== "paused" && <p className="text-sm font-medium">{reason}</p>}
          {step.state === "retry_wait" && step.nextRunAt && <p className="text-sm text-muted">{waitText(step.nextRunAt, now)}</p>}
        </div>
        <StatusBadge status={stepStateStyles[step.state]} />
      </div>
      {step.state === "paused" && !confirming && (
        <button type="button" autoFocus={returnFocus} className={`${secondaryButton} mt-3`} onClick={() => setConfirming(true)}>Skip this step</button>
      )}
      {step.state === "paused" && confirming && (
        <div role="group" aria-label={`Skip ${step.label}`} className="mt-3 rounded-md border border-line bg-ground p-3">
          <p>ExitProof will not make this change. The item is still checked at the end and may remain open.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={secondaryButton} aria-disabled={busy} onClick={onSkip}>Skip step</button>
            <button type="button" autoFocus className={secondaryButton} onClick={() => { setReturnFocus(true); setConfirming(false); }}>Keep paused</button>
          </div>
        </div>
      )}
    </li>
  );
}
