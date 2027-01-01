# Submission write-up (draft)

> Draft until the first live run. Lines marked **PENDING** must be filled with real results, or removed, before we submit.

## Project

**ExitProof:** remove a departing person's access across GitHub, Clerk and Asana, hand over their work, and check that each access path is closed.

**Team:** Barath (core engine), Navin (web app), Bowsi (Produck and live services).

## Problem

Removing someone's account does not always remove their access. A deploy key they added belongs to the repository, not to their account, so it can keep working after they are gone. (**PENDING:** result of our live old-key test.)

## What it does

1. Matches the person's accounts, and asks a human to confirm uncertain matches.
2. Lists their access and open work, and saves who owned each item.
3. Builds a fixed, ordered plan. Nothing changes until an admin approves that version.
4. A worker removes access, then hands over work. It reads before retrying an unclear write.
5. A verifier reads each service again. Every item ends as `closed`, `still_open` or `unknown`. Missing evidence is `unknown`.

## Produck

The design sends every GitHub, Clerk and Asana call through Produck's MCP router, using `search` and `execute`.
The adapters use the router allowlist. The frontend release was tested with simulated providers. Bowsi?s live release checks are pending.

## Read-only connectors

AI proposes how to read two lists from another service. Code accepts only routes and fields that Produck offered, runs fixed checks, and waits for an admin to approve that exact version. Scans use GET only and never affect a case. This was tested with the simulated `atlas` sample, and with a fake router and a fake AI service.
**PENDING:** no connector has read a real service.

## Reliability

The release candidate passed TypeScript, all 387 tests and the production build on 1 January 2027 (IST). In simulated Docker, a worker crash after deleting the key triggered recovery and produced exactly one deletion effect. Chrome exercised the exit with mouse, keyboard and emulated touch, including replay and unsigned evidence. The Connect screen displays its unavailable state while the approval and scan API is pending. Live release checks remain pending. See [RELIABILITY.md](RELIABILITY.md).

## Limits

An offboarding case covers one GitHub organization and repository, one Clerk instance and one private Asana project. Workspace access, access as an Asana task collaborator and copied data are outside a case?s verification. The ghost scan can surface visible GitHub outside collaborators.

## Links

- Repository: https://github.com/Barathkumar-17/ExitProof
- Video: **PENDING**
