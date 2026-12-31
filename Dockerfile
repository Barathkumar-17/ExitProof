# Image for the local demo. It runs the web app in development mode.
FROM node:24-alpine
WORKDIR /app
RUN chown node:node /app
USER node
ENV NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node . .
