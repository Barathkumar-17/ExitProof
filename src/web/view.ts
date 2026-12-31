// Pure rules the screens follow.
import type { CaseStatus, CaseView, Verdict } from "../core/api";
import type { Provider } from "../core/contracts";
import { providerNames } from "./labels";

/** Contract: AS1 can be closed only while the project is private. Shown wherever that is in doubt. */
export const privateProjectRule = "Only a private project limits who can open it to its members. If it is not private, other people in the workspace may still open it, so taking someone off the member list proves nothing.";

export const POLL_MS = 2000;

export function screenFor(status: CaseStatus): "review" | "run" | "report" {
  if (status === "draft" || status === "discovering" || status === "awaiting_approval") return "review";
  return status === "complete" || status === "complete_with_gaps" ? "report" : "run";
}
/** followUp: an account was just confirmed or access re-read, so discovery may still start. */
export function shouldPoll(status: CaseStatus, followUp: boolean): boolean {
  return followUp || status === "discovering" || status === "running" || status === "paused" || status === "verifying";
}
export const canReplan = (status: CaseStatus) => status === "draft" || status === "awaiting_approval";
export const keyItems = (view: CaseView) => view.items.filter((i) => i.kind === "deploy_key");
export const unconfirmed = (view: CaseView) => view.identities.filter((i) => i.confidence === "uncertain" && !i.confirmed);

const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
export const formatTime = (iso: string | null) => (iso ? `${clock.format(new Date(iso))} UTC` : "Not yet");

const verdictOrder: Record<Verdict, number> = { still_open: 0, unknown: 1, closed: 2 };
/** An unchecked item counts as unknown: missing evidence is never closed. */
export const sortByVerdict = <T extends CaseView["items"][number]>(items: T[]): T[] =>
  [...items].sort((a, b) => verdictOrder[a.result?.verdict ?? "unknown"] - verdictOrder[b.result?.verdict ?? "unknown"]);

export const pausedProviders = (view: CaseView): Provider[] => [...new Set(view.steps.filter((s) => s.state === "paused").map((s) => s.provider))];

export function reasonText(reason: string | null, provider: Provider): string | null {
  if (reason === null) return null;
  const service = providerNames[provider];
  const texts: Record<string, string> = {
    reconnect: `The ${service} connection needs to be reconnected. Reconnect ${service} in Produck, the service that links ExitProof to it, then continue.`,
    permission: provider === "asana"
      ? "The connected account lacks permission in Asana. If the stuck item is the project, check that it is private and that the connected account owns it, then continue."
      : `The connected account lacks permission in ${service}. Grant it, then continue.`,
    conflict: `${service} reported a conflict and the change is not in place. Check the item, then continue.`,
    cannot_verify: `${service} could not be read several times. Continue to try again.`,
    retry_limit: "Stopped after reaching the retry limit.",
    rejected: `${service} rejected the change.`,
    read_error: `${service} could not be read.`,
    skipped: "Skipped by an admin.",
  };
  return texts[reason] ?? `Reason: ${reason.replaceAll("_", " ")}.`;
}

const lookUpFailures: Record<string, (service: string) => string> = {
  reconnect: (service) => `The ${service} connection needs to be reconnected in Produck.`,
  permission: (service) => `The connected account lacks permission to read ${service}.`,
  unavailable: (service) => `ExitProof could not get a usable answer from ${service}.`,
};
/** The case service names services by code and gives a failed look-up as "github (unavailable)". */
export function blockerText(blocker: string): string {
  const failed = /^Discovery failed\. Check (?:(github|clerk|asana) \((\w+)\)|.+) and try discovery again\.$/.exec(blocker);
  if (failed?.[1] === "asana" && failed[2] === "permission") {
    return `Discovery failed. ExitProof could not confirm the Asana project. It must be private, and the connected account must own it. ${privateProjectRule} When that is fixed, look up access again.`;
  }
  if (failed) {
    const why = failed[1] ? lookUpFailures[failed[2]!]?.(providerNames[failed[1] as Provider]) : undefined;
    return `Discovery failed. ${why ?? "A service could not be read."} When that is fixed, look up access again.`;
  }
  return blocker.replace(/^(github|clerk|asana): (.)/, (_, provider: Provider, first: string) => `${providerNames[provider]}: ${first}`);
}

export function waitText(nextRunAt: string, now: number | null): string {
  const at = `${new Date(nextRunAt).toISOString().slice(11, 19)} UTC`;
  if (now === null) return `Tries again at ${at}.`;
  const seconds = Math.ceil((Date.parse(nextRunAt) - now) / 1000);
  return seconds > 0 ? `Tries again in ${seconds} ${seconds === 1 ? "second" : "seconds"}, at ${at}.` : "Next try is due now.";
}

const checkReasons: Record<string, string> = {
  at_target: "A fresh read shows the access is gone or the work has moved.",
  not_at_target: "A fresh read shows it is unchanged.",
  unknown_owner: "The service does not say who added this, so it cannot be called closed.",
  reconnect: "The service connection needs to be reconnected before this can be read.",
  permission: "The connected account lacks permission to read this.",
  read_error: "The service could not be read.",
  unavailable: "The service was not available to read.",
  missing_evidence: "The read returned no evidence.",
  timeout: "The service did not answer in time.",
  rate_limited: "The service asked ExitProof to slow down, so it could not be read.",
  incomplete_github_list: "GitHub did not return a complete, valid list. Check read permissions and verify again.",
  unidentified_invitation: "A pending invitation has no username. Check the invitation before ruling out access.",
  router_error: "The read through Produck failed, so it proves nothing.",
  not_found_parent_unverified: "The service said “not found”, but ExitProof could not confirm it was allowed to look. That proves nothing.",
  project_not_private: "This Asana project is not private, so ExitProof cannot call their access closed.",
  invalid_target: "The saved record does not match what was approved.",
};
const incomplete = /^(response_truncated|pagination_limit_reached|invalid_\w+_response)$/;
/** The database service saves reason codes. The sample service writes sentences, which pass through. */
export const checkReasonText = (reason: string) =>
  checkReasons[reason] ?? (incomplete.test(reason) ? "The service’s answer was incomplete, so it proves nothing." : null) ?? (reason.includes("_") ? `Reason: ${reason.replaceAll("_", " ")}.` : reason);
