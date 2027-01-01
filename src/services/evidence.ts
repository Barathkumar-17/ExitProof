import { z } from "zod";
import { SCOPE_NOTE } from "../core/api";
import { seal } from "../core/evidence";
import { replacementViewSchema } from "../core/replacement";
import { transaction, type Database } from "../db/pool";
import { readCase } from "./case-views";

export async function evidence(db: Database, caseId: string, key?: string) {
  return transaction(db, async tx => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const view = await readCase(tx, caseId);
    const rows = async (sql: string) => (await tx.query(sql, [view.id])).rows;
    const events = await rows(`SELECT seq,id,evidence_time(created_at) AS time,type,
      evidence_digest(actor,details) AS digest,previous,event_hash AS hash
      FROM events WHERE case_id=$1 ORDER BY seq`);
    const [head] = await rows("SELECT seq,hash FROM event_heads WHERE case_id=$1");
    if (!head || head.seq !== events.length || head.hash !== events.at(-1)?.hash ||
      events.some(e => !z.string().regex(/^[a-z][a-z._]{0,63}$/).safeParse(e.type).success)) {
      throw new Error("Incomplete case history");
    }
    const plans = await rows(`SELECT id,version,plan_hash AS hash,evidence_time(approved_at) AS "approvedAt",
      approved_by IS NOT NULL AS approved, superseded_at IS NULL AS current
      FROM plans WHERE case_id=$1 ORDER BY version`);
    for (const p of plans) z.string().regex(/^[a-f0-9]{64}$/).parse(p.hash);
    const actions = await rows(`SELECT s.id,s.plan_id AS "planId",s.resource_id AS "itemId",s.position,
      s.action_id AS action,s.state,s.attempts,evidence_time(s.updated_at) AS "updatedAt"
      FROM steps s JOIN plans p ON s.plan_id=p.id WHERE p.case_id=$1 ORDER BY p.version,s.position,s.id`);
    const checks = await rows(`SELECT v.id,r.id AS "itemId",v.verdict,evidence_time(v.checked_at) AS time
      FROM verifications v JOIN resources r ON r.id=v.resource_id WHERE r.case_id=$1 ORDER BY v.checked_at,v.id`);
    const replacements = z.array(z.object({
      id: z.uuid(), itemId: z.uuid(), state: replacementViewSchema.shape.state,
      approved: z.boolean(), confirmed: z.boolean(), rollback: z.boolean(), readOnly: z.boolean(),
    })).parse(await rows(`SELECT id,record->>'itemId' AS "itemId",record->>'state' AS state,
      record->>'approved' IS NOT NULL AS approved,record->>'confirmed' IS NOT NULL AS confirmed,
      record->>'rollbackBy' IS NOT NULL AS rollback,record->'readOnly' AS "readOnly"
      FROM key_replacements WHERE case_id=$1 ORDER BY seq`));
    const results = view.items.map(({ id, provider, kind, actionId, result }) => ({
      id: z.uuid().parse(id), provider, kind, actionId, verdict: result?.verdict ?? "not_checked",
      checkedAt: result?.checkedAt ?? null,
    }));
    const simulated = (await rows("SELECT 1 FROM simulator_worlds WHERE case_id=$1")).length > 0;
    return seal({ caseId: view.id, generatedAt: new Date().toISOString(), scope: SCOPE_NOTE,
      simulated, status: view.status, plans, actions, checks, replacements, results, events,
      gaps: { blockers: view.blockers.length, items: results.filter(r => r.verdict !== "closed").map(r => r.id) },
    }, key);
  });
}
