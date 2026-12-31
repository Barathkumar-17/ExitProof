// ExitProof router probe. Needs Node 20.6+ and no packages.
//   npm run probe          routes + reads (safe)
//   npm run probe:write    also changes TEST data
//
// ../exitproof-live.env (test accounts only):
//   PRODUCK_API_KEY=
//   GITHUB_OWNER=  GITHUB_REPO=  GITHUB_LEAVER=  GITHUB_TEST_KEY_ID=
//   CLERK_TEST_USER_ID=
//   ASANA_WORKSPACE_GID=  ASANA_TEST_TASK_GID=
//   PRODUCK_BODY_FIELD=body        change if the printed schema uses another name
//   PRODUCK_BASE=                  optional, for a mock server
//
// --write deletes GITHUB_TEST_KEY_ID, bans then unbans CLERK_TEST_USER_ID,
// and renames ASANA_TEST_TASK_GID. Use disposable items.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

// Live values stay outside the repository so coding agents never work beside them.
const liveFile = "../exitproof-live.env";
const env = { ...process.env, ...(existsSync(liveFile) ? parseEnv(readFileSync(liveFile, "utf8")) : {}) };
const BASE = env.PRODUCK_BASE || "https://agentic.tryproduck.com/api/v1";
const BODY = env.PRODUCK_BODY_FIELD || "body";
const WRITE = process.argv.includes("--write");
if (!env.PRODUCK_API_KEY) {
  console.error("Set PRODUCK_API_KEY in ../exitproof-live.env first.");
  process.exit(2);
}

// [name, provider, search text, method, path, is it essential?]
const ROUTES = [
  ["repo.get", "github", "repos/get", "GET", "/repos/{}/{}", true],
  ["member.get", "github", "orgs get membership for user", "GET", "/orgs/{}/memberships/{}", true],
  ["member.remove", "github", "orgs remove membership for user", "DELETE", "/orgs/{}/memberships/{}", true],
  ["key.list", "github", "repos list deploy keys", "GET", "/repos/{}/{}/keys", true],
  ["key.get", "github", "repos get deploy key", "GET", "/repos/{}/{}/keys/{}", true],
  ["key.delete", "github", "repos delete deploy key", "DELETE", "/repos/{}/{}/keys/{}", true],
  ["issue.assign", "github", "issues add assignees", "POST", "/repos/{}/{}/issues/{}/assignees", true],
  ["issue.unassign", "github", "issues remove assignees", "DELETE", "/repos/{}/{}/issues/{}/assignees", true],
  ["issue.get", "github", "issues get", "GET", "/repos/{}/{}/issues/{}", true],
  ["issue.list", "github", "issues list for repo", "GET", "/repos/{}/{}/issues", true],
  ["github.me", "github", "users get authenticated", "GET", "/user", true],
  ["user.list", "clerk", "list users", "GET", "/users", true],
  ["user.get", "clerk", "get user", "GET", "/users/{}", true],
  ["session.list", "clerk", "list sessions", "GET", "/sessions", true],
  ["user.ban", "clerk", "ban user", "POST", "/users/{}/ban", true],
  ["user.unban", "clerk", "unban user", "POST", "/users/{}/unban", false],
  ["workspace.members", "asana", "workspace memberships for workspace", "GET", "/workspaces/{}/workspace_memberships", true],
  ["asana.user", "asana", "get a user", "GET", "/users/{}", true],
  ["task.list", "asana", "get multiple tasks", "GET", "/tasks", true],
  ["task.get", "asana", "get task", "GET", "/tasks/{}", true],
  ["task.update", "asana", "update task", "PUT", "/tasks/{}", true],
  ["workspace.remove", "asana", "remove user from workspace", "POST", "/workspaces/{}/removeUser", false],
  ["project.get", "asana", "get a project", "GET", "/projects/{}", true],
  ["project.remove", "asana", "remove members from project", "POST", "/projects/{}/removeMembers", true],
];

const report = { startedAt: new Date().toISOString(), base: BASE, wrote: WRITE, routes: [], calls: [] };
const found = {};
let failures = 0;
const scrub = (v) => JSON.stringify(v ?? null).replaceAll(env.PRODUCK_API_KEY, "<key>").slice(0, 1500);
const shape = (p = "") => p.replace(/^https?:\/\/[^/]+/, "").replace(/^\/(v1|api\/1\.0)(?=\/)/, "")
  .replace(/\{[^}]+\}|:[A-Za-z_]+/g, "{}").replace(/\/$/, "");

