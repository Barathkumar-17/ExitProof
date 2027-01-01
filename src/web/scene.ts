// Pure rules: turns one case into what the picture shows. No React and no timers.
import type { CaseView, Verdict } from "../core/api";
import type { StepState } from "../core/contracts";
import type { Moment } from "../core/timeline";
import { isWork, type Item } from "./items";
import { providerNames } from "./labels";

export type Pose =
  | "open" | "kept" | "ask" | "blocked" | "work"
  | "cutting" | "moving" | "looking" | "waiting" | "stuck" | "failed"
  | "cut" | "moved" | "reading"
  | Verdict;
export type Row = {
  id: string; name: string; note: string; pose: Pose; work: boolean;
  /** Short caution under the note, from saved facts. */
  caution?: string;
  /** Shown in the socket: the order in the plan, or the seconds left. */
  mark?: string;
  /** Present on a deploy key the admin can still choose for. null means not chosen. */
  choice?: boolean | null;
  /** How many items this row stands for. */
  count: number;
};
/** What is known about the run. Steps and verdicts by id. */
export type Progress = {
  steps: Record<string, StepState>;
  /** Why each step is where it is, as saved with that state. */
  reasons: Record<string, string | null>;
  verdicts: Record<string, Verdict> | null;
  checking: boolean;
  /** Results already saved that the page has shown so far. */
  shown?: Record<string, Verdict>;
  /** Steps settled by a read after a lost answer. Nothing was sent twice. */
  recovered: string[];
  /** The step a stopped worker left half done. */
  recovering: string | null;
};
export type Choices = Record<string, boolean>;

/** More ways in than this are grouped by service, so the picture stays readable. */
const MOST_ROWS = 7;
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
/** First names, or full names when both people share one. */
export function namesIn({ leaver, successor }: Pick<CaseView, "leaver" | "successor">) {
  const short = { leaver: firstName(leaver.name), successor: firstName(successor.name) };
  return short.leaver.toLowerCase() === short.successor.toLowerCase() ? { leaver: leaver.name, successor: successor.name } : short;
}
export const itemName = (item: Pick<Item, "label" | "kind">) =>
  item.kind === "deploy_key" ? `${item.label.replace(/^Deploy key: /, "")} key` : item.label;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const isKey = (item: Item) => item.kind === "deploy_key";

export function progressOf(view: CaseView): Progress {
  const over = view.status === "complete" || view.status === "complete_with_gaps";
  return {
    steps: Object.fromEntries(view.steps.map((s) => [s.id, s.state])),
    reasons: Object.fromEntries(view.steps.map((s) => [s.id, s.reason])),
    verdicts: over ? Object.fromEntries(view.items.map((i) => [i.id, i.result?.verdict ?? "unknown"])) : null,
    checking: view.status === "verifying", recovered: [], recovering: null,
  };
}

/** Keep the animation behind the saved case without carrying forward an outdated closure. */
export function liveProgress(view: CaseView, animated: Progress): Progress {
  if (!animated.verdicts) return animated;
  const current = progressOf(view);
  if (!current.verdicts) return current;
  const verdicts = Object.fromEntries(Object.entries(current.verdicts).map(([id, verdict]) =>
    [id, verdict === "closed" ? animated.verdicts?.[id] ?? "unknown" : verdict]));
  return { ...animated, verdicts };
}

/** Monitoring reads one item at a time, so what it did not read keeps its last result. Never read means unknown. */
const merge = (view: CaseView, before: Progress["verdicts"], results: { itemId: string; verdict: Verdict }[]): Record<string, Verdict> =>
  Object.fromEntries(view.items.map((i) => [i.id, results.find((r) => r.itemId === i.id)?.verdict ?? before?.[i.id] ?? "unknown"]));

/** The state after the first `count` moments. The live page and the replay share this. */
export function replayTo(view: CaseView, moments: Moment[], count: number): Progress {
  const state: Progress = { steps: Object.fromEntries(view.steps.map((s) => [s.id, "pending" as StepState])), reasons: Object.fromEntries(view.steps.map((s) => [s.id, null])), verdicts: null, checking: false, recovered: [], recovering: null };
  const unsure = new Set<string>();
  for (const moment of moments.slice(0, count)) {
    if (moment.kind === "started") { state.steps[moment.stepId] = "running"; state.recovering = null; }
    else if (moment.kind === "recovering") { state.steps[moment.stepId] = "needs_check"; state.recovering = moment.stepId; unsure.add(moment.stepId); }
    else if (moment.kind === "moved") {
      state.steps[moment.stepId] = moment.to;
      state.reasons[moment.stepId] = moment.reason;
      if (moment.to === "needs_check") unsure.add(moment.stepId);
      if (moment.to === "done" && !moment.wrote && unsure.has(moment.stepId)) state.recovered.push(moment.stepId);
      if (moment.to !== "needs_check") unsure.delete(moment.stepId);
      if (state.recovering === moment.stepId) state.recovering = null;
    } else if (moment.kind === "checking") { state.checking = true; state.verdicts = null; }
    else if (moment.kind === "checked") { state.checking = false; state.verdicts = merge(view, state.verdicts, moment.results); }
  }
  return state;
}

