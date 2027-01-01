import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DatabaseCaseService } from "../../src/services/database-service";
import type { Database } from "../../src/db/pool";
import { createTestDb } from "../core/test-db";
import { EvidenceDownload, evidenceFile, type ExportMode } from "../../src/web/ui/evidence-download";

const caseId = "6359443e-51f7-4cde-81d0-e37ff74c5193";
const render = (mode: ExportMode) => renderToStaticMarkup(createElement(EvidenceDownload, { caseId, mode }));

test("evidence downloads explain trust and limits before saving", () => {
  assert.match(render("signed"), /trusted public key.*cannot prove.*Download signed JSON/);
  assert.match(render("unsigned"), /Unsigned export.*cannot verify.*Download unsigned JSON/);
  assert.doesNotMatch(render("fixture"), /<button/);
});

test("download preserves exact JSON bytes and rejects the wrong case, signing mode, login and API errors", async () => {
  const pkg = { format: "exitproof.evidence.v1", algorithm: "unsigned", payload: { caseId, extra: true } };
  const file = await evidenceFile(Response.json(pkg), caseId, "unsigned");
  assert.equal(await file.text(), JSON.stringify(pkg));
  await assert.rejects(evidenceFile(Response.json(pkg), caseId, "signed"));
  await assert.rejects(evidenceFile(Response.json(pkg), "another", "unsigned"));
  await assert.rejects(evidenceFile(new Response("sign in"), caseId, "unsigned"));
  await assert.rejects(evidenceFile(Response.json(pkg, { status: 500 }), caseId, "unsigned"));
});

test("evidence endpoint checks admin, storage mode and UUID before database access", async () => {
  const { GET } = await import("../../app/api/cases/[id]/evidence/route");
  const request = (id: string) => GET(new Request("http://localhost/api"), { params: Promise.resolve({ id }) });
  process.env.DATA_MODE = "fixture";
  process.env.AUTH_MODE = "dev";
  process.env.ADMIN_EMAILS = "";
  const denied = await request(caseId);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Cache-Control"), "no-store");
  assert.equal(denied.headers.get("Content-Disposition"), null);
  process.env.ADMIN_EMAILS = "admin@example.com";
  assert.equal((await request(caseId)).status, 409);
  process.env.DATA_MODE = "database";
  assert.equal((await request("invalid")).status, 404);
});

test("database evidence is a clean download and signing errors do not leak configuration", async () => {
  const { GET } = await import("../../app/api/cases/[id]/evidence/route");
  const { db, pool } = await createTestDb();
  const shared = globalThis as typeof globalThis & { exitproofPool?: Database };
  shared.exitproofPool = pool;
  try {
    process.env.AUTH_MODE = "dev";
    process.env.ADMIN_EMAILS = "admin@example.com";
    process.env.DATA_MODE = "database";
    process.env.EVIDENCE_SIGNING_KEY = "";
    const person = (name: string) => ({ name, email: name + "@example.com", githubUsername: name });
    const { id } = await new DatabaseCaseService(pool).create({
      leaver: person("leaver"), successor: person("successor"),
    }, { actor: { email: "admin@example.com" }, idempotencyKey: crypto.randomUUID() });
    const request = () => GET(new Request("http://localhost/api"), { params: Promise.resolve({ id }) });
    const download = await request();
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("Cache-Control"), "no-store");
    assert.match(download.headers.get("Content-Disposition") ?? "", /^attachment/);
    const file = await evidenceFile(download, id, "unsigned");
    assert.doesNotMatch(await file.text(), /@example.com/);
    process.env.EVIDENCE_SIGNING_KEY = "invalid-test-input";
    const error = await request();
    assert.equal(error.status, 500);
    assert.equal(error.headers.get("Content-Disposition"), null);
    assert.doesNotMatch(await error.text(), /invalid-test-input|crypto|PEM/);
  } finally {
    delete shared.exitproofPool;
    await db.close();
  }
});
