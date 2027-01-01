"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CaseView } from "../../core/api";
import { isWork } from "../items";
import { providerNames } from "../labels";
import {
  allClosed,
  doorFor,
  firstName,
  isKey,
  momentWords,
  namesIn,
  plural,
  progressOf,
  replayTo,
  resultWords,
  rowsFor,
  runWords,
  type Progress,
} from "../scene";
import { blockerText, formatTime, pausedProviders, reasonText, screenFor, unconfirmed } from "../view";
import type { ExportMode } from "./evidence-download";
import { HoldButton } from "./hold-button";
import { PlanDetails } from "./plan-review";
import { replacing, useReplacement } from "./replacement";
import { ReportScreen } from "./report-screen";
import { RunView } from "./run-view";
import { Phases, Stage, type StageProps } from "./scene/stage";
import { Sheet } from "./sheet";
import { stalePrediction } from "./simulation";
import { client, useCase } from "./use-case";
import { useFilm } from "./use-film";
import { useReview } from "./use-review";

const titles = { review: "Review", run: "Progress", report: "Result" };
type Show = Pick<StageProps, "headline" | "subline" | "footer" | "note"> & Partial<StageProps> & { problem?: ReactNode };

/** null on the server, so the first browser render matches it. */
function useNow(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function CaseScreen({ initial, exportMode }: { initial: CaseView; exportMode: ExportMode }) {
  const actions = useCase(initial),
    { view, busy, error, stale, run } = actions,
    { plan } = view;
  const replacement = useReplacement(view.id, view.status === "awaiting_approval");
  const review = useReview(actions),
    film = useFilm(view);
  const now = useNow(view.steps.some((s) => s.state === "retry_wait"));
  const [sheet, setSheet] = useState<null | "details" | "simulation">(null);
  const [holding, setHolding] = useState(false);
  const [replay, setReplay] = useState<{ at: number; playing: boolean } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // The picture may still be playing what was saved, so the screen follows the picture.
  const screen = screenFor(view.status) === "review" ? "review" : film.progress.verdicts ? "report" : "run";
  const shown = useRef(screen);
  useEffect(() => {
    document.title = `${titles[screen]}: ${view.leaver.name} | ExitProof`;
    if (shown.current === screen) return;
    shown.current = screen;
    setSheet(null);
    setReplay(null);
    window.scrollTo({ top: 0 });
    // The pressed button is gone now, so keyboard focus moves to the new title.
    heading.current?.focus({ preventScroll: true });
  }, [screen, view.leaver.name]);

  const { moments } = film;
  useEffect(() => {
    if (!replay?.playing) return;
    const timer = setTimeout(
      () => setReplay((r) => r && (r.at >= moments.length ? { ...r, playing: false } : { ...r, at: r.at + 1 })),
      620,
    );
    return () => clearTimeout(timer);
  }, [replay, moments.length]);

  const progress: Progress = replay ? replayTo(view, moments, replay.at) : film.progress;
  const { leaver: first, successor: next } = namesIn(view);
  const ways = view.items.filter((i) => !isWork(i)),
    work = view.items.filter(isWork);
  const readAgain = () => void run(() => client.discover(view.id), { followUp: true });
  const details = (label = "Details") => (
    <button type="button" onClick={() => setSheet("details")}>
      {label}
    </button>
  );
  const entry = replacement.saved?.replacement,
    swapping = entry && replacing(entry, view) ? entry : null;

  const choosing =
    screen === "review" && !swapping && view.status === "awaiting_approval" && !view.blockers.length && !unconfirmed(view).length;
  const rows = rowsFor(view, progress, review.choices, now).map((row) => {
    const item = view.items.find((i) => i.id === row.id),
      step = view.steps.find((s) => s.itemId === row.id);
    if (!replay && row.pose === "stuck" && film.level && step?.state === "paused")
      return { ...row, action: { label: "Skip", run: () => setSheet("details") } };
    if (choosing && row.count > 1 && row.pose === "ask") return { ...row, action: { label: "Choose", run: () => setSheet("details") } };
    if (choosing && item && isKey(item) && item.lastUsedAt && replacement.saved?.enabled)
      return {
        ...row,
        action: {
          label: "Swap key",
          run: () => {
            replacement.edit(item);
            setSheet("details");
          },
        },
      };
    return row;
  });

  function reviewShow(): Show {
    const lookAgain = (
      <button type="button" className="pill" disabled={busy} onClick={readAgain}>
        Look again
      </button>
    );
    if (view.status === "discovering" || (busy && view.status === "draft"))
      return { headline: "Looking for ways in", subline: "Reading GitHub, Clerk and Asana. Nothing changes.", searching: true };
    const asking = unconfirmed(view)[0];
    if (asking) {
      const person = asking.role === "leaver" ? view.leaver.name : view.successor.name;
      const same = unconfirmed(view).filter((i) => i.role === asking.role && i.provider === asking.provider),
        service = providerNames[asking.provider];
      return {
        headline: same.length > 1 ? `Which one is ${firstName(person)}?` : `Is this ${firstName(person)}?`,
        subline:
          same.length > 1 ? (
            `${service} has more than one match for ${person}.`
          ) : (
            <>
              <strong>{asking.label}</strong> on {service}. We aren’t sure it’s {person}.
            </>
          ),
        footer: (
          <>
            {same.map((i) => (
              <button
                key={i.id}
                type="button"
                className="pill"
                disabled={busy}
                onClick={() => void run(() => client.confirmIdentity(i.id), { followUp: true })}
              >
                {same.length > 1 ? i.label : "Yes, that’s them"}
              </button>
            ))}
            <button type="button" className="pill soft" onClick={() => setSheet("details")}>
              Not sure
            </button>
          </>
        ),
      };
    }
    if (entry?.state === "complete" && view.blockers.length)
      return { headline: "Key swapped", subline: "Look again so the plan matches what’s there now.", footer: lookAgain };
    if (view.blockers.length)
      return {
        headline: "Something’s in the way",
        subline: "Nothing has changed.",
        problem: (
          <ul>
            {view.blockers.map((b) => (
              <li key={b}>{blockerText(b)}</li>
            ))}
          </ul>
        ),
        footer: lookAgain,
        note: details(),
      };
    if (view.status === "draft")
      return {
        headline: `What can ${first} still reach?`,
        subline: "ExitProof looks in GitHub, Clerk and Asana. It only reads.",
        footer: (
          <button type="button" className="pill" disabled={busy} onClick={readAgain}>
            Find access
          </button>
        ),
      };
    if (!view.items.length)
      return {
        headline: "Nothing found",
        subline: `No access or work for ${view.leaver.email} in the places ExitProof checks.`,
        footer: lookAgain,
        note: details("See what was checked"),
      };
    if (replacement.error)
      return {
        headline: "Can’t read the key swap",
        subline: "It may have gone through. Reload to see what was saved.",
        footer: (
          <button type="button" className="pill" onClick={() => window.location.reload()}>
            Reload
          </button>
        ),
      };
    if (swapping)
      return {
        headline: swapping.state === "complete" ? "New key works" : "Swapping a key",
        subline: swapping.message,
        footer: (
          <button type="button" className="pill" onClick={() => setSheet("details")}>
            Open the swap
          </button>
        ),
      };

    const note = (
      <>
        {plan?.simulation && (
          <button type="button" onClick={() => setSheet("simulation")}>
            What could break
          </button>
        )}
        <Link href={`/cases/${encodeURIComponent(view.id)}/paths`}>Access paths</Link>
        {details()}
      </>
    );
    // On a phone the line above can scroll off before the button is held.
    const warned = (
      <>
        <span className="basis-full text-muted sm:hidden">This can’t be undone.</span>
        {note}
      </>
    );
    const handover = work.length ? ` ${plural(work.length, "task")} ${work.length === 1 ? "goes" : "go"} to ${next}.` : "";
    if (review.undecided)
      return {
        headline: `${plural(ways.length, "way")} in`,
        subline: `${review.undecided === 1 ? "One key needs" : `${review.undecided} keys need`} your choice.${handover}`,
        footer: (
          <button type="button" className="pill" disabled>
            Keep or cut each key
          </button>
        ),
        note,
      };
    if (!plan || (!review.saved && !busy))
      return {
        headline: `${plural(ways.length, "way")} in`,
        subline: busy ? "Making the plan." : "The plan isn’t ready yet.",
        footer: (
          <button type="button" className="pill" disabled={busy} onClick={review.plan}>
            {busy ? "Making the plan" : "Make the plan"}
          </button>
        ),
        note,
      };
    if (stalePrediction(plan))
      return {
        headline: "Things changed",
        subline: "This plan is out of date. Make it again before you approve.",
        footer: (
          <button type="button" className="pill" disabled={busy} onClick={review.plan}>
            Make the plan again
          </button>
        ),
        note,
      };
    const cuts = view.steps.filter((s) => !isWork(s)).length,
      keep = ways.length - cuts;
    return {
      headline: cuts ? `Cut ${plural(cuts, "way")} in?` : `Move ${plural(work.length, "task")}?`,
      subline: (
        <>
          {view.leaver.name}, {view.leaver.email}.{handover}
          {keep > 0 && ` ${plural(keep, "key")} ${keep === 1 ? "stays" : "stay"}.`} This can’t be undone.
        </>
      ),
      footer: (
        <HoldButton
          key={plan.hash}
          label={cuts ? `Hold to cut ${first} off` : "Hold to move the work"}
          disabled={busy || !review.saved}
          onHolding={setHolding}
          onDone={() => void run(() => client.approve(plan.id, plan.hash))}
        />
      ),
      note: warned,
    };
  }

  function runShow(): Show {
    const paused = film.level ? pausedProviders(view) : [];
    const common: Partial<Show> = { running: true, steady: true, halted: progress.recovering !== null, note: details("See every step") };
    if (!paused.length) return { ...runWords(view, progress), ...common, footer: null };
    const reasons = [
      ...new Set(
        view.steps.filter((s) => s.state === "paused").map((s) => reasonText(s.reason, s.provider) ?? "Check the item, then continue."),
      ),
    ];
    return {
      headline: `${paused.map((p) => providerNames[p]).join(" and ")} ${paused.length === 1 ? "needs" : "need"} you`,
      subline: "Nothing is lost. The rest keeps going.",
      ...common,
      problem:
        reasons.length === 1 ? (
          reasons[0]
        ) : (
          <ul>
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ),
      footer: paused.map((p) => (
        <button key={p} type="button" className="pill" disabled={busy} onClick={() => void run(() => client.resume(view.id, p))}>
          Continue {providerNames[p]}
        </button>
      )),
    };
  }

  function resultShow(): Show {
    const proven = allClosed(progress),
      checked = view.items
        .map((i) => i.result?.checkedAt ?? "")
        .sort()
        .at(-1);
    const again = (
      <button type="button" className="pill soft" disabled={busy} onClick={() => void run(() => client.verify(view.id))}>
        Check again
      </button>
    );
    return {
      ...resultWords(view, progress, checked ? formatTime(checked) : null),
      proven,
      leaving: film.watched && !replay,
      mood: "serious",
      footer: (
        <>
          <button type="button" className="pill" onClick={() => setSheet("details")}>
            {proven ? "See the proof" : "See what’s left"}
          </button>
          {again}
        </>
      ),
      note: (
        <>
          {moments.length > 0 && (
            <button type="button" onClick={() => setReplay({ at: 0, playing: true })}>
              Watch it again
            </button>
          )}
          <Link href={`/monitoring#case-${encodeURIComponent(view.id)}`}>Keep watching</Link>
          <Link href="/">Next exit</Link>
        </>
      ),
    };
  }

  function replayShow({ at, playing }: { at: number; playing: boolean }): Show {
    const moment = moments[at - 1],
      ended = at >= moments.length;
    return {
      headline: moment ? momentWords(moment, view) : "From the start",
      subline: moment ? `Replay · ${formatTime(moment.at)}` : `Replay of ${plural(moments.length, "saved event")}, in order.`,
      running: true,
      quiet: true,
      steady: true,
      proven: allClosed(progress) && allClosed(progressOf(view)),
      footer: (
        <>
          <div className="tape">
            <label className="sr-only" htmlFor="tape">
              Moment
            </label>
            <input
              id="tape"
              type="range"
              min={0}
              max={moments.length}
              value={at}
              aria-valuetext={moment ? momentWords(moment, view) : "Start"}
              onChange={(e) => setReplay({ at: Number(e.target.value), playing: false })}
            />
          </div>
          <button
            type="button"
            className="pill small"
            onClick={() => setReplay(playing ? { at, playing: false } : { at: ended ? 0 : at, playing: true })}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="pill small soft" onClick={() => setReplay(null)}>
            Back to the result
          </button>
        </>
      ),
    };
  }

  const show = replay ? replayShow(replay) : screen === "review" ? reviewShow() : screen === "run" ? runShow() : resultShow();
  const { problem, ...stage } = show,
    phase = screen === "review" ? 0 : progress.verdicts || progress.checking ? 2 : 1;
  const proven = Boolean(stage.proven);
  const door = doorFor(view, progress);
  const sheetTitle =
    screen === "review" ? `${view.leaver.name}’s access` : screen === "run" ? "Every step" : proven ? "The proof" : "What was found";
  return (
    <>
      <Stage
        {...stage}
        headingRef={heading}
        rows={rows}
        label={screen === "report" ? "Results" : `What ${view.leaver.name} can reach`}
        leaver={view.leaver.name}
        successor={work.length ? view.successor.name : null}
        door={!proven && door === 1 ? 0.26 : door}
        proven={proven}
        mood={stage.mood ?? (holding ? "sad" : screen === "review" ? "calm" : "serious")}
        holding={holding}
        busy={busy}
        arriving={screen === "review"}
        onChoose={choosing ? review.choose : undefined}
        top={<Phases at={phase} />}
        alert={
          (error || stale || problem) && (
            <>
              {error && (
                <div role="alert" className="problem font-bold text-open">
                  {error}
                </div>
              )}
              {stale && (
                <div role="status" className="problem text-unknown">
                  Can’t refresh. This is the last saved state. Trying again.
                </div>
              )}
              {problem && (
                <div role="alert" className="problem">
                  {problem}
                </div>
              )}
            </>
          )
        }
      />
      {sheet && (
        <Sheet title={sheetTitle} proven={proven} onClose={() => setSheet(null)} target={sheet === "simulation" ? "simulation" : undefined}>
          {screen === "review" ? (
            <PlanDetails actions={actions} review={review} replacement={replacement} />
          ) : screen === "run" ? (
            <RunView actions={actions} />
          ) : (
            <ReportScreen view={view} exportMode={exportMode} />
          )}
        </Sheet>
      )}
    </>
  );
}
