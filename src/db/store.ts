import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  targetSchema, type ClaimedStep, type StepDetail, type StepState, type StepStore,
  type WriteOutcome,
} from "../core/contracts";
import { transaction, type Database, type SqlClient } from "./pool";

const claimStepSql = readFileSync(new URL("./claim.sql", import.meta.url), "utf8");
const claimJobSql = readFileSync(new URL("./claim-job.sql", import.meta.url), "utf8");

const lease = z.object({
  id: z.uuid(), case_id: z.uuid(), lease_version: z.int().positive(),
});
const stepRow = lease.omit({ case_id: true }).extend({
  plan_id: z.uuid(),
  action_id: z.string(), target_state: targetSchema,
  state: z.enum(["running", "needs_check"]), reason: z.string().nullable(),
  attempts: z.int().nonnegative(), check_failures: z.int().nonnegative(),
}).refine(row => row.action_id === row.target_state.actionId, "Step action mismatch");
const jobRow = lease.extend({
  kind: z.enum(["discover", "verify"]), failures: z.int().nonnegative(),
});

export type Job = Readonly<{
  id: string;
  caseId: string;
  kind: "discover" | "verify";
  failures: number;
  leaseVersion: number;
}>;

export class StaleLease extends Error {
  constructor() { super("Lease expired, replaced or no longer eligible"); }
}

async function event(tx: SqlClient, caseId: string, type: string, details: object) {
  await tx.query(`INSERT INTO events(id, case_id, type, actor, details)
    VALUES ($1, $2, $3, 'worker', $4)`, [randomUUID(), caseId, type, JSON.stringify(details)]);
}

// Event insertion can block long enough for the new lease to expire.
async function checkClaim(tx: SqlClient, table: "steps" | "jobs", id: string, version: number) {
  const current = await tx.query(`SELECT id FROM ${table}
    WHERE id = $1 AND lease_version = $2 AND lease_until > clock_timestamp()`, [id, version]);
  if (!current.rows.length) throw new StaleLease();
}

// StepExecutor communicates the write result through its transition after beginAttempt.
function outcome(to: StepState, reason?: string): WriteOutcome["kind"] {
  switch (to) {
    case "done": return "accepted";
    case "needs_check": return reason === "conflict" ? "conflict" : "uncertain";
    case "retry_wait": return "retry_later";
    case "paused": return "needs_person";
    case "failed": return "rejected";
    default: throw new Error("Invalid transition after a write");
  }
}

export class PostgresStore implements StepStore {
  constructor(private readonly db: Database, private readonly leaseSeconds = 60) {
    z.int32().positive().parse(leaseSeconds);
  }

  claimStep() {
    return transaction(this.db, async tx => {
      const { rows } = await tx.query(claimStepSql, [this.leaseSeconds]);
      if (!rows.length) return null;
      const row = stepRow.parse(rows[0]);
      // claim.sql returns only step columns. Keep the plan current through the claim event.
      const plan = await tx.query(`
        SELECT case_id FROM plans WHERE id = $1
          AND approved_at IS NOT NULL AND superseded_at IS NULL FOR SHARE`, [row.plan_id]);
      if (!plan.rows[0]) throw new StaleLease();
      const step = {
        id: row.id, caseId: z.uuid().parse(plan.rows[0].case_id), target: row.target_state, state: row.state,
        attempts: row.attempts, checkFailures: row.check_failures,
        leaseVersion: row.lease_version, reason: row.reason ?? undefined,
      };
      await event(tx, step.caseId, "step.claimed", {
        stepId: step.id, state: step.state, leaseVersion: step.leaseVersion,
      });
      await checkClaim(tx, "steps", step.id, step.leaseVersion);
      return step;
    });
  }

