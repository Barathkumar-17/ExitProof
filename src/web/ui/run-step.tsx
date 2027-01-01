"use client";
import { useState } from "react";
import type { Step } from "../items";
import { actionLabels, stepStateHelp, stepStateStyles } from "../labels";
import { reasonText, waitText } from "../view";
import { StatusBadge } from "./status-badge";
import { secondaryButton, textLink } from "./styles";

type Props = { step: Step; now: number | null; busy: boolean; onSkip: () => void };

export function RunStep({ step, now, busy, onSkip }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const { state } = step, paused = state === "paused";
  // Why a service is paused is said once, above its steps.
  const reason = paused ? null : reasonText(step.reason, step.provider);
  const explained = ["retry_wait", "needs_check", "failed"].includes(state);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-bold break-words">{step.label}</p>
          <p className="text-muted">{`${actionLabels[step.actionId]}.${step.attempts > 1 ? ` ${step.attempts} attempts.` : ""}`}</p>
          {(reason || explained) && <p>{[reason, explained && stepStateHelp[state]].filter(Boolean).join(" ")}</p>}
          {state === "retry_wait" && step.nextRunAt && <p>{waitText(step.nextRunAt, now)}</p>}
        </div>
        <StatusBadge status={stepStateStyles[state]} />
      </div>
      {paused && !confirming && (
        <button type="button" autoFocus={returnFocus} className={`${textLink} min-h-11`} onClick={() => setConfirming(true)}>Skip this step<span className="sr-only">: {step.label}</span></button>
      )}
      {paused && confirming && (
        <div role="group" aria-label={`Skip ${step.label}`} className="mt-2 space-y-3 rounded-3xl bg-ground p-5">
          <p>ExitProof will not make this change. The item is still checked at the end and may stay open.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={secondaryButton} aria-disabled={busy} onClick={onSkip}>Skip it</button>
            <button type="button" autoFocus className={secondaryButton} onClick={() => { setReturnFocus(true); setConfirming(false); }}>Don’t skip</button>
          </div>
        </div>
      )}
    </li>
  );
}
