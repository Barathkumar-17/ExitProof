"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { parsePublicKey } from "../../core/public-key";
import { replacementViewSchema, type ReplacementView } from "../../core/replacement";
import type { CaseView } from "../../core/api";
import type { Item } from "../items";
import { primaryButton, secondaryButton } from "./styles";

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

/** A replacement that has to end before the offboarding can go on. */
export const replacing = (entry: ReplacementView, view: CaseView) => !["cancelled", "rolled_back"].includes(entry.state)
  && (entry.state !== "complete" || view.items.some((i) => i.id === entry.itemId));

const invalid = "That isn’t an Ed25519 public key. Paste one line starting with ssh-ed25519. What you pasted was cleared.";

/** Where the swap is. at: 0 to 2, or 3 when all three are done. */
function Steps({ at }: { at: number }) {
  return (
    <ol aria-label="Key swap" className="isolate flex">
      {["Add new key", "Test deployment", "Delete old key"].map((name, n) => (
        <li key={name} aria-current={n === at ? "step" : undefined} className={`relative flex flex-1 flex-col items-center gap-2 text-center ${n === at ? "font-bold" : ""}`}>
          {n > 0 && <span aria-hidden="true" className={`absolute -z-10 top-[1.15rem] right-1/2 w-full border-t-4 ${n <= at ? "border-work" : "border-dashed border-line"}`} />}
          <span aria-hidden="true" className={`relative flex size-10 items-center justify-center rounded-full border-4 font-bold ${n < at ? "border-work bg-work text-white" : n === at ? "border-ink bg-ink text-white" : "border-line bg-surface"}`}>
            {n < at ? <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4"><path d="M3 8.5L6.5 12L13 4.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg> : n + 1}
          </span>
          <span>{name}{n < at && <span className="sr-only">, done</span>}</span>
        </li>
      ))}
    </ol>
  );
}

const frame = "mx-auto max-w-2xl space-y-6 [overflow-wrap:anywhere]";
const check = "flex min-h-11 items-start gap-3 py-2 [&>input]:mt-0.5 [&>input]:size-5 [&>input]:shrink-0 [&>input]:accent-action";

export function ReplacementForm({ item, busy, close, prepare }: {
  item: Item; busy: boolean; close: () => void; prepare: (payload: Preparation) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [write, setWrite] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { input.current?.focus(); }, []);
  return (
    <form className={frame} onSubmit={event => {
      event.preventDefault();
      const field = input.current;
      if (!field || busy) return;
      try { prepare(prepareReplacement(item.id, field.value, !write)); }
      catch { setError(true); field.focus(); }
      finally { field.value = ""; }
    }}>
      <h2 className="text-center">Swap {item.label}</h2>
      <Steps at={0} />
      <div>
        <label className="block"><strong>New public key</strong>
          <textarea ref={input} required rows={3} disabled={busy} maxLength={16384} spellCheck={false} placeholder="ssh-ed25519 …"
            className="mt-2 block w-full rounded-2xl border border-muted p-4 font-mono text-base"
            autoComplete="off" autoCapitalize="none" aria-invalid={error} aria-describedby="public-help"
            onChange={event => {
              const field = event.currentTarget;
              const forbidden = /PRIVATE KEY|[\r\n]/i.test(field.value);
              if (forbidden) field.value = "";
              setError(forbidden);
            }} />
        </label>
        <p id="public-help" className="mt-2">Paste the one line from the <strong>.pub</strong> file. Never paste a private key.</p>
        {error && <p role="alert" className="mt-2 font-bold text-open">{invalid}</p>}
      </div>
      <label className={check}>
        <input type="checkbox" checked={write} disabled={busy} onChange={event => setWrite(event.target.checked)} />
        <span><strong>Let the new key write</strong><span className="block">{write ? "It can change the code. Check that the deployment needs this." : "Off: the new key is read-only."}</span></span>
      </label>
      <p>Nothing is added yet. You approve that next. Any plan you made for this exit is cleared.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="submit" className={primaryButton} disabled={busy}>Review the swap</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={close}>Back</button>
      </div>
    </form>
  );
}

