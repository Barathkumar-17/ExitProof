import { createHash } from "node:crypto";
import type { SqlClient } from "../db/pool";

// PostgreSQL jsonb text fixes field order. The same transaction also locks the case on save and approval.
export async function snapshotDigest(tx: SqlClient, id: string) {
  const { rows } = await tx.query(`SELECT r.id, r.metadata::text AS data,
    s.id AS snapshot, s.response_hash, s.original_owner,
    extract(epoch from s.captured_at)::text AS captured
    FROM resources r LEFT JOIN LATERAL (
      SELECT * FROM snapshots WHERE resource_id=r.id ORDER BY captured_at DESC, id LIMIT 1
    ) s ON true WHERE r.case_id=$1 AND r.metadata->>'archived' IS DISTINCT FROM 'true'
    ORDER BY r.id`, [id]);
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}
