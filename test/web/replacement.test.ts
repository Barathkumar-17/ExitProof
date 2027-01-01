import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReplacementForm, ReplacementProgress } from "../../src/web/ui/replacement";
import { sampleCase } from "../../src/services/fixture-service";
import { GET, POST } from "../../app/api/cases/[id]/replacement/route";

test("replacement starts read-only and requires a separate deployment or rollback confirmation", () => {
  const form = renderToStaticMarkup(createElement(ReplacementForm, {
    item: sampleCase().items[1]!, busy: false, close() {}, prepare() {},
  }));
  assert.match(form, /read-only/);
  assert.doesNotMatch(form, /checked=""/);
  const html = renderToStaticMarkup(createElement(ReplacementProgress, {
    entry: { id: "test", hash: "test", itemId: "item", label: "old key", readOnly: true, state: "confirm",
      message: "Check", fingerprint: "test", canRollback: true }, submit() {}, rediscover() {}, busy: false,
  }));
  assert.match(html, /disabled=""[^>]*>Confirm deployment and delete old key/);
  assert.match(html, /disabled=""[^>]*>Approve rollback and remove new key/);
});
test("replacement requires an authenticated database session", async () => {
  process.env.AUTH_MODE = "dev";
  process.env.DATA_MODE = "fixture";
  process.env.ADMIN_EMAILS = "";
  const request = new Request("http://localhost/", { method: "POST" });
  const ctx = { params: Promise.resolve({ id: "sample" }) };
  assert.equal((await POST(request, ctx)).status, 403);
  process.env.ADMIN_EMAILS = "admin@example.com";
  assert.equal((await POST(request, ctx)).status, 409);
  assert.deepEqual(await (await GET(new Request("http://localhost/"), ctx)).json(), { enabled: false, replacement: null });
});
