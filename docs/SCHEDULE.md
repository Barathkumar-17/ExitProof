# Schedule and handoffs

All times are IST. Submission closes on **January 1 at 8:00 PM** according to the kickoff slides. Navin confirms this in W1.

| Checkpoint | Barath | Navin | Bowsi | Pass when |
| --- | --- | --- | --- | --- |
| C0, Dec 31 13:30 | B1 | Clone repo | Clone repo | `npm run check` passes on all three computers |
| C1, 15:00 | B2 in progress | W1; W2 in progress | P1, P2 | Go/no-go rules below pass |
| C2, 20:00 | B2 to B5 | W2, W3 | P3, P4 | A simulated case runs from screen to report and survives a worker restart |
| C3, Jan 1 02:00 | B6 | W4, W5, W6 | P5, P6, P7 | One live case finishes through the screens |
| C4, 11:00 | B7 in progress | W7 | P8 | Live report is correct and the demo reset has been rehearsed |
| C5, 14:00 | B7 | W8 | P9 | 24 full-system fault runs pass; features freeze |
| C6, 17:00 | B8 | W9 | P10 | README, write-up and video are ready |
| C7, 18:30 | Test links | W10 | Test links | Submission is complete |

Rest from 02:00 to 07:00. Use 18:30 to 20:00 only for submission problems.

## Go/no-go at 15:00

| Result | Decision |
| --- | --- |
| All services pass | Build all six actions |
| Asana workspace removal fails | Use project removal. Barath updates AS1 before 16:00 and every claim says "project access" |
| One service fails completely | Continue with the other two and remove its claims |
| Produck cannot make GitHub writes | Ask organisers if direct calls are allowed. Without a yes, stop |
| The deploy key clone fails | Fix or replace the main demo before building adapters |
| Two services fail | Stop and choose another project |
| Produck login is blocked at 14:00 | Navin contacts organisers. Reassess at 15:00 |

Work before C1 is limited to pieces that do not depend on the result.

## At each checkpoint

1. Everyone merges finished work into `main`.
2. Barath runs `npm run check` and `npm run build`.
3. The team tries the pass condition together.
4. Record failures as short GitHub issues with one owner. Fix blockers first.

## If someone falls behind

- **Before C2:** Navin keeps using fixtures. Bowsi helps Barath review B4; ownership stays the same.
- **At C3:** cut AI text, AS2, then GH4. Update the README, screens and pitch to match.
- **After C5:** fix bugs only.

Never cut approval, saved ownership, crash recovery, verification or the deploy key check.
