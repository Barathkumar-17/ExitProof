# Production image for the public demo: simulated services only. See docs/DEPLOY.md.
FROM node:24-alpine
WORKDIR /app
RUN chown node:node /app
USER node
ENV NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node . .
RUN npm run build && cp -r .next/static .next/standalone/.next/static
ENV NODE_ENV=production
CMD ["node", "deploy/start.mjs"]
