"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { parsePublicKey } from "../../core/public-key";
import { replacementViewSchema, type ReplacementView } from "../../core/replacement";
import type { Item } from "../items";
import { panel, primaryButton, secondaryButton } from "./styles";

const response = z.object({ enabled: z.boolean(), replacement: replacementViewSchema.nullable() });
type Operation = "approve" | "check" | "confirm" | "rollback" | "cancel";
type Preparation = { action: "prepare"; itemId: string; publicKey: string; readOnly: boolean };
type Command = Preparation | { action: Operation; id: string; hash: string };

export function prepareReplacement(itemId: string, input: string, readOnly = true): Preparation {
  return { action: "prepare", itemId, publicKey: parsePublicKey(input), readOnly };
}

async function request(caseId: string, command?: Command) {
  const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}/replacement`, {
    cache: "no-store",
    ...(command ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) } : {}),
  });
  if (res.status === 401) window.location.assign("/sign-in");
  if (!res.ok) throw new Error("Request failed");
  return response.parse(await res.json());
}

export function useReplacement(caseId: string, review: boolean) {
  const [saved, setSaved] = useState<z.infer<typeof response>>();
  const [editing, edit] = useState<Item>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let current = true;
    setSaved(undefined);
    setError(false);
    edit(undefined);
    if (review) {
      request(caseId).then(result => { if (current) setSaved(result); })
        .catch(() => { if (current) setError(true); });
    }
    return () => { current = false; };
  }, [caseId, review]);

  async function submit(command: Command) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await request(caseId, command);
      if (!result.replacement) throw new Error("Replacement missing");
      setSaved(result);
      edit(undefined);
      // A separate replacement approval supersedes the old offboarding draft.
      if (["cancelled", "rolled_back"].includes(result.replacement.state)) window.location.reload();
    } catch {
      // A write may have happened. Reload the saved status before offering any further action.
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { saved, editing, edit, submit, busy, error };
}

const invalid = "Use one Ed25519 public key line beginning with ssh-ed25519. The input was cleared.";

export function ReplacementForm({ item, busy, close, prepare }: {
  item: Item; busy: boolean; close: () => void; prepare: (payload: Preparation) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [write, setWrite] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { input.current?.focus(); }, []);
  return (
    <form className={`${panel} max-w-2xl space-y-4 p-5 [overflow-wrap:anywhere]`} onSubmit={event => {
      event.preventDefault();
      const field = input.current;
      if (!field || busy) return;
      try { prepare(prepareReplacement(item.id, field.value, !write)); }
      catch { setError(true); field.focus(); }
      finally { field.value = ""; }
    }}>
      <h2>Replace {item.label}</h2>
      <p>Preparing a replacement clears any draft offboarding plan. You will review a separate approval before the new key is added.</p>
      <p id="public-help">Paste only a single Ed25519 public key line from a .pub file. Never enter a private key. Comments are discarded.</p>
      <label className="block font-medium">New public key
        <textarea ref={input} required rows={4} disabled={busy} maxLength={16384} spellCheck={false}
          className="mt-2 block w-full rounded-lg border border-muted p-3 font-mono text-sm"
          autoComplete="off" autoCapitalize="none" aria-invalid={error} aria-describedby="public-help"
          onChange={event => {
            const field = event.currentTarget;
            const forbidden = /PRIVATE KEY|[\r\n]/i.test(field.value);
            if (forbidden) field.value = "";
            setError(forbidden);
          }} />
      </label>
      {error && <p role="alert" className="text-open">{invalid}</p>}
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={write} disabled={busy} onChange={event => setWrite(event.target.checked)} />
        Allow the new key to write to this repository
      </label>
      <p className="text-sm text-muted">{write ? "This grants write access. Check that deployment needs it." : "The new key will be read-only."}</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryButton} disabled={busy}>Review replacement</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={close}>Back to key choices</button>
      </div>
    </form>
  );
}

const titles = {
  draft: "Review key replacement", adding: "Check the new key", confirm: "Test the deployment",
  removing: "Verify the old key is gone", rollback: "Check the rollback", rolled_back: "Replacement rolled back",
  cancelled: "Replacement stopped", complete: "Key replacement verified",
};

export function ReplacementProgress({ entry, busy, submit, rediscover }: {
  entry: ReplacementView; busy: boolean; submit: (command: Command) => void; rediscover: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [rollback, setRollback] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { state, id, hash } = entry;
  useEffect(() => { heading.current?.focus(); }, [id, state]);
  const send = (action: Operation) => submit({ action, id, hash });
  return (
    <section className={`${panel} max-w-2xl space-y-4 p-5 [overflow-wrap:anywhere]`} aria-busy={busy}>
      <h2 ref={heading} tabIndex={-1}>{titles[state]}</h2>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>Old key</dt><dd className="font-semibold">{entry.label}</dd>
        <dt>New fingerprint</dt><dd className="font-mono text-sm">{entry.fingerprint}</dd>
        <dt>New permission</dt><dd>{entry.readOnly ? "Read only" : "Read and write"}</dd>
      </dl>
      <p role="status" className="rounded-lg bg-info-soft p-4">{busy ? "Checking replacement status…" : entry.message}</p>
      {state === "draft" && <>
        <p>Approval adds the new key. ExitProof will check that it is listed and wait for you to confirm deployment before deleting the old key.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} className={primaryButton} onClick={() => send("approve")}>Approve and add new key</button>
          <button type="button" disabled={busy} className={secondaryButton} onClick={() => send("cancel")}>Cancel draft</button>
        </div>
      </>}
      {state === "confirm" && <>
        <p>Switch the deployment to the new key and test it. Confirm only after checking the fingerprint above.</p>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" disabled={busy || rollback} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I verified that deployment works with the new key.
        </label>
        <button type="button" disabled={busy || !confirmed || rollback} className={primaryButton} onClick={() => send("confirm")}>Confirm deployment and delete old key</button>
        {entry.canRollback && <div className="space-y-3 border-t border-line pt-4">
          <h3>Roll back instead</h3>
          <p>Keep the old key and remove only the new key added by this case. Check that nothing relies on the new key first.</p>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" disabled={busy || confirmed} checked={rollback} onChange={event => setRollback(event.target.checked)} />
            I verified that the new key is safe to remove.
          </label>
          <button type="button" disabled={busy || !rollback || confirmed} className={secondaryButton} onClick={() => send("rollback")}>Approve rollback and remove new key</button>
        </div>}
      </>}
      {["adding", "removing", "rollback"].includes(state) &&
        <button type="button" className={primaryButton} disabled={busy} onClick={() => send("check")}>Check and continue approved changes</button>}
      {state === "adding" && <div className="space-y-3">
        <p className="text-unknown">If you stop, manually check for an unconfirmed new key. Stopping leaves it in place if it was added.</p>
        <button type="button" className={secondaryButton} disabled={busy} onClick={() => send("cancel")}>Stop replacement and keep old key</button>
      </div>}
      {state === "complete" && <button type="button" className={primaryButton} disabled={busy} onClick={rediscover}>Look up access again</button>}
    </section>
  );
}
