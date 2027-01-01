import { useEffect, useRef } from "react";
import { planFacts } from "../../ai/facts";
import type { CaseView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { actionLabels } from "../labels";
import { keyItems } from "../view";
import { Explanation } from "./explanation";
import { HoldButton } from "./hold-button";
import { primaryButton, secondaryButton } from "./styles";
import { stalePrediction } from "./simulation";

type Props = {
  view: CaseView; selected: string[]; busy: boolean; blockedBy: string | null; lookAgainFirst: boolean;
  choicesSaved: boolean;
  readAgain: () => void; showList: () => void; approve: (planId: string, hash: string) => void;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export function ReviewDecision({ view, selected, busy, blockedBy, lookAgainFirst, choicesSaved, readAgain, showList, approve }: Props) {
  const { plan, steps } = view;
  const outdated = plan && stalePrediction(plan);
  const unsaved = plan && !choicesSaved;
  const blocked = blockedBy !== null;

  // The first time the final list appears, take the reader to it.
  const planHeading = useRef<HTMLHeadingElement>(null);
  const hadPlan = useRef(plan !== null);
  useEffect(() => {
    if (plan && !hadPlan.current) planHeading.current?.focus();
    hadPlan.current = plan !== null;
  }, [plan]);

  const kept = keyItems(view).filter((k) => !selected.includes(k.id));
  // Warnings about one item are already shown beside it.
  const warnings = [...new Set(plan?.warnings)].filter((w) => !view.items.some((i) => i.warnings.includes(w)));
  const facts = planFacts(view);
  const title = lookAgainFirst ? "Next: fix the problem" : unsaved ? "Save the new choices" : outdated ? "Prediction out of date" : plan ? "Ready to start?" : "Next: check the final list";
  const text = lookAgainFirst ? "Then look up access again. Nothing has changed."
    : unsaved ? "Make a new plan with these key choices before you approve."
    : outdated ? "Something changed since this plan was made. Make it again before you approve."
    : plan ? "Nothing changes until you approve." : "See every change in order. Nothing changes yet.";
  return (
    <section aria-labelledby="plan" className="space-y-4 rounded-3xl bg-ground p-5 sm:p-7">
      <div>
        <h2 id="plan" ref={planHeading} tabIndex={-1} className="scroll-mt-6">{title}</h2>
        <p className="mt-1" role="status">{text}</p>
      </div>
      {kept.length > 0 && <p className="font-bold break-words text-unknown">{selected.length || plan ? "Keys you are keeping" : "Keys not cut"}: {kept.map((k) => k.label.replace(/^Deploy key: /, "")).join(", ")}</p>}
      {warnings.length > 0 && <ul aria-label="Read before approving" className="list-disc pl-5 font-bold text-unknown">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      {plan && (
        <details>
          <summary className="min-h-11 py-2.5 font-bold">{plural(steps.length, "change")}, in this order</summary>
          <ol className="list-decimal gap-x-10 space-y-2 pl-7 sm:columns-2">
            {steps.map((step) => <li key={step.id} className="break-inside-avoid break-words"><strong>{step.label}</strong><span className="block">{actionLabels[step.actionId]}</span></li>)}
          </ol>
        </details>
      )}
      {facts && <Explanation facts={facts} request={explainFacts} />}
      {blockedBy && !lookAgainFirst && <p className="font-bold text-unknown">{blockedBy}</p>}
      <div className="flex flex-wrap items-center gap-3 max-sm:[&_button]:w-full max-sm:[&_button]:px-3">
        {lookAgainFirst ? null : outdated || unsaved ? (
          <button type="button" className={primaryButton} disabled={busy || blocked} onClick={showList}>Make the plan again</button>
        ) : plan ? (
          <HoldButton key={plan.hash} small label="Approve and remove access" disabled={busy || blocked} onDone={() => approve(plan.id, plan.hash)} />
        ) : (
          <button type="button" className={primaryButton} aria-disabled={busy || blocked} onClick={() => !blocked && showList()}>Show final list</button>
        )}
        <button type="button" className={lookAgainFirst ? primaryButton : secondaryButton} aria-disabled={busy} onClick={readAgain}>Look up access again</button>
      </div>
    </section>
  );
}
