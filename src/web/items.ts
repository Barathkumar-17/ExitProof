// Plain words for one item, shared by every screen so it reads the same from review to proof.
import type { CaseView } from "../core/api";
import { actions, providers, type ActionId, type Provider } from "../core/contracts";
import type { LineState } from "./ui/access-line";

export type Item = CaseView["items"][number];
export type Step = CaseView["steps"][number];

/** What having this means, for someone who does not use the service. */
export const meaning: Record<ActionId, string> = {
  GH1: "Lets them into the organization’s code on GitHub.",
  GH3: "Lets a computer copy your code without anyone signing in.",
  GH4: "Open work assigned to them on GitHub.",
  CL1: "Lets them sign in to your app.",
  AS1: "Lets them into one Asana project. The rest of the workspace is not checked.",
  AS2: "An open task assigned to them in Asana.",
};
export const isWork = (item: { actionId: ActionId }) => actions[item.actionId].phase === "handover";
/** Services in a fixed order, leaving out those with nothing in them. */
export const byService = <T extends { provider: Provider }>(list: T[]): { provider: Provider; items: T[] }[] =>
  providers.map((provider) => ({ provider, items: list.filter((i) => i.provider === provider) })).filter((g) => g.items.length > 0);

/** A failed change proves nothing either way, so it is "unknown". A finished change is only "cut". Only the verifier's own result can make the line "closed". */
export function stepLine(state: Step["state"]): LineState {
  if (state === "done") return "cut";
  if (state === "running" || state === "needs_check") return "cutting";
  if (state === "failed") return "unknown";
  return state === "pending" ? "connected" : "waiting";
}
export const resultLine = (item: Item): LineState => item.result?.verdict ?? "unknown";
