# syntax=docker/dockerfile:1

# LumeSec Elements as a Next.js standalone server.
#   docker build --build-arg NEXT_PUBLIC_SITE_URL=https://elements.lumesec.ai -t elements .
# NEXT_PUBLIC_SITE_URL is compiled into the bundles and the registry, so it is a build argument.

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.27.0
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml .npmrc ./
# install scripts run in the build stage, where the sources the postinstall step reads are present
RUN pnpm install --frozen-lockfile --ignore-scripts

FROM base AS build
ARG NEXT_PUBLIC_SITE_URL=https://elements.lumesec.ai
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# the build never opens a session; the placeholder only satisfies better-auth's config check
RUN pnpm rebuild \
  && pnpm run postinstall \
  && BETTER_AUTH_SECRET=build-placeholder-not-used-at-runtime-000000 pnpm build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# the server, its traced files (registry items, sources, content, migrations), static assets and public/
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