  async beginAttempt(step: ClaimedStep): Promise<void> {
    if (step.state !== "running") throw new StaleLease();
    const target = JSON.stringify(targetSchema.parse(step.target));
    await transaction(this.db, async tx => {
      const { rows } = await tx.query(`
        WITH approved AS (
          SELECT p.id, p.case_id FROM plans p JOIN steps s ON s.plan_id = p.id
          WHERE s.id = $2 AND p.approved_at IS NOT NULL AND p.superseded_at IS NULL
          FOR SHARE OF p
        )
        UPDATE steps s SET attempts = attempts + 1, check_failures = 0,
          updated_at = clock_timestamp()
        FROM approved p WHERE s.plan_id = p.id AND s.id = $2 AND s.lease_version = $3
          AND s.lease_until > clock_timestamp() AND s.state = 'running'
          AND s.attempts = $4 AND s.target_state = $5::jsonb AND s.action_id = $1
        RETURNING p.case_id`,
      [step.target.actionId, step.id, step.leaseVersion, step.attempts, target]);
      const row = rows[0];
      if (!row || ("caseId" in step && step.caseId !== row.case_id)) throw new StaleLease();
      const attemptId = randomUUID();
      const hash = createHash("sha256").update(target).digest("hex");
      // The step row is locked. Resume resets its retry budget, never the audit sequence.
      const inserted = await tx.query(`INSERT INTO attempts(id, step_id, number, request_hash)
        SELECT $1, $2, COALESCE(MAX(number), 0) + 1, $3 FROM attempts WHERE step_id = $2
        RETURNING number`, [attemptId, step.id, hash]);
      await event(tx, z.uuid().parse(row.case_id), "attempt.started", {
        stepId: step.id, attemptId, number: z.int().positive().parse(inserted.rows[0]?.number),
        leaseVersion: step.leaseVersion,
      });
      const renewed = await tx.query(`
        UPDATE steps SET lease_until = clock_timestamp() + $1::int * interval '1 second'
        WHERE id = $2 AND lease_version = $3 AND lease_until > clock_timestamp() RETURNING id`,
      [this.leaseSeconds, step.id, step.leaseVersion]);
      if (!renewed.rows.length) throw new StaleLease();
    });
  }

  move(step: ClaimedStep, to: StepState, detail: StepDetail = {}): Promise<StepState> {
    return transaction(this.db, async tx => {
      // Serialize completions so two workers cannot both miss the last step.
      const { rows } = await tx.query(`
        SELECT c.id, p.id AS plan_id FROM cases c JOIN plans p ON p.case_id = c.id
        JOIN steps s ON s.plan_id = p.id WHERE s.id = $1
          AND p.approved_at IS NOT NULL AND p.superseded_at IS NULL
        FOR UPDATE OF c FOR SHARE OF p`, [step.id]);
      if (!rows[0]) throw new StaleLease();
      const caseId = z.uuid().parse(rows[0].id);
      if ("caseId" in step && step.caseId !== caseId) throw new StaleLease();
      const saved = await tx.query(`
        UPDATE steps SET state = $1, reason = $2, check_failures = check_failures + $3,
          next_run_at = clock_timestamp() + $4::bigint * interval '1 millisecond',
          updated_at = clock_timestamp()
        WHERE id = $5 AND lease_version = $6 AND lease_until > clock_timestamp()
          AND state = $7 AND attempts IN ($8::int, $8::int + 1)
          AND target_state = $9::jsonb AND action_id = $10 RETURNING attempts`,
      [to, detail.reason ?? null, detail.checkFailed ? 1 : 0, detail.delayMs ?? 0,
        step.id, step.leaseVersion, step.state, step.attempts,
        JSON.stringify(targetSchema.parse(step.target)), step.target.actionId]);
      if (!saved.rows[0]) throw new StaleLease();

      // A reclaimed step can have an unfinished attempt from an earlier lease.
      // Only finish a write begun on this claim, never infer its result from a later read.
      let result;
      if (saved.rows[0].attempts === step.attempts + 1) {
        result = outcome(to, detail.reason);
        const finished = await tx.query(`
          UPDATE attempts SET outcome = $1, finished_at = clock_timestamp()
          WHERE id = (SELECT id FROM attempts WHERE step_id = $2
            ORDER BY number DESC LIMIT 1) AND finished_at IS NULL RETURNING id`,
        [result, step.id]);
        if (!finished.rows.length) throw new Error("Missing active attempt");
      }
      await event(tx, caseId, "step.moved", {
        stepId: step.id, leaseVersion: step.leaseVersion, to, ...detail, outcome: result,
      });
      if (to === "done" || to === "failed" || to === "paused") {
        await advanceCase(tx, caseId, z.uuid().parse(rows[0].plan_id));
      }
      const released = await tx.query(`
        UPDATE steps SET lease_until = NULL
        WHERE id = $1 AND lease_version = $2 AND lease_until > clock_timestamp() RETURNING id`,
      [step.id, step.leaseVersion]);
      if (!released.rows.length) throw new StaleLease();
      return to;
    });
  }

