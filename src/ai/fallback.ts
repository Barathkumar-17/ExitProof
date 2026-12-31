// The explanation used when there is no AI, or its reply cannot be trusted.
import type { Facts, pauseReasons } from "./facts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const help: Record<(typeof pauseReasons)[number], string> = {
  reconnect: "Reconnect the service, then continue.",
  permission: "Give the connected account the missing permission, then continue.",
  conflict: "Check the item, because the service reported a conflict, then continue.",
  cannot_verify: "The service could not be read. Continue to try again.",
  other: "Read the reason on the step, then continue or skip it.",
};

export function fixedText(facts: Facts): string {
  if (facts.kind === "plan") {
    const changes = facts.steps.reduce((sum, s) => sum + s.count, 0);
    const kept = facts.keysKept ? ` ${plural(facts.keysKept, "deploy key")} will not be deleted, but will still be checked.` : "";
    const warnings = facts.warningCount ? ` Read the ${plural(facts.warningCount, "warning")} before approving.` : "";
    return `This plan makes ${plural(changes, "change")}. Within each service, access is removed before work is handed over.${kept}${warnings}`;
  }
  if (facts.kind === "pause") {
    const reasons = [...new Set(facts.steps.map((s) => help[s.reason]))].join(" ");
    return `${plural(facts.steps.length, "step")} stopped and ${facts.steps.length === 1 ? "needs" : "need"} a person. ${reasons}`;
  }
  const be = (n: number) => (n === 1 ? "is" : "are");
  const parts = [`${plural(facts.closed, "item")} ${be(facts.closed)} closed.`];
  if (facts.stillOpen) parts.push(`${plural(facts.stillOpen, "item")} ${be(facts.stillOpen)} still open.`);
  if (facts.unknown) parts.push(`${plural(facts.unknown, "item")} ${be(facts.unknown)} unknown, which is not the same as closed.`);
  if (facts.keysKept) parts.push(`${plural(facts.keysKept, "deploy key")} ${be(facts.keysKept)} kept by choice, not deleted.`);
  return parts.join(" ");
}
