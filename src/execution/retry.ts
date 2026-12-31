import type { RetryPolicy } from "../core/contracts";
export class Backoff implements RetryPolicy {
  constructor(private readonly random: () => number = Math.random) {}
  delayMs(attempt: number, providerDelayMs?: number): number {
    if (providerDelayMs !== undefined) return Math.max(0, providerDelayMs);
    const base = Math.min(16_000, 2_000 * 2 ** Math.max(0, attempt - 1));
    return Math.round(base * (1 + this.random() * 0.25));
  }
}
