# Operating guide — ChatWoot-System

## 1. Bring the system up

```bash
cd /Users/asmaa/Work/Sakinah-developments/ChatWoot-System
./scripts/setup.sh    # first time only
./scripts/start.sh    # every other time
```

- Chatwoot: http://localhost:3000  
- n8n: http://localhost:5678  

## 2. First-time Chatwoot setup

1. Open http://localhost:3000 and create the **admin** account.
2. Create an **Inbox** (API / Website / WhatsApp channel — WhatsApp needs a provider; for local tests use API or website inbox).
3. Note the Inbox ID — n8n workflows will need it.

## 3. Add the sales team

For each agent:

1. **Chatwoot → Settings → Agents → Add Agent**
   - name, email, role: Agent
2. Give them access to the sales **Inbox**
3. They must be able to go **Online** in Chatwoot
4. (If using Agent Status sheet) add a row: name, Chatwoot agent id, `Receive Leads = YES`, max open chats

Start with **one** test agent before onboarding the whole team.

## 4. Wire n8n (control / automation)

1. Log into n8n (credentials in `.env`)
2. Import workflow JSON into `workflows/` then **Import from File** in n8n
3. Create credentials inside n8n (Chatwoot API token, Google Sheets, 8x CRM) — workflow files alone are not enough
4. Point Chatwoot webhook → n8n webhook URL (local: `http://localhost:5678/webhook/...`)
5. Activate the Main Lead Router workflow only after a dry-run execution succeeds

### Local webhook note

Outside services (real WhatsApp) cannot reach `localhost`. For local tests:

- Trigger workflows manually in n8n, or
- Use a tunnel (Cloudflare Tunnel / ngrok) only when you intentionally want external events

Do **not** point the live WhatsApp number at local and VPS at the same time.

## 5. Control checklist (before real leads)

- [ ] Rotate any CRM tokens that were exposed in screenshots
- [ ] One test agent Online + Inbox access
- [ ] Agent Status / round-robin path assigns a conversation
- [ ] CRM store returns success **and** owner is set (if required)
- [ ] At Capacity / off-hours path behaves as expected
- [ ] Only then add more sales agents and open receive-leads

## 6. What “control” means day to day

| Goal | Where |
|------|--------|
| Who can take chats | Chatwoot agents + inbox membership |
| Who receives new leads | n8n Round Robin + Agent Status |
| Pause distribution | Set agent Offline / Receive Leads = NO, or deactivate n8n workflow |
| See failures | n8n → Executions |
| See conversations | Chatwoot inbox |

## 7. Stop / reset

```bash
./scripts/stop.sh                 # stop containers (data kept)
docker compose down -v            # DANGER: wipe local DB volumes
```
