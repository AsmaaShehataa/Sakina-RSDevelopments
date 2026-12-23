# Sakinah --- Strapi Admin Dashboard

## 1. Project goal

The goal is to build an admin dashboard for the existing Sakinah
website:

-   Website: https://home.sakinahegypt.com/ar
-   The business owner should be able to add and manage real-estate
    projects, buildings, apartments, and units for sale.
-   Manage website content, images, social-media links, and page
    sections.
-   Change and reorder page layouts using predefined sections, in a
    workflow similar to WordPress.
-   Manage leads, customer inquiries, reservations, and unit
    availability.

The recommended direction is to use **Strapi as a headless CMS and
backend**, while keeping the existing Next.js website as the frontend.

------------------------------------------------------------------------

## 2. Existing website technology and current content setup

The confirmed technology stack is:

-   Next.js 16.5 (App Router)
-   React 19.3
-   TypeScript
-   Tailwind CSS 4.3
-   Turbopack
-   Leaflet for the projects map
-   OpenStreetMap tiles
-   `next/image`
-   `next/font` with Inter, Plus Jakarta Sans, and Tajawal
-   Self-hosted Frutiger LT Arabic
-   Custom Arabic / English i18n using `/ar` and `/en`
-   Next.js proxy for locale routing
-   WordPress REST API for blog posts from `sakinahegypt.com`
-   WhatsApp links using `wa.me`
-   ESLint
-   Node.js and npm

Current content setup:

-   Project and contact data are stored in `src/data/`.
-   Arabic and English copy is stored in `src/i18n/dictionaries/`.
-   Blog posts are fetched from the existing WordPress REST API.
-   Forms currently open WhatsApp instead of saving submissions.
-   There is no existing application database.
-   The project has a GitHub repository.
-   The website is hosted on Hostinger. The exact hosting plan and
    available resources still need confirmation.

This means there is no existing application database migration to
perform. The current hardcoded content can be migrated into Strapi.

------------------------------------------------------------------------

## 3. Recommended high-level architecture

Use:

-   **Next.js:** existing public-facing website and frontend rendering.
-   **Strapi 5 Community Edition:** CMS, admin dashboard, APIs, and
    backend business logic.
-   **PostgreSQL:** persistent data storage.
-   **WordPress:** keep the existing blog integration initially.
-   **Media storage:** begin with an appropriate self-hosted option if
    the server has enough storage; consider object storage or a media
    provider as the site grows.

Conceptual architecture:

``` text
                 Admin users
                     |
                     v
             Strapi Admin Panel
                     |
                     v
             Strapi 5 Backend
        /            |            \
       /             |             \
      CMS       Property Module    Sales Module
       \             |             /
        \            |            /
                 PostgreSQL
                     |
                     ^
                     |
             Next.js Website
             /            \
      Strapi APIs      WordPress API
      (projects,       (existing blog)
       units, pages,
       settings)
```

The Next.js website should consume Strapi data through a structured
server-side data-access layer. Server Components and server-side
fetching can be used where appropriate. Avoid exposing private Strapi
credentials in browser-side code.

------------------------------------------------------------------------

## 4. Main modules and content types

Separate content management from property and sales operations
logically, even if they initially live in the same Strapi application.

### A. CMS / Website Content

Suggested content types:

  -----------------------------------------------------------------------
  Content type                        Purpose
  ----------------------------------- -----------------------------------
  Page                                Website pages and their content

  Global Settings                     Logo, contact details, social
                                      links, footer content

  Navigation                          Header and footer navigation

  Project Category                    Optional grouping of projects

  SEO fields / component              Page title, description, social
                                      sharing metadata

  Media                               Images and other media managed
                                      through Strapi
  -----------------------------------------------------------------------

### B. Page builder using Dynamic Zones

Create reusable page sections as Strapi components, then allow editors
to add, remove, and reorder them through Dynamic Zones.

Potential components:

-   Hero Section
-   Projects Grid
-   Projects Slider
-   Image and Text
-   Features / Amenities
-   Statistics
-   Gallery
-   Testimonials
-   Call to Action
-   Contact Section

Important limitation: Strapi Dynamic Zones are not a fully free-form
visual editor like Elementor. Developers define the available components
and their fields. Editors can arrange and configure those components,
but the Next.js frontend must have a matching renderer for every
component type.

The frontend should handle unknown component types safely so that an
unrecognized section does not break the page.

A preview workflow should be considered so editors can review draft
content before publishing it.

### C. Property Management

Suggested content types and relationships:

``` text
Project
  |
  +---- Building
           |
           +---- Unit
           |
           +---- Unit
           |
           +---- Unit
```

**Project** fields may include:

-   Name in Arabic and English
-   Slug
-   Location
-   Description
-   Cover image
-   Gallery
-   Project status
-   Completion date
-   Facilities and amenities
-   Latitude and longitude

**Building** fields may include:

-   Building name or number
-   Related project
-   Number of floors
-   Building status

**Unit** fields may include:

