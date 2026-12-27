import type { Core } from '@strapi/strapi';

const PUBLIC_PERMISSIONS = [
  'api::project.project.find',
  'api::project.project.findOne',
  'api::building.building.find',
  'api::building.building.findOne',
  'api::unit.unit.find',
  'api::unit.unit.findOne',
  'api::global-setting.global-setting.find',
  'api::navigation.navigation.find',
  'api::project-category.project-category.find',
  'api::project-category.project-category.findOne',
  'api::page.page.find',
  'api::page.page.findOne',
  'api::lead.lead.create',
  'api::career.career.create',
];

const numbered = (dir: string, count: number, ext: string) =>
  Array.from({ length: count }, (_, i) => `${dir}/${String(i + 1).padStart(2, '0')}.${ext}`);

const baseFeatures = [
  'electricity',
  'outdoor',
  'security',
  'doors',
  'windows',
  'elevator',
  'plumbing',
  'storage',
  'intercom',
  'lobby',
  'facades',
  'structure',
];

type SeedProject = {
  slug: string;
  saleStatus: 'available' | 'soon' | 'sold';
  sortOrder: number;
  latitude: number;
  longitude: number;
  mapsUrl?: string;
  coverPath: string;
  heroPath: string;
  aboutPath: string;
  galleryPaths?: string[];
  modelPaths?: string[];
  features?: string[];
  brochurePath?: string;
  videoPath?: string;
  ar: {
    name: string;
    heading?: string;
    kicker: string;
    city?: string;
    location: string;
    description: string;
    about: string;
    quote: string;
    stats?: Array<{ label: string; value: string }>;
    modelLabels?: string[];
  };
  en: {
    name: string;
    heading?: string;
    kicker: string;
    city?: string;
    location: string;
    description: string;
    about: string;
    quote: string;
    stats?: Array<{ label: string; value: string }>;
    modelLabels?: string[];
  };
};

