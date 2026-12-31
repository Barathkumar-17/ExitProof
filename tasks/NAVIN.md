# Navin: web app, AI text and submission

You own what users and judges see. You are also the test leaver.

**Start your agent with:**

> I am Navin. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/NAVIN.md. Start W1. Stop when its Done when list passes and show me the result.

For later tasks, replace W1 with the next ID. Keep `DATA_MODE=fixture` until B5 is merged.

## W1. Access and organiser questions, 13:30 to 14:15

**You do these by hand:**

- Ask organisers about beta access, Connections, DELETE routes, credits, direct API fallback, the deadline and `produck check`.
- Accept Bowsi's GitHub and Asana invitations. Sign up in the target Clerk instance.
- Create a new SSH key pair for the test. Add its public key to the test repository as a read-only deploy key in the GitHub website.
- Keep the private key on your computer. Never send it to Bowsi or an AI agent.
- Join P2 and clone into a new folder each time.

**Done when:** Bowsi has everything needed for P2, and the organiser questions are sent.

## W2. App shell, sign-in and API, 14:15 to 17:00

**Files:** `app/`, `src/web/`, `test/web/`

- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. This version is newer than many AI models know.
- Do not upgrade packages or turn on `agentRules` or `agentUpgrade`; they edit `AGENTS.md`.
- Create a separate Clerk development app for ExitProof admin sign-in.
- Implement `AUTH_MODE` and the `ADMIN_EMAILS` check. Refuse `dev` in production.
- Build every endpoint in `docs/CONTRACTS.md`. Call only `getCaseService()`.
- Validate bodies with the shared schemas. Use one helper for errors and request IDs.
- Require `Idempotency-Key` for create and approve.

**Done when:** tests cover access denial, bad input, each error status and each route.

## W3. Four working screens, 17:00 to 20:00

- Build Cases, New case, Plan review, and Run and report using sample data.
- Plan review shows account matches, access, owned work, warnings and key choices.
- Changing a key choice creates a new plan. Approve sends the hash shown on that page.
- Poll every two seconds as defined in the contract.
- When B5 is merged, switch to `DATA_MODE=database` and test with Barath.

**Done when:** the complete sample flow works, then C2 passes.

## W4. Clear status and recovery, 20:00 to 22:30

- Put `still_open` and `unknown` rows first in the report.
- Show evidence and check time without opening a row.
- Show attempts, wait time and pause reason. Add Resume for a service and Skip for one paused step.
- Before Skip, explain that the item will still be checked and may remain open.

**Done when:** every status in `src/core/api.ts` has a clear screen state.

## W5. AI explanations, 22:30 to 00:30

**Files:** `src/ai/`, `test/web/ai.test.ts`

- Explain the plan, a paused step and the report in plain language.
- Send only action names, statuses, counts and reasons. Leave out names, emails, task titles and raw evidence.
- Validate structured output. Use fixed text after an error or 8-second timeout.
- Label the text as an AI explanation. Never place it in a verdict or approval field.

**Done when:** the app works with no AI key, bad AI output and a slow AI response.

## W6. Local demo, 00:30 to 02:00

**Files:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`

- Run Postgres, migration, web app and worker with one command.
- Use database health checks and environment variables. Copy no secrets into an image.
- Let the worker stop and restart without stopping the app.
- Join P7 from 00:30; finish this task around that run.

**Done when:** the simulated flow works from an empty database, and C3 passes.

Production containers use `AUTH_MODE=clerk`. `AUTH_MODE=dev` is only for `npm run dev`.

## W7. Finish the interface, 07:00 to 11:00

- Check phone and laptop widths, keyboard use, focus, contrast and status announcements.
- Finish loading, empty, partial failure, paused and stale states.
- Remove unused controls and vague labels.

**Done when:** you can complete the flow by keyboard and at 375 px width.

## W8. README and full browser check, 11:00 to 14:00

**Files:** `README.md`, `docs/SUBMISSION.md`

- Explain the problem, setup, design, Produck use, reliability evidence and limits.
- Take reliability numbers only from Barath's `docs/RELIABILITY.md`.
- Test create, approve, recover, report, denied access and expired login in a browser.

**Done when:** C5 passes and the README has no unproven claim.

## W9. Video, 14:00 to 17:00

- Record the deploy key clone before and after ExitProof on your computer.
- Combine those clips with Bowsi's app recording. Use captions and label test faults and time cuts.
- Keep the video under 2:58. End with the user, value and scope.

| Time | Content | Recorded by |
| --- | --- | --- |
| 0:00 to 0:25 | Manual removal; old key still clones | Navin |
| 0:25 to 1:10 | Access found, plan and approval | Bowsi |
| 1:10 to 2:00 | Crash after write, restart and recovery | Bowsi |
| 2:00 to 2:30 | Verified report; same key now fails | Bowsi and Navin |
| 2:30 to 2:50 | Actual reliability results | Bowsi |
| 2:50 to 2:58 | User, value and scope | Navin |

**Done when:** Barath and Bowsi approve the claims and no private data is visible.

## W10. Submit, 17:00 to 18:30

- Submit the public repository, video and write-up. Include `produck check` only if organisers require it.
- Open every link while signed out. Save proof that the submission was accepted.

**Done when:** C7 passes.
