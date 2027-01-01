"use client";
import { useState } from "react";
import { byService } from "../items";
import { blockerText, keyItems, unconfirmed } from "../view";
import { ConfirmAccounts, MatchedAccounts } from "./review-accounts";
import { ReviewDecision } from "./review-decision";
import { ReviewFound } from "./review-found";
import { ReplacementForm, ReplacementProgress, useReplacement } from "./replacement";
import { ReviewKeys } from "./review-keys";
import { LookingUp, StartReview } from "./review-start";
import { SimulationPreview } from "./simulation";
import { textLink, withSide } from "./styles";
import { client, type CaseActions } from "./use-case";

export function PlanReview({ actions }: { actions: CaseActions }) {
  const { view, busy, run } = actions;
  const [draftKeys, setDraftKeys] = useState<string[]>([]);
  const { plan, status, id } = view;
  const replacement = useReplacement(id, status === "awaiting_approval");
  const selected = plan?.selectedKeyIds ?? draftKeys;
  const readAgain = () => void run(() => client.discover(id), { followUp: true });

  if (status === "discovering") return <LookingUp />;
  if (status === "draft") return <StartReview name={view.leaver.name} busy={busy} onStart={readAgain} />;

  const entry = replacement.saved?.replacement;
  if (replacement.error) return <div role="alert">
    <p>Could not confirm the replacement status. Reload before continuing.</p>
    <button type="button" className={textLink} onClick={() => window.location.reload()}>Reload case</button>
  </div>;
  if (entry && !["cancelled", "rolled_back"].includes(entry.state) &&
    (entry.state !== "complete" || view.items.some(i => i.id === entry.itemId))) {
    return <ReplacementProgress entry={entry} busy={busy || replacement.busy} submit={replacement.submit} rediscover={readAgain} />;
  }
  if (replacement.editing) return <ReplacementForm item={replacement.editing} busy={replacement.busy}
    close={() => replacement.edit(undefined)} prepare={replacement.submit} />;

  function chooseKey(keyId: string, remove: boolean) {
    if (busy || selected.includes(keyId) === remove) return;
    const next = remove ? [...selected, keyId] : selected.filter((k) => k !== keyId);
    setDraftKeys(next);
    if (plan) void run(() => client.createPlan(id, next));
  }

  const toConfirm = unconfirmed(view);
  const keys = keyItems(view);
  const blocked = view.blockers.length > 0;
  return (
    <div className={withSide}>
      <div className="min-w-0 space-y-10">
        <p className="lg:hidden"><a href="#plan" className={`${textLink} inline-flex min-h-11 items-center`}>Go to your decision at the end of this page</a></p>
        {blocked && toConfirm.length === 0 && (
          <div role="alert" className="rounded-lg bg-unknown-soft px-4 py-3 text-unknown">
            <p className="font-semibold">Fix this before you can approve</p>
            <ul className="list-disc pl-5">{view.blockers.map((b) => <li key={b}>{blockerText(b)}</li>)}</ul>
          </div>
        )}
        {toConfirm.length > 0 && (
          <ConfirmAccounts identities={toConfirm} blockers={view.blockers} busy={busy} onConfirm={(identityId) => void run(() => client.confirmIdentity(identityId), { followUp: true })} />
        )}
        {keys.length > 0 && <ReviewKeys keys={keys} selected={selected} leaver={view.leaver.name} busy={busy} onChoose={chooseKey}
          onReplace={replacement.saved?.enabled && !blocked ? replacement.edit : undefined} />}
        {keys.length > 0 && replacement.saved?.enabled === false && <p>Use the Docker database demo for key replacement.</p>}
        <SimulationPreview view={view} />
        {view.items.length > 0 && <a className={textLink} href={`/cases/${encodeURIComponent(id)}/paths`}>Explore access paths</a>}
        <ReviewFound items={view.items} successor={view.successor.name} blocked={blocked} />
        <MatchedAccounts count={view.identities.length} services={byService(view.identities)} />
      </div>
      <ReviewDecision
        view={view} selected={selected} busy={busy} readAgain={readAgain}
        // Only a new look-up can clear a problem that is not an account to confirm.
        lookAgainFirst={blocked && toConfirm.length === 0}
        blockedBy={!blocked ? null : toConfirm.length ? "First confirm the account that needs checking." : "First fix the problem listed on this page."}
        showList={() => void run(() => client.createPlan(id, selected))}
        approve={(planId, hash) => void run(() => client.approve(planId, hash))}
      />
    </div>
  );
}
