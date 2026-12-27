import { defineApp } from '@strapi/strapi';
import { seedSakinah } from './seed';
import { registerDocumentHooks } from './audit/hooks';
import { ensureAdminRoles } from './admin-roles';

export default defineApp({
  register({ strapi }) {
    registerDocumentHooks(strapi);
  },

  async bootstrap({ strapi }) {
    await seedSakinah(strapi);
    await ensureAdminRoles(strapi);
  },
});
