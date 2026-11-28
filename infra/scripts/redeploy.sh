#!/usr/bin/env bash
# =====================================================================
# Redeploy JobPilot on the VPS after new code is pushed to GitHub.
# Run on the server:   bash /opt/jobpilot/src/infra/scripts/redeploy.sh
#
# Steps: pull latest code -> build image (in background-safe mode) -> restart -> health check.
# Your other apps are not touched.
# =====================================================================
set -euo pipefail

APP_DIR=/opt/jobpilot
IMAGE=ghcr.io/mohitviionn-star/jobpilot-web:latest

cd "$APP_DIR/src"
echo "==> Pulling latest code"
git pull --ff-only

echo "==> Loading settings from $APP_DIR/.env"
set -a; . "$APP_DIR/.env"; set +a

echo "==> Building image (logs: $APP_DIR/build.log)"
docker build --progress=plain -f apps/web/Dockerfile -t "$IMAGE" \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  --build-arg NEXT_PUBLIC_APP_URL="$NEXT_PUBLIC_APP_URL" \
  --build-arg NEXT_PUBLIC_GOOGLE_AUTH_ENABLED="${NEXT_PUBLIC_GOOGLE_AUTH_ENABLED:-false}" \
  . > "$APP_DIR/build.log" 2>&1 || { echo "BUILD FAILED. Last lines:"; tail -30 "$APP_DIR/build.log"; exit 1; }

echo "==> Restarting container"
cp infra/docker-compose.yml "$APP_DIR/docker-compose.yml"
cd "$APP_DIR"
docker compose up -d

echo "==> Health check"
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8170/api/health >/dev/null 2>&1; then
    echo "OK: JobPilot is healthy"
    docker image prune -f >/dev/null
    exit 0
  fi
  sleep 1
done
echo "Health check FAILED. Recent logs:"
docker compose logs --tail=40 web
exit 1
