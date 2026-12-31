import type {
  AccessWriter, ClaimedStep, Observation, RetryPolicy,
  StateReader, StepState, StepStore, WriteOutcome,
} from "../core/contracts";

export class StepExecutor {
  constructor(
    private readonly reader: StateReader,
    private readonly writer: AccessWriter,
    private readonly store: StepStore,
    private readonly retry: RetryPolicy,
    private readonly limit = 5,
  ) {}

  async handle(step: ClaimedStep): Promise<StepState> {
    if (step.checkFailures >= this.limit) {
      return this.store.move(step, "paused", { reason: "cannot_verify" });
    }
    const current = await this.read(step);
    switch (current.kind) {
      case "at_target": return this.store.move(step, "done");
      case "needs_person":
        return this.store.move(step, "paused", { reason: current.reason });
      case "inconclusive": {
        const next = step.state === "needs_check" ? "needs_check" : "retry_wait";
        return this.store.move(step, next, {
          reason: step.reason,
          checkFailed: true,
          delayMs: this.retry.delayMs(step.checkFailures + 1, current.afterMs),
        });
      }
      case "not_at_target":
        return step.state === "needs_check" ? this.afterCheck(step) : this.write(step);
    }
  }

  private afterCheck(step: ClaimedStep): Promise<StepState> {
    if (step.reason === "conflict") {
      return this.store.move(step, "paused", { reason: "conflict" });
    }
    return this.store.move(step, "retry_wait", {
      delayMs: this.retry.delayMs(step.attempts),
    });
  }

  private async write(step: ClaimedStep): Promise<StepState> {
    if (step.attempts >= this.limit) {
      return this.store.move(step, "failed", { reason: "retry_limit" });
    }
    await this.store.beginAttempt(step);
    const result = await this.send(step);
    switch (result.kind) {
      case "accepted": return this.store.move(step, "done");
      case "uncertain": return this.store.move(step, "needs_check");
      case "conflict":
        return this.store.move(step, "needs_check", { reason: "conflict" });
      case "rejected":
        return this.store.move(step, "failed", { reason: "rejected" });
      case "needs_person":
        return this.store.move(step, "paused", { reason: result.reason });
      case "retry_later":
        return this.store.move(step, "retry_wait", {
          delayMs: this.retry.delayMs(step.attempts + 1, result.afterMs),
        });
    }
  }

  private async read(step: ClaimedStep): Promise<Observation> {
    try { return await this.reader.observe(step.target); }
    catch { return { kind: "inconclusive", reason: "read_error" }; }
  }

  private async send(step: ClaimedStep): Promise<WriteOutcome> {
    try { return await this.writer.apply(step.target); }
    catch { return { kind: "uncertain" }; }
  }
}
