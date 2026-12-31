# Bowsi's guide

**Your job:** Produck and the live services. You are also the test admin and successor. Read `MASTER-GUIDE.md` first.

Your agent builds P3 to P6 and P8. You do P1, P2, P7, P9 and P10. Live services run only on your computer.

**P1 and P2 come first.** The rest of the live work waits for them.

## 1. Finish setup by 14:30

1. Try to sign in to Produck. If access is blocked, tell Navin immediately.
2. Accept the repository invitation.
3. Set up your separate autopilot clone with `docs/AUTOPILOT.md`.
4. Make a second clone in another parent folder for live tests:

```bash
mkdir exitproof-live
cd exitproof-live
git clone https://github.com/Barathkumar-17/ExitProof.git
cd ExitProof
npm ci
cp .env.example .env
cp live.env.example ../exitproof-live.env
git config user.name "Bowsi"
git config user.email "YOUR_GITHUB_NOREPLY_ADDRESS"
```

Put live values only in `../exitproof-live.env`. Never open that file in an AI tool.

5. Install and open Docker Desktop, then start the local database from `MASTER-GUIDE.md`.
6. In your autopilot folder, test and start your agent:

```bash
node scripts/autopilot.mjs bowsi --test
node scripts/autopilot.mjs bowsi
```

It waits for P2, then starts P3 by itself.

## 2. P1: accounts and Produck, by 15:45

**GitHub**

1. Create a free organization and a private repository with one small file.
2. In the organization, open **Settings → Member privileges** and enable deploy keys.
3. Invite Navin. After Navin accepts, give Navin Admin on this repository, not organization Owner.
4. Create two issues and assign them to Navin.
5. Create a fine-grained token owned by the organization for this repository:
   - Repository: Administration, Issues and Pull requests write; Metadata read
   - Organization: Members write

**Clerk**

1. Create a **development** app with email sign-in. Do not use Navin's admin sign-in app.
2. Send Navin its sign-up link.

**Asana**

1. Create a workspace and shared project. You must be its admin.
2. Invite Navin and assign two test tasks to Navin.
3. Create a personal access token.

**Produck**

1. Create an API key and put it in the live file.
2. Add the GitHub, Clerk and Asana credentials under Connections.
3. Fill in the IDs in the live file.
4. In your live clone, run:

```bash
npm run probe
```

If it finds the routes, prepare a throwaway GitHub deploy key and Asana task. Put their IDs in the live file, then run:

```bash
npm run probe:write
```

This deletes the throwaway key, bans then unbans Navin's test Clerk user, and renames the task. One read of the deleted key should fail with 404. Navin may need to sign in to Clerk again.

Write results in `docs/PROBE-RESULTS.md` without keys, emails or full responses. Then use your autopilot folder to mark P1 done:

```bash
node scripts/autopilot.mjs bowsi --done P1
```

Tell Navin when the three invitations are ready, even if the probe is still running.

## 3. P2: prove the main demo with Navin, by 16:30

1. Navin clones with the test key.
2. Remove Navin from the GitHub organization through Produck.
3. Navin clones into a new folder with the same key. Record whether it works.
4. Check whether GitHub still shows who added the key.
5. Remove Navin from Asana through Produck. Check the assigned tasks.
6. Invite Navin back and restore repository Admin.
7. Choose the live scope with the team at C1.
8. Save and merge both Produck documents using the commands in P2 of `tasks/BOWSI.md`.
9. Mark P2 done. Do this even if the team chose a smaller scope, after the documents are merged.

Your agent now has the facts it needs to build P3.

## 4. While your agent works

| Target | Agent task | You check with test data |
| --- | --- | --- |
| 17:35 | P3: router client | A live read works |
| 18:35 | P4: GitHub adapter | Membership, keys and issues look right |
| 19:20 | P5: Clerk adapter | Ban, read and unban work |
| 20:15 | P6: Asana adapter | A task update works |
| 21:15 | P8: demo reset script | It lists only our test items |

After each adapter reaches `main`, update your live clone and run this read-only check:

```bash
node --env-file=../exitproof-live.env --import tsx scripts/live-check.ts
```

Then do that task's listed live write with throwaway data. Do not wait for P7 to find the first live error.

## 5. P7: first live case, 21:30

Use your live clone. Navin and Barath join. Pull the latest `main`, run `npm ci` and follow P7 in `tasks/BOWSI.md`.

The live app uses its own database, `exitproof_live`. Do not run a simulated worker with that database.

Record the full run. Compare every report row with the real service websites. If it is not working by 02:00, stop and use the fallback in `docs/SCHEDULE.md`.

## 6. January 1

Reset with this command, then follow its list of steps for people:

```bash
node --env-file=../exitproof-live.env --import tsx scripts/demo-reset.ts
```

**P9, 09:00 to 11:00.** Reset and complete a second live case with Navin.

**P10, 11:00 to 13:00.** Reset again and make the final recording. Follow P10 in `tasks/BOWSI.md`. Navin records both key tests on their computer.

Send clean clips to Navin by 13:00. Check every live claim in the video and README.

Keep at least enough Produck credits for one more full run.

## 7. After submission is confirmed

Revoke the GitHub, Asana and Produck keys and the test Clerk key. Tell the team when this is done.
