# Sakinah Connect

Unleash your creation — private internal workspace for **Sakinah Developments**.

Stack: **Node.js · Next.js 15 · React 19 · PostgreSQL**. This module lives under `Sakinah-Connect/` and is independent of `Sakinah-HRModule`.

## What it does

- Hierarchy: **Project → Milestone → Task → Subtask**
- Roles: **Super Admin** (protected master), **Manager**, **Employee**
- Everyone lands on **Today** (`/today`); My Work is in the sidebar for all roles
- Admin tools live in **Settings → Admin settings** (`/settings?tab=admin`) — Super Admin only: Overview, Team Spaces (departments), Workspace, Members, Deleted items
- Task stages: To Do → In Progress → Completed (free moves between them; Super Admin / project administrators / the assignee and collaborators can change status)
- Views: Kanban, Board, List, Calendar
- Comments with opened vs mark-as-read receipts, private attachments, blockers, acceptance checks, soft-delete recovery
- English + Arabic (RTL), Africa/Cairo dates (`dd/mm/yyyy`), 12-hour times

## Quick start

### Requirements

- Node 20+
- PostgreSQL 14+ (local)

### Setup

```bash
cd Sakinah-Connect
cp .env.example .env          # edit OWNER_* and DATABASE_URL if needed
npm install
npm run db:migrate
npm run db:bootstrap-owner   # creates workspace + protected Owner (once)
npm run db:seed-sample       # optional labelled sample data (Owner only)
npm run dev                  # http://localhost:3100
```

Local accounts after bootstrap + demo activation (change before any shared deploy):

| Role | Email | Password | Lands on |
|------|-------|----------|----------|
| Super Admin | `owner@sakinah.local` | value of `OWNER_PASSWORD` in `.env` (quote if it contains `#`) | `/today` |
| Employee | starts Pending; demo may use `engineer@sakinah.local` | activate from **Settings → Admin settings → Members** | `/today` |

Super Admin can add **Managers** and **Employees** from Settings. Quote passwords that contain `#` in `.env`.

### Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Next.js on port 3100 |
| `npm run build` / `start` | Production build |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:bootstrap-owner` | Trusted Owner create / `--reset-password` |
| `npm run db:seed-sample` | Load removable sample workspace data |
| `npm test` | Server/integration tests (uses `TEST_DATABASE_URL`) |
| `npm run typecheck` | TypeScript |

## Documentation

| Doc | Contents |
|-----|----------|
| [docs/PRD.md](./docs/PRD.md) | Product requirements (source of truth) |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Schema, services, auth, file storage |
| [docs/OPERATING.md](./docs/OPERATING.md) | Owner / Engineer day-to-day use |
| [docs/RECOVERY.md](./docs/RECOVERY.md) | Data/file recovery vs code rollback |

UI references are the mockups in `docs/*.jpeg`. Written PRD rules win over older image details.

## Security notes

- Every mutation is authorized on the server; Owner protections are also enforced in the database.
- Session cookies are httpOnly; CSRF requires `x-requested-with: sakinah-build`.
- Attachments live under `STORAGE_DIR` (not web-served); downloads go through authenticated routes.
- Never commit `.env`. Sample data is labelled and never overwrites live work on deploy.
