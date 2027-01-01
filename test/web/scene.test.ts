import assert from "node:assert/strict";
import { test } from "node:test";
import { verdicts, type CaseView, type Verdict } from "../../src/core/api";
import { stepStates } from "../../src/core/contracts";
import type { Moment } from "../../src/core/timeline";
import { sampleCase } from "../../src/services/fixture-service";
import { allClosed, doorFor, liveProgress, momentWords, namesIn, progressOf, replayTo, resultWords, rowsFor, runWords, type Progress } from "../../src/web/scene";
import { faceBeside, faceFor } from "../../src/web/ui/scene/faces";

const at = "2026-12-31T08:00:00.000Z";
type Item = CaseView["items"][number];
/** An approved case with a step for everything except keys that are kept. */
function running(cut = ["i2"], items: Item[] = sampleCase().items): CaseView {
  const view = { ...sampleCase(), items, status: "running" as const };
  return {
    ...view,
    plan: { id: "p", version: 1, hash: "h", selectedKeyIds: cut, warnings: [], approvedAt: at, approvedBy: "admin@example.com" },
    steps: items.filter((i) => i.kind !== "deploy_key" || cut.includes(i.id)).map((i, n) => ({
      id: `s-${i.id}`, itemId: i.id, provider: i.provider, actionId: i.actionId, label: i.label, order: n + 1, state: "pending" as const, reason: null, attempts: 0, nextRunAt: null, updatedAt: at,
    })),
  };
}
const results = (view: CaseView, verdict: (item: Item) => Verdict) => view.items.map((i) => ({ itemId: i.id, verdict: verdict(i) }));
const checked = (view: CaseView, verdict: (item: Item) => Verdict): Progress => replayTo(view, [{ kind: "checked", at, results: results(view, verdict) }], 1);
const closedExcept = (gaps: Record<string, Verdict>) => (item: Item): Verdict => gaps[item.id] ?? "closed";
const rowOf = (view: CaseView, progress: Progress, id: string) => rowsFor(view, progress, {}, null).find((r) => r.id === id)!;
const moved = (stepId: string, to: Extract<Moment, { kind: "moved" }>["to"], wrote = true, reason: string | null = null): Moment => ({ kind: "moved", at, stepId, to, wrote, reason });

/** The same numbers every time, so a failure can be repeated. */
function random(seed: number) {
  return (below: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * below); };
}
function anyMoment(view: CaseView, pick: (below: number) => number): Moment {
  const stepId = view.steps[pick(view.steps.length)]!.id, to = (["retry_wait", "needs_check", "paused", "done", "failed"] as const)[pick(5)]!;
  return ([
    { kind: "started", at, stepId }, { kind: "recovering", at, stepId }, moved(stepId, to, pick(2) === 0), { kind: "checking", at },
    { kind: "checked", at, results: results(view, () => verdicts[pick(6) ? 0 : pick(3)]!).slice(pick(3) ? 0 : pick(view.items.length)) },
  ] as const)[pick(5)]!;
}

test("whatever happened, nothing is proven before a check and only full proof shuts the door", () => {
  const view = running(), pick = random(7);
  let shut = 0;
  for (let run = 0; run < 300; run++) {
    const moments = Array.from({ length: 12 }, () => anyMoment(view, pick)), known = new Map<string, Verdict>();
    let checking = false, seen = false;
    for (let n = 1; n <= moments.length; n++) {
      const moment = moments[n - 1]!, progress = replayTo(view, moments, n), door = doorFor(view, progress), rows = rowsFor(view, progress, {}, null);
      if (moment.kind === "checking") { checking = true; seen = false; known.clear(); }
      if (moment.kind === "checked") { checking = false; seen = true; for (const r of moment.results) known.set(r.itemId, r.verdict); }
      const proven: boolean = seen && !checking && view.items.every((i) => known.get(i.id) === "closed");
      assert.equal(progress.verdicts !== null, seen);
      assert.equal(allClosed(progress), proven);
      assert.equal(door === 1, proven);
      assert.ok(door >= 0 && (proven || door <= 0.26), `door ${door}`);
      for (const row of rows.filter((r) => r.pose === "closed")) assert.equal(known.get(row.id), "closed");
      if (proven) shut++;
    }
  }
  assert.ok(shut > 5, "the door did shut in some runs");
});

test("monitoring one item never stands for the rest", () => {
  const view = running(), one: Moment = { kind: "checked", at, results: [{ itemId: "i1", verdict: "closed" }] };
  const alone = replayTo(view, [one], 1);
  assert.equal(allClosed(alone), false);
  assert.equal(alone.verdicts!.i5, "unknown");
  assert.equal(momentWords(one, view), "1 of 1 confirmed closed");
  const after = replayTo(view, [{ kind: "checked", at, results: results(view, closedExcept({ i5: "still_open" })) }, one], 2);
  assert.equal(after.verdicts!.i5, "still_open");
});