const workNoun = (item: Item) => (item.kind === "task" ? "Asana task" : "GitHub issue");
function facts(item: Item, next: string): string {
  if (isWork(item)) return `${workNoun(item)}, goes to ${next}`;
  if (isKey(item)) return item.lastUsedAt ? `Last used ${day.format(new Date(item.lastUsedAt))}` : "No record of use";
  return { GH1: "Your code on GitHub", CL1: "Sign-in to your app", AS1: "One private project" }[item.actionId as "GH1" | "CL1" | "AS1"] ?? "";
}
function caution(item: Item): string | undefined {
  if (!isKey(item)) return undefined;
  if (item.ownership === "unknown") return "Nobody knows who added it";
  return item.lastUsedAt ? "May stop a deployment" : undefined;
}

function pose(item: Item, view: CaseView, progress: Progress, choices: Choices): Pose {
  const step = view.steps.find((s) => s.itemId === item.id), work = isWork(item);
  const state = step && progress.steps[step.id];
  if (progress.verdicts) return progress.verdicts[item.id] ?? "unknown";
  const ready = progress.shown?.[item.id];
  if (ready) return ready;
  const approved = Boolean(view.plan?.approvedAt);
  if (!approved) {
    if (isKey(item)) return choices[item.id] === undefined ? "ask" : choices[item.id] ? "open" : "kept";
    // A plan without a step for this item means the planner could not make one.
    return view.plan && !step ? "blocked" : work ? "work" : "open";
  }
  if (!step) return isKey(item) ? "kept" : "blocked";
  if (progress.checking) return state === "done" ? "reading" : "failed";
  switch (state) {
    case "running": return work ? "moving" : "cutting";
    case "needs_check": return "looking";
    case "retry_wait": return "waiting";
    case "paused": return "stuck";
    case "failed": return "failed";
    case "done": return work ? "moved" : "cut";
    default: return work ? "work" : "open";
  }
}

const proof: Record<Item["actionId"], string> = {
  GH1: "Not a member", GH3: "Gone from the key list", CL1: "Banned and signed out", AS1: "Not in the project", GH4: "", AS2: "",
};
function words(item: Item, at: Pose, view: CaseView, progress: Progress, next: string): string {
  const step = view.steps.find((s) => s.itemId === item.id), service = providerNames[item.provider], work = isWork(item);
  const reason = step && progress.reasons[step.id];
  switch (at) {
    case "ask": case "work": case "open": return facts(item, next);
    case "kept": return view.plan?.approvedAt ? "Kept by you" : facts(item, next);
    case "blocked": return "Not in this plan";
    case "cutting": return "Cutting";
    case "moving": return `Moving to ${next}`;
    case "looking": return "Looking before trying again";
    case "waiting": return `${service} asked us to wait`;
    case "stuck": return reason === "permission" ? "No permission" : reason === "conflict" ? "Not changed" : reason === "cannot_verify" ? "Can’t be read" : `Reconnect ${service}`;
    case "failed": return reason === "skipped" ? "Skipped. Still gets checked" : progress.checking ? "Reading it again" : "Didn’t work. Still gets checked";
    case "cut": return step && progress.recovered.includes(step.id) ? "Already gone. Not cut twice" : "Cut. Check comes next";
    case "moved": return step && progress.recovered.includes(step.id) ? "Already moved. Not moved twice" : "Moved. Check comes next";
    case "reading": return "Reading it again";
    case "closed": return work ? `${next} has it` : proof[item.actionId];
    case "still_open": return work ? `Still with ${namesIn(view).leaver}` : kept(item, view) ? "Kept by you. Still works" : "Still open";
    case "unknown": return kept(item, view) ? "Kept by you. Can’t confirm" : "Can’t confirm it’s closed";
  }
}
/** A key the admin approved keeping. It is a choice, not a failure, but it is never closed. */
export const kept = (item: Item, view: CaseView) =>
  isKey(item) && Boolean(view.plan?.approvedAt) && !view.plan!.selectedKeyIds.includes(item.id);

