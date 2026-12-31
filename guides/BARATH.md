# Barath's guide

**Your job:** core engine, reliability tests and keeping the team together. Read `MASTER-GUIDE.md` first.

You have done B1. Your agent builds B2 to B8.

## 1. Finish setup by 14:30

1. Push this update to `main`.
2. Check that Navin and Bowsi accepted their repository invitations and can pull.
3. Set up your separate autopilot clone with `docs/AUTOPILOT.md`.
4. Install and open Docker Desktop. You need it at C2, not for B2 or B3.
5. Test your agent, then start it:

```bash
node scripts/autopilot.mjs barath --test
node scripts/autopilot.mjs barath
```

Leave that terminal open. Turn off computer sleep.

## 2. While your agent works

| Target | Agent task | You check |
| --- | --- | --- |
| 15:30 | B2: database store | It reached `main` |
| 16:15 | B3: planner | Each planner rule has a test |
| 17:45 | B4: worker and verifier | A restart causes no second write |
| 19:00 | B5: real case service | Tell Navin it is ready |
| 20:15 | B7: 24 full-system fault runs | Results are real and match the output |
| 21:30 | B6: connect live adapters | Bowsi can start P7 |
| Jan 1, 16:30 | B8: final test | A clean copy works |

B7 comes before B6 because it does not need live services. Autopilot handles this order.

See progress at any time:

```bash
node scripts/autopilot.mjs barath --status
```

If B4 has not reached `main` by 18:00, ask Bowsi to review it with you after P3.

## 3. Lead the checkpoints

**C1, 16:30.** Read `docs/PROBE-RESULTS.md` together. Choose the live scope from the table in `docs/SCHEDULE.md`. Decide in 15 minutes.

**C2, 20:15.** Update your normal clone and start the database as shown in `MASTER-GUIDE.md`. Set these in `.env`:

```text
DATA_MODE=database
PROVIDER_MODE=simulated
AUTH_MODE=dev
```

Run `npm run db:migrate` once. Then run `npm run dev` in one terminal and `npm run worker` in another. Create a case, approve it, stop the worker and restart it. The report must finish correctly.

**C3, midnight.** Join Bowsi for the first live case at 21:30. Record what fails and give each problem one owner.

**January 1.** Join C4 at 11:00 and C5 at 14:00. Stop all new features at 14:00.

## 4. Protect the shared code

You alone edit the shared contracts, but only after all three agree. If an agent reports that it is blocked on one:

1. Ask for the exact change and reason.
2. Check who it affects.
3. Get a yes from both teammates.
4. Run the task once with `--allow-contract`.

## 5. Final review

- Follow the README from a clean clone.
- Compare every number in the README and video with `docs/RELIABILITY.md`.
- Check Git history for keys.
- Approve only claims you have seen work.

**Your work is finished when:** `main` is stable, B8 is done and Navin has your approval to submit.
