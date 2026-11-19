# Migration 004 — Departments hierarchy

## Backup

Before applying in any environment:

```bash
cd Sakinah-Connect
mkdir -p backups
pg_dump "$DATABASE_URL" -f "backups/pre-004-$(date -u +%Y%m%dT%H%M%SZ).sql"
npm run db:migrate
npx tsx scripts/validate-hierarchy.ts
```

Local backup taken at cutover (example): `backups/pre-004-*.sql`.

## Rollback

Restore from the pre-migrate dump (preferred):

```bash
psql "$DATABASE_URL" -c "drop schema public cascade; create schema public;"
psql "$DATABASE_URL" -f backups/pre-004-<timestamp>.sql
```

Do not rely on a reverse SQL migration for production.

## Validation

```bash
npx tsx scripts/validate-hierarchy.ts
```

Must exit 0 before enabling app traffic on the new authz model.
