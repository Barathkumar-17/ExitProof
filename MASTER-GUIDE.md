# ExitProof master guide

For Barath, Navin and Bowsi. Read this first. It tells you what to do, when to do it and what to hand over.

**Deadline:** January 1, 8:00 PM IST, according to the kickoff slides. Aim to submit by 6:30 PM. All times below are IST.

## What we are building

When someone leaves a company, removing their account does not always remove their access. A GitHub deploy key they created can keep working.

ExitProof finds a leaver's access in GitHub, Clerk and Asana. It removes that access after approval, hands over their work and checks that each path is closed. It recovers safely if something fails halfway.

**The moment judges should remember:** a removed person's old key still copies private code. After ExitProof runs, the same key fails.

## Who does what

| Person | Owns | Task file | Test role |
| --- | --- | --- | --- |
| Barath | Database, planner, worker, verifier, merging | `tasks/BARATH.md`, B1 to B8 | None |
| Navin | Screens, API routes, sign-in, AI text, Docker, README, video | `tasks/NAVIN.md`, W1 to W10 | Leaver |
| Bowsi | Produck, GitHub, Clerk, Asana, demo reset | `tasks/BOWSI.md`, P1 to P10 | Admin and successor |

## Start here

### 1. Barath publishes the repository

Create an empty public GitHub repository. Then run this inside the `exitproof` folder, using your repository address:

```bash
git init -b main
git add -A
git commit -m "B1: add team foundation"
git remote add origin https://github.com/OWNER/REPOSITORY.git
git push -u origin main
```

Add Navin and Bowsi as collaborators, then send them the link.

### 2. Everyone sets up

Install Node.js 22 or later and Git. Barath and Bowsi also need Docker before the worker is used. Navin needs it by W6.

```bash
git clone https://github.com/OWNER/REPOSITORY.git
cd REPOSITORY
npm ci
cp .env.example .env
npm run check
```

You should see 34 passing tests and `Owners OK`. If not, tell Barath before starting.

### 3. Start your AI agent

Open the project folder in Claude Code, Codex or a similar tool. Paste the starting prompt from your section below.

## How to work with your agent

1. Give it one task ID at a time.
2. Read its plan before it edits files.
3. Let it finish the task's "Done when" list.
4. Try the result yourself. Do not rely only on its summary.
5. Merge, then start a new chat for the next task.

**To continue with the next task:**

> I am NAME. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md and my task file. Start TASK ID. Stop when its Done when list passes and show me how to check it.

**When something fails:**

> TASK ID is failing. Here is the exact error with private values removed. Find the cause before editing. Fix only files I own, add a test and run npm run check.

**When you need another person's file changed:**

> Do not edit that file. Write a short message to its owner with the file, exact change and reason.

## Barath's path

**Start with:**

> I am Barath. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BARATH.md. Start B1. Stop when its Done when list passes and show me the result.

| Time | Do | Hand over |
| --- | --- | --- |
| 13:15 to 13:30 | B1: publish the repository | Repository link to both |
| 13:30 to 15:45 | B2: database store | None |
| 15:45 to 17:00 | B3: planner | None |
| 17:00 to 18:30 | B4: worker and verifier | None |
| 18:30 to 20:00 | B5: real case service | Tell Navin to use `DATA_MODE=database` |
| 20:00 to 02:00 | B6: connect Bowsi's services | Working live build for P7 |
| 07:00 to 14:00 | B7: 24 full-system fault runs | `docs/RELIABILITY.md` to Navin |
| 14:00 to 17:00 | B8: fix blockers and test a clean copy | Approval of README and video claims |

You have the most work before 20:00. At 17:00, ask Bowsi to review the worker if B4 has not started.

You also lead every checkpoint and are the only person who edits shared contracts.

## Navin's path

**Start with:**

> I am Navin. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/NAVIN.md. Start W1. Stop when its Done when list passes and show me the result.

| Time | Do | Hand over |
| --- | --- | --- |
| 13:30 to 14:15 | W1: ask organisers, join test accounts, add deploy key | Tell Bowsi the leaver is ready |
| 14:15 to 17:00 | W2: app shell, sign-in and API routes; join Bowsi at 14:30 for P2 | None |
| 17:00 to 20:00 | W3: four working screens | Screens to Barath for C2 |
| 20:00 to 22:30 | W4: status, pause and recovery screens | None |
| 22:30 to 00:30 | W5: AI explanations | None |
| 00:30 to 02:00 | W6: Docker demo; join P7 | One-command demo to Barath |
| 07:00 to 11:00 | W7: finish design and accessibility | None |
| 11:00 to 14:00 | W8: browser test and README | README to both for review |
| 14:00 to 17:00 | W9: video | Final video to both for approval |
| 17:00 to 18:30 | W10: submit | Submission proof to both |

Build with the included sample data. You do not need to wait for Barath or Bowsi until C2.

Keep the test SSH private key on your computer. Do not send it to anyone or paste it into an AI chat.

## Bowsi's path

**Start with:**

> I am Bowsi. Read AGENTS.md, docs/SPEC.md, docs/CONTRACTS.md, docs/SCHEDULE.md and tasks/BOWSI.md. Help me with P1. Ask before any live write. Never open or print .env.

