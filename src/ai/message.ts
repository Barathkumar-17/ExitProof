// Turns the facts into words for the model. Everything here comes from fixed lists and counts.
import { fixedText } from "./fallback";
import type { Facts, pauseReasons } from "./facts";

type Action = Extract<Facts, { kind: "plan" }>["steps"][number]["action"];
const actions: Record<Action, string> = {
  GH1: "GitHub organization membership removal",
  GH3: "GitHub deploy key deletion",
  GH4: "GitHub issue or pull request reassignment",
  CL1: "Clerk user ban and sign-out",
  AS1: "removal from one private Asana project",
  AS2: "Asana task reassignment",
};
const reasons: Record<(typeof pauseReasons)[number], string> = {
  reconnect: "the service connection must be reconnected by a person",
  permission: "the connected account is missing a permission",
  conflict: "the service reported a conflict",
  cannot_verify: "the service could not be read",
  other: "a person needs to check the step",
};
const verdicts = { still_open: "still open: a read showed no change", unknown: "unknown: it could not be proven either way" };

function words(facts: Facts) {
  if (facts.kind === "plan") {
    return {
      about: "a plan that has not been approved, so nothing has changed yet",
      changes: facts.steps.map((s) => ({ change: actions[s.action], count: s.count })),
      deployKeysNotBeingDeleted: facts.keysKept,
      warningsToRead: facts.warningCount,
    };
  }
  if (facts.kind === "pause") {
    return {
      about: "steps that stopped before making their change",
      stoppedSteps: facts.steps.map((s) => ({ change: actions[s.action], because: reasons[s.reason], attempts: s.attempts })),
    };
  }
  return {
    about: "the final report after every item was read again",
    closed: facts.closed,
    stillOpen: facts.stillOpen,
    unknown: facts.unknown,
    deployKeysTheAdministratorChoseToKeep: facts.keysKept,
    itemsNotClosed: facts.notClosed.map((i) => ({ change: actions[i.action], status: verdicts[i.verdict], count: i.count })),
  };
}

export const userMessage = (facts: Facts): string => JSON.stringify({ accurateSummary: fixedText(facts), details: words(facts) });