test("an older timeline cannot show a rechecking or reopened case as closed", () => {
  const approved = running(["i2", "i3"]);
  const pastClosed = checked(approved, () => "closed");
  const checking = { ...approved, status: "verifying" as const };
  assert.equal(liveProgress(checking, pastClosed).verdicts, null);
  assert.equal(liveProgress(checking, pastClosed).checking, true);

  const current = { ...approved, status: "complete_with_gaps" as const, items: approved.items.map((item) => ({
    ...item, result: { verdict: item.id === "i3" ? "unknown" as const : "closed" as const, checkedAt: at, reason: "", evidence: "" },
  })) };
  const showing = liveProgress(current, pastClosed);
  assert.equal(showing.verdicts?.i3, "unknown");
  assert.equal(allClosed(showing), false);
  assert.ok(doorFor(current, showing) < 1);
  assert.doesNotMatch(resultWords(current, showing, at).headline, /is out/);
  assert.equal(allClosed(pastClosed), true, "replay retains the result actually saved at the time");
});

test("no step state on its own draws a verdict", () => {
  for (const state of stepStates) for (const status of ["running", "verifying"] as const) {
    const view = running();
    const rows = rowsFor({ ...view, status }, progressOf({ ...view, status, steps: view.steps.map((s) => ({ ...s, state })) }), {}, null);
    for (const row of rows) assert.ok(!["closed", "still_open", "unknown"].includes(row.pose), `${state} drew ${row.pose}`);
  }
});

test("a key starts undecided, and the order shows only when every key is decided", () => {
  const view = sampleCase(), draft = (choices: Record<string, boolean>, of = view) => rowsFor(of, progressOf(of), choices, null);
  const key = (choices: Record<string, boolean>) => { const { pose, choice } = draft(choices).find((r) => r.id === "i2")!; return [pose, choice]; };
  assert.deepEqual([key({}), key({ i2: true }), key({ i2: false })], [["ask", null], ["open", true], ["kept", false]]);
  assert.equal(draft({}).find((r) => r.id === "i3")!.caution, "Nobody knows who added it");

  const approved = running(), planned = { ...approved, status: "awaiting_approval" as const, plan: { ...approved.plan!, approvedAt: null } };
  assert.ok(draft({ i2: true }, planned).every((r) => r.mark === undefined));
  assert.deepEqual(draft({ i2: true, i3: false }, planned).map((r) => r.mark), ["1", "2", undefined, "4", "5", "3", "6"]);
});

test("a kept key and an unknown result are never closed", () => {
  const view = running();
  assert.equal(rowOf(view, progressOf(view), "i3").pose, "kept");
  for (const verdict of ["still_open", "unknown"] as const) {
    const row = rowOf(view, checked(view, closedExcept({ i3: verdict })), "i3");
    assert.equal(row.pose, verdict);
    assert.match(row.note, /^Kept by you/);
  }
  const missing = replayTo(view, [{ kind: "checked", at, results: [] }], 1);
  assert.ok(rowsFor(view, missing, {}, null).every((r) => r.pose === "unknown"));
});

test("a wait counts down and never goes below zero", () => {
  const view = running();
  view.steps = view.steps.map((s) => (s.itemId === "i5" ? { ...s, state: "retry_wait", nextRunAt: "2026-12-31T08:00:12.000Z" } : s));
  const mark = (now: number | null) => rowsFor(view, progressOf(view), {}, now).find((r) => r.id === "i5")!.mark;
  const start = Date.parse(at);
  assert.deepEqual([mark(null), mark(start), mark(start + 11_500), mark(start + 60_000)], [undefined, "12", "1", undefined]);
});

const extraKeys = Array.from({ length: 6 }, (_, n): Item => ({ ...sampleCase().items[1]!, id: `k${n}`, label: `Deploy key: k${n}` }));
const many = [...sampleCase().items, ...extraKeys], keyIds = ["i2", "i3", ...extraKeys.map((k) => k.id)];
const github = (view: CaseView, progress: Progress, choices = {}) => rowsFor(view, progress, choices, null).find((r) => r.id === "github-access")!;

test("a grouped row takes the worst state inside it", () => {
  const view = running(keyIds, many);
  const all = rowsFor(view, checked(view, () => "closed"), {}, null);
  assert.ok(all.every((r) => r.pose === "closed"));
  assert.equal(github(view, checked(view, () => "closed")).count, 9);
  for (const id of ["i1", ...keyIds]) for (const verdict of ["still_open", "unknown"] as const) {
    assert.equal(github(view, checked(view, closedExcept({ [id]: verdict }))).pose, verdict, id);
  }
  const mixed = github(view, checked(view, closedExcept({ i1: "unknown", k5: "still_open" })));
  assert.deepEqual([mixed.pose, mixed.note], ["still_open", "1 of 9: Still open"]);
});

