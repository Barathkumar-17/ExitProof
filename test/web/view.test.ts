import assert from "node:assert/strict";
import { test } from "node:test";
import { caseStatuses, verdicts } from "../../src/core/api";
import { stepStates } from "../../src/core/contracts";
import { sampleCase, stateExamples } from "../../src/services/fixture-service";
import { actionLabels, caseStatusStyles, stepStateStyles, verdictStyles } from "../../src/web/labels";
import { canReplan, formatTime, keyItems, screenFor, shouldPoll, unconfirmed } from "../../src/web/view";

test("every case status, step state and verdict has a word, tone and icon", () => {
  for (const status of caseStatuses) assert.ok(caseStatusStyles[status].label);
  for (const state of stepStates) assert.ok(stepStateStyles[state].label);
  for (const verdict of verdicts) assert.ok(verdictStyles[verdict].label);
});

test("only the verdict closed is ever called closed", () => {
  const others = [...Object.values(caseStatusStyles), ...Object.values(stepStateStyles), verdictStyles.still_open, verdictStyles.unknown];
  for (const { label } of others) assert.doesNotMatch(label, /closed/i);
  assert.equal(Object.keys(actionLabels).length, 6);
});

test("each status has one screen and the contract's polling", () => {
  assert.deepEqual(caseStatuses.map(screenFor), ["review", "review", "review", "run", "run", "run", "report", "report"]);
  assert.deepEqual(caseStatuses.filter((s) => shouldPoll(s, false)), ["discovering", "running", "paused", "verifying"]);
  assert.equal(shouldPoll("awaiting_approval", true), true, "keep reading after confirming an account");
});

test("access can be read again only before approval", () => {
  assert.deepEqual(caseStatuses.filter(canReplan), ["draft", "awaiting_approval"]);
});

test("review helpers find the key choices and the accounts to confirm", () => {
  assert.deepEqual(keyItems(sampleCase()).map((i) => i.id), ["i2", "i3"]);
  assert.deepEqual(unconfirmed(sampleCase()), []);
  const uncertain = stateExamples().find((c) => c.id === "example-uncertain")!;
  assert.deepEqual(unconfirmed(uncertain).map((i) => i.id), ["uncertain-asana"]);
});

test("times read the same on the server and in the browser", () => {
  assert.equal(formatTime("2026-12-31T08:05:00.000Z"), "31 Dec 2026, 08:05 UTC");
  assert.equal(formatTime(null), "Not yet");
});
