"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Choices } from "../scene";
import { canReplan, keyItems, unconfirmed } from "../view";
import { client, type CaseActions } from "./use-case";

/** The admin's key choices. When every key is decided, the plan is made from them. Nothing changes until it is approved. */
export function useReview({ view, busy, run }: CaseActions) {
  /** Choices not saved in a plan yet. */
  const [draft, setDraft] = useState<Choices | null>(null);
  const sent = useRef<unknown>(null);
  const keys = keyItems(view), { plan } = view;
  const planned: Choices = plan ? Object.fromEntries(keys.map((k) => [k.id, plan.selectedKeyIds.includes(k.id)])) : {};
  const choices = draft ?? planned;
  const undecided = keys.filter((k) => choices[k.id] === undefined).length;
  const selected = keys.filter((k) => choices[k.id]).map((k) => k.id);
  /** The plan on the server is made from the choices on screen. */
  const saved = plan !== null && keys.every((k) => choices[k.id] === planned[k.id]);
  const open = canReplan(view.status) && view.status !== "draft";
  const ready = open && view.items.length > 0 && view.blockers.length === 0 && unconfirmed(view).length === 0;

  const make = useCallback((ids: string[]) => void run(() => client.createPlan(view.id, ids)), [run, view.id]);
  useEffect(() => { if (saved && !busy) setDraft(null); }, [saved, busy]);
  useEffect(() => {
    // Each set of choices is sent once, after any earlier one is done. After a failure the admin asks again.
    const request = draft ?? view.updatedAt;
    if (!ready || saved || undecided || busy || sent.current === request) return;
    sent.current = request;
    make(selected);
  });
  function choose(keyId: string, cut: boolean) {
    if (open && choices[keyId] !== cut) setDraft({ ...choices, [keyId]: cut });
  }
  return { choices, undecided, saved, choose, plan: () => make(selected) };
}
export type Review = ReturnType<typeof useReview>;
