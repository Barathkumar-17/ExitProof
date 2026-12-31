import assert from "node:assert/strict";
import { test } from "node:test";

process.env.DATA_MODE = "fixture";
process.env.AUTH_MODE = "dev";
process.env.ADMIN_EMAILS = "admin@example.com";

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const get = () => new Request("http://localhost/api");
const post = (body?: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "Idempotency-Key": "k" }, body: body === undefined ? undefined : JSON.stringify(body) });

// The real route files, wired to the fixture service and dev sign-in.
test("each documented path is connected to its method", async () => {
  const cases = await import("../../app/api/cases/route");
  const one = await import("../../app/api/cases/[id]/route");
  const discover = await import("../../app/api/cases/[id]/discover/route");
  const plans = await import("../../app/api/cases/[id]/plans/route");
  const resume = await import("../../app/api/cases/[id]/resume/route");
  const verify = await import("../../app/api/cases/[id]/verify/route");
  const report = await import("../../app/api/cases/[id]/report/route");
  const confirm = await import("../../app/api/identities/[id]/confirm/route");
  const approve = await import("../../app/api/plans/[id]/approve/route");
  const skip = await import("../../app/api/steps/[id]/skip/route");

  assert.equal((await cases.GET(get())).status, 200);
  const { sampleCase } = await import("../../src/services/fixture-service");
  const { leaver, successor } = sampleCase();
  const created = await cases.POST(post({ leaver, successor }));
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal((await one.GET(get(), context(id))).status, 200);
  assert.equal((await discover.POST(post(), context(id))).status, 202);
  await one.GET(get(), context(id));
  assert.equal((await confirm.POST(post(), context("leaver-github"))).status, 200);
  const planned = await plans.POST(post({ selectedKeyIds: [] }), context(id));
  assert.equal(planned.status, 201);
  const { plan } = await planned.json();
  assert.equal((await approve.POST(post({ planHash: plan.hash }), context(plan.id))).status, 202);
  assert.equal((await resume.POST(post({ provider: "github" }), context("example-paused"))).status, 202);
  assert.equal((await skip.POST(post(), context("nope"))).status, 404);
  assert.equal((await report.GET(get(), context(id))).status, 200);
  assert.equal((await verify.POST(post(), context(id))).status, 409);
});
