import assert from "node:assert/strict";
import { test } from "node:test";
import { type CaseService, caseSummarySchema, caseViewSchema, createCaseSchema, reportSchema } from "../../src/core/api";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";
const actor = { email: "admin@example.com" };
test("sample service follows the API from new case to report", async () => {
  const s: CaseService = new FixtureCaseService(), o = { actor };
  const { leaver, successor } = sampleCase();
  let c = await s.create(createCaseSchema.parse({ leaver, successor }), o);
  assert.equal(c.status, "draft"); await s.discover(c.id, o); c = await s.get(c.id);
  c = await s.createPlan(c.id, ["i2"], o); caseViewSchema.parse(c);
  await assert.rejects(s.approvePlan(c.plan!.id, "old", o), { code: "PLAN_CHANGED" });
  await s.approvePlan(c.plan!.id, c.plan!.hash, o);
  for (let i = 0; i < 30 && !c.status.startsWith("complete"); i++) c = caseViewSchema.parse(await s.get(c.id));
  assert.equal(c.status, "complete_with_gaps");
  const r = reportSchema.parse(await s.report(c.id));
  assert.deepEqual(r.counts, { closed: 6, still_open: 0, unknown: 1 });
  (await s.list()).forEach((x) => caseSummarySchema.parse(x));
});
test("the successor cannot be the leaver", () => {
  const { leaver } = sampleCase(); assert.equal(createCaseSchema.safeParse({ leaver, successor: leaver }).success, false);
});
