import assert from "node:assert/strict";
import { test } from "node:test";
import { migrate } from "../../src/db/migrate";
import type { InventoryRow } from "../../src/core/scan";
import { previewRoster } from "../../src/services/roster";
import { Scans } from "../../src/services/scans";
import { inventory } from "../../src/providers/inventory";
import { createTestDb } from "./test-db";

const header = "name,github,clerk,asana\n";
const csv = header + '"Jones, Pat",Alex,user_X,123';
const row: InventoryRow = {
  kind: "key", provider: "github", accountId: "alex", resource: "demo/app", externalId: "1",
  evidence: "Key read", write: true, lastUsedAt: new Date().toISOString(),
};

test("CSV preview validates headers, quoting, duplicate accounts and required IDs", () => {
  assert.equal(previewRoster(csv, []).roster[0]?.name, "Jones, Pat");
  for (const input of ["", "name,id\nA,B", header, header + "A,,,", header + "A,X,,\nB,x,,",
    header + "A,,x,\nB,,x,", header + "A,X,,a,b", header + '"A,X,,', header + "A, /x,,"]) {
    assert.throws(() => previewRoster(input, []), { code: "INVALID_INPUT" });
  }
});

test("migration preserves roster and scan history without starting cases, gaps never resolve old findings", async () => {
  const { pool, db } = await createTestDb();
  try {
    let rows = [row];
    let visible = true;
    const service = new Scans(pool, "simulated", async (_, checked) => {
      if (visible) checked.add(row.resource);
      return rows;
    });
    const first = await service.run();
    assert.equal(first.findings[0]?.score, 100);
    assert.equal(first.findings[0]?.status, "ghost");
    const preview = await service.preview(csv);
    assert.equal((await service.list()).roster[0]?.github, "successor-gh");
    await assert.rejects(service.replace(csv + "4", preview.digest), { code: "INVALID_STATE" });
    await service.replace(csv, preview.digest);
    await assert.rejects(service.replace(csv, preview.digest), { code: "INVALID_STATE" });
    await migrate(pool);
    await migrate(pool);
    const second = await service.run();
    assert.equal(second.previousId, first.id);
    assert.equal(second.findings[0]?.status, "active");
    assert.equal(second.findings[0]?.change, "changed");
    assert.equal((await service.run()).findings[0]?.change, "unchanged");
    rows = [{ ...row, kind: "gap", accountId: null }];
    const partial = await service.run();
    assert.equal(partial.resolved.length, 0);
    assert.ok(partial.findings.some(f => f.change === "unconfirmed" && f.status === "not_checked"));
    rows = [];
    visible = false;
    assert.equal((await service.run()).resolved.length, 0);
    visible = true;
    assert.equal((await service.run()).resolved.length, 1);
    assert.deepEqual(await new Scans(pool, "simulated", inventory).get(first.id), first);
    const other = new Scans(pool, "live", async () => assert.fail());
    await assert.rejects(other.get(first.id), { code: "NOT_FOUND" });
    await assert.rejects(other.run(), { code: "INVALID_STATE" });
    assert.equal((await db.query("SELECT * FROM cases")).rows.length, 0);
  } finally { await db.close(); }
});

test("a concurrent roster change prevents saving a stale scan", async () => {
  const service: Scans = new Scans(null, "simulated", async () => {
    await service.replace(csv, (await service.preview(csv)).digest);
    return [row];
  });
  await assert.rejects(service.run(), { code: "INVALID_STATE" });
  assert.deepEqual((await service.list()).scans, []);
});

test("sample inventory exposes active accounts, ghost keys and unknown owners", async () => {
  const service = new Scans(null, "simulated", inventory);
  const result = await service.run();
  assert.equal(result.gaps, 0);
  assert.ok(result.findings.some(f => f.kind === "key" && f.status === "ghost"));
  assert.ok(result.findings.some(f => f.status === "active"));
  assert.ok(result.findings.some(f => f.status === "unknown_owner"));
});
