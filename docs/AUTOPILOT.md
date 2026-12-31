# Run your agent on autopilot

Autopilot works through your coding tasks without waiting for prompts. It stops only for account work, live tests, team decisions or a problem it cannot fix.

## For each coding task

1. Check that earlier tasks are done on GitHub.
2. Start a new agent with the task and project rules.
3. Run type checks, tests, ownership checks and the web build.
4. Give any failure back to the agent.
5. Start a second new agent to review the work.
6. Commit, merge the latest `main`, check again and push to `main`.
7. Start the next ready task.

If a task waits for a teammate, autopilot checks GitHub every minute and continues when it is ready.

## Set up once

Use Git Bash on Windows. Make a separate clone only for autopilot, in its own parent folder. Do not edit files there while it runs.

```bash
mkdir exitproof-auto
cd exitproof-auto
git clone https://github.com/Barathkumar-17/ExitProof.git
cd ExitProof
npm ci
cp .env.example .env
git config user.name "YOUR_NAME"
git config user.email "YOUR_GITHUB_NOREPLY_ADDRESS"
```

Install and sign in to Claude Code or Codex. Then test it with your own name:

```bash
node scripts/autopilot.mjs barath --test
```

Continue only after `Agent test passed.` For Codex, add `--agent codex` to the test and start commands.

## Start

| Person | Command |
| --- | --- |
| Barath | `node scripts/autopilot.mjs barath` |
| Navin | `node scripts/autopilot.mjs navin` |
| Bowsi | `node scripts/autopilot.mjs bowsi` |

Keep the terminal open. Stop the computer from sleeping and keep it plugged in. Press Ctrl+C to stop. Start the same command again to continue saved or committed work.

If it stopped during an agent run, starting again saves the unfinished files on that task's branch and continues.

## Work only people can do

| Task | Person | What to do |
| --- | --- | --- |
| P1 | Bowsi | Accounts, credentials and Produck route test |
| W1 | Navin | Join test accounts and add the deploy key |
| P2 | Bowsi, with Navin | Live removal test and C1 scope decision |
| P7 | Bowsi, with everyone | First live case |
| P9 | Bowsi, with Navin | Demo reset and second live case |
| P10 | Bowsi, with Navin | Final recorded live run |
| W9 | Navin | Edit the video |
| W10 | Navin | Submit |

After finishing one, open a second terminal in your autopilot folder and mark it done. For example:

```bash
node scripts/autopilot.mjs navin --done W1
```

Never mark a task done early. Teammates' agents will start work that depends on it.

See everyone's progress with your own name:

```bash
node scripts/autopilot.mjs barath --status
```

Autopilot also prints `CHECK BY HAND` items. They are saved in each task's file under `progress/`. Go through them at the next checkpoint.

## At 4:30 PM on December 31

Choose the live scope together using `docs/SCHEDULE.md`. Bowsi saves the results, merges both Produck documents and marks P2 done. Then Bowsi's agent starts the adapters.

## Safety limits

- The agent edits code. The script alone commits and pushes.
- A task must pass every check before it reaches `main`.
- The agent cannot change another person's files or the project rules.
- The script undoes shared contract changes. If the task needs one, the agent reports that it is blocked. This includes packages and protected tests. After all three agree, rerun with `--allow-contract`; it covers one task.
- Claude Code gets a short list of allowed commands. Codex runs in its workspace sandbox.
- Bowsi's live keys stay in `../exitproof-live.env`, outside the repository. Autopilot refuses to start if the Produck key is in `.env`.
- Live writes, account changes, video approval and submission always need a person.

These limits reduce risk. They are not perfect isolation, because project tests can run code written by an agent. Use test accounts only.

## If it stops

| Message | Do this |
| --- | --- |
| Agent stopped early | Check its login and usage limit, then restart. You can switch with `--agent codex` |
| Did not pass checks | Read `.autopilot/TASK.log`, fix the cause and commit |
| Merge conflict | Merge `origin/main` into the task branch with the file owner |
| Blocked on a shared file | Discuss the exact change with both teammates, then use `--allow-contract` |
| Blocked | Ask the named owner for the exact change |
| Cannot reach GitHub | Check the internet; it keeps trying |
| Unsaved changes | Commit or remove files outside a task branch |

`.autopilot/run.log` has the short history. Claude Code may show little text until each run ends.

Do not use an option that skips all permission checks.
