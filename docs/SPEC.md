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
| AS1 | Remove the leaver from one private project | Asana |
| AS2 | Reassign an open task in the configured project | Asana |

## Planner rules

- Save snapshots before creating a plan.
- Within each service, access steps must be `done` or `failed` before handover starts.
- Services are independent. A failure in one does not stop another.
- Create no step for an unselected deploy key. Still verify and report it.
- Block planning if a required leaver match is missing or unconfirmed.
- Block planning if the connected account lacks removal rights or belongs to the leaver.
- If the successor cannot receive one item, create no step for it. Show the reason and still verify it.
- Ignore keys added by a known person who is not the leaver. Show keys with no known creator as `ownership: "unknown"`.

GitHub requires a separate organization admin. Asana requires an active connected user who owns the private project. AS1 removes only the leaver's project membership. Workspace membership and access as a task collaborator are outside the check.

## Result rules

| Situation | Result |
| --- | --- |
| A trusted read shows the target state | `closed` |
| A trusted read shows the original state | `still_open` |
| Read fails, permission is missing or evidence conflicts | `unknown` |
| An unselected key has no known creator | `unknown` |
| Any item is not `closed` | Case is `complete_with_gaps` |
| Every item is `closed` | Case is `complete` |

For AS1, only a trusted read of the same private project showing the leaver absent from the full member list proves closure. A remaining member is `still_open`. A non-private project can never be `closed`. A failed read, including a missing project, is `unknown`.

If a completed step still looks open, check again after 5, 15 and 60 seconds before saving the final result. For GH3, verify absence from the complete repository deploy-key list. For GH1, a membership 404 or 5xx requires a complete check of both organization members and pending invitations. A readable repository alone cannot establish absence.

## AI scope

AI writes a short explanation of the plan, a paused step or the final report. If AI is unavailable, the app shows fixed text. In a case, AI does not match accounts or choose routes.

For a read-only connector, AI may propose two of the offered GET routes and the fields that link them. Code rejects anything that was not offered. AI output is never run as code.

## Read-only connectors

1. An admin names one service. ExitProof finds its readable list routes and AI proposes a mapping.
2. Fixed checks test the mapping on made-up replies. They do not prove that the right lists or fields were chosen, so the admin must review them.
3. Only an admin can approve, and only the latest version that passes its checks.
4. A scan repeats the checks and compares the current routes, fields and permissions with the approved version. Any difference needs a new draft and approval.
5. An incomplete list is reported as a gap. It never means that someone has no access.

A connector never writes to a service, starts a case or changes a verdict.

## Screens

1. Cases
2. New case
3. Plan review, including account matches and key choices
4. Run and report

A case is one picture that fills the window: a person in a doorway, tied to what they can still reach. Other pages use 1,152 px maximum width. Fonts are Winky Sans for headings and Atkinson Hyperlegible Next for text, both served by the app. One main action per screen. Show status with an icon, word and colour. Support keyboard use, visible focus and WCAG 2.2 AA contrast. Cover loading, empty, partial failure, paused and stale states.

## Not included

Bulk offboarding, HR triggers, outside-collaborator removal, other services, real employee data and a required public deployment.

## Public demo

`AUTH_MODE=demo` opens a hosted copy to anyone, with simulated services only. It stores only the sample people and accepts no uploads. See [DEPLOY.md](DEPLOY.md).

## Test people

- Live testing uses two team members' test accounts, one as the admin and successor and one as the leaver, each with their agreement.
- **Simulator:** `leaver@example.com` and `successor@example.com`.
