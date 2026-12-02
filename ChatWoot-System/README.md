# ChatWoot-System

Local lead-ops stack: **Chatwoot** (inbox) + **n8n** (automation) + Postgres + Redis.

Local Chatwoot + n8n stack under Sakinah-developments.

## URLs

| Service  | URL |
|----------|-----|
| Chatwoot | http://localhost:3000 |
| n8n      | http://localhost:5678 |

## Prerequisites

1. ~15–20 GB free disk (you currently have limited space — free more if Docker install fails)
2. Docker Desktop for Mac (**Apple Silicon / arm64**)
3. Docker Desktop running

## Quick start

```bash
cd /Users/asmaa/Work/Sakinah-developments/ChatWoot-System
./scripts/setup.sh
```

Then:

- Open Chatwoot → create admin account
- Open n8n → log in with `N8N_BASIC_AUTH_*` from `.env`
- Import workflows from `workflows/` (add your JSON exports there)

## Day-to-day

```bash
./scripts/start.sh    # start
./scripts/status.sh   # check
./scripts/stop.sh     # stop
```

## Docs

See `docs/OPERATING.md` for sales team setup, lead routing, and control checklist.
