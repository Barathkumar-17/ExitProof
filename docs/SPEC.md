# Product specification

This file and `docs/CONTRACTS.md` are the source of truth for the build. If the older PDF blueprint differs, these files win.

## User flow

1. An admin enters one leaver and one successor.
2. ExitProof matches their accounts. A person confirms uncertain matches.
3. It reads access and open work, then saves the original owners.
4. The admin selects which deploy keys to delete.
5. ExitProof builds a fixed, ordered plan. The admin approves that exact version.
6. The worker removes access, then hands over work.
7. A separate verifier reads each service again.
8. The report shows `closed`, `still_open` or `unknown` for every item.

## Six actions

| ID | Action | Service |
| --- | --- | --- |
| GH1 | Remove organization membership | GitHub |
| GH3 | Delete a selected deploy key | GitHub |
| GH4 | Reassign an open issue or pull request | GitHub |
| CL1 | Ban the user and revoke sessions | Clerk |
| AS1 | Remove workspace membership | Asana |
| AS2 | Reassign an open task | Asana |

## Planner rules

- Save snapshots before creating a plan.
- Within each service, access steps must be `done` or `failed` before handover starts.
- Services are independent. A failure in one does not stop another.
- Create no step for an unselected deploy key. Still verify and report it.
- Block planning if a required leaver match is missing or unconfirmed.
- Block planning if the connected account is not an admin or is the leaver.
- If the successor cannot receive one item, create no step for it. Show the reason and still verify it.
- Ignore keys added by a known person who is not the leaver. Show keys with no known creator as `ownership: "unknown"`.

The connected account must be an admin other than the leaver, so removing the leaver cannot remove the last admin.

## Result rules

| Situation | Result |
| --- | --- |
| A trusted read shows the target state | `closed` |
| A trusted read shows the original state | `still_open` |
| Read fails, permission is missing or evidence conflicts | `unknown` |
| An unselected key has no known creator | `unknown` |
| Any item is not `closed` | Case is `complete_with_gaps` |
| Every item is `closed` | Case is `complete` |

If a completed step still looks open, check again after 5, 15 and 60 seconds before saving the final result. A 404 is trusted only when the same credential can read the parent.

## AI scope

AI writes a short explanation of the plan, a paused step or the final report. If AI is unavailable, the app shows fixed text. AI does not match accounts or choose routes.

## Screens

1. Cases
2. New case
3. Plan review, including account matches and key choices
4. Run and report

Use 1,120 px maximum width, 8 px spacing, Inter, neutral surfaces and one filled button per screen. Show status with an icon, word and colour. Support keyboard use, visible focus and WCAG 2.2 AA contrast. Rows become cards below 640 px. Cover loading, empty, partial failure, paused and stale states.

## Not included

Bulk offboarding, HR triggers, outside-collaborator removal, other services, real employee data and a required public deployment.

## Test people

- **Admin and successor:** Bowsi.
- **Leaver:** Navin, with their agreement.
- Both use their existing GitHub accounts. Clerk and Asana sign-ups are for this test.
- **Simulator:** `leaver@example.com` and `successor@example.com`.