const SEED_PROJECTS: SeedProject[] = [
  {
    slug: 'sakinah14',
    saleStatus: 'available',
    sortOrder: 1,
    latitude: 30.0540134,
    longitude: 31.5632191,
    mapsUrl: 'https://maps.app.goo.gl/HkYyDLXboDjqFEax7',
    coverPath: '/images/projects/sakinah-14.jpeg',
    heroPath: '/images/projects/sakinah14/hero.jpeg',
    aboutPath: '/images/projects/sakinah14/about.jpeg',
    modelPaths: [1, 2, 3, 4].map((n) => `/images/projects/sakinah14/models/${n}.jpeg`),
    features: baseFeatures,
    galleryPaths: numbered('/images/projects/sakinah14/gallery', 10, 'jpeg'),
    brochurePath: '/files/sakinah14-brochure.pdf',
    ar: {
      name: 'سكينة 14 – الحي الرابع',
      heading: 'Sakinah 14 - الحي الرابع',
      kicker: 'الحي الرابع – بيت الوطن، القاهرة الجديدة',
      location: 'بيت الوطن - القاهرة الجديدة',
      description:
        'سكينة 14 في الحي الرابع – بيت الوطن بالقاهرة الجديدة: 10 وحدات بمساحات من 187 إلى 255 م2، واستلام بعد 6 أشهر من التعاقد.',
      about:
        'اسكن بالقرب من النادي الأهلي ومنطقة النوادي، مع اتصال بمحاور القاهرة الجديدة ومنطقة الخدمات «الفيوزون».\n\nيمنحك الحي الرابع مباني محدودة الارتفاع وموقعاً يجمع هدوء السكن والقرب من التجمع وامتدادات شرق القاهرة.',
      quote: 'عيش حياة الكمباوند، في أرقي أحياء القاهرة الجديدة',
      stats: [
        { label: 'عدد المباني', value: '1' },
        { label: 'عدد الوحدات', value: '10' },
        { label: 'مساحة الوحدات', value: '187 – 255 م2' },
        { label: 'إستلام المشروع', value: '6 أشهر من التعاقد' },
      ],
      modelLabels: ['G-R', 'G-L', 'T-R', 'T-L'],
    },
    en: {
      name: 'Sakinah 14 – District 4',
      heading: 'Sakinah 14 – District 4',
      kicker: 'District 4 – Beit Al Watan, New Cairo',
      location: 'Beit Al Watan – New Cairo',
      description:
        'Sakinah 14 in District 4, Beit Al Watan, New Cairo: 10 units from 187 to 255 m², delivery 6 months from contract.',
      about:
        "Live close to Al Ahly Club and the clubs area, with easy access to New Cairo's main axes and the Fusion services area.\n\nDistrict 4 offers low-rise buildings and a location that combines the calm of home with proximity to the Fifth Settlement.",
      quote: "Live the compound life in one of New Cairo's finest districts",
      stats: [
        { label: 'Buildings', value: '1' },
        { label: 'Units', value: '10' },
        { label: 'Unit areas', value: '187 – 255 m²' },
        { label: 'Delivery', value: '6 months from contract' },
      ],
      modelLabels: ['G-R', 'G-L', 'T-R', 'T-L'],
    },
  },
  {
    slug: 'sakinah13',
    saleStatus: 'soon',
    sortOrder: 2,
    latitude: 30.0665,
    longitude: 31.573,
    coverPath: '/images/projects/sakinah-13.png',
    heroPath: '/images/projects/sakinah13/hero.jpg',
    aboutPath: '/images/projects/sakinah13/about.jpg',
    ar: {
      name: 'سَكينة 13',
      kicker: 'نورث هاوس',
      city: 'القاهرة الجديدة',
      location: 'نورث هاوس - القاهرة الجديدة',
      description: 'سكينة 13 في نورث هاوس بالقاهرة الجديدة – قريباً. سجل اهتمامك الآن.',
      about: '',
      quote: '',
    },
    en: {
      name: 'Sakinah 13',
      kicker: 'North House',
      city: 'New Cairo',
      location: 'North House – New Cairo',
      description: 'Sakinah 13 in North House, New Cairo – coming soon. Register your interest now.',
      about: '',
      quote: '',
    },
  },
  {
    slug: 'sakinah12',
    saleStatus: 'soon',
    sortOrder: 3,
    latitude: 30.0620131,
    longitude: 31.5706619,
    mapsUrl: 'https://maps.app.goo.gl/oZjJoqYAG4NCPjTe8',
    coverPath: '/images/projects/sakinah-12.png',
    heroPath: '/images/projects/sakinah12/hero.jpg',
    aboutPath: '/images/projects/sakinah12/about.jpg',
    ar: {
      name: 'سكينة 12 – الحي الثالث',
      kicker: 'بيت الوطن',
      city: 'القاهرة الجديدة',
      location: 'بيت الوطن - القاهرة الجديدة',
      description: 'سكينة 12 في بيت الوطن بالقاهرة الجديدة – قريباً. سجل اهتمامك الآن.',
      about: '',
      quote: '',
    },
    en: {
      name: 'Sakinah 12 – District 3',
      kicker: 'Beit Al Watan',
      city: 'New Cairo',
      location: 'Beit Al Watan – New Cairo',
      description: 'Sakinah 12 in Beit Al Watan, New Cairo – coming soon. Register your interest now.',
      about: '',
      quote: '',
    },
  },
  {
    slug: 'townhills',
    saleStatus: 'soon',
    sortOrder: 4,
    latitude: 30.112,
    longitude: 31.368,
    coverPath: '/images/projects/townhills.png',
    heroPath: '/images/projects/townhills/hero.jpg',
    aboutPath: '/images/projects/townhills/about.jpg',
    ar: {
      name: 'تاون هيلز – Townhills',
      kicker: 'فيلات',
      city: 'هيليوبوليس الجديدة',
      location: 'فيلات - هيليوبوليس الجديدة',
      description: 'تاون هيلز: مشروع فيلات في هيليوبوليس الجديدة – قريباً. سجل اهتمامك الآن.',
      about: '',
      quote: '',
    },
    en: {
      name: 'Townhills',
      kicker: 'Villas',
      city: 'New Heliopolis',
      location: 'Villas – New Heliopolis',
      description: 'Townhills: a villa project in New Heliopolis – coming soon. Register your interest now.',
      about: '',
      quote: '',
    },
  },
  {
    slug: 'liora',
    saleStatus: 'available',
    sortOrder: 5,
    latitude: 30.0688,
    longitude: 31.5762,
    coverPath: '/images/projects/liora.jpg',
    heroPath: '/images/projects/liora/hero.jpg',
    aboutPath: '/images/projects/liora/about.jpg',
    modelPaths: [1, 2, 3, 4].map((n) => `/images/projects/liora/models/${n}.png`),
    features: [...baseFeatures, 'gym', 'garage', 'mosque', 'pool'],
    galleryPaths: numbered('/images/projects/liora/gallery', 4, 'jpg'),
    brochurePath: '/files/liora-brochure.pdf',
    ar: {
      name: 'ليورا ريزيدنس – Liora',
      heading: 'ليورا ريزيدنس - Liora',
      kicker: 'نورث هاوس',
      city: 'القاهرة الجديدة',
      location: 'نورث هاوس - القاهرة الجديدة',
      description:
        'ليورا ريزيدنس في نورث هاوس بالقاهرة الجديدة: عمارتان و16 وحدة بمساحات من 146 إلى 175 م2، واستلام 12/2028.',
      about:
        'يقع المشروع في حي نورث هاوس - شمال بيت الوطن - بمدينة القاهرة الجديدة، ويتكون من عمارتين سكنيتين تضمان 16 وحدة مصممة بأعلى معايير الجودة والراحة والأمان.',
      quote: 'عيش حياة الكمباوند، في أرقي أحياء القاهرة الجديدة',
      stats: [
        { label: 'عدد المباني', value: '2' },
        { label: 'مساحة البناء', value: '2886 م2' },
        { label: 'عدد الوحدات', value: '16' },
        { label: 'مساحة الوحدات', value: '146 – 175 م2' },
        { label: 'نوع الواجهة', value: 'Contemporary Modern' },
        { label: 'إستلام المشروع', value: '12/2028' },
      ],
      modelLabels: ['A', 'B', 'C', 'D'],
    },
    en: {
      name: 'Liora Residence',
      heading: 'Liora Residence',
      kicker: 'North House',
      city: 'New Cairo',
      location: 'North House – New Cairo',
      description:
        'Liora Residence in North House, New Cairo: two buildings and 16 units from 146 to 175 m², delivery 12/2028.',
      about:
        'The project is located in North House — north of Beit Al Watan — in New Cairo. It consists of 2 residential buildings with 16 units designed to the highest standards of quality, comfort and safety.',
      quote: "Live the compound life in one of New Cairo's finest districts",
      stats: [
        { label: 'Buildings', value: '2' },
        { label: 'Built-up area', value: '2,886 m²' },
        { label: 'Units', value: '16' },
        { label: 'Unit areas', value: '146 – 175 m²' },
        { label: 'Facade style', value: 'Contemporary Modern' },
        { label: 'Delivery', value: '12/2028' },
      ],
      modelLabels: ['A', 'B', 'C', 'D'],
    },
  },
  {
    slug: 'seraya',
    saleStatus: 'sold',
    sortOrder: 6,
    latitude: 30.0205,
    longitude: 31.448,
    coverPath: '/images/projects/seraya.png',
    heroPath: '/images/projects/seraya/hero.jpg',
    aboutPath: '/images/projects/seraya/about.jpg',
    features: [...baseFeatures.filter((f) => f !== 'outdoor'), 'gym', 'garage'],
    videoPath: '/videos/seraya.mp4',
    brochurePath: '/files/seraya-brochure.pdf',
    ar: {
      name: 'سيرايا – Seraya',
      heading: 'سيرايا - Seraya',
      kicker: 'جاردينيا هايتس 02',
      city: 'القاهرة الجديدة',
      location: 'جاردينيا هايتس 02 - القاهرة الجديدة',
      description:
        'سيرايا في جاردينيا هايتس 02 بالقاهرة الجديدة: عمارتان و14 وحدة بمساحات من 124 إلى 205 م2، واستلام فوري.',
      about:
        'يقع المشروع في حي جاردينيا هايتس 02 - بمدينة القاهرة الجديدة، ويتكون من عمارتين سكنيتين تضمان 14 وحدة مصممة بأعلى معايير الجودة والراحة والأمان.',
      quote: 'فخامة التصميم .. ورفاهية الحياة',
      stats: [
        { label: 'عدد المباني', value: '2' },
        { label: 'مساحة البناء', value: '1744 م2' },
        { label: 'عدد الوحدات', value: '14' },
        { label: 'مساحة الوحدات', value: '124 – 205 م2' },
        { label: 'نوع الواجهة', value: 'Classical French' },
        { label: 'إستلام المشروع', value: 'إستلام فوري' },
      ],
    },
    en: {
      name: 'Seraya',
      heading: 'Seraya',
      kicker: 'Gardenia Heights 02',
      city: 'New Cairo',
      location: 'Gardenia Heights 02 – New Cairo',
      description:
        'Seraya in Gardenia Heights 02, New Cairo: two buildings and 14 units from 124 to 205 m², immediate delivery.',
      about:
        'The project is located in Gardenia Heights 02 in New Cairo. It consists of 2 residential buildings with 14 units designed to the highest standards of quality, comfort and safety.',
      quote: 'Elegant design .. and a life of luxury',
      stats: [
        { label: 'Buildings', value: '2' },
        { label: 'Built-up area', value: '1,744 m²' },
        { label: 'Units', value: '14' },
        { label: 'Unit areas', value: '124 – 205 m²' },
        { label: 'Facade style', value: 'Classical French' },
        { label: 'Delivery', value: 'Immediate delivery' },
      ],
    },
  },
];

