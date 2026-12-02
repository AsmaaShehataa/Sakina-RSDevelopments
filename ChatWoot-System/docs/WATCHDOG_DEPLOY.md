# Watchdog UI Hack — deploy & verify

## What it does
- Non-VIP agents: hide All / Unassigned / Search / Contacts / compose shortcuts
- VIP emails: full agent UI

## VIP emails (in `watchdog.txt`)
- asmaa.shehata@sakinahegypt.com
- sakinah.developments@gmail.com
- mohamed.elrafei@sakinahegypt.com

## Caveats
- UI-only (not real RBAC). API/DevTools can still access data.
- Lost on Chatwoot image recreate unless you re-run deploy or use persistence.
- `/super_admin` is unaffected.

## Deploy (on server as root)
See commands in chat / run `scripts` from this doc’s SSH steps.

## Verify
```bash
docker exec -it chatwoot-rails-1 sh -lc 'grep -n "checkVIP\|asmaa.shehata@sakinahegypt.com\|sakinah.developments@gmail.com\|mohamed.elrafei@sakinahegypt.com" /app/app/views/layouts/vueapp.html.erb'
```

## Rollback
```bash
docker exec -it chatwoot-rails-1 sh -lc 'cp /app/app/views/layouts/vueapp.html.erb.bak-watchdog /app/app/views/layouts/vueapp.html.erb'
docker restart chatwoot-rails-1
```
Or re-pull/recreate rails container from image.
