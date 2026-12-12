#!/usr/bin/env bash
# Buduje paczkę wdrożeniową Elastic Beanstalk: deploy/eb/out/varify-<data>.zip
# Frontend dostaje NEXT_PUBLIC_API_URL="" — API i Socket.IO są pod tym samym adresem (nginx).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
EB="$ROOT/deploy/eb"
STAGE="$EB/out/stage"
rm -rf "$STAGE" && mkdir -p "$STAGE/backend" "$STAGE/frontend"

(cd "$ROOT/backend" && npm ci && npx prisma generate && npm run build)
(cd "$ROOT/frontend" && npm ci && rm -rf .next && NEXT_PUBLIC_API_URL= NEXT_PUBLIC_WS_URL= env -u NODE_ENV npm run build)

cp -r "$ROOT/backend/package.json" "$ROOT/backend/package-lock.json" "$ROOT/backend/prisma" "$ROOT/backend/dist" "$STAGE/backend/"
cp -r "$ROOT/frontend/.next/standalone" "$STAGE/frontend/standalone"
cp -r "$ROOT/frontend/.next/static" "$STAGE/frontend/static"
cp -r "$ROOT/frontend/public" "$STAGE/frontend/public"
cp -r "$EB/docker-compose.yml" "$EB/backend.Dockerfile" "$EB/frontend.Dockerfile" "$EB/nginx" "$EB/.platform" "$EB/.ebextensions" "$STAGE/"

OUT="$EB/out/varify-$(date +%Y%m%d-%H%M%S).zip"
(cd "$STAGE" && zip -qr "$OUT" . -x '*.map')
echo "$OUT"
