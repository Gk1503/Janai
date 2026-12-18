#!/usr/bin/env bash
# Puts the latest code from GitHub live on the VPS: backend packages, website build, API restart.
# Run on the VPS:  bash ~/Janai/deploy/update.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_ROOT="${WEB_ROOT:-/var/www/janai}"
cd "$APP_DIR"

echo "==> Getting the latest code"
git pull --ff-only

echo "==> Backend packages"
(cd backend && npm ci --omit=dev)

echo "==> Building the website"
(cd frontend && npm ci && npm run build)

echo "==> Publishing the website to $WEB_ROOT"
sudo mkdir -p "$WEB_ROOT"
# No --delete: customers who still have the previous page open keep loading its files until they refresh.
sudo rsync -a frontend/dist/ "$WEB_ROOT/"

echo "==> Restarting the API"
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save

sleep 3
if curl -fsS http://127.0.0.1:5002/api/health > /dev/null; then
  echo "==> Done: the API is up."
else
  echo "!! The API did not answer. See the log with: pm2 logs janai-api --lines 50" >&2
  exit 1
fi
