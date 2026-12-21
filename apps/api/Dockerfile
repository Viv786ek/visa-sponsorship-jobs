# Multi-stage build for the NestJS API and worker (same image, different CMD).
# Build from the repo root:  docker build -f apps/api/Dockerfile -t job-copilot-api .
FROM node:22-bookworm-slim AS deps
WORKDIR /repo
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json turbo.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/connectors/package.json packages/connectors/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @copilot/api --workspace @copilot/shared --workspace @copilot/connectors --include-workspace-root

FROM deps AS build
COPY packages/shared packages/shared
COPY packages/connectors packages/connectors
COPY apps/api apps/api
RUN npm run build -w @copilot/shared && npm run build -w @copilot/connectors && npm run build -w @copilot/api \
  && npm prune --omit=dev --workspace @copilot/api --workspace @copilot/shared --workspace @copilot/connectors --include-workspace-root

FROM node:22-bookworm-slim AS runtime
WORKDIR /repo
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 1001 --create-home app
COPY --from=build --chown=app /repo/node_modules ./node_modules
COPY --from=build --chown=app /repo/packages/shared ./packages/shared
# Includes data/companies.json, which the worker loads on first start.
COPY --from=build --chown=app /repo/packages/connectors ./packages/connectors
COPY --from=build --chown=app /repo/apps/api/ ./apps/api/
USER app
WORKDIR /repo/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://localhost:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Run migrations then start. For a separate worker service override CMD with: node dist/worker.js
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
