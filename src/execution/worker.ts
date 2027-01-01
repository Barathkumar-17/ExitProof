import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { actions, type AdapterRegistry, type ClaimedStep, type ProviderAdapter,
  type RetryPolicy, type StateReader } from "../core/contracts";
import type { Database } from "../db/pool";
import { PostgresStore, StaleLease } from "../db/store";
import { failDiscovery, runDiscovery } from "../services/discovery";
import { runVerification } from "../services/verifier";
import { withFault, type Fault } from "../simulator/faults";
import { StepExecutor } from "./executor";
import { Backoff } from "./retry";
import { checkDue } from "./monitor";
import { simulatedCase } from "./world";

type Options = {
  mode: "simulated" | "live";
  leaseSeconds?: number;
  live?: () => AdapterRegistry;
  fault?: Fault | null;
  crash?: () => never;
  retry?: RetryPolicy;
};

export function parseLeaseSeconds(value: string | undefined) {
  return z.string().trim().regex(/^[0-9]+$/).transform(Number)
    .pipe(z.int32().positive()).optional().parse(value);
}

const unavailable: StateReader = {
  async observe() { return { kind: "inconclusive", reason: "unavailable" }; },
};

/** The kind of failure and its code only. Messages can carry data, so they are never logged. */
function cause(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `${error.name} ${code}` : error.name;
}

export class Worker {
  private readonly store: PostgresStore;
  private readonly retry: RetryPolicy;
  private injected?: { caseId: string; wrapped: ProviderAdapter; current: ProviderAdapter };

  constructor(
    private readonly db: Database,
    private readonly options: Options,
    private readonly simulate: typeof simulatedCase = simulatedCase,
  ) {
    this.store = new PostgresStore(db, options.leaseSeconds);
    this.retry = options.retry ?? new Backoff();
  }

  private async adapters(caseId: string, initialize: boolean, step?: ClaimedStep) {
    const registry = this.options.mode === "simulated"
      ? await this.simulate(this.db, caseId, initialize, step)
      : this.options.live?.();
    if (!registry) throw new Error("No adapter registry");
    const fault = this.options.fault;
    if (!fault || initialize) return registry;
    const provider = actions[fault.actionId].provider;
    const current = registry[provider];
    // Keep the fault counters across ticks, but always use the latest durable world.
    if (!this.injected && step?.target.actionId === fault.actionId) {
      const injected = withFault({
        provider,
        observe: target => this.injected!.current.observe(target),
        apply: target => this.injected!.current.apply(target),
        discover: input => current.discover(input),
        findPerson: person => current.findPerson(person),
        checkConnection: () => current.checkConnection(),
      }, fault, this.options.crash ?? (() => process.exit(86)));
      // Other items can share the action ID. Verification may read those first.
      const wrapped: ProviderAdapter = {
        ...injected,
        observe: target => isDeepStrictEqual(target, step.target)
          ? injected.observe(target) : this.injected!.current.observe(target),
        apply: target => isDeepStrictEqual(target, step.target)
          ? injected.apply(target) : this.injected!.current.apply(target),
      };
      this.injected = { caseId, current, wrapped };
    }
    if (this.injected?.caseId !== caseId) return registry;
    this.injected.current = current;
    return { ...registry, [provider]: this.injected.wrapped };
  }

  async tick(): Promise<boolean> {
    const job = await this.store.claimJob();
    if (job) {
      const adapters = await this.adapters(job.caseId, job.kind === "discover").catch(() => null);
      if (job.kind === "discover") {
        if (adapters) await runDiscovery(this.db, this.store, job, adapters);
        else await failDiscovery(this.store, job);
      } else {
        const reader: StateReader = adapters ? {
          observe: target => adapters[actions[target.actionId].provider].observe(target),
        } : unavailable;
        await runVerification(this.db, this.store, job, reader);
      }
      return true;
    }
    const step = await this.store.claimStep();
    if (!step) return checkDue(this.db, this.options.mode);
    const adapters = await this.adapters(step.caseId, false, step).catch(() => null);
    if (!adapters) {
      await this.store.move(step, "paused", { reason: "cannot_verify" });
      return true;
    }
    const adapter = adapters[actions[step.target.actionId].provider];
    await new StepExecutor(adapter, adapter, this.store, this.retry).handle(step);
    return true;
  }

  async run(signal: AbortSignal) {
    while (!signal.aborted) {
      try {
        if (await this.tick()) continue;
      } catch (error) {
        if (!(error instanceof StaleLease)) console.error(`Worker tick failed (${cause(error)}). Retrying after a delay.`);
      }
      if (!signal.aborted) await sleep(500);
    }
  }
}
