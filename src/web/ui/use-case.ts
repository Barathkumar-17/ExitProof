"use client";
import { useEffect, useRef, useState } from "react";
import type { CaseView } from "../../core/api";
import { createClient } from "../client/api-client";
import { POLL_MS, shouldPoll } from "../view";

export const client = createClient();
const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

/** Holds one case: polls while work is going on and runs one action at a time. */
export function useCase(initial: CaseView) {
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [followUp, setFollowUp] = useState(false);
  const [retry, setRetry] = useState(0);
  const acting = useRef(false);
  /** Grows with each action, so an older poll cannot overwrite a newer result. */
  const generation = useRef(0);

  useEffect(() => {
    if (busy || !shouldPoll(view.status, followUp)) return;
    const started = generation.current;
    const timer = setTimeout(async () => {
      try {
        const next = await client.get(view.id);
        if (started !== generation.current) return;
        setStale(false);
        if (next.status !== "discovering") setFollowUp(false);
        setView(next);
      } catch {
        setStale(true);
        setRetry((n) => n + 1);
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [view, busy, followUp, retry]);

  async function run(action: () => Promise<CaseView>, options: { followUp?: boolean } = {}): Promise<void> {
    if (acting.current) return;
    acting.current = true;
    generation.current++;
    setBusy(true);
    setError(null);
    try {
      setView(await action());
      if (options.followUp) setFollowUp(true);
    } catch (failure) {
      setError(message(failure));
      // The case may have moved on, for example when the plan changed.
      await client.get(view.id).then(setView, () => setStale(true));
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }

  return { view, busy, error, stale, run };
}
export type CaseActions = ReturnType<typeof useCase>;
