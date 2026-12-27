/**
 * Admin roles for the Strapi admin panel (Step 4).
 *
 * Roles are created once, on first boot. After that they are yours to edit in
 * Settings → Roles, and this file will not overwrite your changes.
 *
 * Super Admin is built into Strapi and is not defined here.
 */

const CM = 'plugin::content-manager.explorer.';
const ASSIGNED_TO_ME = 'plugin::sakinah.assigned-to-me';

type CrudAction = 'create' | 'read' | 'update' | 'delete' | 'publish';
type Perm = {
  action: string;
  subject: string | null;
  properties: { locales?: string[] };
  conditions: string[];
};

const ALL: CrudAction[] = ['create', 'read', 'update', 'delete', 'publish'];

/** Localized content types (AR/EN) need a locales property on every permission, or Strapi drops it. */
const LOCALIZED = new Set([
  'api::project.project',
  'api::project-category.project-category',
  'api::page.page',
  'api::navigation.navigation',
  'api::global-setting.global-setting',
]);
const LOCALES = ['ar', 'en'];

function cm(subject: string, actions: CrudAction[], conditions: string[] = []): Perm[] {
  const properties = LOCALIZED.has(subject) ? { locales: LOCALES } : {};
  return actions.map((a) => ({ action: `${CM}${a}`, subject, properties, conditions }));
}

function upload(actions: string[]): Perm[] {
  return actions.map((action) => ({ action, subject: null, properties: {}, conditions: [] }));
}

const MEDIA_EDIT = [
  'plugin::upload.read',
  'plugin::upload.assets.create',
  'plugin::upload.assets.update',
  'plugin::upload.assets.download',
  'plugin::upload.assets.copy-link',
];

const ROLE_DEFS = [
  {
    code: 'content-editor',
    name: 'Content Editor',
    description: 'Pages, navigation, project categories, site settings and media. Read-only on projects.',
    permissions: (): Perm[] => [
      ...cm('api::page.page', ALL),
      ...cm('api::navigation.navigation', ALL),
      ...cm('api::project-category.project-category', ALL),
      ...cm('api::global-setting.global-setting', ['read', 'update']),
      ...cm('api::project.project', ['read']),
      ...upload(MEDIA_EDIT),
    ],
  },
  {
    code: 'property-manager',
    name: 'Property Manager',
    description: 'Projects, buildings, units and floor plans. Can view price history but not sales records.',
    permissions: (): Perm[] => [
      ...cm('api::project.project', ALL),
      ...cm('api::building.building', ALL),
      ...cm('api::unit.unit', ALL),
      ...cm('api::project-category.project-category', ALL),
      ...cm('api::unit-price-history.unit-price-history', ['read']),
      ...upload(MEDIA_EDIT),
    ],
  },
  {
    code: 'sales-manager',
    name: 'Sales Manager',
    description: 'Leads, inquiries, reservations, sales agents and the activity log. Assigns work to agents.',
    permissions: (): Perm[] => [
      ...cm('api::lead.lead', ['read', 'create', 'update']),
      ...cm('api::inquiry.inquiry', ['read', 'create', 'update', 'delete']),
      ...cm('api::reservation.reservation', ['read', 'create', 'update']),
      ...cm('api::reservation-history.reservation-history', ['read']),
      ...cm('api::sales-agent.sales-agent', ['read', 'create', 'update', 'delete']),
      ...cm('api::activity-log.activity-log', ['read']),
      ...cm('api::unit.unit', ['read']),
      ...cm('api::unit-price-history.unit-price-history', ['read']),
      ...cm('api::project.project', ['read']),
      ...cm('api::building.building', ['read']),
      ...upload(['plugin::upload.read']),
    ],
  },
  {
    code: 'sales-agent',
    name: 'Sales Agent',
    description: 'Only the leads, inquiries and reservations assigned to them (matched by their sales-agent email). Views units.',
    permissions: (): Perm[] => [
      ...cm('api::lead.lead', ['read', 'update'], [ASSIGNED_TO_ME]),
      ...cm('api::inquiry.inquiry', ['read', 'update'], [ASSIGNED_TO_ME]),
      ...cm('api::reservation.reservation', ['read', 'update'], [ASSIGNED_TO_ME]),
      ...cm('api::unit.unit', ['read']),
      ...cm('api::project.project', ['read']),
      ...cm('api::building.building', ['read']),
    ],
  },
  {
    code: 'viewer',
    name: 'Viewer',
    description: 'Read-only access to all business data. Cannot change anything.',
    permissions: (): Perm[] => [
      ...[
        'api::project.project',
        'api::building.building',
        'api::unit.unit',
        'api::unit-price-history.unit-price-history',
        'api::project-category.project-category',
        'api::page.page',
        'api::navigation.navigation',
        'api::global-setting.global-setting',
        'api::lead.lead',
        'api::career.career',
        'api::inquiry.inquiry',
        'api::reservation.reservation',
        'api::reservation-history.reservation-history',
        'api::sales-agent.sales-agent',
        'api::activity-log.activity-log',
      ].flatMap((subject) => cm(subject, ['read'])),
      ...upload(['plugin::upload.read']),
    ],
  },
];

/** Registers the "assigned to me" condition: matches records whose sales agent email is the signed-in user's email. */
function registerConditions(strapi: any) {
  const provider = strapi.service('admin::permission').conditionProvider;
  if (provider.has(ASSIGNED_TO_ME)) return;
  provider.registerMany([
    {
      displayName: 'Assigned to me (sales agent)',
      name: 'assigned-to-me',
      plugin: 'sakinah',
      handler: (user: { email: string }) => ({
        'assignedAgent.email': user.email,
      }),
    },
  ]);
}

/** Creates each role (and its permissions) only if it does not already exist. */
export async function ensureAdminRoles(strapi: any) {
  registerConditions(strapi);

  const roleService = strapi.service('admin::role');
  for (const def of ROLE_DEFS) {
    const existing = await strapi.db.query('admin::role').findOne({ where: { code: def.code } });
    if (existing) continue;

    const role = await roleService.create({ name: def.name, code: def.code, description: def.description });
    await roleService.assignPermissions(role.id, def.permissions());
    strapi.log.info(`[Sakinah] Created admin role: ${def.name}`);
  }
}
