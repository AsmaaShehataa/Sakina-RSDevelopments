#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Install Docker Desktop for Mac (Apple Silicon), then re-run:"
  echo "  https://docs.docker.com/desktop/setup/install/mac-install/"
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker is installed but not running. Open Docker Desktop, wait until it is ready, then re-run."
  exit 1
fi

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example — edit passwords before production use."
fi

echo "Pulling images..."
docker compose pull

echo "Preparing Chatwoot database..."
docker compose run --rm rails bundle exec rails db:chatwoot_prepare

echo "Starting stack..."
docker compose up -d

echo
echo "Done."
echo "  Chatwoot:  http://localhost:3000"
echo "  n8n:       http://localhost:5678"
echo "Credentials are in .env (N8N_BASIC_AUTH_*)."
echo "First Chatwoot visit: create the admin account in the browser."
