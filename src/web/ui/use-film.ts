"use client";
import { useEffect, useRef, useState } from "react";
import type { CaseView } from "../../core/api";
import type { Moment } from "../../core/timeline";
import { liveProgress, progressOf, replayTo, type Progress } from "../scene";
import { client } from "./use-case";

/** How long each saved moment stays on screen before the next. */
const pace = (moment: Moment | undefined, behind: number) =>
  moment?.kind === "checking" ? 2400 : moment?.kind === "recovering" ? 2600 : behind > 14 ? 260 : moment?.kind === "started" ? 620 : 420;
const TICK_MS = 230;
const RETRY_MS = 1500;

/**
 * Plays saved events in order, a little after they happened. It is never ahead of the database.
 * Sample data keeps no events, so there the saved state is shown as it is.
 */
export function useFilm(view: CaseView) {
  const [moments, setMoments] = useState<Moment[] | null>(null);
  const [at, setAt] = useState(0);
  const [tries, setTries] = useState(0);
  const [timelineUnavailable, setTimelineUnavailable] = useState(false);
  const skippedFilm = useRef(false);
  const loaded = useRef(false);
  const approved = Boolean(view.plan?.approvedAt);
  const wasApproved = useRef(approved);

  // Each poll gives a new view, so the events are read just after it. A finished case is not polled, so a failure is tried again.
  useEffect(() => {
    if (!approved) return;
    let current = true, retry: ReturnType<typeof setTimeout> | undefined;
    client.timeline(view.id).then((next) => {
      if (!current) return;
      // A case already under way shows its current state. One approved here plays from approval.
      // If the timeline was unavailable, the saved result was already shown without the animation.
      if (skippedFilm.current || (!loaded.current && wasApproved.current)) setAt(next.length);
      else if (!loaded.current) setAt(Math.max(0, next.findIndex((m) => m.kind === "approved") + 1));
      skippedFilm.current = false;
      loaded.current = true;
      setTimelineUnavailable(false);
      setMoments(next);
    }, () => {
      if (!current) return;
      skippedFilm.current = true;
      setTimelineUnavailable(true);
      retry = setTimeout(() => setTries((n) => n + 1), RETRY_MS);
    });
    return () => { current = false; clearTimeout(retry); };
  }, [view, approved, tries]);

  const total = moments?.length ?? 0, onScreen = moments?.[at - 1], since = useRef(0);
  useEffect(() => { since.current = performance.now(); }, [at]);
  useEffect(() => {
    if (at >= total) return;
    // New events must not start the wait again.
    const left = pace(onScreen, total - at) - (performance.now() - since.current);
    const timer = setTimeout(() => setAt((n) => n + 1), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [at, total, onScreen]);

  // Approved a moment ago: nothing is known to have started until the first events arrive.
  const justApproved = !timelineUnavailable && moments === null && approved && !wasApproved.current;
  const target = !timelineUnavailable && (moments?.length || justApproved)
    ? liveProgress(view, replayTo(view, moments ?? [], at))
    : progressOf(view);
  // Continuing a paused service writes no event of its own until the next try.
  if (at >= total && !justApproved) for (const step of view.steps) if (target.steps[step.id] === "paused") target.steps[step.id] = step.state;
  const items = view.items.length, over = target.verdicts !== null;
  const [ticked, setTicked] = useState(over ? items + 1 : 0);
  const [watched, setWatched] = useState(!over);
  useEffect(() => {
    if (!over) { setTicked(0); setWatched(true); return; }
    if (ticked > items) return;
    const timer = setTimeout(() => setTicked((n) => n + 1), ticked ? TICK_MS : 500);
    return () => clearTimeout(timer);
  }, [over, ticked, items]);

  const settled = over && ticked > items;
  const progress: Progress = over && !settled
    ? { ...target, verdicts: null, checking: true, shown: Object.fromEntries(view.items.slice(0, ticked).map((i) => [i.id, target.verdicts![i.id] ?? "unknown"])) }
    : target;
  return {
    moments: moments ?? [], progress, settled,
    /** The result arrived while this page was open. */
    watched: settled && watched,
    /** The picture has caught up with the saved state. */
    level: !justApproved && (timelineUnavailable || at >= total) && (!over || settled),
  };
}
