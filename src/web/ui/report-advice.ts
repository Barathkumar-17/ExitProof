// What a person can do about an item that is not proven closed. Fixed words chosen by the action and reason code.
import type { ActionId } from "../../core/contracts";
import type { Item } from "../items";
import { providerNames } from "../labels";

const byHand: Record<ActionId, string> = {
  GH1: "Remove this person from the organization in GitHub",
  GH3: "Find out who uses this key. If nobody needs it, delete it in GitHub under the repository’s Settings, Deploy keys",
  GH4: "Give this work to someone else in GitHub",
  CL1: "Ban this person in Clerk and end their sessions",
  AS1: "Remove this person from the workspace in Asana",
  AS2: "Give this task to someone else in Asana",
};

export function advice(item: Item): string {
  const service = providerNames[item.provider];
  if (item.result?.reason === "reconnect") return `Reconnect ${service} in Produck, the service that links ExitProof to it, then check again.`;
  if (item.result?.reason === "permission") return `Give the connected account permission to read this in ${service}, then check again.`;
  if (item.actionId === "GH3" || item.result?.verdict === "still_open") return `${byHand[item.actionId]}, then check again.`;
  return `Check again. If it is still unknown, look at it yourself in ${service}.`;
}
