// The words, colours and icons for every status. Colour never carries meaning alone.
import type { CaseStatus, Verdict } from "../core/api";
import type { ActionId, Provider, StepState } from "../core/contracts";

export type Tone = "neutral" | "info" | "closed" | "open" | "unknown";
export type Icon = "dot" | "progress" | "check" | "cross" | "question" | "pause" | "clock";
export type StatusStyle = { label: string; tone: Tone; icon: Icon };
const style = (label: string, tone: Tone, icon: Icon): StatusStyle => ({ label, tone, icon });

export const caseStatusStyles: Record<CaseStatus, StatusStyle> = {
  draft: style("Draft", "neutral", "dot"),
  discovering: style("Reading access", "info", "progress"),
  awaiting_approval: style("Needs approval", "info", "clock"),
  running: style("Removing access", "info", "progress"),
  paused: style("Paused", "unknown", "pause"),
  verifying: style("Checking results", "info", "progress"),
  complete: style("Complete", "closed", "check"),
  complete_with_gaps: style("Complete with gaps", "open", "cross"),
};
export const stepStateStyles: Record<StepState, StatusStyle> = {
  pending: style("Waiting", "neutral", "dot"),
  running: style("Running", "info", "progress"),
  retry_wait: style("Waiting to retry", "unknown", "clock"),
  needs_check: style("Checking result", "info", "question"),
  paused: style("Paused", "unknown", "pause"),
  done: style("Done, check pending", "info", "check"),
  failed: style("Not completed", "open", "cross"),
};
export const caseStatusHelp: Record<CaseStatus, string> = {
  draft: "Nothing has been read yet.",
  discovering: "Reading accounts, access and open work. Nothing is changing.",
  awaiting_approval: "Nothing changes until you approve a plan.",
  running: "Approved changes are being made. None counts as closed until it is read again.",
  paused: "A step needs your help before anything else can continue.",
  verifying: "Changes have ended. Each service is being read again.",
  complete: "Every item was read again and is closed.",
  complete_with_gaps: "At least one item is not proven closed. Those rows come first.",
};
export const stepStateHelp: Record<StepState, string> = {
  pending: "Starts when the steps before it have ended.",
  running: "The change is being made.",
  retry_wait: "The service asked us to wait, or could not be read.",
  needs_check: "The result is unclear, so ExitProof reads before trying again.",
  paused: "Stopped until you resume or skip it.",
  done: "The change went through. The final check still has to prove it.",
  failed: "This change was not made. The item is still checked at the end.",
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