| Time | Do | Hand over |
| --- | --- | --- |
| 13:30 to 14:30 | P1: accounts, Produck and route test | Invitations to Navin |
| 14:30 to 15:00 | P2: test removal and the old key | Pass or fail result to both |
| 15:00 to 17:00 | P3: Produck router client | None |
| 17:00 to 20:00 | P4: GitHub adapter | GitHub code to Barath |
| 20:00 to 22:00 | P5: Clerk adapter | Clerk code to Barath |
| 22:00 to 00:30 | P6: Asana adapter | Asana code to Barath |
| 00:30 to 02:00 | P7: first live case with everyone | Live result to both |
| 07:00 to 11:00 | P8: demo reset and rehearsal | Repeatable demo |
| 11:00 to 14:00 | P9: final live run | Confirmed demo steps |
| 14:00 to 17:00 | P10: record the app | Clean clips to Navin |

P1 and P2 matter most today. They decide whether this project can continue.

Only your computer uses live services. Use throwaway items for `npm run probe:write`; it changes real test data.

## The seven checkpoints

Stop your own work and join the others at each time.

| Time | Checkpoint | Check together |
| --- | --- | --- |
| Dec 31, 13:30 | C0 | The project passes on all three computers |
| 15:00 | C1 | Produck, all services and the deploy key test work |
| 20:00 | C2 | A simulated case works from screen to report, even after a restart |
| Jan 1, 02:00 | C3 | One live case works through the screens |
| 11:00 | C4 | The live report is correct and the demo can be repeated |
| 14:00 | C5 | All 24 full-system fault runs pass; no new features after this |
| 17:00 | C6 | README, write-up and video are ready |

Submission itself is C7, at 18:30. Sleep from 02:00 to 07:00.

At C1, use the go/no-go table in `docs/SCHEDULE.md`. If GitHub writes fail through Produck and organisers do not allow another method, stop this project.

## Settings for each computer

| Setting | Barath | Navin | Bowsi |
| --- | --- | --- | --- |
| `DATA_MODE` | `database` after B5 | `fixture`, then `database` after B5 | `database` from P7 |
| `PROVIDER_MODE` | `simulated` | `simulated` | `live` from P7 |
| `AUTH_MODE` | `dev` | `dev`, then test `clerk` | `dev` |

Before Navin's Docker setup is ready, start a local database with:

```bash
docker run --name exitproof-db -e POSTGRES_USER=exitproof \
  -e POSTGRES_PASSWORD=exitproof -e POSTGRES_DB=exitproof \
  -p 5432:5432 -d postgres:17
```

This matches `DATABASE_URL` in `.env.example`. After Barath merges B2, run `npm run db:migrate`. Stop this container before starting Docker Compose on the same port.

## Save and merge your work

Start each task from the latest `main`. This example is for Navin's W2:

```bash
git switch main
git pull
git switch -c navin/w2
```

When the task is done:

```bash
npm run check
git add -A
git commit -m "W2: add app shell and API"
git fetch origin
git merge origin/main
npm run check
git push -u origin navin/w2
```

Open a pull request on GitHub and merge it when the check passes. Navin also runs `npm run build` after changing the app.

If Git reports a conflict in a file you do not own, stop and ask its owner. If a check says you changed someone else's file, undo that change and send them a message.

## Messages to use

**Task finished:**

> TASK ID is merged. It now does RESULT. Check it by STEPS. Still open: NOTHING or ISSUE.

**Blocked for 20 minutes:**

> I am blocked on TASK ID. Expected: RESULT. Actual: ERROR. I tried: STEPS. I need: PERSON to DO THIS.

**Contract change:**

> I need a change in FILE. Exact change: CHANGE. Reason: REASON. It affects: PEOPLE.

## Rules for all three

1. Never share or commit `.env`, tokens, passwords or private keys.
2. Use only our agreed test accounts and dummy data.
3. Do not edit another person's files.
4. Do not call something "closed" until a fresh read proves it.
5. Do not add features after 14:00 on January 1.
6. Put only measured results in the README and video.
7. Ask for help after 20 minutes, not two hours.

## Final submission check

- [ ] Public repository opens while signed out
- [ ] A clean copy runs by following the README
- [ ] Video is under three minutes and has no private data
- [ ] Write-up explains how we use Produck `search` and `execute`
- [ ] Reliability numbers match `docs/RELIABILITY.md`
- [ ] Known limits are listed
- [ ] `produck check` is included if organisers require it
- [ ] Barath, Navin and Bowsi have approved the final version
- [ ] Submission confirmation is saved
- [ ] Bowsi has revoked the test tokens after confirmation

## Which file to open

| Need | File |
| --- | --- |
| Your detailed steps | Your file in `tasks/` |
| Exact product rules | `docs/SPEC.md` |
| How the three parts connect | `docs/CONTRACTS.md` |
| Checkpoints and fallback choices | `docs/SCHEDULE.md` |
| Why we made a choice | `docs/DECISIONS.md` |
| Rules for AI agents | `AGENTS.md` |

This guide is the overview. If it differs from a more detailed file, follow the detailed file and tell Barath.
