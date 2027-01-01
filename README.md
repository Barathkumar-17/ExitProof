<div align="center">

![ExitProof: find every way back in, cut it, and prove it is gone](docs/images/hero.png)

[![CI](https://github.com/Barathkumar-17/ExitProof/actions/workflows/ci.yml/badge.svg)](https://github.com/Barathkumar-17/ExitProof/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Barathkumar-17/ExitProof/actions/workflows/codeql.yml/badge.svg)](https://github.com/Barathkumar-17/ExitProof/actions/workflows/codeql.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Node](https://img.shields.io/badge/Node-22%2B-5FA04E?logo=nodedotjs&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-2b1730)](LICENSE)

### [Try the live demo](https://exitproof-xdun.onrender.com)

Simulated services, no sign-in. Choose **Use sample people**. The free host sleeps when idle, so the first visit can be slow.

**[Quick start](#quick-start) · [How it works](#how-it-works) · [Design](#design) · [Safety](#safety-guarantees) · [Reliability](#reliability) · [What is proven live](#live-and-simulated) · [Hackathon](#hackathon) · [Docs](#documentation)**

</div>

## Why

Removing someone's account does not always remove their access. GitHub says so about deploy keys:

> If the user who created the deploy key is removed from the repository, the deploy key will still be active as it isn't tied to the specific user, but rather to the repository.
>
> [GitHub Docs, Managing deploy keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys)

We saw the same on real GitHub on 1 January 2027. We removed a test leaver from our organization by hand, and the private repository returned `404` to them, but their old deploy key still cloned it. In our first live case ExitProof deleted that key, and a clone with it was then refused (matched by the key's label). [Live test results](evidence/live/README.md).

Most offboarding ends at "the request succeeded". ExitProof ends at **a later read that shows the access is gone**, and says `unknown` when it cannot tell.

## How it works

| Step | What happens | Who decides |
| --- | --- | --- |
| **1. Find** | Matches the person across GitHub, Clerk and Asana, and records their access and open work with its original owner. | Uncertain matches need a human |
| **2. Approve** | Builds a fixed, ordered plan. You choose which deploy keys to keep or delete. Nothing has changed yet. | An admin |
| **3. Cut** | A worker removes access, then hands open work to a successor. | Only the approved plan |
| **4. Prove** | A separate verifier reads each service again. Every item ends `closed`, `still_open` or `unknown`. | Evidence only |

```mermaid
flowchart LR
    A[Web app and API] --> B[Case service]
    B --> C[(PostgreSQL)]
    C <--> D[Worker]
    C <--> V[Verifier]
    D --> E[Provider adapters]
    V -. read only .-> E
    E --> S[Simulator]
    E --> P[Produck] --> G[GitHub, Clerk, Asana]
```

## Design

The interface answers one question: **what can this person still reach?**

| Idea | What you see |
| --- | --- |
| One picture per exit | The person stands in a doorway, tied by strings to everything they can reach. Unknowns are dashed, handovers lead to the successor. |
| Green means proven | The door shuts and turns green only when a later read proves everything closed. Green is never used for buttons or progress. |
| Deliberate approval | You hold a button to approve. Nothing irreversible happens on a single stray click. |
| Honest replay | Saved events play at a readable pace, never ahead of what the database holds. |
| Sound | Plucked strings and room sound made in the browser, with one mute switch that is remembered. Sound starts off for people who prefer reduced motion. |
| Works for more people | Status uses words and icons as well as colour, motion stops when the system asks, and phones get a stacked layout and menu. |

Tests check that text colours meet WCAG AA contrast, controls have names and headings do not skip levels. Fonts are Winky Sans and Atkinson Hyperlegible Next, served by the app.

## Beyond one exit

### Ghost scan

Compare who has access with your team list, and start an exit from anything that matches nobody.

![Ghost scan listing five accounts that are not on the team list](docs/images/ghost-scan.png)

### Access paths

See which routes in would survive deleting the account, with the evidence behind each.

![Access paths, showing two deploy keys that survive deleting the account](docs/images/access-paths.png)

Also included:

- **Watch** rechecks closed access and reports anything that returns.
- **Safe key replacement** swaps a deploy key in separately approved steps.
- **Evidence export** produces a signed, or clearly unsigned, case history that can be [verified offline](docs/EVIDENCE.md).
- **Read-only connectors** read another service once an admin approves an exact, checked mapping. AI proposes it; code checks it.

## Quick start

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

Stop with `Ctrl+C`. **`docker compose down -v` deletes all saved demo cases.** Use it before starting the crash demo.

<details>
<summary><b>Test crash recovery</b>: stop the worker in the middle of a write</summary>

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

</details>

## Safety guarantees

| Guarantee | How it is held |
| --- | --- |
| No write without approval | A write needs an approved, current plan. Changing a key choice makes a new plan. |
| No blind retries | After an unclear result the worker reads before it tries again. |
| A success reply is not proof | Only a later read can mark something `closed`. |
| Missing evidence is not success | It is reported as `unknown`. |
| AI cannot act | It explains and drafts. It cannot approve, run, choose a write or change a verdict. |
| Failures stay contained | One failing service does not stop the others. Access is removed before work is handed over. |

The exact rules are in the [specification](docs/SPEC.md) and [contracts](docs/CONTRACTS.md).

## Built on Produck

In live mode, every GitHub, Clerk and Asana call goes through Produck's hosted MCP server, from [one folder](src/router/).

1. **Fixed list.** The code names every route it may use in [an allowlist](src/router/allowlist.ts). AI never picks one for a case.
2. **`search`** finds the Produck route for an allowed call, accepted only if service, method and path match.
3. **`execute`** calls that route ID with checked parameters.
4. **Read first.** A dropped read is repeated once. A write is never repeated by the router.

| Service | What an approved plan can do |
| --- | --- |
| GitHub | Remove organization membership, delete selected deploy keys, reassign open issues and pull requests |
| Clerk | Ban the user and revoke sessions |
| Asana | Remove membership in one private project, reassign open tasks |

## Reliability

Every run below used **simulated services**, on 1 January 2027.

| Check | Result |
| --- | --- |
| Automated tests | 430 of 430 in [CI](https://github.com/Barathkumar-17/ExitProof/actions/runs/53147781884) |
| Full-system fault cases (six faults across four actions) | 24 of 24, no extra writes, no false closures |
| In-memory fault seeds | 10,000 of 10,000 |
| PostgreSQL 17 crash-recovery seeds | 12 of 12 |
| Worker killed right after deleting a key | Restarted once, key deleted once |

Saved output is in [evidence/](evidence/README.md). Method, boundaries and an earlier failure with its fix are in the [reliability report](docs/RELIABILITY.md).

## Live and simulated

The header, or the menu on phones, says whether you are seeing sample data, simulated services or live services.

What has passed against our own test accounts ([probe results](docs/PROBE-RESULTS.md), [live notes](evidence/live/README.md)):

| Service | Passed live | Not proven live |
| --- | --- | --- |
| GitHub | Read the repository, membership and deploy keys. Delete a deploy key, including the old key in the live case. | Remove a member (tried, refused with `403`). Reassign issues (not run). |
| Clerk | Find and read a user. Ban, confirm, unban. | End-to-end sign-out check |
| Asana | Read the private project and find the leaver. Remove the leaver from the project. | Reassign tasks through ExitProof (tried, failed on unclear reads) |

> [!IMPORTANT]
> **The first full live case is partly complete.** The deploy key was deleted, the Clerk user banned and the Asana project member removed, each read back. GitHub refused the organization removal with `403`, because Produck's default GitHub connection does not request the `admin:org` permission, so the case paused, and the Asana task handover failed on unclear reads (fixed in code, not rerun live). No final verified report exists. The connector feature has not read a real service.

## Hackathon

Built for the **[Quackathon](https://hack.produck.dev/quack)**, Produck's online hackathon in India. Submissions close on 1 January 2027 at 8:00 PM IST.

| Detail | |
| --- | --- |
| Project | ExitProof |
| Team | Olympus: Barath, Navin and Bowsi ([who did what](#built-by)) |
| Repository | [github.com/Barathkumar-17/ExitProof](https://github.com/Barathkumar-17/ExitProof) |
| Live demo | [exitproof-xdun.onrender.com](https://exitproof-xdun.onrender.com), simulated services |
| Write-up | [docs/SUBMISSION.md](docs/SUBMISSION.md) |
| How we used Produck | Every live GitHub, Clerk and Asana call goes through its [hosted MCP router](#built-on-produck) |

| What is judged | Where to look |
| --- | --- |
| Working product | [Live demo](https://exitproof-xdun.onrender.com) or the [one-command quick start](#quick-start) |
| Multi-service workflow | [How it works](#how-it-works) and the [first live case](evidence/live/README.md), which is partly complete |
| Reliability | [Results](#reliability) and [saved run output](evidence/README.md) |
| Produck MCP calls | [Call trace](evidence/live/produck-calls.md), with what passed and what failed, and [Produck's own usage record](evidence/screenshots/produck-credit-history.png): 306 connected-app runs, without saying which were MCP |
| Reuse | Not recorded. No replay was run. |

## Development

Requires Node.js 22 or later.

```bash
npm ci
cp .env.example .env    # Windows Command Prompt: copy .env.example .env
npm run check           # types and tests
npm run dev -- -H localhost
```

This uses built-in sample cases. `-H localhost` keeps the app off your network, which matters because `AUTH_MODE=dev` has no sign-in. To use Postgres, set `DATA_MODE=database`, run `npm run db:migrate`, and run `npm run worker` in a second terminal.

**Clerk sign-in:** create a Clerk application, then set `AUTH_MODE=clerk`, `ADMIN_EMAILS` to your sign-in email, `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env`. Restart and open the app as `localhost`.

**AI explanations:** set `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL` to any OpenAI-compatible API. For Groq: `https://api.groq.com/openai/v1` and `openai/gpt-oss-120b`. The Docker demo reads these from `.env` too.

Never commit `.env` or paste keys into a chat.

### Project layout

| Path | Contents |
| --- | --- |
| `app/`, `src/web/` | Screens and API routes |
| `src/services/`, `src/execution/`, `worker/` | Cases, planning, worker and verifier |
| `src/router/`, `src/providers/` | The Produck router and service adapters |
| `src/simulator/` | Simulated services and faults |
| `src/db/` | Schema and migrations |
| `deploy/`, `render.yaml` | The hosted public demo |
| `test/` | Core, provider and web tests |

## Limits

- One GitHub organization and repository, one Clerk instance and one private Asana project.
- Asana workspace membership and task-collaborator access are not checked. A project that is not private is never called closed.
- GitHub outside-collaborator access and copied data are not checked in a case.
- No bulk offboarding or HR triggers.
- The Docker demo has no sign-in. Run it locally with test accounts and dummy data only.

## Documentation

| Document | Contents |
| --- | --- |
| [Specification](docs/SPEC.md) | What ExitProof does and does not do |
| [Contracts](docs/CONTRACTS.md) | API, adapter and verification rules |
| [Decisions](docs/DECISIONS.md) | Design choices and why |
| [Reliability](docs/RELIABILITY.md) | Fault runs, results and test boundaries |
| [Deploy](docs/DEPLOY.md) | Host the simulated public demo on Render |
| [Evidence format](docs/EVIDENCE.md) | Export format and offline verification |
| [Proof](evidence/README.md) | Run outputs and why the product is needed |

## License

[MIT](LICENSE). Fonts and other third-party material are listed in [the notices](THIRD_PARTY_NOTICES.md). See also the [security policy](SECURITY.md).

## Built by

| Person | Work |
| --- | --- |
| **Barath** | Core engine, web design and frontend |
| **Navin** | Web app, API and AI text |
| **Bowsi** | Produck and live services |
