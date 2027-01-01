import { AppError } from "../core/api";
import type { SqlClient } from "../db/pool";

// Call only after locking the case. An active replacement owns its discovery snapshot.
export async function requireNoReplacement(tx: SqlClient, id: string) {
  const { rows } = await tx.query(`SELECT id FROM key_replacements WHERE case_id=$1
    AND record->>'state' NOT IN ('complete','rolled_back','cancelled') LIMIT 1`, [id]);
  if (rows.length) throw new AppError("INVALID_STATE", "Finish or cancel the key replacement first.");
}
