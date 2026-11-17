# Recovery

## Soft delete (in-app)

Ordinary Projects, Milestones, Tasks, Subtasks and Comments use recoverable soft deletion (`deleted_at`). Restore from **Settings → Deleted items**. Restoring parents may be required first; the API explains missing parents instead of creating orphans.

- Restoring an **Approved** Task → returns to **In Progress** (fresh review).
- Restoring a Subtask into reviewed work is treated as a material change.
- Activity history, comment revisions and completion events are **not** deletable.

## Owner password

Only the trusted server command can reset the Owner:

```bash
OWNER_NAME="..." OWNER_EMAIL="..." OWNER_PASSWORD="..." npm run db:bootstrap-owner -- --reset-password
```

Engineer administration cannot touch Owner credentials.

## Attachments

Bytes live under `STORAGE_DIR` (default `./storage`). Database rows point at opaque storage keys. Back up **both** the Postgres database and this directory together. Code rollback does **not** restore deleted files or business rows.

## Database

```bash
# Logical backup
pg_dump "$DATABASE_URL" > sakinah_build_$(date +%Y%m%d).sql

# Restore into an empty database
psql "$DATABASE_URL" < sakinah_build_YYYYMMDD.sql
```

Migrations are additive and non-destructive. Never re-run sample seeding against a production database that already has real work.

## Code vs data

Deploying an older git commit rolls back **application code** only. Workspace records, sessions and files remain as they are unless you restore a DB/storage backup separately.
