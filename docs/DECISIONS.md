# Build decisions

| Decision | Reason |
| --- | --- |
| One repository and one shared package | Three people can start without package setup |
| Plain SQL with `pg` | The tested queue query stays visible; no ORM is needed |
| Web app calls `CaseService` directly on the server | No separate network service to run |
| MCP for the live app; REST only in the first route probe | Judges see `search` and `execute`; the probe stays small |
| Fault wrapper sits around the provider adapter | The same faults work with simulated and live services |
| One worker, one step at a time | Easy to explain and avoids provider overload |
| Live mode runs only on Bowsi's computer | Provider and Produck keys never need sharing |
| Docker Compose is a local simulated demo with no sign-in keys | A judge can run it from a clean clone |
| The live demo runs outside Docker on Bowsi's computer | No sign-in keys need sharing |
| Bowsi owns the private Asana project and is the successor. Navin is the leaver. | Fits the two-person Asana project limit |
| AS1 covers membership in one private project. All three teammates agreed on December 31. | The test workspace lacks admin rights. Require an active project owner and verify privacy and absence after removal. Workspace membership and task collaborator access remain unchecked. |
| Autopilot merges only after local checks and a fresh review | Work continues without prompts, but a broken task cannot reach `main` |
| Live keys stay outside the repository folder | Unattended agents do not need them |
| A connector approval covers one version: service, mode, routes, fields, permissions, mapping and interpreter version | A change to any of them needs a new approval |
| A new connector draft replaces the old one, even if the old one was approved | One usable version per service. Old versions stay in the database |
| Simulated connectors use one fixed `atlas` sample | The demo needs no AI key or network, and cannot look like a real service |

Add new decisions here in one row. Barath owns this file.
