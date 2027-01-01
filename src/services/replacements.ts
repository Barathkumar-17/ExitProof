import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "../core/api";
import { targetSchema } from "../core/contracts";
import { parsePublicKey } from "../core/public-key";
import { replacementViewSchema, type ReplacementCommand, type ReplacementView } from "../core/replacement";
import { transaction, type Database, type SqlClient } from "../db/pool";
import { liveKeyIO, type KeyIO } from "../providers/key-io";
import { simulatedKeyIO } from "../simulator/replacement";
import { requireNoReplacement } from "./replacement-gate";
import { snapshotDigest } from "./snapshot";

const savedSchema = replacementViewSchema.extend({
  owner: z.string(), repo: z.string(), oldId: z.string().regex(/^[1-9]\d*$/), key: z.string(),
  snapshot: z.string(), mode: z.enum(["live", "simulated"]), approved: z.string().nullable(),
  addedId: z.string().nullable(), confirmed: z.string().nullable(), rollbackBy: z.string().nullable(),
});
type Saved = z.infer<typeof savedSchema>;
type Factory = (tx: SqlClient, caseId: string, record: Saved) => KeyIO;
const ioFor: Factory = (tx, id, r) => r.mode === "live" ? liveKeyIO(r.owner, r.repo) : simulatedKeyIO(tx, id);
const changed = () => new AppError("PLAN_CHANGED", "This replacement is no longer current. Refresh the case.");
const digest = (r: Saved) => createHash("sha256").update(JSON.stringify([
  r.id, r.itemId, r.owner, r.repo, r.oldId, r.key, r.readOnly, r.snapshot, r.mode,
])).digest("hex");

async function latest(tx: SqlClient, id: string) {
  const { rows } = await tx.query("SELECT record FROM key_replacements WHERE case_id=$1 ORDER BY seq DESC LIMIT 1", [id]);
  return rows[0] ? savedSchema.parse(rows[0].record) : null;
}

