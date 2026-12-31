import { useEffect, useRef } from "react";
import { planFacts } from "../../ai/facts";
import type { CaseView } from "../../core/api";
import { explainFacts } from "../explain-action";
import { isWork } from "../items";
import { actionLabels } from "../labels";
import { keyItems } from "../view";
import { Explanation } from "./explanation";
import { primaryButton, secondaryButton, sidePanel, textLink } from "./styles";
import { stalePrediction } from "./simulation";

type Props = {
  view: CaseView; selected: string[]; busy: boolean; blockedBy: string | null; lookAgainFirst: boolean;
  readAgain: () => void; showList: () => void; approve: (planId: string, hash: string) => void;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Short enough that the buttons show before any scrolling. The middle scrolls and the buttons stay. */
const height = "lg:max-h-[min(calc(100dvh-3rem),max(24rem,calc(100dvh-21rem)))]";

export function ReviewDecision({ view, selected, busy, blockedBy, lookAgainFirst, readAgain, showList, approve }: Props) {
  const { plan, steps } = view;
  const outdated = plan && stalePrediction(plan);
  const blocked = blockedBy !== null;

  // The first time the final list appears, take the reader to it.
  const planHeading = useRef<HTMLHeadingElement>(null);
  const hadPlan = useRef(plan !== null);
  useEffect(() => {
    if (plan && !hadPlan.current) planHeading.current?.focus();
    hadPlan.current = plan !== null;
  }, [plan]);

  const kept = keyItems(view).filter((k) => !selected.includes(k.id));
  // Before there is a plan, count what the choices on screen lead to. After that, the list itself says it.
  const rest = view.items.filter((i) => i.kind !== "deploy_key");
  const nothingRead = blocked && view.items.length === 0;
  const counts = plan || nothingRead ? [] : [
    { name: "Access to remove", count: rest.filter((i) => !isWork(i)).length },
    { name: "Keys to delete", count: selected.length },
    { name: "Work to move", count: rest.filter(isWork).length },
  ];
  const facts = planFacts(view);
  return (
    <section aria-labelledby="plan" className={`${sidePanel} flex flex-col ring-1 ring-action ${height}`}>
      <div className="-mx-5 min-h-0 space-y-4 px-5 pb-4 lg:overflow-y-auto">
        <div>
          <h2 id="plan" ref={planHeading} tabIndex={-1} className="scroll-mt-6">{lookAgainFirst ? "Next: fix the problem" : outdated ? "Simulation out of date" : plan ? "Ready to start?" : "Next: check the final list"}</h2>
          <p className="mt-1 text-sm text-muted" role="status">
            {lookAgainFirst
              ? "Fix the problem listed on this page, then look up access again. Nothing has changed."
              : outdated
              ? "This plan needs a new simulation. Rebuild it with the current key choices before approving."
              : plan
              ? `This is the final list, plan version ${plan.version}. Nothing changes until you approve.`
              : "See every change in order. Nothing changes yet."}
          </p>
          {plan?.simulation && !outdated && <a className={`${textLink} inline-flex min-h-11 items-center`} href="#simulation">Compare predicted outcomes</a>}
        </div>
        {(counts.length > 0 || kept.length > 0) && <dl>
          {counts.map(({ name, count }) => (
            <div key={name} className="flex justify-between gap-4 py-0.5"><dt>{name}</dt><dd className="font-semibold tabular-nums">{count}</dd></div>
          ))}
          {kept.length > 0 && (
            <div className="flex justify-between gap-4 py-0.5 text-unknown">
              <dt className="min-w-0">Keys you are keeping<span className="block break-words text-sm">{kept.map((k) => k.label.replace(/^Deploy key: /, "")).join(", ")}</span></dt>
              <dd className="font-semibold tabular-nums">{kept.length}</dd>
            </div>
          )}
        </dl>}
        {plan && plan.warnings.length > 0 && (
          <div className="text-sm text-unknown">
            <p className="font-semibold">Read before approving</p>
            <ul className="list-disc pl-5">{[...new Set(plan.warnings)].map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}
        {plan && (
          <details open>
            <summary className="min-h-11 py-2.5 font-medium">{plural(steps.length, "change")}, in this order</summary>
            <ol className="list-decimal space-y-2 pl-6 text-sm">
              {steps.map((step) => <li key={step.id} className="break-words"><span className="block font-medium">{step.label}</span><span className="text-muted">{actionLabels[step.actionId]}</span></li>)}
            </ol>
          </details>
        )}
        {facts && <Explanation facts={facts} request={explainFacts} />}
      </div>
      <div className="grid gap-2 border-t border-line pt-4">
        {blockedBy && !lookAgainFirst && <p className="text-sm font-medium text-unknown">{blockedBy}</p>}
        {lookAgainFirst ? null : outdated ? (
          <button type="button" className={primaryButton} disabled={busy || blocked} onClick={showList}>Rebuild plan and simulation</button>
        ) : plan ? (
          <button type="button" className={primaryButton} aria-disabled={busy || blocked} onClick={() => !busy && !blocked && approve(plan.id, plan.hash)}>
            Approve and remove access
          </button>
        ) : (
          <button type="button" className={primaryButton} aria-disabled={busy || blocked} onClick={() => !blocked && showList()}>
            Show final list
          </button>
        )}
        <button type="button" className={lookAgainFirst ? primaryButton : secondaryButton} aria-disabled={busy} onClick={readAgain}>Look up access again</button>
      </div>
    </section>
  );
}
