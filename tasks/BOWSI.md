# Bowsi: Produck and live services

You own everything between ExitProof and the real services. You are also the test admin and successor.

**Start your agent with:**

> I am Bowsi. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BOWSI.md. Help me with P1. Ask before any live write. Never open or print .env.

For later tasks, replace P1 with the next ID.

## P1. Accounts and route probe, 14:15 to 15:45

**You do these by hand:**

- Sign in to Produck and create an API key. If access is blocked at 14:45, tell Navin.
- Create a GitHub organization and private repository. Enable deploy keys under Member privileges.
- Invite Navin to the organization, then grant Admin on the repository, not org Owner.
- Create a fine-grained token owned by the organization for that repository. Give it Administration, Issues and Pull requests write, Metadata read, and organization Members write.
- Create a separate target Clerk development instance with email sign-in and send Navin its sign-up link.
- Create an Asana workspace and a shared project. Invite Navin and add two test tasks for Navin.
- Create two issues in the private repository and assign them to Navin.
- Add provider credentials to Produck Connections. Copy `live.env.example` to `../exitproof-live.env`, outside the repository. Put the Produck key and test IDs there.

**Then:** run `npm run probe`. Use a throwaway deploy key, the target Clerk user and a throwaway Asana task before `npm run probe:write`.

**Done when:** reads and writes are recorded in `docs/PROBE-RESULTS.md` without private data. Never commit `probe-report.json`.

## P2. Prove the two risky actions, 15:45 to 16:30

- Connect Produck to your agent using its quickstart page. Run these removals through Produck and approve each one yourself.
- Navin clones with the test deploy key. Remove Navin from the organization, then Navin clones into a new folder.
- Read the key again and record whether `added_by` remains. Check what happened to assigned issues.
- Test Asana workspace removal and what happens to a task.
- Invite Navin back to both services.

- In `docs/PROBE-RESULTS.md`, describe the exact response fields for status, data and route IDs.
- Save the router's tool descriptions, then merge both files before marking P2 done:

```bash
node --env-file=../exitproof-live.env scripts/describe-router.mjs
git switch -c bowsi/p2
git add docs/PRODUCK-TOOLS.md docs/PROBE-RESULTS.md
git commit -m "P2: record Produck results"
git fetch origin
git merge origin/main
git push origin HEAD:main
git switch main
git pull --ff-only
```

**Done when:** `docs/PRODUCK-TOOLS.md` exists, `docs/PROBE-RESULTS.md` is filled in and the team has made the C1 decision.

## P3. Router client, 16:45 to 17:35

**Files:** `src/router/`, `test/providers/router.test.ts`

- Connect with the installed MCP SDK. Read `docs/PRODUCK-TOOLS.md` and `docs/PROBE-RESULTS.md` before writing `execute` code.
- Keep one fixed allowlist of provider, method and path. Reject everything else.
- Use `search` to resolve a route when a case starts, then reuse its ID. Refresh once if it becomes invalid.
- Use fixed `execute` code. Insert arguments with `JSON.stringify`; never join user text into code.
- Return provider status, data and retry delay. Use a 15-second timeout. Do not retry writes here.
- Remove keys and authorization headers from errors.

**Done when:** a fake router tests success, wrong route, 401, 403, 404, 429, 5xx, timeout and unusual text safely.

## P4. GitHub adapter, 17:35 to 18:35

**Files:** `src/providers/github.ts`, `src/providers/index.ts`, `scripts/live-check.ts`, `test/providers/github.test.ts`

- Implement GH1, GH3 and GH4 with the response rules in `docs/CONTRACTS.md`.
- Read every page of keys and assigned issues. Save a missing `added_by` as `unknown`.
- Check that the successor can be assigned. If not, set the item's `blocker`. Read assignees after writing because GitHub can ignore an invalid assignee.
- Trust 404 only after reading the parent organization or repository.
- Add `scripts/live-check.ts`. It uses `createLiveAdapters()` to check each available connection and list the test leaver's items. It must never write, and must work before the other adapters exist.
- Run the shared tests from `test/core/adapter-contract.ts` with a fake router.

**Done when:** contract tests pass. List one live read as a check by hand.

## P5. Clerk adapter, 18:35 to 19:20

**Files:** `src/providers/clerk.ts`, `src/providers/index.ts`, `test/providers/clerk.test.ts`

- Implement CL1. Match one exact email.
- Report the target state only when the user is banned and has no active sessions.
- Use the target instance, never the instance used for ExitProof sign-in.

**Done when:** contract tests pass. List one live ban, read and unban as a check by hand.

## P6. Asana adapter, 19:20 to 20:15

**Files:** `src/providers/asana.ts`, `src/providers/index.ts`, `test/providers/asana.test.ts`

- Implement AS1 and AS2 for the configured workspace.
- Before planning, require `is_admin` for the connected account.
- Treat an absent or inactive membership as removed only after a trusted workspace read.
- Reassign saved tasks to the successor and read them back.
- If C1 chose project removal, use Barath's updated AS1 contract.

- Require `src/providers/index.ts` to return all available adapters.

**Done when:** contract tests pass. List one live task update as a check by hand.

## P8. Demo reset, 20:15 to 21:15

**Files:** `scripts/demo-reset.ts`

- Restore only the named test user, repository, tasks and issues. Refuse any other target.
- Print each planned change and require a typed confirmation.
- Unban through Produck. List invitations and repository Admin access that a person must restore.

**Done when:** tests with a fake router cover the target check, confirmation and each reset action.

## P7. First live case, 21:30 to 00:00

- Check that `createLiveAdapters()` includes all available services.
- Update the live clone. Start Postgres from `MASTER-GUIDE.md` and create a separate live database once:

```bash
docker exec exitproof-db createdb -U exitproof exitproof_live
node --env-file=../exitproof-live.env --import tsx src/db/migrate.ts
```

- Run these in two terminals; the live file overrides `.env`:

```bash
node --env-file=../exitproof-live.env node_modules/next/dist/bin/next dev
node --env-file=../exitproof-live.env --import tsx worker/index.ts
```

- With Barath and Navin, run one full case through the screens on your computer.
- Record the screen. If later live runs fail, this becomes the video.
- Compare every report row with the service website.

**Done when:** C3 passes and restored test access is confirmed.

## P9. Rehearse the live demo, Jan 1, 09:00 to 11:00

- Navin must be available for the whole task.
- Reset with `node --env-file=../exitproof-live.env --import tsx scripts/demo-reset.ts`. Navin accepts new invitations, gets repository Admin and adds a new deploy key.
- Complete a second live case and compare every report row with the service websites.

**Done when:** C4 passes and the reset steps are clear enough to repeat.

## P10. Record the final live run, Jan 1, 11:00 to 13:00

- Reset again. Navin starts recording the first key clone before the leaver is removed.
- Remove Navin from the organization by hand and record that the old key still clones. Invite Navin back and restore Admin.
- Set `LEASE_SECONDS=20` and `FAULT=crash_after_write:GH3` in the live file. Select exactly one deploy key.
- Record approval, the worker stopping, its restart, recovery and the report. Navin records the final failed clone.
- Hide tokens, emails and browser bookmarks. Clear `FAULT` afterward and send the clips to Navin.
- Revoke all test provider tokens after submission is confirmed.

**Done when:** C5 has clean clips for every live part of the video.
