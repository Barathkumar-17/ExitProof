import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView, ReportView } from "../../src/core/api";
import { FixtureCaseService, sampleCase, stateExamples } from "../../src/services/fixture-service";
import { aiConfig, explain } from "../../src/ai/explain";
import { factsSchema, pauseFacts, planFacts, reportFacts, type Facts } from "../../src/ai/facts";
import { fixedText } from "../../src/ai/fallback";
import { userMessage } from "../../src/ai/message";
import { Explanation } from "../../src/web/ui/explanation";

const env = { AI_BASE_URL: "https://ai.invalid/v1/", AI_API_KEY: "test-key", AI_MODEL: "test-model" };
const paused = (): CaseView => stateExamples().find((c) => c.id === "example-paused")!;
const reply = (content: unknown, status = 200) => async () => Response.json({ choices: [{ message: { content } }] }, { status });
const good = reply(JSON.stringify({ explanation: "The plan makes two changes." }));

async function report(): Promise<ReportView> {
  const service = new FixtureCaseService();
  const planned = await service.createPlan("case-1", ["i2"]);
  await service.approvePlan(planned.plan!.id, planned.plan!.hash, { actor: { email: "admin@example.com" } });
  for (let i = 0; i < 30; i++) await service.get("case-1");
  return service.report("case-1");
}
async function allFacts(): Promise<Facts[]> {
  const service = new FixtureCaseService();
  await service.createPlan("case-1", ["i2"]);
  return [planFacts(await service.get("case-1"))!, pauseFacts(paused())!, reportFacts(await report())];
}

test("facts hold only action names, statuses, counts and reason codes", async () => {
  const view = sampleCase();
  view.plan = { id: "p", version: 1, hash: "h", selectedKeyIds: [], warnings: ["Ask Sample Leaver"], approvedAt: null, approvedBy: "admin@example.com" };
  view.steps = [{ id: "s", itemId: "i4", provider: "github", actionId: "GH4", label: "Fix login", order: 1, state: "paused", reason: "Token of leaver@example.com expired", attempts: 1, nextRunAt: null, updatedAt: view.createdAt }];
  const sent = JSON.stringify([planFacts(view), pauseFacts(view), ...(await allFacts())]);
  for (const secret of ["Sample", "example.com", "Fix login", "old-laptop", "legacy-server", "leaver-gh", "Launch list", "evidence", "Fresh read", "expired"]) {
    assert.ok(!sent.includes(secret), secret);
  }
  assert.equal(pauseFacts(view)!.steps[0]!.reason, "other");
});

test("only the facts shape is accepted", () => {
  assert.equal(factsSchema.safeParse({ kind: "report", closed: 1, stillOpen: 0, unknown: 0, keysKept: 0, notClosed: [], name: "x" }).success, false);
  assert.equal(factsSchema.safeParse({ kind: "plan", steps: [{ action: "Fix login", count: 1 }], keysKept: 0, warningCount: 0 }).success, false);
});

test("there is nothing to explain without a plan or a pause", () => {
  assert.equal(planFacts(sampleCase()), null);
  assert.equal(pauseFacts(sampleCase()), null);
});

test("fixed text covers all three kinds and never calls an open item closed", async () => {
  const [plan, pause, done] = await allFacts();
  assert.match(fixedText(plan!), /6 changes/);
  assert.match(fixedText(pause!), /reconnect/i);
  assert.match(fixedText(done!), /6 items are closed/);
  assert.match(fixedText(done!), /1 item is unknown/);
});

test("without a full AI setup the fixed text is used and nothing is sent", async () => {
  for (const partial of [{}, { AI_BASE_URL: env.AI_BASE_URL }, { AI_MODEL: "m" }]) {
    assert.equal(aiConfig(partial), null);
  }
  const facts = (await allFacts())[0]!;
  const result = await explain(facts, { env: {}, fetcher: async () => { throw new Error("must not be called"); } });
  assert.deepEqual(result, { source: "fixed", text: fixedText(facts) });
});

test("a valid AI reply is used, and only the facts are sent", async () => {
  const facts = (await allFacts())[2]!;
  let url = "", body = "", auth: string | null = null;
  const result = await explain(facts, { env, fetcher: async (u, init) => { url = u; body = String(init.body); auth = new Headers(init.headers).get("authorization"); return good(); } });
  assert.deepEqual(result, { source: "ai", text: "The plan makes two changes." });
  assert.equal(url, "https://ai.invalid/v1/chat/completions");
  assert.equal(auth, "Bearer test-key");
  assert.equal(JSON.parse(body).messages[1].content, userMessage(facts));
});

test("bad AI output, errors and slow replies all fall back to fixed text", async () => {
  const facts = (await allFacts())[0]!;
  const bad = [
    reply("not json"), reply(JSON.stringify({ text: "wrong field" })), reply(JSON.stringify({ explanation: "" })),
    reply(JSON.stringify({ explanation: "x".repeat(801) })), reply(JSON.stringify({ explanation: "ok", verdict: "closed" })),
    reply(null), reply(JSON.stringify({ explanation: "ok" }), 500),
    async () => new Response("<html>"), async () => Response.json({ choices: [] }), async () => { throw new TypeError("offline"); },
  ];
  for (const fetcher of bad) assert.equal((await explain(facts, { env, fetcher })).source, "fixed");
  const slow = (_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
  const started = Date.now();
  assert.equal((await explain(facts, { env, fetcher: slow, timeoutMs: 20 })).source, "fixed");
  assert.ok(Date.now() - started < 2000);
});

test("a fetch that ignores the abort signal still times out", async () => {
  const facts = (await allFacts())[0]!;
  assert.equal((await explain(facts, { env, fetcher: () => new Promise<Response>(() => {}), timeoutMs: 20 })).source, "fixed");
});

test("the screen shows fixed text at once and only labels AI text as AI", async () => {
  const facts = (await allFacts())[0]!;
  const html = renderToStaticMarkup(createElement(Explanation, { facts, request: async () => ({ source: "ai" as const, text: "x" }) }));
  assert.ok(html.includes("Summary"));
  assert.ok(!html.includes("AI explanation"));
});

test("the model gets action names, not codes, and nothing from the case", async () => {
  for (const facts of await allFacts()) {
    const sent = userMessage(facts);
    assert.doesNotMatch(sent, /GH[134]|CL1|AS[12]|Sample|example\.com|Fix login|old-laptop|Launch list/);
    assert.ok(sent.includes(fixedText(facts)));
  }
});
