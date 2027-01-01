"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { monitorViewSchema, scheduleSchema, type MonitorView } from "../../core/monitor";
import { plural } from "../scene";
import { formatTime } from "../view";
import { faceFor } from "./scene/faces";
import { DoorLeaf, Doorway, Leaver } from "./scene/figures";
import { StatePage } from "./scene/state-page";
import { rows, textLink } from "./styles";

type Schedule = z.infer<typeof scheduleSchema>;
type Watched = MonitorView["items"][number];
type Save = (schedule: Schedule) => void;
const failure = z.object({ error: z.object({ message: z.string() }) });

async function request(schedule?: Schedule, signal?: AbortSignal) {
  const response = await fetch("/api/monitoring", {
    cache: "no-store", signal,
    ...(schedule && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scheduleSchema.parse(schedule)) }),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const parsed = failure.safeParse(body);
    return { error: parsed.success ? parsed.data.error.message : "The watch list is unavailable." };
  }
  return { view: monitorViewSchema.parse(body) };
}

export function Monitoring() {
  const [view, setView] = useState<MonitorView>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(schedule?: Schedule, signal?: AbortSignal) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request(schedule, signal);
      if (signal?.aborted) return;
      if (result.view) {
        setView(result.view);
        setNotice(schedule ? "Saved." : "Up to date.");
      } else setError(result.error);
    } catch {
      if (!signal?.aborted) setError(schedule ? "We can’t confirm that was saved. Refresh to see what’s set." : "ExitProof didn’t answer. Try again.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, []);

  const loaded = !!view;
  useEffect(() => {
    if (loaded && location.hash) document.getElementById(location.hash.slice(1))?.focus();
  }, [loaded]);

  const refresh = (label: string) => <button type="button" className={`pill small ${view ? "soft" : ""}`} aria-disabled={busy} onClick={() => { if (!busy) void load(); }}>{label}</button>;
  if (!view) {
    if (busy) return <StatePage busy headline="Loading the watch list" door={0.4} />;
    return <StatePage headline="Can’t load the watch list" text={<span role="alert">{error} We can’t say whether anyone got back in.</span>} door={0.4}>{refresh("Try again")}</StatePage>;
  }
  return (
    <MonitorList view={view} busy={busy} save={(schedule) => void load(schedule)}>
      {error && <p role="alert" className="problem font-bold text-open">{error}</p>}
      <div className="foot">
        {refresh("Refresh")}
        <p role="status" className="sr-only">{busy ? "Working" : notice}</p>
        {view.enabled && <p className="note text-muted">{view.used < view.budget
          ? `${view.used} of ${view.budget} checks used today.`
          : `All ${view.budget} checks for today are used. The rest wait until midnight UTC.`}</p>}
      </div>
    </MonitorList>
  );
}

type State = "returned" | "unknown" | "unchecked" | "partly" | "shut";
const stateOf = ({ gaps, alerts, last }: Watched): State =>
  alerts.some((a) => a.status === "returned") ? "returned" : alerts.length ? "unknown" : !last ? "unchecked" : gaps ? "partly" : "shut";
const urgency: State[] = ["returned", "unknown", "unchecked", "partly", "shut"];
/** The worker takes a few minutes at most, so a check this far past its time means it is not running. */
const LATE_MS = 15 * 60_000;
const isLate = ({ paused, next }: Watched, now: number) => !paused && next !== null && now - Date.parse(next) > LATE_MS;

/** The answer to “has anyone got back in?”, from saved checks only. */
export function watchWords({ enabled, items }: MonitorView, now: number): { headline: string; text: string } {
  const inState = (...states: State[]) => items.filter((i) => states.includes(stateOf(i)));
  const who = (list: Watched[]) => (list.length === 1 ? list[0]!.leaver : `${list.length} people`);
  const back = inState("returned"), unsure = inState("unknown", "unchecked"), last = items.map((i) => i.last ?? "").sort().at(-1);
  if (back.length) return { headline: `Something came back for ${who(back)}`, text: "Start a fresh exit to cut it again. Nothing is cut without your approval." };
  if (!enabled) return { headline: "Watching is off", text: "No scheduled checks will run, so nobody will notice if access comes back." };
  if (!items.length) return { headline: "Nobody to watch yet", text: "Once an exit proves something closed, ExitProof keeps checking it here." };
  if (unsure.length) return { headline: `Can’t tell for ${who(unsure)}`, text: "Not every check could be read. Treat it as open until a check says otherwise." };
  const then = `Nothing had come back when last read, ${formatTime(last ?? null)}.`;
  if (items.every((i) => i.paused)) return { headline: "Watching is paused", text: then };
  if (items.some((i) => isLate(i, now))) return { headline: "Checks are late", text: `${then} Make sure the worker is running.` };
  const paused = items.filter((i) => i.paused).length;
  return { headline: inState("partly").length ? "Nothing came back" : "All still shut", text: `Last check ${formatTime(last ?? null)}.${paused ? ` ${paused} paused.` : ""}` };
}

export function MonitorList({ view, busy, save, now = Date.now(), children }: { view: MonitorView; busy: boolean; save: Save; now?: number; children?: React.ReactNode }) {
  const words = watchWords(view, now);
  if (!view.items.length) return <StatePage headline={words.headline} text={words.text}>{view.enabled ? children : null}</StatePage>;
  const items = [...view.items].sort((a, b) => urgency.indexOf(stateOf(a)) - urgency.indexOf(stateOf(b)));
  return (
    <div className="scene">
      <div className="phases" />
      <div className="say" aria-live="polite"><h1>{words.headline}</h1><p>{words.text}</p></div>
      <ul className={`${rows} relative z-[3] mt-8 w-full max-w-4xl rounded-[2rem] bg-surface text-left`}>
        {items.map((item) => <li key={item.caseId}><Person item={item} state={stateOf(item)} enabled={view.enabled} busy={busy} save={save} now={now} /></li>)}
      </ul>
      <p className="my-6 max-w-prose text-base text-muted">Only things an exit proved closed are watched. Checks only read.</p>
      <div className="mt-auto flex flex-col items-center self-stretch">{children}</div>
    </div>
  );
}

const verdicts: Record<State, { words: string; colour: string; door: number }> = {
  returned: { words: "Came back", colour: "text-open", door: 0.2 },
  unknown: { words: "Can’t tell", colour: "text-unknown", door: 0.6 },
  unchecked: { words: "Not checked yet", colour: "text-unknown", door: 0.6 },
  partly: { words: "What was closed stayed closed. Something else never was", colour: "text-unknown", door: 0.6 },
  shut: { words: "Shut at the last check", colour: "text-closed", door: 1 },
};

function Person({ item, state, enabled, busy, save, now }: { item: Watched; state: State; enabled: boolean; busy: boolean; save: Save; now: number }) {
  const { caseId, leaver, last, next, alerts, paused } = item, { words, colour, door } = verdicts[state];
  const nextCheck = !enabled ? "off" : paused ? "paused" : `${formatTime(next)}${isLate(item, now) ? " (late)" : ""}`;
  return (
    <section id={`case-${caseId}`} tabIndex={-1} aria-labelledby={`name-${caseId}`}
      className="grid scroll-my-32 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-3 p-5 [overflow-wrap:anywhere] sm:gap-x-8 sm:px-8 sm:py-6 md:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="door col-auto row-auto m-0 h-24 self-start sm:h-28">
        <Doorway />
        {state !== "shut" && <div className="who"><Leaver face={faceFor(leaver)} mood="serious" eyes={null} /></div>}
        <DoorLeaf closed={door} proven={state === "shut"} />
      </div>
      <div className="min-w-0">
        <h2><Link href={`/cases/${caseId}`} className="inline-flex min-h-11 items-center underline decoration-muted/40 underline-offset-4 hover:decoration-ink">{leaver}</Link></h2>
        <p className={`font-bold ${colour}`}>{words}</p>
        <p className="mt-1 text-base text-muted">Last check: {formatTime(last)}<span className="block">Next check: {nextCheck}</span></p>
      </div>
      <div className="col-span-2 space-y-4 empty:hidden md:order-last md:col-start-2">
        {alerts.length > 0 && <ul className="space-y-1">
          {[...alerts].sort((a, b) => a.status.localeCompare(b.status)).map(({ itemId, label, status, time }) => (
            <li key={itemId}><strong>{label}</strong> <span className={status === "returned" ? "text-open" : "text-unknown"}>{status === "returned" ? "is open again" : "couldn’t be read"}</span>, {formatTime(time)}</li>
          ))}
        </ul>}
        {state === "returned" && <Link href={`/cases/new?from=${caseId}`} className="pill small">Start a fresh exit<span className="sr-only"> for {leaver}</span></Link>}
      </div>
      <ScheduleForm item={item} busy={busy} save={save} />
    </section>
  );
}

const usual = [60, 360, 1440, 10080];
export function everyText(minutes: number): string {
  const [size, unit] = ([[10080, "week"], [1440, "day"], [60, "hour"]] as const).find(([n]) => minutes % n === 0) ?? [1, "minute"];
  return minutes === size ? unit : plural(minutes / size, unit);
}

function ScheduleForm({ item: { caseId, leaver, minutes, paused }, busy, save }: { item: Watched; busy: boolean; save: Save }) {
  const [picked, setPicked] = useState<number>();
  const select = useRef<HTMLSelectElement>(null);
  const value = picked ?? minutes, choices = [...new Set([...usual, minutes])].sort((a, b) => a - b);
  const quiet = `${textLink} min-h-11 px-1 aria-disabled:opacity-60`;
  return (
    <form className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-base md:col-span-1 md:flex-nowrap md:justify-end" aria-label={`Schedule for ${leaver}`} onSubmit={(event) => {
      event.preventDefault();
      if (busy) return;
      // The button goes away once saved, so keyboard focus stays in the row.
      select.current?.focus();
      save({ caseId, paused, minutes: value });
    }}>
      <label className="flex items-center gap-2 whitespace-nowrap">Check every
        <select ref={select} name="minutes" value={value} onChange={(event) => setPicked(Number(event.target.value))} className="min-h-11 rounded-full bg-info-soft pl-4 font-bold">
          {choices.map((n) => <option key={n} value={n}>{everyText(n)}</option>)}
        </select>
      </label>
      {value !== minutes && <button aria-disabled={busy} className="min-h-11 rounded-full bg-ink px-5 font-bold text-white aria-disabled:opacity-60">Save</button>}
      <button type="button" aria-disabled={busy} className={quiet} onClick={() => { if (!busy) save({ caseId, minutes, paused: !paused }); }}>{paused ? "Resume" : "Pause"}<span className="sr-only"> checks for {leaver}</span></button>
    </form>
  );
}
