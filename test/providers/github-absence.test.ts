import assert from "node:assert/strict";
import { test } from "node:test";
import { createGitHubAdapter } from "../../src/providers/github";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";

const key = { actionId: "GH3", params: { owner: "demo", repo: "app", keyId: "123" } } as const;
const member = { actionId: "GH1", params: { org: "demo", username: "Alex" } } as const;
const ok = (data: unknown) => ({ status: 200, data });
function fixture(read: (r: RouterRequest) => RouterResponse, pageSize = 2) {
  const calls: RouterRequest[] = [];
  const router: RouterClient = {
    async call<T>(r: RouterRequest) {
      calls.push(r);
      return read(r) as RouterResponse<T>;
    },
  };
  return { calls, adapter: createGitHubAdapter(router, { org: "demo", repo: "app", pageSize }) };
}

test("GH3 reads every key page using only list routes, even when individual GET would fail", async () => {
  for (const present of [true, false]) {
    const { calls, adapter } = fixture(r => r.route !== "github.key.list" ? { status: 502, data: null }
      : ok({ deploy_keys: r.query?.page === 1 ? [{ id: 11 }, { id: 12 }] : present ? [{ id: 123 }] : [] }));
    assert.equal((await adapter.observe(key)).kind, present ? "not_at_target" : "at_target");
    assert.deepEqual(calls.map(c => [c.route, c.query?.page]), [["github.key.list", 1], ["github.key.list", 2]]);
  }
});

test("GH3 honors continuation hints even on a short page", async () => {
  const { adapter } = fixture(r => r.query?.page === 1
    ? { ...ok([{ id: 1 }]), headers: { Link: '<https://example.invalid/?page=2>; rel="next"' } }
    : ok([{ id: 123 }]));
  assert.equal((await adapter.observe(key)).kind, "not_at_target");
});

test("failed, malformed, partial, repeated and truncated pages cannot establish absence", async () => {
  for (const bad of [{ status: 502, data: [] }, { status: 206, data: [] }, { ...ok([]), truncated: true },
    { ...ok([]), timedOut: true }, ok({ deploy_keys: [], incomplete_results: true }),
    ok({ deploy_keys: [], total_count: 4 }), ok([{ id: " " }]), ok([{ id: 1 }]), ok([{}])]) {
    const { adapter } = fixture(r => r.query?.page === 1 ? ok([{ id: 1 }, { id: 2 }]) : bad);
    assert.equal((await adapter.observe(key)).kind, "inconclusive");
  }
  const { adapter, calls } = fixture(r => ok([{ id: r.query?.page }]), 1);
  assert.equal((await adapter.observe(key)).kind, "inconclusive");
  assert.equal(calls.length, 50);
});

test("GH1 confirms 404 and 5xx with complete members and invitations, comparing usernames without case", async () => {
  for (const status of [404, 500, 502, 503]) {
    for (const hit of ["github.member.list", "github.invitation.list", "neither"]) {
      const { calls, adapter } = fixture(r => r.route === "github.member.get" ? { status, data: null }
        : ok(r.query?.page === 1 ? [{ login: "other" }, { login: "third" }] : r.route === hit ? [{ login: "aLeX" }] : []));
      assert.equal((await adapter.observe(member)).kind, hit === "neither" ? "at_target" : "not_at_target");
      assert.equal(calls.length, 5);
      assert.ok(calls.every(c => c.pathParams?.org === "demo"));
    }
  }
});

test("GH1 pending is open, unknown membership or incomplete fallback stays inconclusive", async () => {
  assert.equal((await fixture(() => ok({ state: "pending" })).adapter.observe(member)).kind, "not_at_target");
  assert.equal((await fixture(() => ok({ state: "unexpected" })).adapter.observe(member)).kind, "inconclusive");
  for (const route of ["github.member.list", "github.invitation.list"]) {
    for (const bad of [{ ...ok([]), truncated: true }, { status: 503, data: [] }, ok([{ login: null }]), ok([{}])]) {
      const { adapter } = fixture(r => r.route === "github.member.get" ? { status: 502, data: null }
        : r.route === route ? bad : ok([]));
      assert.equal((await adapter.observe(member)).kind, "inconclusive");
    }
  }
});

test("GH1 accepts live Produck details wrapper for invitations and rejects ambiguous envelopes", async () => {
  const okWrapped = fixture(r =>
    r.route === "github.member.get" ? { status: 502, data: null }
      : r.route === "github.member.list" ? ok({ members: [] })
        : ok({ details: [] }));
  assert.equal((await okWrapped.adapter.observe(member)).kind, "at_target");

  const ambiguous = fixture(r =>
    r.route === "github.member.get" ? { status: 502, data: null }
      : r.route === "github.member.list" ? ok({ members: [] })
        : ok({ invitations: [], details: [] }));
  assert.equal((await ambiguous.adapter.observe(member)).kind, "inconclusive");
});
