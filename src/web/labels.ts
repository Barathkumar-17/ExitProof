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
