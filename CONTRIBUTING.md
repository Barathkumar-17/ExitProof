# Contributing

## Set up

Node.js 22 or later, and Docker for the PostgreSQL checks.

```bash
npm ci
npm run check    # types and tests
npm run build
```

## Change something

1. Branch from `main`.
2. Add a test for each rule or bug you handle. Do not weaken a test to make it pass.
3. Open a pull request. CI must pass before it is merged.

## Rules the code keeps

- Every GitHub, Clerk and Asana call goes through Produck, only from `src/router/`.
- No write runs without an approved, current plan.
- A successful write is not proof. Only a later read can call something `closed`.
- After an unclear write, read before trying again.
- Missing evidence is `unknown`.
- AI explains and drafts. It never approves, runs or chooses a write.

The exact behavior is in [docs/SPEC.md](docs/SPEC.md) and [docs/CONTRACTS.md](docs/CONTRACTS.md). Change the code, tests and contract together.
