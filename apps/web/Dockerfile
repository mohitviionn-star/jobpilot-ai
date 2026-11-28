# =====================================================================
# JobPilot web: production image
# Build from the REPO ROOT (monorepo):
#   docker build -f apps/web/Dockerfile -t jobpilot-web \
#     --build-arg NEXT_PUBLIC_SUPABASE_URL=... --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
#     --build-arg NEXT_PUBLIC_APP_URL=https://app.yourdomain.com .
#
# Multi-stage build = small final image:
#   deps    -> install packages
#   builder -> compile the Next.js app
#   runner  -> only the compiled output + Node (no source code, no dev tools)
# =====================================================================

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

# ---------- 1. install dependencies (cached unless package files change) ----------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Every workspace package the web app depends on needs its package.json here.
# ⚠️ Adding a new package under packages/? Add its line too (CI's docker job catches it if you forget).
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/connectors/package.json packages/connectors/
COPY packages/jobs/package.json packages/jobs/
RUN pnpm install --frozen-lockfile --filter "web..."

# ---------- 2. build ----------
FROM base AS builder
COPY --from=deps /app ./
COPY . .
# NEXT_PUBLIC_* values are baked into the browser JavaScript at BUILD time
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=$NEXT_PUBLIC_GOOGLE_AUTH_ENABLED \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter web build

# ---------- 3. run ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Don't run as root inside the container
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "apps/web/server.js"]