async function save(tx: SqlClient, caseId: string, r: Saved, action: string, actor: string) {
  r.canRollback = r.state === "confirm" && r.addedId !== null;
  await tx.query(`INSERT INTO key_replacements (case_id,id,record) VALUES ($1,$2,$3)
    ON CONFLICT (id) DO UPDATE SET record=excluded.record`, [caseId, r.id, JSON.stringify(r)]);
  await tx.query("INSERT INTO events(id,case_id,type,actor,details) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), caseId, "replacement." + action, actor, JSON.stringify({ id: r.id, itemId: r.itemId, hash: r.hash, state: r.state })]);
  if (r.state === "complete") {
    await tx.query(`UPDATE cases SET blockers=$2,updated_at=now() WHERE id=$1`,
      [caseId, JSON.stringify(["Key replaced. Look up access again before planning."])]);
  }
  return replacementViewSchema.parse(r);
}

async function lock(tx: SqlClient, id: string) {
  const { rows } = await tx.query("SELECT status, blockers FROM cases WHERE id=$1 FOR UPDATE", [id]);
  if (!rows.length) throw new AppError("NOT_FOUND", "Case not found.");
  if (rows[0]?.status !== "awaiting_approval" || z.array(z.string()).parse(rows[0].blockers).length) {
    throw new AppError("PLAN_BLOCKED", "Complete discovery and confirm all identities first.");
  }
}

// Record approval before crossing the provider boundary. Read again on every recovery.
async function advance(io: KeyIO, r: Saved) {
  const title = "ExitProof-" + r.id;
  const matches = (row: Awaited<ReturnType<KeyIO["list"]>>[number]) =>
    row.key === r.key && row.title === title && row.readOnly === r.readOnly && row.id !== r.oldId &&
    (!r.addedId || row.id === r.addedId);
  const all = await io.list();
  const old = all.some(k => k.id === r.oldId);
  const existing = all.filter(k => k.key === r.key);
  if (r.state === "adding") {
    if (!old) { r.message = "Old key is missing. Cancel and investigate before continuing."; return; }
    if (!existing.length && !r.addedId) {
      r.addedId = await io.add(r.key, title, r.readOnly);
      const fresh = await io.list();
      if (!fresh.some(k => k.id === r.oldId)) { r.message = "Check the old key before continuing."; return; }
      existing.push(...fresh.filter(k => k.key === r.key));
    }
    if (existing.length !== 1 || !matches(existing[0]!)) {
      r.message = "Could not verify a unique replacement. Check the repository. The old key was not deleted.";
      return;
    }
    r.state = "confirm";
    r.message = r.addedId ? "New key verified. Switch the deployment and confirm it works before deletion."
      : "New key verified after an uncertain add. Rollback is unavailable without proof of creation. Confirm the deployment before deletion.";
    return;
  }
  const valid = existing.length === 1 && matches(existing[0]!);
  if (r.state === "rollback" && r.rollbackBy && r.addedId) {
    if (!old) { r.message = "Old key not found. Nothing removed. Check deployment access."; return; }
    if (all.some(k => k.id === r.addedId)) {
      if (!valid) { r.message = "The added key has changed. Investigate before retrying."; return; }
      await io.remove(r.addedId);
    }
    const fresh = await io.list();
    if (fresh.some(k => k.id === r.addedId || k.key === r.key) || !fresh.some(k => k.id === r.oldId)) {
      r.message = "Rollback not verified. Check both keys before continuing.";
      return;
    }
    r.state = "rolled_back";
    r.message = "Replacement removed and original key verified.";
    return;
  }
  if (r.state === "removing" && r.confirmed) {
    if (!valid) { r.message = "Replacement no longer verified. Check deployment access. No deletion attempted."; return; }
    if (old) await io.remove(r.oldId);
    const fresh = await io.list();
    if (fresh.some(k => k.id === r.oldId) || !fresh.some(matches)) {
      r.message = "Deletion not verified. Recheck both keys before continuing.";
      return;
    }
    r.state = "complete";
    r.message = "Replacement verified and old key absent. Look up access again.";
  }
}

export class Replacements {
  constructor(private db: Database, private mode: Saved["mode"], private factory: Factory = ioFor) {}

  async get(caseId: string): Promise<ReplacementView | null> {
    return transaction(this.db, async tx => {
      const current = await latest(tx, caseId);
      return current ? replacementViewSchema.parse(current) : null;
    });
  }

  async execute(caseId: string, cmd: ReplacementCommand, actor: string) {
    const scheduled = await transaction(this.db, async tx => {
      await lock(tx, caseId);
      if (cmd.action === "prepare") {
        await requireNoReplacement(tx, caseId);
        let key: string;
        try { key = parsePublicKey(cmd.publicKey); }
        catch { throw new AppError("INVALID_INPUT", "Enter a valid Ed25519 public key."); }
        const { rows } = await tx.query(`SELECT metadata FROM resources WHERE case_id=$1 AND id=$2 AND kind='deploy_key'
          AND metadata->>'archived' IS DISTINCT FROM 'true' AND EXISTS (SELECT 1 FROM snapshots WHERE resource_id=$2)`,
          [caseId, cmd.itemId]);
        const item = z.object({ label: z.string(), target: targetSchema }).safeParse(rows[0]?.metadata);
        if (!item.success || item.data.target.actionId !== "GH3") throw changed();
        const { owner, repo, keyId } = item.data.target.params;
        const fingerprint = "SHA256:" + createHash("sha256").update(Buffer.from(key.split(" ")[1]!, "base64")).digest("base64").replace(/=+$/, "");
        const r: Saved = { id: randomUUID(), key, owner, repo, oldId: keyId, readOnly: cmd.readOnly, label: item.data.label,
          mode: this.mode, itemId: cmd.itemId, snapshot: await snapshotDigest(tx, caseId), hash: "", fingerprint,
          state: "draft", approved: null, confirmed: null, rollbackBy: null, addedId: null, canRollback: false,
          message: "Review the key fingerprint and permissions before approving." };
        r.hash = digest(r);
        await tx.query("UPDATE plans SET superseded_at=now() WHERE case_id=$1 AND approved_at IS NULL AND superseded_at IS NULL", [caseId]);
        return save(tx, caseId, r, "prepared", actor);
      }
      const r = await latest(tx, caseId);
      if (!r || r.id !== cmd.id || r.hash !== cmd.hash || digest(r) !== r.hash || r.mode !== this.mode) throw changed();
      if (cmd.action === "cancel" && (r.state === "draft" || r.state === "adding")) {
        r.state = "cancelled";
        r.message = "Stopped. Check any unconfirmed new key manually. The old key was not deleted.";
      } else if (cmd.action === "approve" && r.state === "draft") {
        r.approved = actor;
        r.state = "adding";
      } else if (cmd.action === "confirm" && r.state === "confirm") {
        r.confirmed = actor;
        r.state = "removing";
      } else if (cmd.action === "rollback" && r.state === "confirm" && r.canRollback && r.addedId) {
        r.rollbackBy = actor;
        r.state = "rollback";
      } else if (cmd.action !== "check" || !["adding","removing","rollback"].includes(r.state)) throw changed();
      if (cmd.action !== "cancel" && r.snapshot !== await snapshotDigest(tx, caseId)) throw changed();
      return save(tx, caseId, r, cmd.action, actor);
    });
    if (!["adding","removing","rollback"].includes(scheduled.state)) return scheduled;
    return transaction(this.db, async tx => {
      await lock(tx, caseId);
      const r = await latest(tx, caseId);
      if (!r || !r.approved || r.mode !== this.mode || r.id !== scheduled.id || r.state !== scheduled.state ||
        r.hash !== scheduled.hash || digest(r) !== r.hash || r.snapshot !== await snapshotDigest(tx, caseId)) throw changed();
      const io = this.factory(tx, caseId, r);
      try { await advance(io, r); }
      catch { r.message = "The provider result is uncertain. Check the repository and retry verification before continuing."; }
      finally { await io.close(); }
      return save(tx, caseId, r, "checked", actor);
    });
  }
}