async function http(method, path, body) {
  const started = Date.now();
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: { authorization: `Bearer ${env.PRODUCK_API_KEY}`, "content-type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { ok: res.ok, status: res.status, data, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, status: 0, data: String(error), ms: Date.now() - started };
  }
}

async function call(label, name, params, body) {
  const route = found[name];
  if (!route || Object.values(params).some((v) => !v)) {
    console.log(`SKIP  ${label}  (${route ? "missing value in ../exitproof-live.env" : "route not found"})`);
    report.calls.push({ label, skipped: true });
    failures++;
    return;
  }
  // Fill path parameters in order, using the names in this route's own path.
  const names = [...route.path.matchAll(/\{([^}]+)\}|:([A-Za-z_]+)/g)].map((m) => m[1] || m[2]);
  const values = Object.values(params);
  const path_params = Object.fromEntries(names.map((n, i) => [n, values[i]]));
  const r = await http("POST", "/call", { route_id: route.id, path_params, ...(body && { [BODY]: body }) });
  // Produck may wrap a provider error in HTTP 200, so show both levels.
  const inner = r.data?.status ?? r.data?.status_code ?? r.data?.statusCode;
  const ok = r.ok && !(Number(inner) >= 400) && r.data?.ok !== false && r.data?.success !== false && !r.data?.error;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}  router=${r.status} provider=${inner ?? "not shown"} ${r.ms}ms`);
  if (!ok) console.log(`      ${scrub(r.data).slice(0, 300)}`);
  report.calls.push({ label, ok, routerStatus: r.status, providerStatus: inner ?? null, ms: r.ms, response: scrub(r.data) });
}

console.log("\n1. Routes");
for (const [name, provider, query, method, path, essential] of ROUTES) {
  const r = await http("POST", "/search", { query, provider });
  if (r.status === 401 || r.status === 403) {
    console.error(`Produck rejected the key (${r.status}): ${scrub(r.data)}`);
    process.exit(1);
  }
  const list = r.data?.candidates ?? r.data?.routes ?? r.data?.results ?? [];
  const hit = list.find((c) => c.method?.toUpperCase() === method && shape(c.path) === path);
  if (hit) found[name] = { id: hit.route_id ?? hit.routeId ?? hit.id, path: hit.path };
  else if (essential) failures++;
  console.log(`${hit ? "PASS" : essential ? "FAIL" : "MISS"}  ${provider} ${method} ${path}`);
  const schema = hit && method !== "GET" ? (await http("GET", `/routes/${encodeURIComponent(found[name].id)}`)).data : undefined;
  report.routes.push({ name, provider, method, path, essential, status: r.status, match: found[name] ?? null,
    seen: hit ? undefined : list.slice(0, 8).map((c) => `${c.method} ${c.path}`), schema });
}

console.log("\n2. Reads");
const repo = { owner: env.GITHUB_OWNER, repo: env.GITHUB_REPO };
const key = { ...repo, key: env.GITHUB_TEST_KEY_ID };
const clerk = { user: env.CLERK_TEST_USER_ID };
const task = { task: env.ASANA_TEST_TASK_GID };
await call("GitHub repo", "repo.get", repo);
await call("GitHub leaver membership", "member.get", { org: env.GITHUB_OWNER, user: env.GITHUB_LEAVER });
await call("GitHub deploy keys", "key.list", repo);
await call("Clerk user", "user.get", clerk);
await call("Asana workspace members", "workspace.members", { workspace: env.ASANA_WORKSPACE_GID });
await call("Asana project", "project.get", { project: env.ASANA_PROJECT_GID });
await call("Asana task", "task.get", task);

if (WRITE) {
  console.log("\n3. Writes on disposable test data");
  await call("GitHub delete key", "key.delete", key);
  await call("GitHub read deleted key (a FAIL with provider 404 is correct)", "key.get", key);
  await call("Clerk ban", "user.ban", clerk);
  await call("Clerk read: check banned=true in report", "user.get", clerk);
  await call("Clerk unban", "user.unban", clerk);
  await call("Asana rename task", "task.update", task, { data: { name: `ExitProof probe ${Date.now()}` } });
  await call("Asana read: check new name in report", "task.get", task);
}

writeFileSync("probe-report.json", JSON.stringify(report, null, 2));
console.log(`\n${failures} item(s) need review. Details: probe-report.json`);
console.log("The report can contain test names and emails. Do not commit it.");
