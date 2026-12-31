# ExitProof master guide

**For Barath, Navin and Bowsi. Updated December 31 at 2:00 PM IST.** Read this first, then your own guide.

| Person | Your job | Your guide |
| --- | --- | --- |
| Barath | Core engine, reliability tests and team lead | `guides/BARATH.md` |
| Navin | Web app, video, submission and test leaver | `guides/NAVIN.md` |
| Bowsi | Produck, live services and test admin | `guides/BOWSI.md` |

## Where we are

- **Done:** the project plan, shared interfaces, simulated services, sample data and repository.
- **Repository:** https://github.com/Barathkumar-17/ExitProof
- **Not proven yet:** Produck login, live writes, Asana removal and the old deploy key test.
- **Next:** finish setup by 14:30, then start autopilot.

## What we are building

Removing an employee's account does not always remove their access. For example, a GitHub deploy key they created can keep working.

ExitProof finds a leaver's access in GitHub, Clerk and Asana. After approval, it removes access, hands over their work and checks that each path is closed. It also recovers safely if it stops halfway.

**The demo:** Navin is removed from GitHub, but an old key still copies private code. ExitProof finds and removes that key. We stop the worker halfway, restart it and show that it finishes correctly. The old key then fails.

Judges look for a working product, several real services used through Produck, and clean handling of errors.

## Deadline

**January 1 at 8:00 PM IST. This is confirmed.** We aim to submit by 6:00 PM.

## How we work

Each person runs an AI agent on autopilot. For each coding task it:

1. builds the task and its tests;
2. fixes any failed check;
3. starts a second agent to review the work;
4. merges it into `main` after every check passes;
5. starts the next ready task.

If it needs a teammate's work, it waits and continues by itself. People handle accounts, live tests, decisions, recording and submission.

Setup and fixes are in `docs/AUTOPILOT.md`.

## Folders and local database

Everyone uses two separate copies of the project, in different parent folders:

| Folder | Use |
| --- | --- |
| `exitproof-auto/ExitProof` | Autopilot only. Do not edit it by hand. |
| Your normal or live copy | Trying the app and doing work by hand |

Before trying new work in the second copy, run:

```bash
git switch main
git pull --ff-only
npm ci
```

Install Docker Desktop before C2. Start the local database once:

```bash
docker run --name exitproof-db -e POSTGRES_USER=exitproof -e POSTGRES_PASSWORD=exitproof -e POSTGRES_DB=exitproof -p 5432:5432 -d postgres:17
```

Later, use `docker start exitproof-db`. Stop it with `docker stop exitproof-db` before starting the Docker demo. After B2 reaches `main`, prepare the tables with `npm run db:migrate`.

## Today and tomorrow

Agent times are estimates. Human meeting times are fixed unless we agree to move them.

| Time | Barath | Navin | Bowsi |
| --- | --- | --- | --- |
| 14:00 to 14:30 | Push update; set up autopilot | Send Produck questions; set up autopilot | Set up autopilot; start Produck login |
| 14:30 to 16:30 | Agent: B2, B3 | You: W1. Agent: W2, W3 | You: P1, P2 |
| **16:30** | **C1: choose live scope** | **C1** | **C1** |
| 16:45 to 20:15 | Agent: B4, B5, B7 | Agent: W3 to W6 | Agent: P3 to P6 |
| **20:15** | **C2: test simulated flow** | **C2** | **C2** |
| 20:30 to 21:30 | Agent: B6 | Agent: W7, W8 | Agent: P8; prepare live run |
| 21:30 to 00:00 | Join P7 | Join P7 | Lead P7: first live case |
| **Midnight** | **C3: live case recorded** | **C3** | **C3** |
| By 02:00 | Sleep | Sleep | Sleep |
| Jan 1, 09:00 to 11:00 | Fix issues | Join P9 | Lead P9: second live case |
| 11:00 to 13:00 | Fix issues | Join P10 and record key test | Lead P10: final recording |
| 13:00 to 16:30 | B8: final test | W9: video | Review claims and video |
| **16:30** | **C6: everything ready** | **C6** | **C6** |
| 17:00 to 18:00 | Review | W10: submit | Review |

New features stop at 14:00 on January 1. The last two hours before 20:00 are only for problems.

## Who waits for whom

| Person | Needs | From |
| --- | --- | --- |
| Navin | Invitations and test Clerk link, about 15:15 | Bowsi, P1 |
| Bowsi | Leaver accounts and test key by 15:45 | Navin, W1 |
| Navin's Docker task | Real case service, about 19:00 | Barath, B5 |
| Barath's live integration | Three live adapters, about 20:15 | Bowsi, P6 |
| Everyone's live run | B6, W4 and P6, by 21:30 | All |
| Navin's README | Reliability results, about 20:15 | Barath, B7 |
| Navin's video | Live clips by 13:00 | Bowsi, P10 |

## Rules

1. Edit only your own files. The ownership check enforces this.
2. Never share or commit keys, passwords or `.env` files. Bowsi's live keys stay outside the project.
3. Never paste keys or private data into an AI chat.
4. Use only our test accounts and dummy data.
5. Do not mark a task done early. Other agents will build on it.
6. Do not edit the autopilot folder while it runs. Use a second clone to try the app.
7. A shared contract changes only after all three agree.
8. Say "closed" only after a fresh check proves it.
9. If you are stuck for 20 minutes, message the team.

## Message formats

**Done:** `TASK is done. Result: ___. Still open: ___.`

**Stuck:** `Stuck on TASK. Expected: ___. Got: ___. I need PERSON to ___.`

Remove keys, emails and private data before sending an error.

## Ready to submit

- [ ] The public repository opens while signed out
- [ ] A clean copy runs by following the README
- [ ] The simulated demo needs no account
- [ ] Live and simulated results are labelled
- [ ] The video is under three minutes and shows no private data
- [ ] The write-up explains `search` and `execute` through Produck
- [ ] `produck check` is included if organisers require it
- [ ] A secret scan finds no keys in Git history
- [ ] All three people approve the final version
- [ ] Navin saves the submission confirmation
- [ ] Bowsi then revokes the test tokens

## Other files

| Need | File |
| --- | --- |
| Checkpoints, late-work choices and smaller scope | `docs/SCHEDULE.md` |
| Autopilot setup and errors | `docs/AUTOPILOT.md` |
| Exact product rules | `docs/SPEC.md` |
| How code connects | `docs/CONTRACTS.md` |
| Detailed work for agents | `tasks/` |
