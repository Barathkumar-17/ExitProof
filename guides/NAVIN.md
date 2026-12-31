# Navin's guide

**Your job:** web app, video and submission. You are also the test leaver. Read `MASTER-GUIDE.md` first.

Your agent builds W2 to W8. You do W1, W9 and W10.

## 1. Send these questions now

Post this in the hackathon Discord:

> Hi! We are building an agent on Produck's hosted MCP router. Could you confirm: 1) Can we edit an entry after submitting? 2) Is the Produck plugin or `produck check` required? 3) Do keys saved in Connections work with `execute` and `/api/v1/call`, including DELETE routes? 4) How many credits does each search and call use? 5) If a route does not work, may we call that provider directly?

Share the answers with Barath and Bowsi.

## 2. Finish setup by 14:30

1. Accept the repository invitation.
2. Set up your separate autopilot clone with `docs/AUTOPILOT.md`.
3. Test your agent, then start it:

```bash
node scripts/autopilot.mjs navin --test
node scripts/autopilot.mjs navin
```

Leave that terminal open. Your agent can build W2 while you do W1.

4. Install Docker Desktop.
5. Make a second clone in another parent folder for trying the app. Run `npm ci` and `cp .env.example .env` there.

## 3. W1: set up the test leaver by 15:45

1. Create a Clerk development app for ExitProof admin sign-in. Keep its keys only in the `.env` of your second clone.
2. When Bowsi sends them, accept the GitHub organization and Asana invitations.
3. Sign up in Bowsi's **separate** test Clerk app. Use the same email for Clerk and Asana. Stay signed in.
4. Create a key only for this test. In Git Bash, outside every project folder:

```bash
ssh-keygen -t ed25519 -f ./demo_key -N "" -C "exitproof-test"
```

5. In Bowsi's private test repository, open **Settings → Deploy keys → Add deploy key**. Paste `demo_key.pub`. Leave write access off.
6. Test it with the organization and repository names from Bowsi:

```bash
GIT_SSH_COMMAND="ssh -i ./demo_key -o IdentitiesOnly=yes -o IdentityAgent=none -F /dev/null" git clone git@github.com:ORG/REPO.git clone-test-1
```

Keep `demo_key` private. Never send it to anyone or an AI agent.

When your key clones and Bowsi has marked P1 done, run this in a second terminal in your autopilot folder:

```bash
node scripts/autopilot.mjs navin --done W1
```

Then join Bowsi for P2 until 16:30.

## 4. While your agent works

| Target | Agent task | You check in a second clone |
| --- | --- | --- |
| 15:30 | W2: app and API | The app opens |
| 16:45 | W3: four screens | You can finish a sample case |
| 17:45 | W4: problem states | The three `example-` cases are clear |
| 18:30 | W5: AI explanations | The app still works without an AI key |
| 20:00 | W6: Docker demo | One command starts it with no account |
| 21:15 | W7: design and accessibility | Keyboard use and a 375 px phone width work |
| 22:15 | W8: README | Every claim is true |

To try the screens, use `DATA_MODE=fixture` and run `npm run dev`. After B5, start the local database from `MASTER-GUIDE.md`, run `npm run db:migrate` and use `DATA_MODE=database`. Also run `npm run worker` in another terminal.

An AI key is optional. Without one, the app uses fixed explanations.

## 5. Help with live tests

You must be available for every live run:

- **21:30 tonight:** P7
- **09:00 tomorrow:** P9
- **11:00 tomorrow:** P10

After each reset, accept the invitations again, check that you have repository Admin and add a new deploy key.

During P10, record your screen while the old key works after manual removal. Record it again after ExitProof, when the same key fails. You cannot recreate the first clip later without another reset.

## 6. W9: make the video, 13:00 to 16:30

| Time | Show |
| --- | --- |
| 0:00 to 0:25 | You are removed, but the old key still works |
| 0:25 to 1:10 | ExitProof finds access; Bowsi approves the plan |
| 1:10 to 2:00 | The worker stops, restarts and recovers |
| 2:00 to 2:30 | The report is verified; the same key fails |
| 2:30 to 2:50 | Barath's measured reliability results |
| 2:50 to 2:58 | Who it helps and its limits |

Label test faults, time cuts and simulated results. Hide private data. Get approval from Barath and Bowsi, then mark W9 done.

## 7. W10: submit, 17:00 to 18:00

1. Open the repository and video while signed out.
2. Submit them with the write-up.
3. Save the confirmation and send it to both teammates.
4. Mark W10 done.

Find the submission form today, not tomorrow. Check that all three names are on the team entry.