const stages: Record<ReplacementView["state"], { title: string; at: number | null }> = {
  draft: { title: "Add this key?", at: 0 }, adding: { title: "Checking the new key", at: 0 },
  confirm: { title: "Test the deployment", at: 1 }, removing: { title: "Checking the old key is gone", at: 2 },
  complete: { title: "Key swapped", at: 3 }, rollback: { title: "Undoing the swap", at: null },
  rolled_back: { title: "Swap undone", at: null }, cancelled: { title: "Swap stopped", at: null },
};

export function ReplacementProgress({ entry, busy, submit, rediscover }: {
  entry: ReplacementView; busy: boolean; submit: (command: Command) => void; rediscover: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [rollback, setRollback] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { state, id, hash } = entry, { title, at } = stages[state];
  useEffect(() => { heading.current?.focus(); }, [id, state]);
  const send = (action: Operation) => submit({ action, id, hash });
  const buttons = "flex flex-wrap justify-center gap-3";
  return (
    <section className={frame} aria-busy={busy}>
      <h2 ref={heading} tabIndex={-1} className="text-center">{title}</h2>
      {at !== null && <Steps at={at} />}
      <dl className="grid gap-x-6 gap-y-1 rounded-3xl bg-ground p-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>Old key</dt><dd className="font-bold max-sm:mb-2">{entry.label}</dd>
        <dt>New key</dt><dd className="font-mono text-base font-bold max-sm:mb-2">{entry.fingerprint}</dd>
        <dt>New key can</dt><dd className="font-bold">{entry.readOnly ? "Read only" : "Read and write"}</dd>
      </dl>
      <p role="status" className="text-center">{busy ? "Asking GitHub. Keep this open." : entry.message}</p>
      {state === "draft" && <>
        <p>ExitProof adds the new key and checks that GitHub lists it. The old key stays until you say the deployment works.</p>
        <div className={buttons}>
          <button type="button" disabled={busy} className={primaryButton} onClick={() => send("approve")}>Approve and add new key</button>
          <button type="button" disabled={busy} className={secondaryButton} onClick={() => send("cancel")}>Cancel</button>
        </div>
      </>}
      {state === "confirm" && <>
        <div className="space-y-4">
          <label className={check}>
            <input type="checkbox" disabled={busy || rollback} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            <strong>I tested it. The deployment works with the new key shown here.</strong>
          </label>
          <div className={buttons}><button type="button" disabled={busy || !confirmed || rollback} className={primaryButton} onClick={() => send("confirm")}>Delete the old key</button></div>
        </div>
        {entry.canRollback && <details>
          <summary className="min-h-11 py-2.5 font-bold">It doesn’t work. Undo the swap</summary>
          <div className="space-y-3 pt-1">
            <p>The old key stays. Only the new key added here is removed.</p>
            <label className={check}>
              <input type="checkbox" disabled={busy || confirmed} checked={rollback} onChange={event => setRollback(event.target.checked)} />
              <strong>I checked that nothing uses the new key.</strong>
            </label>
            <button type="button" disabled={busy || !rollback || confirmed} className={secondaryButton} onClick={() => send("rollback")}>Approve and remove the new key</button>
          </div>
        </details>}
      </>}
      {["adding", "removing", "rollback"].includes(state) && <div className={buttons}>
        <button type="button" className={primaryButton} disabled={busy} onClick={() => send("check")}>Check again and continue</button>
        {state === "adding" && <button type="button" className={secondaryButton} disabled={busy} onClick={() => send("cancel")}>Stop and keep the old key</button>}
      </div>}
      {state === "adding" && <p className="text-unknown">If you stop, the new key may already be in GitHub and stays there. Look for it yourself.</p>}
      {state === "complete" && <div className={buttons}><button type="button" className={primaryButton} disabled={busy} onClick={rediscover}>Look up access again</button></div>}
    </section>
  );
}