-   Unit number
-   Related building
-   Unit type (apartment, duplex, penthouse, etc.)
-   Floor
-   Area in square metres
-   Bedrooms
-   Bathrooms
-   Price and currency
-   Floor-plan image
-   Gallery
-   Availability status

Suggested unit statuses:

-   Available
-   Reserved
-   Sold

Consider storing price changes in a separate Unit Price History record
rather than overwriting the only existing price. Payment plans can also
be modeled separately if the business needs them.

The Project represents the marketing and development information; the
Unit represents the actual inventory item that can be reserved or sold.

### D. Sales and Reservations

Suggested content types:

  Content type          Purpose
  --------------------- ------------------------------------------------
  Lead                  Potential customer record
  Inquiry               A customer's question about a project or unit
  Reservation           A reservation request or confirmed reservation
  Reservation History   History of status changes
  Sales Agent           Sales employee assignment
  Activity Log          Record of important administrative actions

Possible lead statuses:

-   New
-   Contacted
-   Interested
-   Follow-up
-   Converted
-   Not Interested
-   Lost

Possible reservation statuses:

-   Pending
-   Confirmed
-   Cancelled
-   Expired

Important business rules:

-   Do not allow two confirmed reservations for the same unit.
-   Reservation creation and confirmation must be handled with safe
    server-side business logic and database transactions.
-   Define an expiry policy for temporary reservations.
-   When a reservation is cancelled or expires, release the unit only
    according to the agreed business rules.
-   When a unit is sold, prevent new reservations.
-   Record important status and price changes for auditability.

These rules require custom backend services and database-level
safeguards; a basic CRUD form alone is not sufficient.

------------------------------------------------------------------------

## 5. Admin roles and permissions

Suggested roles:

  Role               Access
  ------------------ -------------------------------------------
  Super Admin        Full system administration
  Content Editor     Pages, images, and website content
  Property Manager   Projects, buildings, and units
  Sales Manager      Leads, reservations, and sales reports
  Sales Agent        Assigned leads and permitted reservations
  Viewer             Read-only access

Strapi's Admin RBAC and API permissions must be configured separately.
Public website visitors should only be able to access explicitly public
data, such as published projects and available units. They must never be
able to access private leads, customer details, or reservations.

More granular restrictions may require custom policies or backend logic.

------------------------------------------------------------------------

## 6. Integrating the existing Next.js website

The existing website should be migrated gradually, not rewritten.

Current-to-target mapping:

  -----------------------------------------------------------------------
  Current source                      Target
  ----------------------------------- -----------------------------------
  `src/data/`                         Strapi content types

  `src/i18n/dictionaries/`            Localized Strapi content where
                                      appropriate

  WordPress REST API                  Keep initially

  WhatsApp forms                      Optionally create a Lead through
                                      Strapi, then open WhatsApp

  Static project data                 Projects and Units APIs

  Static contact data                 Global Settings API
  -----------------------------------------------------------------------

Example of the current hardcoded approach:

``` ts
const projects = [
  {
    name: "Sakinah 14",
    status: "Available",
  },
];
```

Conceptual API request after integration:

``` ts
const response = await fetch(
  `${process.env.STRAPI_URL}/api/projects?populate=*`
);

const data = await response.json();
```

For production, use a typed and organized API client/data-access layer.
Add pagination, filtering, error handling, caching, and cache
invalidation as appropriate. Keep private API tokens server-side.

The existing `/ar` and `/en` routing and locale behavior should be
preserved. Strapi i18n can store localized content, while Next.js
remains responsible for the current route structure and rendering.

------------------------------------------------------------------------

## 7. WordPress blog integration

Do not migrate the blog in the first phase unless there is a clear
business reason.

Keep the existing integration:

``` text
Next.js
  |
  +---- Strapi API
  |       +---- Projects
  |       +---- Units
  |       +---- Pages
  |       +---- Global Settings
  |
  +---- Existing WordPress REST API
          +---- Blog Posts
```

This reduces the scope of the first release and preserves existing blog
content and URLs. Blog migration can be evaluated later if the business
wants all content managed from one dashboard.

------------------------------------------------------------------------

## 8. WhatsApp forms and lead capture

Current behavior:

``` text
Website form -> WhatsApp
```

Possible improved behavior:

``` text
Website form
     |
     v
Strapi Lead API
     |
     +---- Save lead in PostgreSQL
     |
     +---- Open WhatsApp
```

This would allow the business to record:

-   Customer name and contact details
-   Project or unit of interest
-   Lead source
-   Inquiry message
-   Assigned sales agent
-   Follow-up status

The lead should be created server-side with validation, rate limiting,
and spam protection. Do not expose unrestricted public CRUD permissions.

WhatsApp can remain the main communication channel. A paid WhatsApp
Business API integration is not necessary just to open a `wa.me` link.

------------------------------------------------------------------------

## 9. Hosting and deployment

The exact Hostinger plan must be confirmed before choosing the
deployment topology.

A VPS could host the applications and database, subject to available
CPU, RAM, storage, and operational requirements.

Illustrative VPS deployment:

