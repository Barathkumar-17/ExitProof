import { z } from "zod";
import { AppError } from "../core/api";
import { timelineSchema, type Moment } from "../core/timeline";
import type { SqlClient } from "../db/pool";

const row = z.object({ type: z.string(), at: z.string(), details: z.record(z.string(), z.unknown()) });
const utc = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const text = (value: unknown) => (typeof value === "string" ? value : null);

/** Turns the event log into moments, oldest first. Only the current approved plan counts. */
export function momentsFrom(rows: z.infer<typeof row>[], stepIds: Set<string>): Moment[] {
  const moments: Moment[] = [];
  /** Steps with a write sent and no saved answer. */
  const open = new Set<string>();
  for (const { type, at, details } of rows) {
    const stepId = text(details.stepId);
    if (stepId && !stepIds.has(stepId)) continue;
    if (type === "found") moments.push({ kind: "found", at });
    else if (type === "plan.approved") moments.push({ kind: "approved", at });
    else if (type === "attempt.started" && stepId) { open.add(stepId); moments.push({ kind: "started", at, stepId }); }
    else if (type === "step.claimed" && stepId && open.has(stepId)) moments.push({ kind: "recovering", at, stepId });
    else if (type === "step.moved" && stepId) {
      const moved = timelineSchema.safeParse([{ kind: "moved", at, stepId, to: details.to, reason: text(details.reason), wrote: typeof details.outcome === "string" }]);
      if (moved.success) moments.push(...moved.data);
      open.delete(stepId);
    } else if (type === "step.skipped" && stepId) moments.push({ kind: "moved", at, stepId, to: "failed", reason: "skipped", wrote: false });
    else if (type === "job.claimed" && details.kind === "verify") moments.push({ kind: "checking", at });
    else if (type === "checked") {
      const checked = timelineSchema.safeParse([{ kind: "checked", at, results: details.results }]);
      if (checked.success) moments.push(...checked.data);
    }
  }
  return moments;
}

export async function readTimeline(db: SqlClient, caseId: string): Promise<Moment[]> {
  if (!z.uuid().safeParse(caseId).success) throw new AppError("NOT_FOUND", "Case not found.");
  const found = await db.query("SELECT 1 FROM cases WHERE id = $1", [caseId]);
  if (!found.rows.length) throw new AppError("NOT_FOUND", "Case not found.");
  const steps = await db.query(`SELECT s.id FROM steps s JOIN plans p ON p.id = s.plan_id
    WHERE p.case_id = $1 AND p.superseded_at IS NULL`, [caseId]);
  const events = await db.query(`SELECT type, ${utc("at")} AS at, details FROM (
      SELECT type, created_at AS at, details, 1 AS rank FROM events WHERE case_id = $1
        AND type IN ('plan.approved','attempt.started','step.claimed','step.moved','step.skipped','job.claimed')
      UNION ALL
      SELECT 'found', max(s.captured_at), '{}'::jsonb, 0 FROM snapshots s JOIN resources r ON r.id = s.resource_id
        WHERE r.case_id = $1 HAVING max(s.captured_at) IS NOT NULL
      UNION ALL
      -- Monitoring reads one item at a time, for ever. Only a read that changed a result is a moment.
      SELECT 'checked', v.checked_at, jsonb_build_object('results', jsonb_agg(jsonb_build_object('itemId', r.id, 'verdict', v.verdict) ORDER BY r.id)), 2
        FROM (SELECT *, lag(verdict) OVER (PARTITION BY resource_id ORDER BY checked_at, id) AS before FROM verifications
            WHERE resource_id IN (SELECT id FROM resources WHERE case_id = $1)) v JOIN resources r ON r.id = v.resource_id
        WHERE r.metadata->>'archived' IS DISTINCT FROM 'true' AND (v.verdict IS DISTINCT FROM v.before OR NOT EXISTS (
          SELECT 1 FROM events e WHERE e.case_id = $1 AND e.type = 'monitor.checked' AND e.created_at = v.checked_at))
        GROUP BY v.checked_at
    ) log ORDER BY log.at DESC, log.rank DESC LIMIT 2000`, [caseId]);
  return momentsFrom(row.array().parse(events.rows).reverse(), new Set(steps.rows.map((s) => String(s.id))));
}