/** Worst first, so a grouped row never looks better than what is inside it. */
const severity: Pose[] = ["ask", "stuck", "still_open", "unknown", "failed", "blocked", "looking", "waiting", "cutting", "moving", "open", "kept", "work", "reading", "cut", "moved", "closed"];

export function rowsFor(view: CaseView, progress: Progress, choices: Choices, now: number | null): Row[] {
  const next = namesIn(view).successor, deciding = !view.plan?.approvedAt && !progress.verdicts;
  const ready = deciding && view.items.filter(isKey).every((k) => choices[k.id] !== undefined);
  const one = (item: Item): Row => {
    const at = pose(item, view, progress, choices), step = view.steps.find((s) => s.itemId === item.id);
    const seconds = at === "waiting" && step?.nextRunAt && now !== null ? Math.max(0, Math.ceil((Date.parse(step.nextRunAt) - now) / 1000)) : null;
    return {
      id: item.id, name: itemName(item), note: words(item, at, view, progress, next), pose: at, work: isWork(item), count: 1,
      caution: deciding ? caution(item) : undefined,
      mark: seconds ? String(seconds) : ready && step ? String(step.order) : undefined,
      ...(deciding && isKey(item) ? { choice: choices[item.id] ?? null } : {}),
    };
  };
  const ways = view.items.filter((i) => !isWork(i)), work = view.items.filter(isWork);
  const group = (items: Item[], noun: "access" | "tasks"): Row[] => [...new Set(items.map((i) => i.provider))].map((provider) => {
    const mine = items.filter((i) => i.provider === provider).map(one), count = mine.length, tasks = noun === "tasks";
    if (count === 1) return mine[0]!;
    const worst = severity.find((p) => mine.some((r) => r.pose === p)) ?? "unknown", here = mine.filter((r) => r.pose === worst);
    // A key kept on purpose must not hide something that should have closed.
    const first = here.find((r) => !items.some((i) => i.id === r.id && kept(i, view))) ?? here[0]!;
    const note = worst === "ask" ? `${plural(here.length, "needs", "need")} your choice`
      : worst === "work" ? `Go to ${next}`
      : deciding && worst === "open" ? (here.length < count ? `${here.length} of ${count} will be cut` : "Will be cut")
      : deciding && worst === "kept" ? "Will be kept"
      : here.length < count ? `${here.length} of ${count}: ${first.note}`
      : worst === "closed" ? (tasks ? `${next} has them` : "All gone") : first.note;
    const nobody = deciding ? items.filter((i) => i.provider === provider && isKey(i) && i.ownership === "unknown").length : 0;
    return { id: `${provider}-${noun}`, caution: nobody ? `Nobody knows who added ${nobody}` : undefined, name: tasks ? `${count} ${providerNames[provider]} tasks` : `${providerNames[provider]}, ${count} ways in`, note, pose: worst, work: tasks, count };
  });
  return [...(ways.length > MOST_ROWS ? group(ways, "access") : ways.map(one)), ...(work.length > 2 ? group(work, "tasks") : work.map(one))];
}

export type Words = { headline: string; subline: string };
const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and "));

/** How far the door has closed, from 0 to 1. Only proof shuts it. */
export function doorFor(view: CaseView, progress: Progress): number {
  const ways = view.items.filter((i) => !isWork(i));
  if (allClosed(progress)) return 1;
  if (!ways.length) return 0;
  if (progress.verdicts) return 0.26 * (ways.filter((i) => progress.verdicts![i.id] === "closed").length / ways.length);
  return 0.26 * (view.steps.filter((s) => progress.steps[s.id] === "done" && ways.some((i) => i.id === s.itemId)).length / ways.length);
}
export const allClosed = (progress: Progress) =>
  progress.verdicts !== null && Object.keys(progress.verdicts).length > 0 && Object.values(progress.verdicts).every((v) => v === "closed");

