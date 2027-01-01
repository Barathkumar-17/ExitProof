import { randomUUID } from "node:crypto";
import { z } from "zod";
import { actions, providers, targetSchema, type StateReader } from "../core/contracts";
import { transaction, type Database } from "../db/pool";
import { liveMonitor } from "../providers/monitor";
import { dailyBudget, utcDay } from "../services/monitoring";
import { checkObservation } from "../services/verifier";
import { simulatedCase } from "./world";

export async function reserveRead(db: Database) {
  return transaction(db, async tx => {
    const res = await tx.query(`INSERT INTO monitor_usage(day,used) VALUES (${utcDay},1)
      ON CONFLICT(day) DO UPDATE SET used=monitor_usage.used+1 WHERE monitor_usage.used < $1 RETURNING used`, [dailyBudget]);
    if (!res.rows.length) throw new Error("Daily monitoring budget exhausted");
  });
}

export async function checkDue(db: Database, mode: "live" | "simulated", injected?: StateReader) {
  const lease = randomUUID();
  const job = await transaction(db, async tx => {
    const result = await tx.query(`WITH due AS (
      SELECT q.resource_id, r.metadata->'target' AS target,r.provider,m.minutes
      FROM monitor_checks q JOIN monitor_settings m ON m.case_id=q.case_id
      JOIN cases c ON c.id=m.case_id JOIN resources r ON r.id=q.resource_id
      LEFT JOIN monitor_cooldowns d ON d.provider=r.provider
      WHERE NOT m.paused AND c.status IN ('complete','complete_with_gaps')
        AND q.due<=now() AND (q.expires IS NULL OR q.expires<=now())
        AND (d.until_at IS NULL OR d.until_at<=now())
        AND NOT EXISTS (SELECT 1 FROM monitor_usage WHERE day=${utcDay} AND used >= $2)
        AND EXISTS(SELECT 1 FROM simulator_worlds w WHERE w.case_id=c.id)=$3::boolean
      ORDER BY q.due, q.resource_id FOR UPDATE OF q SKIP LOCKED LIMIT 1)
      UPDATE monitor_checks q SET lease=$1, expires=clock_timestamp()+interval '5 minutes'
      FROM due WHERE due.resource_id=q.resource_id
      RETURNING q.case_id, q.resource_id, due.target, due.provider, due.minutes`, [lease, dailyBudget, mode === "simulated"]);
    if (!result.rows.length) return null;
    return z.object({ case_id: z.uuid(), resource_id: z.uuid(), target: z.unknown(),
      provider: z.enum(providers), minutes: z.int() }).parse(result.rows[0]);
  });
  if (!job) return false;
  const target = targetSchema.safeParse(job.target);
  let backoff = 0;
  const slow = (ms: number) => { backoff = Math.max(backoff, 60000, ms); };
  const reader: StateReader = { async observe(t) {
    if (mode === "live" && !injected) return liveMonitor(() => reserveRead(db), slow).observe(t);
    await reserveRead(db);
    const adapter = injected ?? (await simulatedCase(db, job.case_id, false))[job.provider];
    const result = await adapter.observe(t);
    if (result.kind === "inconclusive" && (result.afterMs !== undefined || result.reason === "rate_limited")) slow(result.afterMs ?? 60000);
    return result;
  } };
  const result = await checkObservation({ id: job.resource_id, target: job.target, completed: true, unowned: false,
    mismatch: !target.success || actions[target.data.actionId].provider !== job.provider }, reader);
  await transaction(db, async tx => {
    const current = await tx.query(`SELECT status FROM cases WHERE id=$1 AND status IN ('complete','complete_with_gaps') FOR UPDATE`, [job.case_id]);
    if (!current.rows.length) return;
    const alert = result.verdict === "closed" ? null : result.verdict === "still_open" ? "returned" : "unknown";
    const saved = await tx.query(`UPDATE monitor_checks SET last_checked=clock_timestamp(), alert=$3,
      lease=NULL,expires=NULL, due=clock_timestamp()+$4::bigint * interval '1 millisecond'
      WHERE resource_id=$1 AND lease=$2 AND expires>clock_timestamp() RETURNING case_id`,
      [job.resource_id, lease, alert, Math.max(job.minutes * 60000, backoff)]);
    if (!saved.rows.length) return;
    if (backoff) await tx.query(`INSERT INTO monitor_cooldowns(provider,until_at)
      VALUES ($1,clock_timestamp()+$2::bigint*interval '1 millisecond')
      ON CONFLICT(provider) DO UPDATE SET until_at=greatest(monitor_cooldowns.until_at, excluded.until_at)`, [job.provider, backoff]);
    await tx.query("INSERT INTO verifications(id,resource_id,verdict,reason,evidence) VALUES ($1,$2,$3,$4,$5)",
      [randomUUID(), job.resource_id, result.verdict, result.reason, result.evidence]);
    await tx.query(`UPDATE cases SET updated_at=clock_timestamp(), status=CASE WHEN EXISTS(
      SELECT 1 FROM resources r WHERE r.case_id=$1 AND r.metadata->>'archived' IS DISTINCT FROM 'true'
        AND (SELECT verdict FROM verifications WHERE resource_id=r.id ORDER BY checked_at DESC,id DESC LIMIT 1)
          IS DISTINCT FROM 'closed') THEN 'complete_with_gaps' ELSE 'complete' END WHERE id=$1`, [job.case_id]);
    await tx.query("INSERT INTO events(id,case_id,type,actor,details) VALUES ($1,$2,'monitor.checked','worker',$3)",
      [randomUUID(), job.case_id, JSON.stringify({ itemId: job.resource_id, verdict: result.verdict, alert })]);
  });
  return true;
}
