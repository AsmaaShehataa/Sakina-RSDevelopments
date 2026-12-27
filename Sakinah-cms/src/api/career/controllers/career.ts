import { factories } from '@strapi/strapi';

const MAX_CV_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXT = /\.(pdf|doc|docx)$/i;

type UploadedFile = {
  originalFilename?: string;
  name?: string;
  size?: number;
  filepath?: string;
  path?: string;
  mimetype?: string;
  type?: string;
};

function parsePayload(body: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!body) return {};
  if (typeof body.data === 'string') {
    try {
      return JSON.parse(body.data) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (body.data && typeof body.data === 'object') {
    return body.data as Record<string, unknown>;
  }
  return body;
}

export default factories.createCoreController('api::career.career', ({ strapi }) => ({
  async create(ctx) {
    const payload = parsePayload(ctx.request.body as Record<string, unknown> | undefined);
    const fullName = String(payload.fullName ?? '').trim();
    const email = String(payload.email ?? '').trim();
    const phone = String(payload.phone ?? '').trim();

    if (!fullName) return ctx.badRequest('fullName is required');
    if (!email) return ctx.badRequest('email is required');
    if (!phone) return ctx.badRequest('phone is required');

    const filesMap = (ctx.request.files ?? {}) as Record<string, UploadedFile | UploadedFile[]>;
    const rawFile = filesMap.cv ?? filesMap['files.cv'];
    const cvFile = Array.isArray(rawFile) ? rawFile[0] : rawFile;

    let cvId: number | undefined;
    if (cvFile && (cvFile.size ?? 0) > 0) {
      const filename = cvFile.originalFilename ?? cvFile.name ?? '';
      if (!ALLOWED_EXT.test(filename)) {
        return ctx.badRequest('CV must be a PDF or Word document (.pdf, .doc, .docx)');
      }
      if ((cvFile.size ?? 0) > MAX_CV_BYTES) {
        return ctx.badRequest('CV file exceeds the 10 MB limit');
      }

      const uploaded = await strapi
        .plugin('upload')
        .service('upload')
        .upload({
          data: {},
          files: cvFile,
        });

      if (Array.isArray(uploaded) && uploaded[0]?.id) {
        cvId = uploaded[0].id as number;
      }
    }

    const entry = await strapi.documents('api::career.career').create({
      data: {
        fullName,
        email,
        phone,
        jobTitle: payload.jobTitle ? String(payload.jobTitle).trim() : undefined,
        jobCode: payload.jobCode ? String(payload.jobCode).trim() : undefined,
        experience: payload.experience ? String(payload.experience).trim() : undefined,
        additionalInfo: payload.additionalInfo ? String(payload.additionalInfo).trim() : undefined,
        cv: cvId,
        status: 'new',
      },
      populate: { cv: true },
    });

    const sanitized = await this.sanitizeOutput(entry, ctx);
    return this.transformResponse(sanitized);
  },
}));
