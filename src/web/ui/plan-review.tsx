"use client";
import { useEffect, useRef, useState } from "react";
import { planFacts } from "../../ai/facts";
import type { CaseView } from "../../core/api";
import { actions as actionRules } from "../../core/contracts";
import { explainFacts } from "../explain-action";
import { actionLabels, providerNames } from "../labels";
import { formatTime, keyItems, unconfirmed } from "../view";
import { Explanation } from "./explanation";
import { panel, primaryButton, rows, secondaryButton } from "./styles";
import { client, type CaseActions } from "./use-case";

type Item = CaseView["items"][number];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What will happen to one item, in words. */
function outcome(item: Item, successor: string): string {
  if (item.actionId === "GH4" || item.actionId === "AS2") return `Moves to ${successor}`;
  if (item.actionId === "CL1") return "Will be banned and signed out";
  return "Will be removed";
}

export function PlanReview({ actions }: { actions: CaseActions }) {
  const { view, busy, run } = actions;
  const [draftKeys, setDraftKeys] = useState<string[]>([]);
  const { plan, status, id } = view;
  const selected = plan?.selectedKeyIds ?? draftKeys;
  const readAgain = () => run(() => client.discover(id), { followUp: true });

  // The first time the final list appears, take the reader to it.
  const planHeading = useRef<HTMLHeadingElement>(null);
  const hadPlan = useRef(plan !== null);
  useEffect(() => {
    if (plan && !hadPlan.current) planHeading.current?.focus();
    hadPlan.current = plan !== null;
  }, [plan]);

  if (status === "discovering") return <p role="status" className={`${panel} p-6 text-muted`}>Looking through GitHub, Clerk and Asana. This takes a few seconds.</p>;
  if (status === "draft") {
    return (
      <div className={`${panel} p-6`}>
        <p>Find out what {view.leaver.name} can still reach and what work they own. Nothing is changed.</p>
        <button type="button" className={`${primaryButton} mt-4`} aria-disabled={busy} onClick={readAgain}>Read access</button>
      </div>
    );
  }

  function toggleKey(keyId: string) {
    if (busy) return;
    const next = selected.includes(keyId) ? selected.filter((k) => k !== keyId) : [...selected, keyId];
    setDraftKeys(next);
    if (plan) void run(() => client.createPlan(id, next));
  }

  const toConfirm = unconfirmed(view);
  const keys = keyItems(view);
  const rest = view.items.filter((i) => i.kind !== "deploy_key");
  const access = rest.filter((i) => actionRules[i.actionId].phase === "access");
  const work = rest.filter((i) => actionRules[i.actionId].phase === "handover");
  const blocked = view.blockers.length > 0;
  const facts = planFacts(view);
  const kept = keys.filter((k) => !selected.includes(k.id)).map((k) => k.label);
  return (
    <div className="space-y-8">
      {view.items.length > 0 && (
        <p className="text-lg">
          {`Found ${plural(access.length, "account")}, ${plural(keys.length, "deploy key")} and ${plural(work.length, "piece")} of work to hand over.`}
        </p>
      )}
      {blocked && toConfirm.length === 0 && (
        <div role="alert" className="rounded-md bg-unknown-soft px-4 py-3 text-unknown">
          <p className="font-semibold">Fix this before you can approve</p>
          <ul className="list-disc pl-5">{view.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      {toConfirm.length > 0 && (
        <section aria-labelledby="confirm">
          <h2 id="confirm">{toConfirm.length === 1 ? `Is this their ${providerNames[toConfirm[0]!.provider]} account?` : "Are these their accounts?"}</h2>
          <p className="text-muted">ExitProof is not sure about {toConfirm.length === 1 ? "this match" : "these matches"}. Confirm only if you recognise it.</p>
          {blocked && <ul role="alert" className="mt-1 text-unknown">{view.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
          <ul className={`${panel} ${rows} mt-2`}>
            {toConfirm.map((identity) => (
              <li key={identity.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span>
                  <span className="block break-all font-medium">{identity.label}</span>
                  <span className="text-sm text-muted">{providerNames[identity.provider]} account for the {identity.role === "leaver" ? "person leaving" : "person taking over"}</span>
                </span>
                <button type="button" className={secondaryButton} aria-disabled={busy} onClick={() => run(() => client.confirmIdentity(identity.id), { followUp: true })}>
                  Confirm this account
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {keys.length > 0 && (
        <section aria-labelledby="keys">
          <h2 id="keys">Should these keys be deleted?</h2>
          <p className="max-w-prose text-muted">
            A deploy key lets a computer copy your code, even after the person’s account is removed. Tick the keys to delete. If you are not sure, ask whoever looks after your code.
          </p>
          <ul className={`${panel} ${rows} mt-2`}>
            {keys.map((key) => (
              <li key={key.id}>
                <label className="flex cursor-pointer gap-3 px-4 py-3">
                  <input type="checkbox" className="mt-1 size-5 shrink-0" checked={selected.includes(key.id)} aria-disabled={busy} onChange={() => toggleKey(key.id)} />
                  <span>
                    <span className="block font-medium">{key.label}</span>
                    <span className="block text-sm text-muted">
                      {key.ownership === "unknown" ? "Nobody knows who added it." : `Added by ${view.leaver.name}.`} Last used: {key.lastUsedAt ? formatTime(key.lastUsedAt) : "no record"}
                    </span>
                    <Warnings item={key} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ItemList title="Access that will be removed" items={access} successor={view.successor.name} />
      <ItemList title={`Work that moves to ${view.successor.name}`} items={work} successor={view.successor.name} />
      {view.items.length === 0 && <p className={`${panel} px-4 py-3 text-muted`}>No access or open work was found.</p>}

      <details className={`${panel} px-4 py-3`}>
        <summary className="cursor-pointer font-medium">Accounts we matched ({view.identities.length})</summary>
        {view.identities.length === 0 && <p className="mt-2 text-muted">No accounts were matched.</p>}
        <ul className="mt-2 space-y-1 text-sm">
          {view.identities.map((identity) => (
            <li key={identity.id} className="break-all">
              {providerNames[identity.provider]}, {identity.role === "leaver" ? "leaving" : "taking over"}: {identity.label}
              <span className="text-muted"> ({identity.confidence === "exact" ? "exact match" : identity.confirmed ? "confirmed by you" : "not confirmed"})</span>
            </li>
          ))}
        </ul>
      </details>

      <section aria-labelledby="plan" className="rounded-lg border-2 border-action bg-surface p-4 sm:p-6">
        <h2 id="plan" ref={planHeading} tabIndex={-1}>{plan ? "Ready to start?" : "Next: see the final list"}</h2>
        <p className="text-muted">
          {plan
            ? `${plural(view.steps.length, "change")}. Access is removed first, then work is moved. Plan version ${plan.version}.`
            : "See every change in order before anything happens."}
        </p>
        {kept.length > 0 && <p className="mt-2 font-medium">Keeping, not deleting: {kept.join(", ")}</p>}
        {plan && plan.warnings.length > 0 && <ul className="mt-2 list-disc pl-5 text-unknown">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        {facts && <div className="mt-3"><Explanation facts={facts} request={explainFacts} /></div>}
        {plan && (
          <details className="mt-3">
            <summary className="cursor-pointer font-medium">See the {plural(view.steps.length, "change")} in order</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-6">
              {view.steps.map((step) => <li key={step.id}><span className="font-medium">{actionLabels[step.actionId]}</span>: {step.label}</li>)}
            </ol>
          </details>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          {plan ? (
            <button type="button" className={primaryButton} aria-disabled={busy || blocked} onClick={() => !blocked && run(() => client.approve(plan.id, plan.hash))}>
              Approve and remove access
            </button>
          ) : (
            <button type="button" className={primaryButton} aria-disabled={busy || blocked} onClick={() => !blocked && run(() => client.createPlan(id, selected))}>
              Show final list
            </button>
          )}
          <button type="button" className={secondaryButton} aria-disabled={busy} onClick={readAgain}>Look up access again</button>
        </div>
        {blocked && <p className="mt-2 text-sm text-unknown">{toConfirm.length ? "First confirm the account above." : "Fix the problem above first."}</p>}
      </section>
    </div>
  );
}

function ItemList({ title, items, successor }: { title: string; items: Item[]; successor: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul className={`${panel} ${rows} mt-2`}>
        {items.map((item) => (
          <li key={item.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr_auto] sm:gap-4">
            <span className="text-sm text-muted">{providerNames[item.provider]}</span>
            <span><span className="block font-medium">{item.label}</span><Warnings item={item} /></span>
            <span className="text-sm">{outcome(item, successor)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Warnings({ item }: { item: Item }) {
  return <>{item.warnings.map((warning) => <span key={warning} className="block text-sm text-unknown">Warning: {warning}</span>)}</>;
}
