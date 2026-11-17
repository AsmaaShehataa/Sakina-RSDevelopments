# Architecture

## Layout

```
Sakinah-Connect/
  db/migrations/          # Ordered SQL; tracked in schema_migrations
  scripts/                # migrate, bootstrap-owner, seed-sample
  src/app/                # Next.js App Router (pages + /api catch-all)
  src/components/         # Shell, task panel, views, forms, UI primitives
  src/lib/client/         # fetch helpers, i18n
  src/lib/server/         # db, auth, router, services, read models
  src/lib/shared/         # constants, validation, formatting (safe for client)
  storage/                # Private attachment bytes (gitignored)
  tests/                  # Vitest against TEST_DATABASE_URL
```

## Request path

1. Browser calls `/api/...` with cookie session + `x-requested-with: sakinah-build`.
2. `src/app/api/[...path]/route.ts` delegates to `lib/server/router.ts`.
3. Router resolves the actor from the session cookie, enforces CSRF/origin, optional idempotency keys, then runs the registered handler in `routes.ts`.
4. Handlers call **services** (mutations) or **readmodels** (queries). Mutations that touch review integrity use a single Postgres transaction.

## Domain model

| Record | Notes |
|--------|--------|
| Workspace / Member | One workspace; Owner is protected (`is_protected`); Engineer Pending → Active → Inactive |
| Project | Type: `internal_software` \| `automation`; status Planned/Active/Paused; archive flag; soft delete |
| Milestone | Ordered under a project; completes when every task is Approved |
| Task | Readable key (`HR-005`); content / review / record versions; six stages |
| Subtask | Title, assignee, status only |
| Check | Acceptance condition + result bound to `tested_content_revision` |
| Review snapshot | Captured at Ready for Review; approval verifies exact snapshot |
| Comment + revision + recipient state | Immutable author; opened_at ≠ read_at |
| Attachment | Metadata in DB; bytes under `STORAGE_DIR` |
| Blocker / Notification / Activity | Activity and comment revisions are append-only (DB triggers) |

Progress: Task = Done/total Subtasks; Milestone = Approved/total Tasks; Project = sum of those Task counts (not an average of percentages).

## Auth

- Email/password with bcrypt; sessions stored hashed; `session_epoch` invalidates all sessions.
- Owner is created only by `npm run db:bootstrap-owner` (trusted server command).
- Activation / password-reset links are single-use and expiring; prepared in Settings, never auto-emailed.
- DB trigger blocks demoting, deleting, or re-keying the protected Owner from any code path.

## Stage machine

Shared table in `lib/shared/constants.ts` (`TRANSITIONS`). Side page, List dropdown and Kanban all call `POST /tasks/:id/stage`. Material edits to Ready for Review / In Review / Approved return the task to In Progress and invalidate the snapshot (after confirmation).

## Files

- Max 25 MiB; MIME + extension allow-list (no SVG/HTML).
- Upload via multipart; download/preview via authenticated `GET /attachments/:id/content`.
- Evidence replacements invalidate review when the task is under review.

## Localisation

- Primary language English; full Arabic strings + `dir=rtl`.
- Timestamps UTC in DB; display Africa/Cairo; date-only columns never timezone-shifted.
