import { enroll } from "./monitoring";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Verdict } from "../core/api";
import { targetSchema, type StateReader } from "../core/contracts";
import { transaction, type Database } from "../db/pool";
import { StaleLease, type Job, type PostgresStore } from "../db/store";

const delays = [5, 15, 60];
const resource = z.object({
  id: z.uuid(), target: z.unknown(), mismatch: z.boolean(),
  unowned: z.boolean(), completed: z.boolean(),
});
const observation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("at_target"), evidence: z.string().trim().min(1) }),
  z.object({ kind: z.literal("not_at_target"), evidence: z.string().trim().min(1) }),
  z.object({ kind: z.literal("needs_person"), reason: z.enum(["reconnect", "permission"]) }),
  z.object({ kind: z.literal("inconclusive"), reason: z.string().min(1) }),
]);
type Result = { verdict: Verdict; reason: string; evidence: string };

export async function checkObservation(item: z.infer<typeof resource>, reader: StateReader): Promise<Result> {
  const target = targetSchema.safeParse(item.target);
  if (!target.success || item.mismatch) {
    return { verdict: "unknown", reason: "invalid_target", evidence: "" };
  }
  try {
    const result = observation.safeParse(await reader.observe(target.data));
    if (!result.success) return { verdict: "unknown", reason: "missing_evidence", evidence: "" };
    const read = result.data;
    if ("reason" in read) return { verdict: "unknown", reason: read.reason, evidence: "" };
    if (item.unowned) return { verdict: "unknown", reason: "unknown_owner", evidence: read.evidence };
    return {
      verdict: read.kind === "at_target" ? "closed" : "still_open",
      reason: read.kind, evidence: read.evidence,
    };
  } catch {
    return { verdict: "unknown", reason: "read_error", evidence: "" };
  }
}

export async function runVerification(
  db: Database, store: PostgresStore, job: Job, reader: StateReader,
): Promise<void> {
  if (job.kind !== "verify") throw new Error("Expected a verification job");
  const { items, round } = await transaction(db, async tx => {
    // A reclaimed job increments failures without making a read. Its scheduled round stays fixed.
    const schedule = await tx.query(`SELECT details FROM events WHERE case_id = $1
      AND type = 'verification.scheduled' AND details->>'jobId' = $2`, [job.caseId, job.id]);
    const round = z.object({ round: z.int().min(1).max(delays.length) })
      .optional().parse(schedule.rows[0]?.details)?.round ?? 0;
    const result = await tx.query(`
      SELECT r.id, r.metadata->'target' AS target,
        (s.id IS NOT NULL AND s.target_state IS DISTINCT FROM r.metadata->'target') AS mismatch,
        (r.kind = 'deploy_key' AND r.metadata->>'ownership' IS DISTINCT FROM 'leaver'
          AND NOT COALESCE(p.key_choices ? r.id::text, false)) AS unowned,
        (s.state IS NOT DISTINCT FROM 'done') AS completed
      FROM resources r
      LEFT JOIN plans p ON p.case_id = r.case_id AND p.superseded_at IS NULL AND p.approved_at IS NOT NULL
      LEFT JOIN steps s ON s.plan_id = p.id AND s.resource_id = r.id
      WHERE r.case_id = $1 AND r.metadata->>'archived' IS DISTINCT FROM 'true'
      ORDER BY r.id`, [job.caseId]);
    return { items: z.array(resource).parse(result.rows), round };
  });

  const results: (Result & { id: string; completed: boolean })[] = [];
  for (const item of items) results.push({ ...item, ...await checkObservation(item, reader) });
  const delay = delays[round];
  const retry = results.some(result => result.completed && result.verdict === "still_open");
  await store.saveJob(job, "done", {
    async persist(tx) {
      const current = await tx.query("SELECT id FROM cases WHERE id = $1 AND status = 'verifying' FOR UPDATE",
        [job.caseId]);
      if (!current.rows.length) throw new StaleLease();
      if (retry && delay !== undefined) {
        const jobId = randomUUID();
        await tx.query(`INSERT INTO jobs(id, case_id, kind, next_run_at)
          VALUES ($1, $2, 'verify', clock_timestamp() + $3::int * interval '1 second')`,
        [jobId, job.caseId, delay]);
        await tx.query(`INSERT INTO events(id, case_id, type, actor, details)
          VALUES ($1, $2, 'verification.scheduled', 'worker', $3)`,
        [randomUUID(), job.caseId, JSON.stringify({ jobId, round: round + 1, delay })]);
        return;
      }
      for (const result of results) {
        await enroll(tx, job.caseId, result.id, result.verdict);
        await tx.query(`INSERT INTO verifications(id, resource_id, verdict, reason, evidence)
          VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), result.id, result.verdict, result.reason, result.evidence]);
      }
      const status = results.every(r => r.verdict === "closed") ? "complete" : "complete_with_gaps";
      await tx.query("UPDATE cases SET status = $1, updated_at = clock_timestamp() WHERE id = $2",
        [status, job.caseId]);
      await tx.query(`INSERT INTO events(id, case_id, type, actor, details)
        VALUES ($1, $2, 'case.moved', 'worker', $3)`,
      [randomUUID(), job.caseId, JSON.stringify({ status })]);
    },
  });
}
