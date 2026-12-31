# ExitProof

ExitProof removes a departing person's access and checks that each path is closed.

**Status:** team foundation. The sample web page, simulator, contracts and recovery core work. The full app and live services are still being built.

## Start

Requires Node.js 22 or later.

```bash
npm ci
cp .env.example .env   # Windows Command Prompt: copy .env.example .env
npm run check
npm run dev
```

Open `http://localhost:3000`. No live account is needed.

## Team

New here? Read `MASTER-GUIDE.md` first.

| Person | Work | Start here |
| --- | --- | --- |
| Barath | Core engine and integration | `guides/BARATH.md` |
| Navin | Web app, AI text and submission | `guides/NAVIN.md` |
| Bowsi | Produck and live services | `guides/BOWSI.md` |

Everyone reads `docs/SPEC.md`, `docs/CONTRACTS.md` and `docs/SCHEDULE.md`. AI agents also follow `AGENTS.md`.
