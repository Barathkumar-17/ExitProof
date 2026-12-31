# Schedule and handoffs

Updated December 31. Times are targets. Autopilot starts the next task as soon as its inputs are ready.

**Confirmed deadline:** January 1 at 8:00 PM IST.

| Checkpoint | Barath | Navin | Bowsi | Pass when |
| --- | --- | --- | --- | --- |
| C0, 14:30 | Update pushed | Setup done | Setup done | Tests pass on all computers and each agent test passes |
| C1, 16:30 | B2, B3 | W1, W2 | P1, P2 | The team records what works and chooses the live scope |
| C2, 20:15 | B4, B5, B7 | W3 to W6 | P3 to P6 | A simulated case works from screen to report and survives a restart |
| C3, midnight | B6 | W7, W8 | P7, P8 | One live case works through the screens and is recorded |
| C4, Jan 1 11:00 | Support | Join P9 | P9 | A reset and second live run work |
| C5, 14:00 | Support | Join P10 | P10 | Final live clips are ready; features freeze |
| C6, 16:30 | B8 | W9 | Review | Final tests, README, write-up and video are ready |
| C7, 18:00 | Review | W10 | Review | Submission is confirmed |

Stop live work by 02:00 at the latest. Sleep until 08:00. Agents may finish ready tasks while you sleep.

## C1 decision at 16:30

This is a scope decision. Do not discard working code.

| Result | Continue with |
| --- | --- |
| All services work | All six actions |
| AS1 scope agreed by all three teammates | Barath publishes the private project contract. Bowsi implements project removal and readback. Navin updates the screens and README. Merge after both handoffs and passing checks. |
| One service fails | The two working services; remove the failed service's claims |
| Produck cannot make GitHub writes | Ask organisers about another method; meanwhile use GitHub reads with Clerk and Asana writes |
| Only one service works | That service plus the simulated full flow, with the limit stated clearly |
| The old key does not clone | Lead with crash recovery and proof of closure; remove the key claim |

If P2 cannot pass, Bowsi still saves the results, agrees the reduced scope with the team and then marks it done.

## If work is late

| By | If this is missing | Do this |
| --- | --- | --- |
| 14:45 | Produck login | Navin contacts organisers; Bowsi creates the other accounts |
| 18:00 | B4 merged | Bowsi reviews B4 with Barath after P3; Navin's W5 can use fixed text only |
| 20:15 | C2 | Keep the sample interface working and fix the database flow before adding anything |
| 21:00 | A live adapter | Leave out Asana first, then GitHub handover |
| 02:00 | C3 | Stop. Use the simulated flow and one proven live action |
| 13:00 | Final live recording | Use the recording from C3 |
| 16:30 | Finished video | Use one clear captioned take |

At every checkpoint, keep `main` working. It must always contain something we can submit.

Never cut approval, saved ownership, crash recovery, verification or honest limits.
