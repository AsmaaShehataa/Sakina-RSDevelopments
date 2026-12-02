# Continue here

## Where we stopped

1. Mac is `arm64`, ~22GB free, **Docker not installed yet**
2. Local stack files are ready: `docker-compose.yml`, `.env`, `scripts/`
3. Goal: run Chatwoot + n8n locally, control it, add sales team
4. From prior ChatGPT review: CRM lead store worked, agent assignment did not; rotate exposed CRM tokens before live use

## Next steps in this window

1. Install Docker Desktop (Apple Silicon)
2. Run `./scripts/setup.sh`
3. Open Chatwoot http://localhost:3000 → create admin
4. Open n8n http://localhost:5678 → import workflows, add credentials
5. Add one test sales agent, then verify assignment before full team

See `OPERATING.md` for the full checklist.
