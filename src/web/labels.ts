// The words, colours and icons for every status. Colour never carries meaning alone.
import type { CaseStatus, Verdict } from "../core/api";
import type { ActionId, Provider, StepState } from "../core/contracts";

export type Tone = "neutral" | "info" | "closed" | "open" | "unknown";
export type Icon = "dot" | "progress" | "check" | "cross" | "question" | "pause" | "clock";
export type StatusStyle = { label: string; tone: Tone; icon: Icon };
const style = (label: string, tone: Tone, icon: Icon): StatusStyle => ({ label, tone, icon });

export const caseStatusStyles: Record<CaseStatus, StatusStyle> = {
  draft: style("Not started", "neutral", "dot"),
  discovering: style("Reading access", "info", "progress"),
  awaiting_approval: style("Needs your review", "info", "clock"),
  running: style("Removing access", "info", "progress"),
  paused: style("Paused", "unknown", "pause"),
  verifying: style("Checking the results", "info", "progress"),
  complete: style("Finished", "closed", "check"),
  complete_with_gaps: style("Finished, with gaps", "open", "cross"),
};
export const stepStateStyles: Record<StepState, StatusStyle> = {
  pending: style("Waiting", "neutral", "dot"),
  running: style("Running", "info", "progress"),
  retry_wait: style("Waiting to retry", "unknown", "clock"),
  needs_check: style("Checking result", "info", "question"),
  paused: style("Paused", "unknown", "pause"),
  done: style("Changed, not yet checked", "info", "check"),
  failed: style("Not completed", "open", "cross"),
};
export const caseStatusHelp: Record<CaseStatus, string> = {
  draft: "Start by reading what this person can reach. Reading changes nothing.",
  discovering: "Reading accounts, access and open work. Nothing is changing.",
  awaiting_approval: "Check what was found, choose the keys, then approve. Nothing changes until you do.",
  running: "Approved changes are being made. None counts as closed until it is read again.",
  paused: "The work has stopped and needs you.",
  verifying: "Changes have ended. Each service is being read again.",
  complete: "Every item was read again and is closed.",
  complete_with_gaps: "Some things could not be proven closed. Deal with those first.",
};
export const stepStateHelp: Record<StepState, string> = {
  pending: "Starts when the steps before it have ended.",
  running: "The change is being made.",
  retry_wait: "The service asked us to wait, or could not be read.",
  needs_check: "The result is unclear, so ExitProof reads before trying again.",
  paused: "Stopped until you continue or skip it.",
  done: "The change went through. The final check still has to prove it.",
  failed: "ExitProof stopped trying. The item is still checked at the end.",
};
export const verdictStyles: Record<Verdict, StatusStyle> = {
  still_open: style("Still open", "open", "cross"),
  unknown: style("Unknown", "unknown", "question"),
  closed: style("Closed", "closed", "check"),
};
export const actionLabels: Record<ActionId, string> = {
  GH1: "Remove organization membership",
  GH3: "Delete deploy key",
  GH4: "Reassign issue or pull request",
  CL1: "Ban user and end sessions",
  AS1: "Remove workspace membership",
  AS2: "Reassign task",
};
export const providerNames: Record<Provider, string> = { github: "GitHub", clerk: "Clerk", asana: "Asana" };
/** What to do next with a case, shown in the list. */
export const nextStepLabels: Record<CaseStatus, string> = {
  draft: "Read access",
  discovering: "Watch progress",
  awaiting_approval: "Review and approve",
  running: "Watch progress",
  paused: "Fix paused step",
  verifying: "Watch progress",
  complete: "See the proof",
  complete_with_gaps: "See what is not closed",
};
