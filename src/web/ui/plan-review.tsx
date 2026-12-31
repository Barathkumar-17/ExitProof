"use client";
import { useState } from "react";
import { planFacts } from "../../ai/facts";
import type { CaseView } from "../../core/api";
import { providers } from "../../core/contracts";
import { explainFacts } from "../explain-action";
import { actionLabels, providerNames } from "../labels";
import { formatTime, keyItems, unconfirmed } from "../view";
import { Explanation } from "./explanation";
import { panel, primaryButton, rows, secondaryButton } from "./styles";
import { client, type CaseActions } from "./use-case";

type Item = CaseView["items"][number];

export function PlanReview({ actions }: { actions: CaseActions }) {
  const { view, busy, run } = actions;
  const [draftKeys, setDraftKeys] = useState<string[]>([]);
  const { plan, status, id } = view;
  const selected = plan?.selectedKeyIds ?? draftKeys;
  const readAgain = () => run(() => client.discover(id), { followUp: true });

  if (status === "discovering") return <p role="status" className={`${panel} p-6 text-muted`}>Reading access and open work in GitHub, Clerk and Asana.</p>;
  if (status === "draft") {
    return (
      <div className={`${panel} p-6`}>
        <p>Nothing has been read yet. Reading access changes nothing.</p>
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
  const warnings = plan?.warnings ?? [];
  const facts = planFacts(view);
  return (
    <div className="space-y-8">
      {view.blockers.length > 0 && (
        <div role="alert" className="rounded-md bg-unknown-soft px-4 py-3 text-unknown">
          <p className="font-semibold">A plan cannot be made yet</p>
          <ul className="list-disc pl-5">{view.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}

      <section aria-labelledby="accounts">
        <h2 id="accounts">Account matches</h2>
        {toConfirm.length > 0 && <p className="text-muted">Check each uncertain match before planning.</p>}
        <ul className={`${panel} ${rows} mt-2`}>
          {view.identities.map((identity) => {
            const needed = identity.confidence === "uncertain" && !identity.confirmed;
            return (
              <li key={identity.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr_auto] sm:items-center">
                <span className="font-medium">{providerNames[identity.provider]} {identity.role}</span>
                <span className="break-all">{identity.label}</span>
                {needed ? (
                  <button type="button" className={secondaryButton} aria-disabled={busy} onClick={() => run(() => client.confirmIdentity(identity.id), { followUp: true })}>
                    Confirm this account
                  </button>
                ) : (
                  <span className="text-sm text-muted">{identity.confidence === "exact" ? "Exact match" : "Confirmed by you"}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="keys">
        <h2 id="keys">Deploy keys</h2>
        <p className="text-muted">Choose the keys to delete. A key you leave is still checked and reported.{plan && " Each change makes a new plan."}</p>
        <ul className={`${panel} ${rows} mt-2`}>
          {keyItems(view).map((key) => (
            <li key={key.id}>
              <label className="flex cursor-pointer gap-3 px-4 py-3">
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={selected.includes(key.id)} aria-disabled={busy} onChange={() => toggleKey(key.id)} />
                <span>
                  <ItemText item={key} />
                  <span className="block text-sm text-muted">
                    {key.ownership === "unknown" ? "Creator unknown." : "Added by the leaver."} Last used: {key.lastUsedAt ? formatTime(key.lastUsedAt) : "no record"}
                  </span>
                </span>
              </label>
            </li>
          ))}
          {keyItems(view).length === 0 && <li className="px-4 py-3 text-muted">No deploy keys were found.</li>}
        </ul>
      </section>

      <section aria-labelledby="access">
        <h2 id="access">Access and owned work</h2>
        {view.items.length === 0 && <p className={`${panel} mt-2 px-4 py-3 text-muted`}>No access or open work was found.</p>}
        {providers.map((provider) => {
          const items = view.items.filter((i) => i.provider === provider && i.kind !== "deploy_key");
          if (items.length === 0) return null;
          return (
            <div key={provider} className={`${panel} mt-2`}>
              <h3 className="border-b border-line px-4 py-2 text-sm font-semibold text-muted">{providerNames[provider]}</h3>
              <ul className={rows}>{items.map((item) => <li key={item.id} className="px-4 py-3"><ItemText item={item} /></li>)}</ul>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="plan" className={`${panel} p-4 sm:p-6`}>
        <h2 id="plan">{plan ? `Plan version ${plan.version}` : "Plan"}</h2>
        {facts && <div className="mt-2"><Explanation facts={facts} request={explainFacts} /></div>}
        {warnings.length > 0 && <ul className="mt-2 list-disc pl-5 text-unknown">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        {plan ? (
          <ol className="mt-3 list-decimal space-y-1 pl-6">
            {view.steps.map((step) => <li key={step.id}><span className="font-medium">{actionLabels[step.actionId]}</span>: {step.label}</li>)}
          </ol>
        ) : (
          <p className="text-muted">A plan lists every change in order. Nothing changes until you approve it.</p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          {plan ? (
            <button type="button" className={primaryButton} aria-disabled={busy || view.blockers.length > 0}
              onClick={() => view.blockers.length === 0 && run(() => client.approve(plan.id, plan.hash))}>
              Approve plan version {plan.version}
            </button>
          ) : (
            <button type="button" className={primaryButton} aria-disabled={busy || view.blockers.length > 0}
              onClick={() => view.blockers.length === 0 && run(() => client.createPlan(id, selected))}>
              Create plan
            </button>
          )}
          <button type="button" className={secondaryButton} aria-disabled={busy} onClick={readAgain}>Read access again</button>
        </div>
      </section>
    </div>
  );
}

function ItemText({ item }: { item: Item }) {
  return (
    <>
      <span className="block font-medium">{item.label}</span>
      <span className="block text-sm text-muted">{actionLabels[item.actionId]}</span>
      {item.warnings.map((warning) => <span key={warning} className="block text-sm text-unknown">Warning: {warning}</span>)}
    </>
  );
}
