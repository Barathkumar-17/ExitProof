import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeyIO } from "../../src/providers/key-io";
import { parsePublicKey } from "../../src/core/public-key";
import { createRouterClient, RouterError } from "../../src/router";

const raw = Buffer.concat([Buffer.from([0,0,0,11]), Buffer.from("ssh-ed25519"), Buffer.from([0,0,0,32]), Buffer.alloc(32, 3)]);
const key = "ssh-ed25519 " + raw.toString("base64");
test("validate wire format and type, discarding comments", () => {
  assert.equal(parsePublicKey(key + " local-comment"), key);
  for (const invalid of ["", "ssh-rsa " + key.split(" ")[1], key + "\nextra", key.slice(0,-3), "ssh-ed25519 AAAA"]) {
    assert.throws(() => parsePublicKey(invalid));
  }
});
test("router never retries a stale write, and an unverified add never gives rollback rights", async () => {
  let attempts = 0;
  const io = createKeyIO(createRouterClient({
    async search(spec) { return { id: spec.name, method: spec.method, provider: spec.provider, path: spec.pathTemplate }; },
    async execute(input) {
      attempts++;
      assert.equal(input.spec.name, "github.key.add");
      assert.deepEqual(input.body, { title: "demo", key, read_only: true });
      if (attempts > 1) throw new RouterError("invalid_route", "invalid");
      return { status: 201, data: { id: 7, title: "demo", key, read_only: true } };
    },
  }), "org", "repo");
  assert.equal(await io.add(key, "demo", true), "7");
  assert.equal(await io.add(key, "demo", true), null);
  assert.equal(attempts, 2);
});
