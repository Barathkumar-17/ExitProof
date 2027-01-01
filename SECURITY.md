# Security

## Report a problem

Please do not open a public issue for a security problem. Use [private vulnerability reporting](https://github.com/Barathkumar-17/ExitProof/security/advisories/new) and include the steps to reproduce it. Do not include real keys, tokens or personal data.

## Supported version

Only the latest release and `main` are fixed.

## Running it safely

- The Docker demo has no sign-in. Keep it on your own computer.
- A public copy must use `AUTH_MODE=clerk`, or `AUTH_MODE=demo` with simulated services. See [DEPLOY.md](docs/DEPLOY.md).
- Use test accounts and dummy data. Keep live keys outside the repository.
