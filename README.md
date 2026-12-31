# ExitProof

Someone is leaving. ExitProof removes their access across GitHub, Clerk and Asana, hands over their work, and checks that each access path is closed.

Removing an account is not always enough. A deploy key that person added belongs to the repository, not to them, so it can keep working.

**Today this runs with simulated services.** The live GitHub, Clerk and Asana connections are not built yet. See [Live and simulated](#live-and-simulated).

## Run the demo

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). No account or key.

```bash
git clone https://github.com/Barathkumar-17/ExitProof.git
cd ExitProof
docker compose up --build
```

Open `http://localhost:3000`, then:

1. Choose **Offboard someone**, then **Fill in sample people**, then **Find their access**.
2. Choose **Delete** for the `old-laptop` deploy key. Leave `legacy-server` on **Keep**.
3. Choose **Show final list**, then **Approve and remove access**.
4. Read the report: eight items `closed`, and `legacy-server` `unknown` because nobody knows who added it and it was not deleted.

Stop with `Ctrl+C`. Start again from an empty database with `docker compose down -v`.

### Break it on purpose

Crash the worker right after it deletes a key. It restarts, reads first, and does not delete twice.

```bash
docker compose down -v
DEMO_FAULT=crash_after_write:GH3 docker compose up --build
```

In PowerShell: `$env:DEMO_FAULT="crash_after_write:GH3"; docker compose up --build`, then `Remove-Item Env:DEMO_FAULT` afterwards.

The case pauses at that step until the worker's claim on it runs out, then finishes. You can also stop and start the worker while the app stays up: `docker compose stop worker`, then `docker compose start worker`.

## How it works

```text
Web app and API  ->  Case service  ->  Postgres  <-  Worker and verifier
                                                        |
                                              Provider adapters
                                        (simulated today; Produck planned)
```

- **Approval first.** No write runs without an approved, current plan. Changing a key choice makes a new plan.
- **Access before handover**, within each service. One failing service does not stop another.
- **Read before retry.** After an unclear write result, the worker reads before trying again.
- **Proof, not hope.** A successful write is never called closed. Only a later read can do that. Missing evidence is `unknown`.
- **AI only explains.** It receives action names, statuses, counts and reason codes, never names, emails, titles or evidence. It cannot approve, run or choose anything. Without it, the app shows fixed text.

The exact rules are in [docs/SPEC.md](docs/SPEC.md) and [docs/CONTRACTS.md](docs/CONTRACTS.md).

## Produck

The design sends every live GitHub, Clerk and Asana call through Produck's MCP router, using `search` and `execute`, from one folder (`src/router/`). **This part is not built or tested yet.** [docs/PROBE-RESULTS.md](docs/PROBE-RESULTS.md) records what has been checked.

## Reliability

From [docs/RELIABILITY.md](docs/RELIABILITY.md), measured on simulated services:

- Six faults across four actions: 24 of 24 runs passed on commit `03d422e`, in each of three consecutive runs.
- No extra writes and no false closures in those runs.
- A cross-check against PostgreSQL 17 in Docker passed 33 of 33 tests.

These runs do not measure live provider behaviour, wall-clock delays or screen interactions. An earlier revision failed one test; the report explains it.

## Live and simulated

| Part | State |
| --- | --- |
| Web app, approval, worker, recovery, verification | Works with simulated services |
| Clerk sign-in for the admin | Built. Without a session the app refuses access; try a real sign-in with your own keys |
| AI explanations | Optional. Tried with Groq; fixed text without it |
| GitHub, Clerk and Asana through Produck | **Not built yet** |

The header of every page says whether you are seeing sample data, simulated services or live services.

## Develop

Requires Node.js 22 or later.

```bash
npm ci
cp .env.example .env    # Windows Command Prompt: copy .env.example .env
npm run check           # types, tests and file ownership
npm run dev -- -H localhost
```

This uses built-in sample cases. `-H localhost` keeps the app off your network, which matters because `AUTH_MODE=dev` has no sign-in. To use Postgres, set `DATA_MODE=database`, run `npm run db:migrate`, and run `npm run worker` in a second terminal.

**Clerk sign-in:** create a Clerk application, then set `AUTH_MODE=clerk`, `ADMIN_EMAILS` to your sign-in email, `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env`. Restart and open the app as `localhost`.

**AI explanations:** set `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL` to any OpenAI-compatible API. For Groq: `https://api.groq.com/openai/v1` and `openai/gpt-oss-120b`. The Docker demo reads these from `.env` too.

Never commit `.env` or paste keys into a chat.

## Limits

- One GitHub organization and repository, one Clerk instance and one Asana workspace.
- Outside-collaborator access and copied data are not checked.
- No bulk offboarding, HR triggers or other services.
- A local demo, not a hosted product. Use test accounts and dummy data only.

## Team

New here? Read [MASTER-GUIDE.md](MASTER-GUIDE.md). AI agents also follow [AGENTS.md](AGENTS.md).

| Person | Work |
| --- | --- |
| Barath | Core engine and integration |
| Navin | Web app, AI text and submission |
| Bowsi | Produck and live services |