test("a grouped row does not hide a failure behind a kept key, or call a kept key cut", () => {
  const view = running(keyIds.filter((id) => id !== "i2"), many);
  assert.equal(github(view, checked(view, closedExcept({ i2: "still_open", k5: "still_open" }))).note, "2 of 9: Still open");

  const draft = { ...sampleCase(), items: many }, choose = (cut: string[]) => Object.fromEntries(keyIds.map((id) => [id, cut.includes(id)]));
  const note = (choices: Record<string, boolean>, of: CaseView = draft) => github(of, progressOf(of), choices).note;
  assert.equal(note({}), "8 need your choice");
  assert.equal(note(choose(keyIds)), "Will be cut");
  assert.equal(note(choose(["i2"])), "2 of 9 will be cut");
  assert.equal(note(choose([]), { ...draft, items: many.filter((i) => i.id !== "i1") }), "Will be kept");
});

test("the result words match what was proven", () => {
  const view = running(), words = (verdict: (item: Item) => Verdict, of = view) => resultWords(of, checked(of, verdict), "today");
  const all = running(["i2", "i3"]);
  assert.deepEqual(words(() => "closed", all), { headline: "Sample Leaver is out.", subline: "5 closed, 2 handed over. Checked again today." });
  assert.deepEqual(words(closedExcept({ i3: "still_open" })), { headline: "You kept 1 key", subline: "Everything else is closed. legacy-server key can still be used." });
  assert.deepEqual(words(closedExcept({ i3: "unknown" })), { headline: "You kept 1 key", subline: "Everything else is closed. Can’t confirm whether legacy-server key still works." });
  assert.deepEqual(words(closedExcept({ i3: "still_open", i5: "still_open", i6: "unknown" })), {
    headline: "2 ways in are not closed", subline: "2 closed, 2 handed over. You kept 1. Still open: Internal app account. Not confirmed: Private Asana project.",
  });
  assert.equal(words(closedExcept({ i2: "unknown" }), all).headline, "1 key may still work");
  assert.equal(words(closedExcept({ i4: "still_open" }), all).headline, "1 task still with Sample Leaver");
  assert.equal(words(closedExcept({ i4: "unknown" }), all).headline, "1 task not confirmed");
  assert.equal(words(() => "closed", running([], [])).headline, "Nothing was checked");
  // Nothing saved yet means nothing is claimed.
  assert.doesNotMatch(JSON.stringify(resultWords(all, progressOf(all), null)), /is out/);
});

test("people who share a first name get their full names", () => {
  const person = (name: string) => ({ name, email: "a@example.com", githubUsername: "a" });
  assert.deepEqual(namesIn({ leaver: person("Sam Hill"), successor: person("Priya Shah") }), { leaver: "Sam", successor: "Priya" });
  assert.deepEqual(namesIn({ leaver: person("Sam Hill"), successor: person("sam Okoro") }), { leaver: "Sam Hill", successor: "sam Okoro" });
  const view = { ...running(["i2", "i3"]), leaver: person("Sam Hill"), successor: person("Sam Okoro") };
  assert.equal(resultWords(view, checked(view, () => "closed"), null).headline, "Sam Hill is out.");
  assert.equal(rowOf(view, progressOf(view), "i4").note, "GitHub issue, goes to Sam Okoro");
});

test("after a crash the words say it looks first, then that nothing was done twice", () => {
  const view = running(), moments: Moment[] = [{ kind: "started", at, stepId: "s-i1" }, { kind: "recovering", at, stepId: "s-i1" }, moved("s-i1", "done", false)];
  const halted = replayTo(view, moments, 2);
  assert.deepEqual(runWords(view, halted), { headline: "Back. Looking first.", subline: "The worker stopped on GitHub organization. Doing it blind could do it twice." });
  assert.equal(rowOf(view, halted, "i1").pose, "looking");
  const after = replayTo(view, moments, 3);
  assert.equal(runWords(view, after).headline, "3 left to cut");
  assert.equal(rowOf(view, after, "i1").note, "Already gone. Not cut twice");
  assert.equal(rowOf(view, replayTo(view, [moments[0]!, moved("s-i1", "done")], 2), "i1").note, "Cut. Check comes next");
});

test("a case with only work to move never says access was cut", () => {
  const view = running([], sampleCase().items.filter((i) => i.id === "i4"));
  assert.equal(runWords(view, progressOf(view)).headline, "Moving the work");
  assert.equal(doorFor(view, progressOf(view)), 0);
  assert.equal(doorFor(view, checked(view, () => "closed")), 1);
});

test("the replay gives the reason saved at that moment, not the latest one", () => {
  const view = running(), moments = [moved("s-i1", "paused", false, "permission"), moved("s-i1", "done")];
  assert.equal(rowOf(view, replayTo(view, moments, 1), "i1").note, "No permission");
});

test("a face stays the same for a name, and two people on screen always differ", () => {
  const names = ["Sam", "sam ", "Priya Shah", "Maya Chen", "Zoë", "", "李", ...Array.from({ length: 40 }, (_, n) => `Person ${n}`)];
  assert.deepEqual(faceFor("Maya Chen"), faceFor(" maya chen"));
  for (const leaver of names) for (const next of names) {
    assert.deepEqual(faceBeside(next, leaver), faceBeside(next, leaver));
    assert.notDeepEqual(faceBeside(next, leaver), faceFor(leaver), `${next} beside ${leaver}`);
  }
});
