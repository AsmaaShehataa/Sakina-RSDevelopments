# Sakinah CMS & Website Integration — Implementation Summary

This document summarizes everything discussed, decided, and implemented from the feasibility review (`"and do u think is doable and will match the needed requirments ?"`) through Step 4 of the 5-step plan.

---

## 1. Feasibility & Architecture Decisions

- **Goal:** Add a **Strapi 5 Community Edition** CMS backed by **PostgreSQL** (`Sakinah-cms`) and connect it to the existing **Next.js 16.5** website (`Sakinah-mainWebsite`) without rebuilding the site.
- **Preserved as-is:**
  - Bilingual `/ar` and `/en` routes
  - WordPress blog
  - WhatsApp as the primary customer communication channel
- **Generic Project Schema:** Any new project or unit added in Strapi automatically renders with the exact same `/projects` and `/projects/[slug]` layout and UI on the main website — no per-project custom code required.
- **Static Fallback:** If Strapi is offline, the Next.js site falls back to its static project/site data so the website never goes down.

---

## 2. Stack & Local Environment

- **CMS:** Strapi `5.67.0` Community Edition (`http://localhost:1337/admin`)
- **Database:** PostgreSQL (`sakinah_cms` on `127.0.0.1:5432`, user `asmaa`)
- **Website:** Next.js `16.5.0` (App Router, `cacheComponents: true`, Tailwind 4, `http://localhost:3000/ar` & `/en`)
- **Note on Strapi builds:** Strapi runs from compiled `dist/`, so `npm run build` is required after schema or code changes before `npm run start`.

---

## 3. Core Setup (Before Steps 1–4)

