// Wraps any adapter, simulated or live. Each instance injects one fault once.
import type { ActionId, ProviderAdapter } from "../core/contracts";
export const faultNames = ["rate_limit", "timeout_before", "lost_response", "crash_after_write", "expired_login", "stale_read"] as const;
export type FaultName = (typeof faultNames)[number];
export type Fault = { name: FaultName; actionId: ActionId };

/** Reads FAULT, for example "crash_after_write:GH3". Empty means no fault. */
export function parseFault(value: string | undefined): Fault | null {
  if (!value) return null;
  const [name, actionId, extra] = value.split(":");
  if (extra !== undefined || !faultNames.includes(name as FaultName) || !["GH1", "GH3", "GH4", "CL1", "AS1", "AS2"].includes(actionId ?? ""))
    throw new Error(`Invalid FAULT: ${value}`);
  return { name: name as FaultName, actionId: actionId as ActionId };
}
export function withFault(adapter: ProviderAdapter, fault: Fault, crash: () => never): ProviderAdapter {
  let reads = 0, writes = 0, stale = false;
  return {
    provider: adapter.provider,
    checkConnection: () => adapter.checkConnection(),
    findPerson: (p) => adapter.findPerson(p),
    discover: (i) => adapter.discover(i),
    async observe(target) {
      if (target.actionId !== fault.actionId) return adapter.observe(target);
      reads++;
      if (fault.name === "rate_limit" && reads === 1) return { kind: "inconclusive", reason: "rate_limit", afterMs: 1000 };
      if (fault.name === "expired_login" && reads === 1) return { kind: "needs_person", reason: "reconnect" };
      if (stale) { stale = false; return { kind: "not_at_target", evidence: "Injected old state." }; }
      return adapter.observe(target);
    },
    async apply(target) {
      if (target.actionId !== fault.actionId) return adapter.apply(target);
      const first = ++writes === 1;
      if (first && fault.name === "rate_limit") return { kind: "retry_later", afterMs: 1000 };
      if (first && fault.name === "timeout_before") return { kind: "uncertain" };
      const result = await adapter.apply(target);
      if (first && fault.name === "lost_response") return { kind: "uncertain" };
      if (first && fault.name === "crash_after_write") crash();
      if (first && fault.name === "stale_read") stale = true;
      return result;
    },
  };
}
