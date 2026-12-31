# Barath: core engine and integration

You own cases, planning, the queue, recovery and verification. You also run each checkpoint.

**Start your agent with:**

> I am Barath. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BARATH.md. Start B2. Stop when its Done when list passes and show me the result.

For later tasks, replace B2 with the next ID.

## B1. Publish the repository (done)

The repository is at https://github.com/Barathkumar-17/ExitProof.

## B2. Database store, 14:30 to 15:30

**Files:** `src/db/`, `test/core/store.test.ts`

- For a local database, use the Docker command in `MASTER-GUIDE.md`.
- Add a `pg` pool, a transaction helper and `src/db/migrate.ts`. Running the migration twice must be safe. `npm run db:migrate` already calls that file.
- Implement `StepStore`, claiming through `src/db/claim.sql`, and job claims with the same lease rules.
- Save an attempt before a write and its outcome after it. Save state changes and events together.
- Reject every save from an expired or replaced lease.

**Done when:** tests cover approval, dependencies, expired and lost leases, attempts and rollback. Existing recovery tests still pass.

## B3. Planner, 15:30 to 16:15

**Files:** `src/services/planner.ts`, `test/core/planner.test.ts`

- Write a pure function. It receives the case ID, plan version, discovered items, selected keys, matches and connection checks.
- Return ordered steps, dependencies, warnings, blockers and the hash defined in `docs/CONTRACTS.md`.
- Apply every planner rule in `docs/SPEC.md`.

**Done when:** each rule has a test, and the same input always gives the same hash.

## B4. Worker and verifier, 16:15 to 17:45

**Files:** `worker/index.ts`, `src/execution/`, `src/services/`

- Build one loop that claims a job or step, runs it and handles shutdown safely.
- If discovery fails, save a clear blocker and return the case to `awaiting_approval`, so a person can try again.
- Discovery checks connections, matches people, reads items and saves snapshots.
- In simulated mode, load the case's world from `simulator_worlds` and save it after every write. Without this, a restarted worker repeats writes.
- Select simulated or live adapters from `PROVIDER_MODE`. Apply `FAULT` through `withFault`.
- For `crash_after_write`, exit the process without cleanup.
- Give the verifier only `StateReader`. Schedule rechecks after 5, 15 and 60 seconds as jobs.

**Done when:** a simulated case finishes, and killing the worker after a write causes no second write.

## B5. Case service, 17:45 to 19:00

**Files:** `src/services/`

- Implement every `CaseService` method against Postgres. Follow the status table exactly.
- Return data accepted by the Zod schemas in `src/core/api.ts`.
- Update `getCaseService()` so `database` uses this service. Keep `fixture` working.

**Done when:** an automated test runs a simulated case from create to report. The team checks C2 with Navin's screens.

## B7. Full-system reliability, 19:00 to 20:15

**Files:** `test/core/full-system.test.ts`, `docs/RELIABILITY.md`

- This uses simulated services and does not wait for B6 or live accounts.
- Run six faults across GH1, GH3, CL1 and AS1 through the database, worker and verifier.
- Restart the worker for the crash case. Check verdict, write count and final state.
- The current 24 fault tests cover the executor with memory storage. Do not present them as these full-system runs.
- Save the command, date, commit and actual results, including failures.

**Done when:** 24 of 24 have the expected result, with no extra writes after a successful write and no false `closed` result.

## B6. Live integration, 20:30 to 21:30

- Merge Bowsi's adapters one service at a time. Do not add service-specific exceptions to core code.
- Test pause, resume by service, skip and independent failures.
- Review Navin's approval and API code for server-side checks.
- Join Bowsi and Navin for P7 at 21:30.

**Done when:** automated tests pass with all three adapters and a fake router. The team checks C3 during P7.

## B8. Freeze and review, Jan 1, 14:00 to 16:30

- Run B7 again on the final code and update `docs/RELIABILITY.md`.
- Fix release-blocking bugs only.
- Check README claims against code and results.
- Follow the README from a clean clone without help.

**Done when:** a clean clone runs the simulated demo.
