import { z } from "zod";
import type { SqlClient } from "../db/pool";
import type { KeyIO } from "../providers/key-io";

const keys = z.record(z.string(), z.object({
  title: z.string(), publicKey: z.string().optional(), readOnly: z.boolean().optional(),
}));

export function simulatedKeyIO(tx: SqlClient, caseId: string): KeyIO {
  const list = async () => {
    const { rows } = await tx.query("SELECT world->'keys' AS keys FROM simulator_worlds WHERE case_id=$1 FOR UPDATE", [caseId]);
    return Object.entries(keys.parse(rows[0]?.keys)).map(([id, value]) => ({
      id, title: value.title, key: value.publicKey ?? "simulated:" + id, readOnly: value.readOnly ?? true,
    }));
  };
  return {
    list,
    async add(publicKey, title, readOnly) {
      const current = await list();
      if (current.some(k => k.key === publicKey)) return null;
      const id = String(1 + Math.max(1000, ...current.map(k => Number(k.id))));
      await tx.query(`UPDATE simulator_worlds SET world=jsonb_set(world, ARRAY['keys', $2::text], $3::jsonb)
        WHERE case_id=$1`, [caseId, id, JSON.stringify({ publicKey, title, readOnly, addedBy: "successor-gh", lastUsedAt: null })]);
      return id;
    },
    async remove(id) {
      await tx.query("UPDATE simulator_worlds SET world=world #- ARRAY['keys',$2::text] WHERE case_id=$1", [caseId, id]);
    },
    async close() {},
  };
}
