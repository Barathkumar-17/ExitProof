# ExitProof upgrade handoff

The baseline is v0.1.0. Only Part 0 is approved for main. Merge each later part into upgrades and wait for explicit release approval. Use simulated providers and synthetic identities. Never load local secrets or run a live removal.

## 0. GitHub absence

Verified on upgrade/0-absence for v1-safe. All 255 tests and the production build passed on January 1, 2027. GH3 reads repository keys. GH1 reads membership directly and on 404 or 5xx checks both organization members and pending invitations. A failed request never proves absence. Unknown invitation logins, invalid rows, pagination gaps, duplicates, truncation or exceeding 50 pages prevent closure. The API and report use the existing observation and verdict contracts. Stored targets and database schema are unchanged.

Tests cover page two, incomplete data, ambiguous membership, case-insensitive logins and a worker that loses its lease after a successful delete. The new organization list routes have only fake-transport coverage. An administrator must verify list permissions and completeness on the configured organization before live use. Paginated reads cannot guarantee a single instant in time during concurrent provider changes.

## Remaining sequence

1. Ghost access scan
2. Access path engine
3. Offboarding simulation
4. Random failure testing
5. Safe deploy key replacement
6. Continuous monitoring
7. Signed evidence
8. AI connector builder

No later part has been released to main.
