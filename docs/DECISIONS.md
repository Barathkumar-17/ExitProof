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
| Docker Compose is the public simulated demo | Hosting cannot block submission |
| The live demo uses `npm run dev` and `npm run worker` on Bowsi's computer | No sign-in keys need sharing |
| Bowsi is admin and successor; Navin is leaver | Fits the two-person Asana project limit |

Add new decisions here in one row. Barath owns this file.