### Strapi Content Types Created (`Sakinah-cms`)
- **Project** (localized `ar`/`en`, Draft & Publish): `name`, `heading`, `slug`, `kicker`, `city`, `location`, `description`, `about`, `quote`, `saleStatus` (`available`/`soon`/`sold` — renamed from `status` to avoid Strapi's reserved attribute conflict), `sortOrder`, `latitude`, `longitude`, `mapsUrl`, `stats` (`project.stat`), `models` (`project.model-tab`), media (`cover`, `hero`, `aboutImage`, `gallery`, `video`, `brochure`), legacy paths/features, and `buildings` relation.
- **Building:** `name`, `floors`, `status` (`planned`/`under_construction`/`delivered`), linked to `Project` and `Units`.
- **Unit:** `unitNumber`, `unitType` (`apartment`/`duplex`/`penthouse`/`villa`), `floor`, `areaSqm`, `bedrooms`, `bathrooms`, `price`, `currency` (default `EGP`), `availability` (`available`/`reserved`/`sold`), `floorPlan`, `gallery`, linked to `Building` and `Reservations`.
- **Global Settings** (Single Type, localized): `phone`, `email`, `whatsappPhone`, `address`, `hoursHq`, `hoursSales`, `footerText`, and social links (`facebook`, `instagram`, `youtube`, `linkedin`).
- **Lead:** `fullName`, `email`, `phone`, `message`, `source` (`contact`/`interest`/`careers`/`newsletter`/`project`), `status` (`new`/`contacted`/`interested`/`follow_up`/`converted`/`not_interested`/`lost`), `projectSlug`, `unitNumber`.
- **Reservation:** `customerName`, `customerPhone`, `customerEmail`, `status` (`pending`/`confirmed`/`cancelled`/`expired`), `expiresAt`, `notes`, linked to `Unit` and `Lead`.
- **Page** (localized, Draft & Publish): `title`, `slug`, `sections` Dynamic Zone.

### Initial Seed & Next.js Wiring
- Seeded all 6 existing Sakinah projects (`sakinah14`, `sakinah13`, `sakinah12`, `townhills`, `liora`, `seraya`) in both Arabic and English.
- Enabled public read permissions for published content and public create-only (`POST /api/leads`) for leads.
- Connected `Projects`, `ProjectsGrid`, `ProjectsMap`, `RelatedProjects`, and `/[lang]/projects/[slug]` to Strapi via `src/lib/strapi.ts`.
- Added `ProjectUnits` component to display buildings and units grouped on project detail pages.
- Configured `next.config.ts` `remotePatterns` for `localhost:1337/uploads/**` and `127.0.0.1:1337/uploads/**`.

---

## 4. Step 1 of 5 — Global Settings, Forms & Revalidation (Completed)

- **Global Settings wired across the site:**
  - `SiteFooter`, `ContactBrief`, `FloatingContact`, and `/contact-us` now read phone, email, WhatsApp, social links, address, working hours, and footer copy from Strapi (with dictionary fallback).
  - Migrated initial placeholder text in PostgreSQL to the real Arabic/English site copy while preserving admin edits (phone kept as `01500001696`).
- **All website forms wired to Strapi Leads:**
  - Contact form, Interest Modal, Footer Newsletter, and Careers form all `POST` to `/api/leads` before opening WhatsApp.
  - Added in-memory per-IP rate limiting (8 requests / 10 minutes) and input validation on `/api/leads`.
- **On-demand revalidation endpoint:**
  - Added `POST /api/revalidate` protected by `x-revalidate-secret` (`REVALIDATE_SECRET` in `.env.local`), calling `revalidateTag("strapi", "max")`.
  - Without a Strapi webhook configured locally, changes automatically appear on the website within ~15–30 seconds when the cache expires. Instant webhook setup can be added during deployment.

---

## 5. Step 2 of 5 — Full Page Builder, Navigation, Categories & SEO (Completed)

### Added in Strapi (`Sakinah-cms`)
- **6 new Page Builder sections** (10 total in `Page` Dynamic Zone):
  - Existing: `hero`, `projects-grid`, `text-image`, `cta`
  - New: `projects-slider`, `features` (with `feature-item`), `statistics`, `gallery`, `testimonials` (with `testimonial-item`), `contact-section`
- **Shared SEO component** (`shared.seo`: `metaTitle`, `metaDescription`, `ogImage`, `noIndex`) attached to both `Page` and `Project`.
- **Navigation** single type (`items` via `shared.nav-item`, `ctaLabel`, `ctaHref`).
- **Project Category** collection type (`name`, `slug`, `description`, `sortOrder`) linked to `Project`.
- Public read permissions granted for `navigation` and `project-category`.

### Added in Website (`Sakinah-mainWebsite`)
- `src/components/SectionRenderer.tsx`: renders all 10 section types and safely skips unknown components.
- `src/app/[lang]/p/[slug]/page.tsx`: renders any CMS Page at `/ar/p/<slug>` and `/en/p/<slug>` with `generateMetadata` (SEO) and Draft Preview support (`?preview=1&secret=...`), wrapped in `<Suspense>` for Next.js 16.5 `cacheComponents`.
- Added `getCmsPage`, `getCmsPageDraft`, `getCmsNavigation`, and `getCmsProjectCategories` to `src/lib/strapi.ts`.

---

## 6. Step 3 of 5 — Sales & Audit Module (Completed & Tested)

### New Content Types (`Sakinah-cms`)
- **Sales Agent** (`sales_agents`): `name`, `email`, `phone`, `active`, `notes`. Linked to `Lead`, `Inquiry`, and `Reservation`.
- **Inquiry** (`inquiries`): `question`, `projectSlug`, `unitNumber`, `status` (`open`/`in_progress`/`answered`/`closed`), `answer`, `answeredAt`, linked to `Lead` and `Sales Agent`.
  - Automatically created when a visitor submits a message via Contact, Interest, or Project forms.
- **Unit Price History** (`unit_price_histories`): automatically logs `oldPrice`, `newPrice`, `currency`, `changedBy`, `changedAt` whenever a unit's price changes.
- **Reservation History** (`reservation_histories`): automatically logs every reservation status transition (`fromStatus` → `toStatus`) with customer, unit, and actor.
- **Activity Log** (`activity_logs`): records important admin and system actions (price/availability changes, reservation changes/deletions, lead status/assignment updates).

### Business Rules & Auto-Expiry
- Moved reservation rules and audit logging into **Document Service middleware** (`src/audit/hooks.ts` + `src/audit/reservation-rules.ts`) wrapped in database transactions so they apply equally to **admin-panel edits, API calls, and cron jobs**:
  - Blocks double-booking (no two `confirmed` reservations on the same unit).
  - Blocks reservations on `sold` units.
  - Automatically syncs unit availability (`reserved` when confirmed, `available` when cancelled/expired; `sold` units are never changed).
  - Assigns a default `expiresAt` to `pending` reservations (48 hours, configurable via `RESERVATION_HOLD_HOURS`).
- **Cron Job (`config/cron-tasks.ts`, `config/server.ts`):** runs every 5 minutes to mark overdue pending reservations as `expired` and release their units.
- All 8 business-rule and audit scenarios were verified against the live PostgreSQL database and test records were cleaned up.

---

## 7. Step 4 of 5 — Admin RBAC Roles & Permissions (Completed & Tested)

Created in `src/admin-roles/index.ts` (seeded once on first boot so future edits in **Settings → Roles** are never overwritten):

| Role | Access |
| :--- | :--- |
| **Super Admin** | Built-in Strapi role — full system access |
| **Content Editor** | Pages, navigation, project categories, site settings, media; read-only on projects |
| **Property Manager** | Projects, buildings, units, categories, media; read-only on price history; no access to sales records |
| **Sales Manager** | Leads, inquiries, reservations, sales agents, activity log, read-only on units/projects |
| **Sales Agent** | Read/update **only** leads, inquiries, and reservations assigned to them (matched by their email via custom condition `plugin::sakinah.assigned-to-me`); read-only on units/projects |
| **Viewer** | Read-only access to all business data |

- Verified end-to-end by logging in through `/admin/login` as temporary Sales Agent, Property Manager, and Viewer users (then removed all test users/records).

---

## 8. Quick Testing & Database Reference

### Inspect PostgreSQL from Terminal
```bash
psql -h 127.0.0.1 -U asmaa -d sakinah_cms
# Inside psql:
#   \dt           -> list all tables
#   \d projects   -> inspect columns of a table
#   \q            -> quit back to terminal
```

### Publishing Bilingual Content (Arabic & English)
- Each localized entry (like a Project) has separate **English (`en`)** and **Arabic (`ar`)** versions controlled by the top-right locale dropdown in Strapi.
- Publishing only in `en` shows the project on `/en/projects` only; switch to `ar` and publish to show it on `/ar/projects`.
- To completely remove a test entry across all languages, choose **Delete entry (all locales)**.

---

## 9. Remaining — Step 5 of 5: Production Deployment

To be done when ready for live launch:
- Confirm Hostinger server specs (plan, RAM, CPU, storage).
- Create a separate GitHub repository for `Sakinah-cms`.
- Deploy Strapi + PostgreSQL behind Nginx with HTTPS, production environment variables, automated DB backups, and the Strapi → Next.js instant revalidation webhook.
