# Host the public demo

The public demo uses **simulated services only**. It needs no GitHub, Clerk, Asana, Produck or AI key. Do not add any.

`AUTH_MODE=demo` lets visitors in without signing in. It is refused unless `PROVIDER_MODE=simulated` and no Produck key is set. Visitors share one database, so the demo accepts only the sample people and no team-list uploads.

## Render

1. Sign in at [dashboard.render.com](https://dashboard.render.com) and connect your GitHub account.
2. Choose **New**, then **Blueprint**, and pick this repository.
3. Set the branch to `live-website`. Render reads [`render.yaml`](../render.yaml) and shows one web service and one database, both on the free plan.
4. Choose **Apply**. The first build takes several minutes.
5. Open the service URL, choose **Use sample people**, then **Find their access**.

The web server and the worker run in one service, because Render has no free background worker.

### Limits of the free plan

- The service sleeps after about 15 minutes without visitors, and the next visit takes a while to wake it. Open it just before a demo.
- The free database expires 30 days after it is created.
- Check [Render's pricing](https://render.com/pricing) for the current terms.

## Your Namecheap domain

1. In Render, open the service, then **Settings**, **Custom Domains**, and add a subdomain such as `exitproof.yourname.me`.
2. In Namecheap, open **Domain List**, **Manage**, **Advanced DNS**.
3. Add a `CNAME Record` with host `exitproof` and the `onrender.com` address Render shows as the value.
4. Back in Render, choose **Verify**. The certificate is issued automatically.

## GitHub Pages

GitHub Pages serves only static files, so it cannot run this app. It needs a server, a worker and PostgreSQL.
