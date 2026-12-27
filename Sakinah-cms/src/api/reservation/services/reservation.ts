import { factories } from '@strapi/strapi';

// Reservation business rules and audit logging run in src/audit/hooks.ts,
// so they apply to admin-panel edits, API calls and the expiry job alike.
export default factories.createCoreService('api::reservation.reservation');
