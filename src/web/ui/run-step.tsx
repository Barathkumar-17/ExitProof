"use client";
import { useState } from "react";
import { stepLine, type Step } from "../items";
import { actionLabels, stepStateHelp, stepStateStyles } from "../labels";
import { reasonText, waitText } from "../view";
import { AccessLine } from "./access-line";
import { StatusBadge } from "./status-badge";
import { secondaryButton } from "./styles";

type Props = { step: Step; now: number | null; busy: boolean; onSkip: () => void };

export function RunStep({ step, now, busy, onSkip }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const { state } = step;
  const reason = state === "paused" ? null : reasonText(step.reason, step.provider);
  const explained = !["pending", "running", "done"].includes(state);
  return (
    <li className="px-5 py-4">
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 sm:gap-x-5 sm:grid-cols-[auto_1fr_auto] sm:items-start">
        {/* Only a change being made right now moves. */}
        <AccessLine state={stepLine(state)} className={`sm:mt-0.5 ${state === "running" ? "" : "[&_path]:animate-none"}`} />
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <p className="font-semibold break-words">{step.label}</p>
          <p className="text-sm text-muted">{`${actionLabels[step.actionId]}.${step.attempts > 1 ? ` ${step.attempts} attempts.` : ""}`}</p>
          {reason && <p className="mt-1 text-sm font-medium">{reason}</p>}
          {explained && <p className="mt-1 text-sm">{stepStateHelp[state]}</p>}
          {state === "retry_wait" && step.nextRunAt && <p className="text-sm text-muted">{waitText(step.nextRunAt, now)}</p>}
        </div>
        <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3"><StatusBadge status={stepStateStyles[state]} /></div>
      </div>
      {state === "paused" && !confirming && (
        <button type="button" autoFocus={returnFocus} className={`${secondaryButton} mt-3 sm:ml-23`} onClick={() => setConfirming(true)}>Skip this step<span className="sr-only">: {step.label}</span></button>
      )}
      {state === "paused" && confirming && (
        <div role="group" aria-label={`Skip ${step.label}`} className="mt-3 rounded-lg bg-ground p-4 sm:ml-23">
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
