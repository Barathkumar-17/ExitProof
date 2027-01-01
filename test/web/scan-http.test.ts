import assert from "node:assert/strict";
import { test } from "node:test";
import { GET, POST } from "../../app/api/scans/route";
import { GET as detail } from "../../app/api/scans/[id]/route";
import { GET as paths } from "../../app/api/scans/[id]/paths/route";
import { scanSchema } from "../../src/core/scan";

test("scan API authenticates, previews, commits and retrieves a read-only scan", async () => {
  process.env.DATA_MODE = "fixture";
  process.env.PROVIDER_MODE = "simulated";
  process.env.AUTH_MODE = "dev";
  process.env.ADMIN_EMAILS = "";
  const url = "http://localhost/api/scans";
  const post = (body: unknown, site = "same-origin") => POST(new Request(url, {
    method: "POST", body: JSON.stringify(body), headers: { "sec-fetch-site": site },
  }));
  assert.equal((await GET(new Request(url))).status, 403);
  process.env.ADMIN_EMAILS = "admin@example.com";
  assert.equal((await post({ action: "scan" }, "cross-site")).status, 403);
  assert.equal((await post({ action: "delete" })).status, 400);
  const csv = "name,github,clerk,asana\nDev,leaver-gh,,";
  const { digest } = await (await post({ action: "preview", csv })).json();
  assert.equal((await post({ action: "import", csv, digest })).status, 200);
  const scan = scanSchema.parse(await (await post({ action: "scan" })).json());
  assert.ok(scan.findings.some(f => f.accountId === "leaver-gh" && f.status === "active"));
  const saved = await detail(new Request(url), { params: Promise.resolve({ id: scan.id }) });
  assert.equal(saved.headers.get("cache-control"), "no-store");
  assert.deepEqual(await saved.json(), scan);
  const graph = await paths(new Request(url), { params: Promise.resolve({ id: scan.id }) });
  assert.equal(graph.status, 200);
  assert.ok((await graph.json()).paths.length > 0);
  process.env.ADMIN_EMAILS = "";
  assert.equal((await paths(new Request(url), { params: Promise.resolve({ id: scan.id }) })).status, 403);
});
