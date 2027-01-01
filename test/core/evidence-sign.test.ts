import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkChain, seal, verifyEvidence } from "../../src/core/evidence";

function keys() {
  const pair = generateKeyPairSync("ed25519");
  return {
    signing: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    trusted: pair.publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}
function report() {
  const caseId = randomUUID();
  let previous = "0".repeat(64);
  const events = ["create", "plan", "approve"].map((type, i) => {
    const time = "2026-01-01T01:02:03.040506Z", seq = i + 1, id = randomUUID();
    const digest = createHash("sha256").update(type).digest("hex");
    const hash = createHash("sha256").update(JSON.stringify([caseId, seq, id, time, type, digest, previous])).digest("hex");
    const row = { id, time, type, digest, hash, previous, seq };
    previous = hash;
    return row;
  });
  return { caseId, events, results: { unknown: 1, closed: 2 } };
}

test("signatures bind the redacted report and event sequence independently of object key order", () => {
  const { signing, trusted } = keys();
  const pkg = seal(report(), signing);
  assert.equal(pkg.algorithm, "Ed25519");
  assert.equal(pkg.eventCount, 3);
  assert.equal(pkg.finalHash, pkg.payload.events[2]!.hash);
  assert.doesNotMatch(JSON.stringify(pkg), /PRIVATE KEY|PUBLIC KEY/);
  const reordered = { ...pkg, payload: { ...pkg.payload, results: { closed: 2, unknown: 1 } } };
  assert.equal(verifyEvidence(reordered, trusted).eventCount, 3);
  assert.throws(() => verifyEvidence(pkg, keys().trusted));
  assert.throws(() => verifyEvidence(pkg, signing));
  assert.throws(() => verifyEvidence({ ...pkg, publicKey: trusted }, trusted));
  assert.throws(() => verifyEvidence({ ...pkg, payload: { ...pkg.payload, results: { closed: 3 } } }, trusted));
  assert.throws(() => verifyEvidence({ ...pkg, keyId: "a".repeat(64) }, trusted));
  const { results, ...missing } = pkg.payload;
  assert.ok(results);
  assert.throws(() => verifyEvidence({ ...pkg, payload: missing }, trusted));
});

test("missing, reordered, altered and shortened chains fail even with a recomputed summary", () => {
  const { signing, trusted } = keys();
  const pkg = seal(report(), signing);
  const [first, second, third] = pkg.payload.events;
  for (const events of [[first, third], [second, first, third], [first, second, { ...third, type: "edit" }], []]) {
    const payload = { ...pkg.payload, events };
    assert.throws(() => seal(payload, signing));
    assert.throws(() => verifyEvidence({ ...pkg, payload }, trusted));
  }
  const payload = { ...pkg.payload, events: pkg.payload.events.slice(0, -1) };
  assert.throws(() => verifyEvidence({ ...pkg, payload }, trusted));
  assert.throws(() => verifyEvidence({ ...pkg, payload, ...checkChain(payload) }, trusted));
});

test("unsigned reports remain available and cannot pass verification, invalid signer fails closed", () => {
  const pkg = seal(report());
  assert.equal(pkg.algorithm, "unsigned");
  assert.equal(pkg.keyId, null);
  assert.equal(pkg.signature, null);
  assert.throws(() => verifyEvidence(pkg, keys().trusted));
  assert.throws(() => seal(report(), "invalid"));
  const other = generateKeyPairSync("ec", { namedCurve: "P-256" });
  assert.throws(() => seal(report(), other.privateKey.export({ type: "pkcs8", format: "pem" }).toString()));
});

test("offline verifier accepts signed JSON and reports a nonzero exit for tampering", t => {
  const dir = mkdtempSync(join(tmpdir(), "exitproof-evidence-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "evidence.json"), pub = join(dir, "trusted.pem");
  const { signing, trusted } = keys();
  const pkg = seal(report(), signing);
  writeFileSync(pub, trusted);
  function run() {
    return spawnSync(process.execPath, ["--import", "tsx", "src/core/verify-evidence.ts", file, pub], { encoding: "utf8" });
  }
  writeFileSync(file, JSON.stringify(pkg, null, 2));
  assert.equal(run().status, 0);
  writeFileSync(file, JSON.stringify({ ...pkg, eventCount: 1 }));
  const failure = run();
  assert.equal(failure.status, 1);
  assert.doesNotMatch(failure.stderr, new RegExp(pkg.payload.caseId));
});
