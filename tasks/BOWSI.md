# Bowsi: Produck and live services

You own everything between ExitProof and the real services. You are also the test admin and successor.

**Start your agent with:**

> I am Bowsi. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BOWSI.md. Help me with P1. Ask before any live write. Never open or print .env.

For later tasks, replace P1 with the next ID.

## P1. Accounts and route probe, 13:30 to 14:30

**You do these by hand:**

- Sign in to Produck and create an API key. If access is blocked at 14:00, tell Navin.
- Create a GitHub organization and private repository. Enable deploy keys under Member privileges.
- Invite Navin to the organization, then grant Admin on the repository, not org Owner.
- Create a fine-grained token owned by the organization for that repository. Give it Administration, Issues and Pull requests write, Metadata read, and organization Members write.
- Create a separate target Clerk development instance and an Asana workspace. Invite Navin.
- Add provider credentials to Produck Connections. Put only the Produck key and test IDs in `.env`.

**Then:** run `npm run probe`. Use a throwaway deploy key, the target Clerk user and a throwaway Asana task before `npm run probe:write`.

**Done when:** reads and writes are recorded in `docs/PROBE-RESULTS.md` without private data. Never commit `probe-report.json`.

## P2. Prove the two risky actions, 14:30 to 15:00

- Connect Produck to your agent using its quickstart page. Run these removals through Produck and approve each one yourself.
- Navin clones with the test deploy key. Remove Navin from the organization, then Navin clones into a new folder.
- Read the key again and record whether `added_by` remains. Check what happened to assigned issues.
- Test Asana workspace removal and what happens to a task.
- Invite Navin back to both services.

**Done when:** `docs/PROBE-RESULTS.md` is filled in and the team has made the C1 decision.

## P3. Router client, 15:00 to 17:00

**Files:** `src/router/`, `test/providers/router.test.ts`

- Connect with the installed MCP SDK. Read the live tool descriptions before writing `execute` code.
- Keep one fixed allowlist of provider, method and path. Reject everything else.
- Use `search` to resolve a route when a case starts, then reuse its ID. Refresh once if it becomes invalid.
- Use fixed `execute` code. Insert arguments with `JSON.stringify`; never join user text into code.
- Return provider status, data and retry delay. Use a 15-second timeout. Do not retry writes here.
- Remove keys and authorization headers from errors.

**Done when:** a fake router tests success, wrong route, 401, 403, 404, 429, 5xx, timeout and unusual text safely.

## P4. GitHub adapter, 17:00 to 20:00

**Files:** `src/providers/github.ts`, `src/providers/index.ts`, `test/providers/github.test.ts`

- Implement GH1, GH3 and GH4 with the response rules in `docs/CONTRACTS.md`.
- Read every page of keys and assigned issues. Save a missing `added_by` as `unknown`.
- Check that Bowsi can be assigned. Read assignees after writing because GitHub can ignore an invalid assignee.
- Trust 404 only after reading the parent organization or repository.
- Run the shared tests from `test/core/adapter-contract.ts` with a fake router.

**Done when:** contract tests pass and one approved live read works.

## P5. Clerk adapter, 20:00 to 22:00

**Files:** `src/providers/clerk.ts`, `test/providers/clerk.test.ts`

- Implement CL1. Match one exact email.
- Report the target state only when the user is banned and has no active sessions.
- Use the target instance, never the instance used for ExitProof sign-in.

**Done when:** contract tests pass, then one approved ban, read and unban works on the test user.

## P6. Asana adapter, 22:00 to 00:30

**Files:** `src/providers/asana.ts`, `test/providers/asana.test.ts`

- Implement AS1 and AS2 for the configured workspace.
- Before planning, require `is_admin` for Bowsi's connected account.
- Treat an absent or inactive membership as removed only after a trusted workspace read.
- Reassign saved tasks to Bowsi and read them back.
- If C1 chose project removal, use Barath's updated AS1 contract.

**Done when:** contract tests pass and an approved live task update works.

## P7. First live case, 00:30 to 02:00

- Finish `createLiveAdapters()` with all available services.
- Use `DATA_MODE=database`, `PROVIDER_MODE=live` and `AUTH_MODE=dev`. Start Postgres, then run `npm run dev` and `npm run worker`.
- With Barath and Navin, run one full case through the screens on your computer.
- Compare every report row with the service website.

**Done when:** C3 passes and restored test access is confirmed.

## P8. Demo reset and rehearsal, 07:00 to 11:00

**Files:** `scripts/demo-reset.ts`

- Restore only the named test user, repository, tasks and issues. Refuse any other target.
- Print each planned change and require a typed confirmation.
- Unban through Produck. List invitations and repository Admin access that a person must restore.
- Navin creates a new deploy key after each GH3 run.

**Done when:** C4 passes after a complete reset and second live run.

## P9. Final live run, 11:00 to 14:00

- Run the accepted demo path once with `LEASE_SECONDS=20` and `FAULT=crash_after_write:GH3`.
- Select exactly one deploy key. Clear `FAULT` before the next run.
- Record credits, errors and any mismatch with the report.

**Done when:** the live demo works and the remaining credits cover one more take.

## P10. Record the app, 14:00 to 17:00

- Record the live app and worker restart. Hide `.env`, tokens, emails and browser bookmarks.
- Send clips to Navin. Revoke all test provider tokens after submission is confirmed.

**Done when:** Navin has clean clips for every app section of the video.
