import { requireNoReplacement } from "./replacement-gate";
import { randomUUID } from "node:crypto";
import { AppError, type CaseStatus } from "../core/api";
import type { Provider } from "../core/contracts";
import type { SqlClient } from "../db/pool";

function invalid(): never {
  throw new AppError("INVALID_STATE", "This action is unavailable in the current state.");
}
function missing(): never {
  throw new AppError("NOT_FOUND", "Record not found.");
}

async function lock(tx: SqlClient, id: string, allowed: CaseStatus[]) {
  const { rows } = await tx.query("SELECT status FROM cases WHERE id=$1 FOR UPDATE", [id]);
  const row = rows[0] ?? missing();
  if (allowed.includes("awaiting_approval")) await requireNoReplacement(tx, id);
  if (!allowed.some(status => status === row.status)) invalid();
}

async function queue(tx: SqlClient, id: string, kind: "discover" | "verify") {
  if (kind === "discover") {
    await tx.query(`UPDATE plans SET superseded_at=now() WHERE case_id=$1
      AND approved_at IS NULL AND superseded_at IS NULL`, [id]);
    await tx.query("UPDATE cases SET status='discovering', blockers='[]', updated_at=now() WHERE id=$1", [id]);
  } else {
    await tx.query("UPDATE cases SET status='verifying', updated_at=now() WHERE id=$1", [id]);
  }
  await tx.query("INSERT INTO jobs(id,case_id,kind) VALUES($1,$2,$3)", [randomUUID(), id, kind]);
  return id;
}

export async function discover(tx: SqlClient, id: string) {
  await lock(tx, id, ["draft", "awaiting_approval"]);
  return queue(tx, id, "discover");
}

export async function confirm(tx: SqlClient, identity: string, actor: string) {
  const { rows } = await tx.query("SELECT case_id FROM identities WHERE id=$1", [identity]);
  const id = String((rows[0] ?? missing()).case_id);
  await lock(tx, id, ["awaiting_approval"]);
  const updated = await tx.query(`UPDATE identities i SET confirmed_by=CASE WHEN i.id=$1 THEN $2 ELSE NULL END
    FROM identities selected WHERE selected.id=$1 AND selected.case_id=$3 AND i.case_id=$3
      AND selected.provider=i.provider AND selected.person_role=i.person_role RETURNING i.id`, [identity, actor, id]);
  if (!updated.rows.length) missing();
  return queue(tx, id, "discover");
}

export async function verify(tx: SqlClient, id: string) {
  await lock(tx, id, ["complete", "complete_with_gaps"]);
  return queue(tx, id, "verify");
}

export async function resume(tx: SqlClient, id: string, provider: Provider) {
  await lock(tx, id, ["running", "paused"]);
  const result = await tx.query(`UPDATE steps s SET state='needs_check', reason=NULL, attempts=0,
      check_failures=0, next_run_at=now(), updated_at=now(), lease_until=NULL
    FROM plans p, resources r WHERE s.plan_id=p.id AND s.resource_id=r.id AND r.provider=$2
      AND p.case_id=$1 AND p.approved_at IS NOT NULL AND p.superseded_at IS NULL
      AND s.state='paused' RETURNING s.id`, [id, provider]);
  if (!result.rows.length) invalid();
  await tx.query("UPDATE cases SET status='running', updated_at=now() WHERE id=$1", [id]);
  return id;
}

export async function skip(tx: SqlClient, step: string) {
  const { rows } = await tx.query(`SELECT p.case_id FROM plans p JOIN steps s ON s.plan_id=p.id
    WHERE s.id=$1`, [step]);
  const id = String((rows[0] ?? missing()).case_id);
  await lock(tx, id, ["running", "paused"]);
  const saved = await tx.query(`UPDATE steps s SET state='failed', reason='skipped', updated_at=now()
    FROM plans p WHERE s.id=$1 AND s.state='paused' AND p.id=s.plan_id AND p.case_id=$2
      AND p.approved_at IS NOT NULL AND p.superseded_at IS NULL RETURNING s.plan_id`, [step, id]);
  const plan = saved.rows[0] ?? invalid();
  const remaining = await tx.query(`SELECT id FROM steps WHERE plan_id=$1
    AND state NOT IN ('failed','done') LIMIT 1`, [plan.plan_id]);
  if (!remaining.rows.length) return queue(tx, id, "verify");
  await tx.query("UPDATE cases SET status='running', updated_at=now() WHERE id=$1", [id]);
  return id;
}
