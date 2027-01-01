"use client";
import { byService } from "../items";
import { blockerText, keyItems, unconfirmed } from "../view";
import { ConfirmAccounts, MatchedAccounts } from "./review-accounts";
import { ReviewDecision } from "./review-decision";
import { ReviewFound } from "./review-found";
import { ReplacementForm, ReplacementProgress, replacing, useReplacement } from "./replacement";
import { ReviewKeys } from "./review-keys";
import { LookingUp, StartReview } from "./review-start";
import { SimulationPreview } from "./simulation";
import { secondaryButton } from "./styles";
import { client, type CaseActions } from "./use-case";
import { useReview, type Review } from "./use-review";

export function PlanReview({ actions }: { actions: CaseActions }) {
  const replacement = useReplacement(actions.view.id, actions.view.status === "awaiting_approval");
  return <PlanDetails actions={actions} review={useReview(actions)} replacement={replacement} />;
}

type Props = { actions: CaseActions; review: Review; replacement: ReturnType<typeof useReplacement> };

/** Everything behind the picture: each account, key, prediction and change. */
export function PlanDetails({ actions, review, replacement }: Props) {
  const { view, busy, run } = actions;
  const { plan, status, id } = view;
  const selected = keyItems(view).filter((k) => review.choices[k.id]).map((k) => k.id);
  const readAgain = () => void run(() => client.discover(id), { followUp: true });

  if (status === "discovering") return <LookingUp />;
  if (status === "draft") return <StartReview name={view.leaver.name} busy={busy} onStart={readAgain} />;

  const entry = replacement.saved?.replacement;
  if (replacement.error) return <div role="alert" className="space-y-4 text-center">
    <p>ExitProof can’t tell if the key swap went through. Reload before you do anything else.</p>
    <button type="button" className={secondaryButton} onClick={() => window.location.reload()}>Reload</button>
  </div>;
  if (entry && replacing(entry, view)) {
    return <ReplacementProgress entry={entry} busy={busy || replacement.busy} submit={replacement.submit} rediscover={readAgain} />;
  }
  if (replacement.editing) return <ReplacementForm item={replacement.editing} busy={replacement.busy}
    close={() => replacement.edit(undefined)} prepare={replacement.submit} />;

  const toConfirm = unconfirmed(view);
  const keys = keyItems(view);
  const blocked = view.blockers.length > 0;
  return (
    <div className="mx-auto max-w-4xl space-y-9">
      {blocked && toConfirm.length === 0 && (
        <div role="alert" className="rounded-3xl bg-unknown-soft px-5 py-4 text-unknown">
          <p className="font-semibold">Fix this before you can approve</p>
          <ul className="list-disc pl-5">{view.blockers.map((b) => <li key={b}>{blockerText(b)}</li>)}</ul>
        </div>
      )}
      {toConfirm.length > 0 && (
        <ConfirmAccounts identities={toConfirm} blockers={view.blockers} busy={busy} onConfirm={(identityId) => void run(() => client.confirmIdentity(identityId), { followUp: true })} />
      )}
      {keys.length > 0 && <ReviewKeys keys={keys} choices={review.choices} leaver={view.leaver.name} busy={busy} onChoose={(keyId, cut) => review.choose(keyId, cut)}
        onReplace={replacement.saved?.enabled && !blocked ? replacement.edit : undefined} />}
      {keys.length > 0 && replacement.saved?.enabled === false && <p>Swapping a key needs the full setup with a database.</p>}
      <SimulationPreview view={view} />
      <ReviewFound items={view.items} successor={view.successor.name} blocked={blocked} />
      <MatchedAccounts count={view.identities.length} services={byService(view.identities)} />
      <ReviewDecision
        view={view} selected={selected} busy={busy} choicesSaved={review.saved} readAgain={readAgain}
        // Only a new look-up can clear a problem that is not an account to confirm.
        lookAgainFirst={blocked && toConfirm.length === 0}
        blockedBy={toConfirm.length ? "First confirm the account that needs checking."
          : blocked ? "First fix the problem listed on this page."
          : review.undecided ? "Choose whether to keep or cut each key."
          : !view.items.length ? "Find access or work before making a plan." : null}
        showList={() => review.plan()}
        approve={(planId, hash) => void run(() => client.approve(planId, hash))}
      />
    </div>
  );
}
