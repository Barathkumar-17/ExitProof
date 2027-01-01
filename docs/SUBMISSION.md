# ExitProof

**Remove a departing person's access across GitHub, Clerk and Asana, hand over their work, and check that each access path is closed.**

Team: Barath (core engine), Navin (web app), Bowsi (Produck and live services).

## The problem

Removing someone's account does not always remove their access. A deploy key they added belongs to the repository, not to their account. We tested this live on our own test organization: after the leaver was removed by hand and got `404` on the private repository, the same deploy key still cloned it ([results](../evidence/live/README.md)).

## What we built

1. Match the person's accounts. A human confirms uncertain matches.
2. List their access and open work, and save who owned each item.
3. Build a fixed, ordered plan. Nothing changes until an admin approves that version.
4. A worker removes access, then hands over work. It reads before retrying an unclear write.
5. A separate verifier reads each service again. Every item ends `closed`, `still_open` or `unknown`.

Also: ghost scan, access paths, watch for access that returns, safe key replacement, exportable evidence and read-only connectors.

## How we used Produck

In live mode, every GitHub, Clerk and Asana call goes through Produck's hosted MCP server. `search` finds the route for a call on our fixed allowlist, accepted only if service, method and path match. `execute` calls that exact route. A write is never repeated blindly. AI never picks a route for a case.

Passed live, as single calls on our test accounts: reading the GitHub repository, membership and deploy keys; deleting a throwaway deploy key; finding, banning, checking and unbanning a Clerk user; reading the private Asana project and finding the leaver in it.

## What is not proven

- No full case has run from start to report against real services. Six GitHub routes in Produck do not use the connected account, which blocks it ([details](../docs/PROBE-RESULTS.md)).
- Removing a GitHub member or an Asana project member through ExitProof, and reassigning work, are not tested live.
- No connector has read a real service.

## Reliability

With simulated services on 1 January 2027: 419 of 419 tests, 24 of 24 full-system fault runs, 10,000 of 10,000 in-memory fault seeds and 12 of 12 PostgreSQL 17 seeds passed. A worker killed right after deleting a key restarted and did not delete it twice.

## Links

- Repository: https://github.com/Barathkumar-17/ExitProof
- Proof: [evidence/](../evidence/README.md)
- Video: **PENDING** (optional)