``` text
Hostinger VPS
|
+---- Reverse proxy (e.g. Nginx)
|
+---- Next.js application
|       +---- Port 3000 (internal)
|
+---- Strapi application
|       +---- Port 1337 (internal)
|
+---- PostgreSQL
        +---- Port 5432 (private only)
```

Possible subdomains:

-   `home.sakinahegypt.com` --- Next.js website
-   `cms.sakinahegypt.com` --- Strapi admin and API

PostgreSQL should not be publicly exposed. Use HTTPS, secure environment
variables, firewall rules, backups, and separate
development/staging/production environments.

If the current Hostinger plan is shared or ordinary web hosting rather
than VPS, a separate VPS or hosting upgrade may be required for Strapi.
Confirm the exact plan and resources before making this decision.

------------------------------------------------------------------------

## 10. Suggested repository structure

Keep the existing website repository and create a separate Strapi
repository:

``` text
sakina-website/
  src/
  public/
  package.json
  next.config.ts

sakina-cms/
  src/
    api/
    components/
    extensions/
    policies/
  config/
  database/
  types/
  package.json
```

Benefits:

-   Independent deployments
-   Separate dependencies
-   Clearer separation of responsibilities
-   Easier maintenance

Use environment variables for secrets and never commit credentials to
GitHub.

------------------------------------------------------------------------

## 11. Suggested implementation phases

1.  **Technical discovery**
    -   Review the existing repository and current routes.
    -   Inspect `src/data/` and the i18n dictionaries.
    -   Identify all project, contact, and page content.
    -   Confirm Hostinger plan and server resources.
2.  **Strapi foundation**
    -   Set up Strapi and PostgreSQL.
    -   Configure environments and secrets.
    -   Create initial content types and localization.
3.  **Projects and units**
    -   Build Project, Building, and Unit models.
    -   Import existing project data using a reviewed migration script.
    -   Validate the imported data.
4.  **Next.js integration**
    -   Build the API client and typed data layer.
    -   Replace static project data with API-driven content.
    -   Preserve existing Arabic and English routes and design.
5.  **Page management**
    -   Create Dynamic Zone section components.
    -   Build matching Next.js section renderers.
    -   Add preview and publishing workflows.
6.  **Global settings and media**
    -   Move social links, contact information, logos, and footer
        content to Strapi.
    -   Configure media storage and image handling.
7.  **Leads and reservations**
    -   Add lead capture and sales workflows.
    -   Implement reservation rules and concurrency protection.
    -   Add history and audit records.
8.  **Security, testing, and deployment**
    -   Configure roles and permissions.
    -   Test public and admin APIs.
    -   Set up backups, monitoring, and production deployment.

------------------------------------------------------------------------

## 12. Cost: can this be done for free?

The software licensing cost can be zero for a self-hosted implementation
using Strapi Community Edition and PostgreSQL.

Potentially free components:

-   Strapi Community Edition
-   PostgreSQL
-   Next.js
-   Custom controllers, services, routes, and business logic
-   Basic content management, APIs, and Dynamic Zones

Potential costs:

-   Hostinger VPS or hosting upgrade
-   Additional media/object storage
-   Backup storage
-   Email delivery service
-   Official WhatsApp Business API services, if required
-   Development and ongoing maintenance

Strapi Cloud and some Enterprise features are paid offerings. They are
not required for the proposed initial self-hosted architecture.

Always check the current Strapi edition and pricing documentation before
relying on a specific feature:

-   https://strapi.io/pricing
-   https://docs.strapi.io/

------------------------------------------------------------------------

## 13. Decisions still to confirm

Before implementation, confirm:

1.  **Hostinger plan:** VPS, Cloud Hosting, or Web/Business Hosting?
2.  **Server resources:** If VPS, how much RAM, CPU, and storage are
    available?
3.  **Project data:** What exact fields and project records currently
    exist in `src/data/`?
4.  **Unit inventory:** Does Sakinah already maintain a structured list
    of buildings and units, or does this need to be created?
5.  **Reservation workflow:** Are reservations temporary, paid, or only
    confirmed manually by sales staff?
6.  **Sales workflow:** Do sales agents need individual accounts and
    assignment restrictions?
7.  **Page builder scope:** Should editors only reorder predefined
    sections, or do they expect more visual/free-form layout editing?
8.  **Blog:** Keep WordPress for now or migrate it later?

------------------------------------------------------------------------

## 14. Final recommendation

Use **Strapi Community Edition + PostgreSQL + the existing Next.js
frontend**.

Do not rebuild the website. First move the project and contact data out
of the code and into Strapi, connect the existing frontend, and then add
page management, media settings, leads, and reservation workflows.

Keep CMS content and property/sales operations logically separated. Use
custom backend services and database transactions for reservation and
inventory rules. Confirm Hostinger's exact hosting plan and resources
before deciding where Strapi and PostgreSQL will run.

The target is a maintainable system where the Sakinah team can update
website content, manage projects and units, and handle customer
inquiries and reservations without needing a developer for routine
updates.
