# Navin: web app, AI text and submission

You own what users and judges see. You are also the test leaver.

**Start your agent with:**

> I am Navin. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/NAVIN.md. Start W1. Stop when its Done when list passes and show me the result.

For later tasks, replace W1 with the next ID. Keep `DATA_MODE=fixture` until B5 is merged.

## W1. Test leaver setup, 14:30 to 15:45

**You do these by hand.** Autopilot can build W2 at the same time.

- Send the organiser questions in `guides/NAVIN.md` now.
- Create a separate Clerk development app for ExitProof admin sign-in. Put its two keys only in the `.env` of your second clone.
- After Bowsi sends invitations, accept the GitHub organization and Asana invitations.
- Sign up in Bowsi's test Clerk app. Use the same email address for Clerk and Asana, and stay signed in.
- Create a new SSH key pair for the test. Add its public key to the private test repository as a read-only deploy key in the GitHub website.
- Keep the private key on your computer. Never send it to Bowsi or an AI agent.

**Done when:** Bowsi can see you in all three services, and your test key clones the private repository.

## W2. App shell, sign-in and API, 14:30 to 15:30

**Files:** `proxy.ts`, `app/`, `src/web/`, `test/web/`

- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. This version is newer than many AI models know.
- Do not upgrade packages or turn on `agentRules` or `agentUpgrade`; they edit `AGENTS.md`.
- Clerk needs `proxy.ts` beside `app/`. Use the current guide in the installed package. In `dev` mode, the app must work without Clerk keys.
- Implement `AUTH_MODE` and the `ADMIN_EMAILS` check. Refuse `dev` in production.
- Build every endpoint in `docs/CONTRACTS.md`. Call only `getCaseService()`.
- Validate bodies with the shared schemas. Use one helper for errors and request IDs.
- Require `Idempotency-Key` for create and approve.

**Done when:** tests cover access denial, bad input, each error status and each route.

## W3. Four working screens, 15:30 to 16:45

- Build Cases, New case, Plan review, and Run and report using sample data.
- Plan review shows account matches, access, owned work, warnings and key choices.
- Changing a key choice creates a new plan. Approve sends the hash shown on that page.
- Poll every two seconds as defined in the contract.
- Poll after confirming an account too, because discovery starts again. Offer "Read access again" while a plan is not approved.

**Done when:** the complete sample flow works. The team checks C2 after B5 is merged.

## W4. Clear status and recovery, 16:45 to 17:45

- Put `still_open` and `unknown` rows first in the report.
- Show evidence and check time without opening a row.
- Use the sample cases named `example-paused`, `example-mixed` and `example-uncertain` to build these states.
- Show attempts, wait time and pause reason. Add Resume for a service and Skip for one paused step.
- Before Skip, explain that the item will still be checked and may remain open.

**Done when:** every status in `src/core/api.ts` has a clear screen state.

## W5. AI explanations, 17:45 to 18:30

**Files:** `src/ai/`, `test/web/ai.test.ts`

- Explain the plan, a paused step and the report in plain language.
- Send only action names, statuses, counts and reasons. Leave out names, emails, task titles and raw evidence.
- Validate structured output. Use fixed text after an error or 8-second timeout.
- Label the text as an AI explanation. Never place it in a verdict or approval field.

**Done when:** the app works with no AI key, bad AI output and a slow AI response.

## W6. Local demo, 19:00 to 20:00

**Files:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`

- Run Postgres, migration, web app and worker in simulated mode with one command. A judge must need no account or key.
- Run the web app in development mode with `AUTH_MODE=dev`. Publish its port only on `127.0.0.1`.
- Use database health checks and environment variables. Copy no secrets into an image.
- Let the worker stop and restart without stopping the app.

**Done when:** configuration tests pass. A person confirms that the simulated flow starts from an empty database.

A public deployment, if added later, must use `AUTH_MODE=clerk`.

## W7. Finish the interface, 20:00 to 21:15

- Check phone and laptop widths, keyboard use, focus, contrast and status announcements.
- Finish loading, empty, partial failure, paused and stale states.
- Remove unused controls and vague labels.

**Done when:** automated accessibility checks that are possible with installed tools pass. A person checks the keyboard flow and 375 px width.

## W8. README and full browser check, 21:15 to 22:15

**Files:** `README.md`, `docs/SUBMISSION.md`

- Explain the problem, setup, design, Produck use, reliability evidence and limits.
- Take reliability numbers only from Barath's `docs/RELIABILITY.md`.
- Test create, approve, recover, report, denied access and expired login in a browser.

- Include the one-command demo, a link to `docs/RELIABILITY.md` and a clear live-versus-simulated section.

**Done when:** the README has no unproven claim. A person repeats the browser test.

## W9. Video, Jan 1, 13:00 to 16:30

- Use the clone clips you recorded during P10. The old key will already be gone.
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

## W10. Submit, Jan 1, 17:00 to 18:00

- Submit the public repository, video and write-up. Include `produck check` only if organisers require it.
- Open every link while signed out. Save proof that the submission was accepted.

**Done when:** C7 passes.
