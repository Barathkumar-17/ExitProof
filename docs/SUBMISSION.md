# ExitProof submission write-up

## For judges

| What you judge | What we can show | Proof |
| --- | --- | --- |
| **Working product** | A hosted demo with no sign-in, on simulated services. | [Live demo](https://exitproof-xdun.onrender.com) |
| **Multi-service workflow** | One approved exit removes access in GitHub, Clerk and Asana and hands over open work. Shown end to end on simulated services. | [Run outputs](../evidence/README.md) |
| **Reliability** | 425 of 425 tests, 24 full-system fault cases and 10,000 fault seeds passed. A worker killed right after deleting a key restarted and did not delete it twice. All simulated. | [Reliability report](RELIABILITY.md) |
| **Produck MCP calls** | `live-check.ts` passed on GitHub, Clerk and Asana through Produck's `execute`, on our test accounts. These were reads. | [Probe results](PROBE-RESULTS.md) |

A full live workflow has not been run from start to report.

## Project

**ExitProof:** remove a departing person's access across GitHub, Clerk and Asana, hand over their work, and check that each access path is closed.

**Team:** Barath (core engine, web design and frontend), Navin (web app, API and AI text), Bowsi (Produck and live services).

## Problem

Removing someone's account does not always remove their access. A deploy key they added belongs to the repository, not to their account, so it can keep working after they are gone. We tested this on real GitHub on 1 January 2027. We removed the test leaver from the organization by hand, and the private repository then returned `404` to them. Their old deploy key still cloned it. ExitProof was not used for this test. Source: [live results](../evidence/live/README.md).

## What it does

1. Matches the person's accounts, and asks a human to confirm uncertain matches.
2. Lists their access and open work, and saves who owned each item.
3. Builds a fixed, ordered plan. Nothing changes until an admin approves that version.
4. A worker removes access, then hands over work. It reads before retrying an unclear write.
5. A verifier reads each service again. Every item ends as `closed`, `still_open` or `unknown`. Missing evidence is `unknown`.

## Produck

In live mode, every GitHub, Clerk and Asana call goes through Produck's hosted MCP server. `search` finds the route for each call on our fixed allowlist, and we accept it only if the service, method and path match. `execute` then calls that exact route ID. The router repeats a read once after a dropped connection, and never repeats a write.

**Passed live, as single calls on our test accounts:** reading the GitHub repository, membership and deploy keys; deleting a throwaway deploy key; finding, banning, checking and unbanning a Clerk user; reading the private Asana project and finding the leaver in it.

**Not tested live:** removing a GitHub member or an Asana project member, and reassigning issues.

**No full live case has run from start to report.** During testing, six GitHub routes in Produck did not use the connected account, which blocked it. Produck fixed them later on 1 January: at 17:55 IST all six returned `200`, with all 30 allowlisted routes ready. We have not run the live case since. Source: [PROBE-RESULTS.md](PROBE-RESULTS.md).

## Read-only connectors

AI proposes how to read two lists from another service. Code accepts only routes and fields that Produck offered, runs fixed checks, and waits for an admin to approve that exact version. Scans use GET only and never affect a case. This was tested with the simulated `atlas` sample, and with a fake router and a fake AI service.
No connector has read a real service. We searched GitHub, Clerk and Asana through Produck and found no route a connector can use yet.

## Reliability

All of these runs used simulated services. On 1 January 2027, 425 of 425 tests, 24 of 24 full-system fault runs, 10,000 of 10,000 in-memory fault seeds and 12 of 12 PostgreSQL 17 seeds passed. In Docker, the worker crashed right after deleting a key, restarted, and the key was deleted only once. An earlier version failed one of 110 tests, which we fixed and now test for. Details and boundaries: [RELIABILITY.md](RELIABILITY.md).

## Limits

- One GitHub organization and repository, one Clerk instance and one private Asana project.
- In Asana, we check membership of that project only, not the workspace or access as a task collaborator. A project that is not private is never called closed.
- A case does not check GitHub outside-collaborator access or copied data. Test accounts and dummy data only.

## Links

- Live demo (simulated services): https://exitproof-xdun.onrender.com
- Repository: https://github.com/Barathkumar-17/ExitProof
- Proof: [evidence/](../evidence/README.md)
- Produck MCP calls and workflow: [evidence/produck-calls.md](../evidence/produck-calls.md)