export function runWords(view: CaseView, progress: Progress): Words {
  const next = namesIn(view).successor, ways = view.items.filter((i) => !isWork(i));
  const keptKeys = ways.filter((i) => kept(i, view)).length;
  if (progress.checking) return { headline: "Is it really shut?", subline: `Reading all ${view.items.length} again. A cut only counts when it’s gone.` };
  const stepOf = (item: Item) => view.steps.find((s) => s.itemId === item.id);
  const left = ways.filter((i) => { const s = stepOf(i); return s && progress.steps[s.id] !== "done" && progress.steps[s.id] !== "failed"; }).length;
  const done = ways.filter((i) => { const s = stepOf(i); return s && progress.steps[s.id] === "done"; }).length;
  const half = progress.recovering && view.steps.find((s) => s.id === progress.recovering);
  if (half) {
    const item = view.items.find((i) => i.id === half.itemId);
    return { headline: "Back. Looking first.", subline: `The worker stopped on ${item ? itemName(item) : half.label}. Doing it blind could do it twice.` };
  }
  const headline = !ways.length ? "Moving the work" : left ? `${left} left to cut` : keptKeys ? `${done} cut, ${keptKeys} kept` : done === ways.length ? "All cut" : `${done} of ${ways.length} cut`;
  const states = Object.values(progress.steps);
  if (states.includes("needs_check")) return { headline, subline: "No clear answer. Looking before trying again, so nothing is done twice." };
  const waiting = view.steps.find((s) => progress.steps[s.id] === "retry_wait");
  if (waiting) return { headline, subline: `${providerNames[waiting.provider]} is busy. It tries again by itself.` };
  return { headline, subline: left ? "You can close this page. It keeps going." : view.items.some(isWork) ? `Handing the work to ${next}.` : "Check comes next." };
}

export function resultWords(view: CaseView, progress: Progress, checkedAt: string | null): Words {
  const first = namesIn(view).leaver, verdict = (i: Item) => progress.verdicts?.[i.id] ?? "unknown";
  const closed = view.items.filter((i) => verdict(i) === "closed"), rest = view.items.filter((i) => verdict(i) !== "closed");
  const ways = closed.filter((i) => !isWork(i)).length, work = closed.length - ways;
  const tally = `${ways} closed${work ? `, ${work} handed over` : ""}.`;
  if (!view.items.length) return { headline: "Nothing was checked", subline: "No access or work was found, so there is nothing to prove." };
  if (!rest.length) return { headline: `${first} is out.`, subline: `${tally}${checkedAt ? ` Checked again ${checkedAt}.` : ""}` };
  const mine = rest.filter((i) => kept(i, view)), problems = rest.filter((i) => !kept(i, view));
  if (!problems.length) {
    const open = mine.filter((i) => verdict(i) === "still_open");
    const unknown = mine.filter((i) => verdict(i) === "unknown");
    const notes = ["Everything else is closed."];
    if (open.length) notes.push(`${list(open.map(itemName))} can still be used.`);
    if (unknown.length) notes.push(`Can’t confirm whether ${list(unknown.map(itemName))} still works.`);
    return { headline: `You kept ${plural(mine.length, "key")}`, subline: notes.join(" ") };
  }
  const open = problems.filter((i) => !isWork(i)), sure = problems.filter((i) => verdict(i) === "still_open"), unsure = problems.filter((i) => verdict(i) === "unknown");
  const one = problems.length === 1 ? problems[0]! : null;
  const headline = one && isKey(one) ? "1 key may still work" : open.length ? `${plural(open.length, "way")} in ${open.length === 1 ? "is" : "are"} not closed` : `${plural(problems.length, "task")} ${unsure.length ? "not confirmed" : `still with ${first}`}`;
  return { headline, subline: [tally, mine.length ? `You kept ${mine.length}.` : "", sure.length ? `Still open: ${list(sure.map(itemName))}.` : "", unsure.length ? `Not confirmed: ${list(unsure.map(itemName))}.` : ""].filter(Boolean).join(" ") };
}

/** One sentence for the replay. */
export function momentWords(moment: Moment, view: CaseView): string {
  const name = (stepId: string) => { const step = view.steps.find((s) => s.id === stepId), item = view.items.find((i) => i.id === step?.itemId); return item ? itemName(item) : "An item"; };
  const work = (stepId: string) => { const step = view.steps.find((s) => s.id === stepId); return step ? isWork(step) : false; };
  switch (moment.kind) {
    case "found": return "Access found";
    case "approved": return "Approved";
    case "started": return `${work(moment.stepId) ? "Moving" : "Cutting"} ${name(moment.stepId)}`;
    case "recovering": return "The worker stopped. Looking first";
    case "moved": return moment.to === "done" ? `${name(moment.stepId)} ${moment.wrote ? (work(moment.stepId) ? "moved" : "cut") : "was already done"}`
      : moment.to === "needs_check" ? `No clear answer on ${name(moment.stepId)}` : moment.to === "retry_wait" ? `Waiting to retry ${name(moment.stepId)}`
      : moment.to === "paused" ? `${name(moment.stepId)} needed you` : moment.reason === "skipped" ? `${name(moment.stepId)} skipped` : `${name(moment.stepId)} didn’t work`;
    case "checking": return "Reading everything again";
    case "checked": return moment.results.length >= view.items.length && moment.results.every((r) => r.verdict === "closed") ? "Everything confirmed closed" : `${moment.results.filter((r) => r.verdict === "closed").length} of ${moment.results.length} confirmed closed`;
  }
}
