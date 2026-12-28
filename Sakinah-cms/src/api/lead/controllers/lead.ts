
import { factories } from '@strapi/strapi';

const ALLOWED_SOURCES = [
  'contact',
  'interest',
  'careers',
  'newsletter',
  'project',
] as const;

type LeadSource = (typeof ALLOWED_SOURCES)[number];

const isLeadSource = (value: string): value is LeadSource =>
  ALLOWED_SOURCES.includes(value as LeadSource);

export default factories.createCoreController('api::lead.lead', ({ strapi }) => ({

  async create(ctx) {

    const payload = (ctx.request.body?.data ?? ctx.request.body ?? {}) as Record<string, unknown>;

    const fullName = String(payload.fullName ?? '').trim();

    if (!fullName) {
      return ctx.badRequest('fullName is required');
    }

    const source = String(payload.source ?? 'contact');

    const entry = await strapi.documents('api::lead.lead').create({
      data: {
        fullName,
        email: payload.email ? String(payload.email).trim() : undefined,
        phone: payload.phone ? String(payload.phone).trim() : undefined,
        message: payload.message ? String(payload.message).trim() : undefined,
        source: isLeadSource(source) ? source : 'contact',
        status: 'new',
        projectSlug: payload.projectSlug ? String(payload.projectSlug).trim() : undefined,
        unitNumber: payload.unitNumber ? String(payload.unitNumber).trim() : undefined,
      },
    });

    // A question about a project or unit also becomes an Inquiry for sales follow-up.
    const message = payload.message ? String(payload.message).trim() : '';

    const isQuestion = message.length > 0 && ['contact', 'interest', 'project'].includes(source);

    if (isQuestion) {
      await strapi.documents('api::inquiry.inquiry').create({
        data: {
          question: message,
          projectSlug: payload.projectSlug ? String(payload.projectSlug).trim() : undefined,
          unitNumber: payload.unitNumber ? String(payload.unitNumber).trim() : undefined,
          status: 'open',
          lead: { connect: [{ documentId: entry.documentId }] } as any,
        },
      });
    }

    const sanitized = await this.sanitizeOutput(entry, ctx);

    return this.transformResponse(sanitized);
  },

}));
