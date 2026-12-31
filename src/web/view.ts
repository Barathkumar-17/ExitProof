// Pure rules the screens follow.
import type { CaseStatus, CaseView } from "../core/api";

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
