import { expireDueReservations } from '../src/audit/reservation-rules';

export default {
  expireReservations: {
    task: async ({ strapi }: { strapi: any }) => {
      const expired = await expireDueReservations(strapi);
      if (expired > 0) {
        strapi.log.info(`[Sakinah] Expired ${expired} pending reservation(s)`);
      }
    },
    options: {
      rule: '*/5 * * * *',
    },
  },
};