async function ensureLocales(strapi: Core.Strapi) {
  const localeService = strapi.plugin('i18n').service('locales');
  const existing = await localeService.find();
  const codes = new Set(existing.map((l: { code: string }) => l.code));

  if (!codes.has('ar')) {
    await localeService.create({ name: 'Arabic (ar)', code: 'ar' });
  }
  if (!codes.has('en')) {
    await localeService.create({ name: 'English (en)', code: 'en' });
  }
}

async function ensurePublicPermissions(strapi: Core.Strapi) {
  const publicRole = await strapi.db.query('plugin::users-permissions.role').findOne({
    where: { type: 'public' },
  });
  if (!publicRole) return;

  const existing = await strapi.db.query('plugin::users-permissions.permission').findMany({
    where: { role: publicRole.id },
  });
  const existingActions = new Set(existing.map((p: { action: string }) => p.action));

  for (const action of PUBLIC_PERMISSIONS) {
    if (!existingActions.has(action)) {
      await strapi.db.query('plugin::users-permissions.permission').create({
        data: { action, role: publicRole.id },
      });
    }
  }
}

/** Real website copy (matches the dictionaries in the Next.js app). */
const GLOBAL_COPY: Record<'en' | 'ar', Record<string, string>> = {
  en: {
    address: 'Lotus, New Cairo, Egypt',
    hoursHq: 'Headquarters: Saturday – Thursday, 10:00 AM – 6:00 PM',
    hoursSales: 'Sales & customer care: Saturday – Thursday, 10:00 AM – 6:00 PM',
    footerText: '',
  },
  ar: {
    address: 'Lotus, New Cairo, Egypt',
    hoursHq: 'المقر الرئيسي: السبت – الخميس من 10:00 ص إلى 6:00 م',
    hoursSales: 'المبيعات وخدمة العملاء: السبت – الخميس من 10:00 ص إلى 6:00 م',
    footerText: '',
  },
};