  claimJob(): Promise<Job | null> {
    return transaction(this.db, async tx => {
      const { rows } = await tx.query(claimJobSql, [this.leaseSeconds]);
      if (!rows.length) return null;
      const row = jobRow.parse(rows[0]);
      const job = {
        id: row.id, caseId: row.case_id, kind: row.kind,
        failures: row.failures, leaseVersion: row.lease_version,
      };
      await event(tx, job.caseId, "job.claimed", job);
      await checkClaim(tx, "jobs", job.id, job.leaseVersion);
      return job;
    });
  }

  // Persist job results on the same connection. A stale save rolls them back too.
  saveJob(job: Job, state: "done" | "failed" | "pending", options: {
    delayMs?: number;
    persist?: (tx: SqlClient) => Promise<void>;
  } = {}) {
    return transaction(this.db, async tx => {
      const params = [job.id, job.leaseVersion, job.caseId, job.kind];
      const guard = `id = $1 AND lease_version = $2 AND case_id = $3 AND kind = $4
        AND state = 'running' AND lease_until > clock_timestamp()`;
      const locked = await tx.query(`SELECT id FROM jobs WHERE ${guard} FOR UPDATE`, params);
      if (!locked.rows.length) throw new StaleLease();
      await options.persist?.(tx);
      await event(tx, job.caseId, "job.moved", { jobId: job.id, leaseVersion: job.leaseVersion, state });
      const saved = await tx.query(`
        UPDATE jobs SET state = $5, lease_until = NULL,
          failures = failures + ($5 <> 'done')::int,
          next_run_at = clock_timestamp() + $6::bigint * interval '1 millisecond'
        WHERE ${guard} RETURNING id`, [...params, state, options.delayMs ?? 0]);
      if (!saved.rows.length) throw new StaleLease();
    });
  }
}

async function advanceCase(tx: SqlClient, caseId: string, planId: string) {
  const { rows } = await tx.query(`
    SELECT state, (state = 'pending' AND EXISTS (
        SELECT 1 FROM step_dependencies d JOIN steps prev ON prev.id = d.depends_on_step_id
        WHERE d.step_id = s.id AND prev.state NOT IN ('done','failed'))) AS blocked
    FROM steps s WHERE plan_id = $1 AND state NOT IN ('done','failed')`, [planId]);
  if (rows.some(row => row.state !== "paused" && !row.blocked)) return;
  if (rows.length && !rows.some(row => row.state === "paused")) return;
  const status = rows.length ? "paused" : "verifying";
  await tx.query("UPDATE cases SET status = $1, updated_at = clock_timestamp() WHERE id = $2",
    [status, caseId]);
  if (status === "verifying") {
    await tx.query("INSERT INTO jobs(id, case_id, kind) VALUES ($1, $2, 'verify')", [randomUUID(), caseId]);
  }
  await event(tx, caseId, "case.moved", { status });
}
