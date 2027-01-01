# ExitProof

ExitProof helps an admin offboard one person across GitHub, Clerk and Asana. Review the proposed changes, choose which deploy keys to delete and approve the plan. ExitProof hands over open work and reads each service again to show which access paths are closed, still open or unknown.

Removing an account is not always enough. A deploy key that person added belongs to the repository, not to them, so it can keep working.

**The Docker demo uses simulated services.** You can try the complete workflow and crash recovery without credentials. All three Produck adapters are implemented. [Live end-to-end verification is pending](#live-and-simulated).

## Run the demo

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). No account or key.

```bash
git clone https://github.com/Barathkumar-17/ExitProof.git
cd ExitProof
docker compose up --build
```

Open [localhost:3000](http://localhost:3000) and follow these steps.

1. Choose **Use sample people**, then **Find their access**.
2. Choose **Cut** for `old-laptop key` and **Keep** for `legacy-server key`. The plan is made for you.
3. Hold **Hold to cut Sample Leaver off** for one second.
4. Watch the run. Expect eight items closed and one unknown. The kept `legacy-server` key has no known creator, so the case finishes as `complete_with_gaps`.
5. Open **See what’s left** for the evidence, or **Watch it again** to replay the saved events.

The picture plays saved events in order, a little after they happened. It never shows a result before the database has it.

Stop with `Ctrl+C`. **`docker compose down -v` deletes all saved demo cases.** Use it before starting the crash demo or when replacing old cases that used Asana workspace removal.

### Test crash recovery

Run the following commands, then repeat the sample case above. The worker crashes immediately after deleting `old-laptop`. Once its claim expires, the restarted worker reads the key list and finishes without deleting the key twice. Expect the same eight closed items and one unknown.

```bash
docker compose down -v
DEMO_FAULT=crash_after_write:GH3 docker compose up --build
```

In PowerShell, use the following commands instead.

```powershell
docker compose down -v
$env:DEMO_FAULT = "crash_after_write:GH3"
docker compose up --build
```

After the test, press `Ctrl+C`. In PowerShell, run `Remove-Item Env:DEMO_FAULT`. Start normally with `docker compose up --build` to clear the fault from the worker.

## How it works

```text
Web app and API  ->  Case service  ->  Postgres  <-  Worker and verifier
                                                        |
                                              Provider adapters
                                         (simulated or via Produck)
```

- **Approval first.** No write runs without an approved, current plan. Changing a key choice makes a new plan.
- **Access before handover**, within each service. One failing service does not stop another.
- **Read before retry.** After an unclear write result, the worker reads before trying again.
- **Independent verification.** Only a later read can establish `closed`. Missing evidence means `unknown`.
- **AI only explains.** It receives action names, statuses, counts and reason codes, never names, emails, titles or evidence. It cannot approve, run or choose anything. Without it, the app shows fixed text.

The exact rules are in [docs/SPEC.md](docs/SPEC.md) and [docs/CONTRACTS.md](docs/CONTRACTS.md).

## Produck

The live adapters use Produck’s MCP `search` and `execute` tools through [the router](src/router/). The [integration tests](test/core/integration.test.ts) exercise the adapters with a fake transport. [Probe results](docs/PROBE-RESULTS.md) document individual live calls.

| Service | What the plan can do |
| --- | --- |
| GitHub | Remove organization membership, delete selected deploy keys and reassign open issues or pull requests |
| Clerk | Ban the user and revoke sessions |
| Asana | Remove membership in one private project and reassign open tasks |

For Asana, the connected user must be active and own the project. ExitProof marks project access `closed` only when a fresh, trusted read confirms that the project is private and the leaver is absent from its member list. A non-private project can never receive a `closed` verdict.

### Connect another service (read-only)

The connector API can add a read of one more service. AI proposes which two lists to read and which fields matter. It sees only route IDs and field names, and its reply is data that is checked, never code that is run. Fixed checks then test the draft on made-up replies, and an admin approves that exact version. Scans only read. They never change a service, a case or a verdict.

**In the demo this is simulated.** The only sample service is `atlas`, with a fixed mapping and no AI model. Nothing has been read from a real service through a connector. See the [connector contract](docs/CONTRACTS.md#connectors).

## Reliability

On December 31, 2026, **24 of 24 full-system fault runs passed** on [`76b66e5`](https://github.com/Barathkumar-17/ExitProof/commit/76b66e54caec9f1e1d68fbf219328ade6d554bcf). Six faults were tested across four actions with simulated services. No run produced an extra write or a false closure.

Both clean-clone Docker runs produced eight closed items and one unknown. The crash run recorded one worker restart and one deploy-key deletion. These runs exercised the local API and database. See the [reliability report](docs/RELIABILITY.md) for the fault matrix, an earlier failure and test boundaries.

## Live and simulated

| Part | State |
| --- | --- |
| Web app, approval, worker, recovery, verification | Works with simulated services |
| Clerk sign-in for the admin | Clerk mode requires a signed-in admin. The local Docker demo uses development authentication. |
| AI explanations | Optional. The app uses fixed text when AI is unavailable. |
| Read-only connectors for other services | The API works with the simulated `atlas` sample. The live path was tested only with a fake router and a fake AI service. |
| GitHub, Clerk and Asana through Produck | All eight integration tests passed with a fake transport. A full live case is still pending. |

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

- One GitHub organization and repository, one Clerk instance and one private Asana project.
- Checks exclude Asana workspace membership, access as a task collaborator, GitHub outside-collaborator access and copied data.
- No bulk offboarding or HR triggers. Exits cover GitHub, Clerk and Asana only.
- Run the demo locally with test accounts and dummy data only.

## Team

New here? Read [MASTER-GUIDE.md](MASTER-GUIDE.md). AI agents also follow [AGENTS.md](AGENTS.md).

| Person | Work |
| --- | --- |
| Barath | Core engine and integration |
| Navin | Web app, AI text and submission |
| Bowsi | Produck and live services |