/** Placeholder values written by the first seed. Only these untouched values are replaced. */
const OLD_PLACEHOLDERS: Record<'en' | 'ar', Record<string, string>> = {
  en: {
    address: 'New Cairo, Egypt',
    hoursHq: 'Sunday – Thursday, 10:00 AM – 6:00 PM',
    hoursSales: 'Daily, 10:00 AM – 8:00 PM',
    footerText: 'Sakinah Real Estate Development — a lifestyle you deserve.',
  },
  ar: {
    address: 'القاهرة الجديدة، مصر',
    hoursHq: 'الأحد – الخميس، 10:00 صباحاً – 6:00 مساءً',
    hoursSales: 'يومياً، 10:00 صباحاً – 8:00 مساءً',
    footerText: 'سكينة للتطوير العقاري — أسلوب حياة تستحقه.',
  },
};

async function migratePlaceholders(strapi: Core.Strapi) {
  const docs = strapi.documents('api::global-setting.global-setting');
  for (const locale of ['en', 'ar'] as const) {
    const row = (await docs.findFirst({ locale })) as Record<string, unknown> | null;
    if (!row || typeof row.documentId !== 'string') continue;
    const patch: Record<string, string> = {};
    for (const [key, oldValue] of Object.entries(OLD_PLACEHOLDERS[locale])) {
      if (row[key] === oldValue) patch[key] = GLOBAL_COPY[locale][key];
    }
    if (Object.keys(patch).length > 0) {
      await docs.update({ documentId: row.documentId, locale, data: patch as any });
    }
  }
}

