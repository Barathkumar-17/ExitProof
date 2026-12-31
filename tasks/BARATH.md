# Barath: core engine and integration

You own cases, planning, the queue, recovery and verification. You also run each checkpoint.

**Start your agent with:**

> I am Barath. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BARATH.md. Start B1. Stop when its Done when list passes and show me the result.

For later tasks, replace B1 with the next ID.

## B1. Publish the repository, 13:15 to 13:30

- In this folder, run `git init -b main`, `git add -A` and `git commit -m "B1: add team foundation"`.
- Create one public GitHub repository and push `main` to it.
- Add Bowsi and Navin. Protect `main` from force-pushes.
- Tell both teammates to clone it, run `npm ci`, copy `.env.example` to `.env`, and run `npm run check`.

**Done when:** C0 passes and `.env` is not tracked.

## B2. Database store, 13:30 to 15:45

**Files:** `src/db/`, `test/core/store.test.ts`

- For a local database, use the Docker command in `MASTER-GUIDE.md`.
- Add a `pg` pool, a transaction helper and a migration command. Add `db:migrate` to `package.json`.
- Implement `StepStore`, claiming through `src/db/claim.sql`, and job claims with the same lease rules.
- Save an attempt before a write and its outcome after it. Save state changes and events together.
- Reject every save from an expired or replaced lease.

**Done when:** tests cover approval, dependencies, expired and lost leases, attempts and rollback. Existing recovery tests still pass.

## B3. Planner, 15:45 to 17:00

**Files:** `src/services/planner.ts`, `test/core/planner.test.ts`

- Write a pure function. It receives discovered items, selected keys, matches and connection checks.
- Return ordered steps, dependencies, warnings, blockers and the hash defined in `docs/CONTRACTS.md`.
- Apply every planner rule in `docs/SPEC.md`.

**Done when:** each rule has a test, and the same input always gives the same hash.

## B4. Worker and verifier, 17:00 to 18:30

**Files:** `worker/index.ts`, `src/execution/`, `src/services/`

- Build one loop that claims a job or step, runs it and handles shutdown safely.
- Discovery checks connections, matches people, reads items and saves snapshots.
- Select simulated or live adapters from `PROVIDER_MODE`. Apply `FAULT` through `withFault`.
- For `crash_after_write`, exit the process without cleanup.
- Give the verifier only `StateReader`. Schedule rechecks after 5, 15 and 60 seconds as jobs.

**Done when:** a simulated case finishes, and killing the worker after a write causes no second write.

## B5. Case service, 18:30 to 20:00

**Files:** `src/services/`

- Implement every `CaseService` method against Postgres. Follow the status table exactly.
- Return data accepted by the Zod schemas in `src/core/api.ts`.
- Update `getCaseService()` so `database` uses this service. Keep `fixture` working.

**Done when:** C2 passes with Navin's screens and simulated services.

## B6. Live integration, 20:00 to 02:00

- Merge Bowsi's adapters one service at a time. Do not add service-specific exceptions to core code.
- Test pause, resume by service, skip and independent failures.
- Review Navin's approval and API code for server-side checks.
- Join Bowsi and Navin for P7 from 00:30.

**Done when:** C3 passes.

## B7. Full-system reliability, 07:00 to 14:00

**Files:** `test/core/full-system.test.ts`, `docs/RELIABILITY.md`

- Run six faults across GH1, GH3, CL1 and AS1 through the database, worker and verifier.
- Restart the worker for the crash case. Check verdict, write count and final state.
- The current 24 fault tests cover the executor with memory storage. Do not present them as these full-system runs.
- Save the command, date, commit and actual results, including failures.

**Done when:** 24 of 24 have the expected result, with no extra writes after a successful write and no false `closed` result.

## B8. Freeze and review, 14:00 to 17:00

- Fix release-blocking bugs only.
- Check README claims against code and results.
- Follow the README from a clean clone without help.

**Done when:** a clean clone runs the simulated demo.
