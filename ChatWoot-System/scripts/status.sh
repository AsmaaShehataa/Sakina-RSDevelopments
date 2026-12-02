#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose ps
echo
echo "Chatwoot: http://localhost:3000"
echo "n8n:      http://localhost:5678"