async function ensureGlobalSettings(strapi: Core.Strapi) {
  const docs = strapi.documents('api::global-setting.global-setting');
  const existing = await docs.findFirst({ locale: 'en' });
  if (existing) {
    await migratePlaceholders(strapi);
    return;
  }

  const shared = {
    phone: '015-0000-1696',
    email: 'hello@sakinahegypt.com',
    whatsappPhone: '201500001696',
    facebook: 'https://www.facebook.com/SakinahEgypt',
    instagram: 'https://www.instagram.com/sakinahegypt/',
    youtube: 'https://www.youtube.com/@SakinahDevelopments',
    linkedin: 'https://www.linkedin.com/company/sakinah-developments/',
  };

  const created = await docs.create({
    locale: 'en',
    data: {
      ...shared,
      ...GLOBAL_COPY.en,
    } as any,
  });

  await docs.update({
    documentId: created.documentId,
    locale: 'ar',
    data: {
      ...shared,
      ...GLOBAL_COPY.ar,
    } as any,
  });
}

async function ensureProjects(strapi: Core.Strapi) {
  const docs = strapi.documents('api::project.project');
  const existing = await docs.findMany({ locale: 'en', populate: ['stats'] });
  if (existing.length > 0) {
    // Sync saleStatus & backfill stats/heading for already-seeded projects
    const bySlug = new Map(SEED_PROJECTS.map((p) => [p.slug, p]));
    for (const row of existing as Array<{
      documentId: string;
      slug?: string;
      saleStatus?: string;
      stats?: unknown[];
      heading?: string;
    }>) {
      const seed = row.slug ? bySlug.get(row.slug) : undefined;
      if (!seed) continue;
      if (row.saleStatus !== seed.saleStatus || !row.heading || (seed.en.stats?.length && !row.stats?.length)) {
        await docs.update({
          documentId: row.documentId,
          locale: 'en',
          status: 'published',
          data: {
            saleStatus: seed.saleStatus,
            heading: seed.en.heading ?? seed.en.name,
            ...(seed.en.stats ? { stats: seed.en.stats } : {}),
          } as any,
        });
        await docs.update({
          documentId: row.documentId,
          locale: 'ar',
          status: 'published',
          data: {
            saleStatus: seed.saleStatus,
            heading: seed.ar.heading ?? seed.ar.name,
            ...(seed.ar.stats ? { stats: seed.ar.stats } : {}),
          } as any,
        });
      }
    }
    return;
  }

  for (const item of SEED_PROJECTS) {
    const shared = {
      slug: item.slug,
      saleStatus: item.saleStatus,
      sortOrder: item.sortOrder,
      latitude: item.latitude,
      longitude: item.longitude,
      mapsUrl: item.mapsUrl,
      coverPath: item.coverPath,
      heroPath: item.heroPath,
      aboutPath: item.aboutPath,
      galleryPaths: item.galleryPaths,
      modelPaths: item.modelPaths,
      features: item.features,
      brochurePath: item.brochurePath,
      videoPath: item.videoPath,
    };

    const created = await docs.create({
      locale: 'en',
      status: 'published',
      data: {
        ...shared,
        ...item.en,
      } as any,
    });

    await docs.update({
      documentId: created.documentId,
      locale: 'ar',
      status: 'published',
      data: {
        ...shared,
        ...item.ar,
      } as any,
    });
  }
}

export async function seedSakinah(strapi: Core.Strapi) {
  await ensureLocales(strapi);
  await ensurePublicPermissions(strapi);
  await ensureGlobalSettings(strapi);
  await ensureProjects(strapi);
  strapi.log.info('[Sakinah] Bootstrap seed complete');
}
