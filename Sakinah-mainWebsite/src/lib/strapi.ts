import { cacheLife, cacheTag } from "next/cache";
import { projectList, type FeatureKey, type ProjectData, type ProjectTone } from "@/data/projects";
import { site } from "@/data/site";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

const STRAPI_URL = (process.env.STRAPI_URL ?? "http://127.0.0.1:1337").replace(/\/$/, "");
const STRAPI_TOKEN = process.env.STRAPI_API_TOKEN;
const FALLBACK_IMAGE = "/images/projects/page-hero.jpg";
/** One tag for all Strapi-backed data. The /api/revalidate webhook invalidates it. */
export const STRAPI_CACHE_TAG = "strapi";

const VALID_FEATURES = new Set<string>([
  "electricity",
  "outdoor",
  "security",
  "doors",
  "windows",
  "elevator",
  "plumbing",
  "storage",
  "intercom",
  "lobby",
  "facades",
  "structure",
  "gym",
  "garage",
  "mosque",
  "pool",
]);

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (STRAPI_TOKEN) headers.Authorization = `Bearer ${STRAPI_TOKEN}`;
  return headers;
}

export function strapiMediaUrl(pathOrUrl?: string | null): string | undefined {
  if (!pathOrUrl) return undefined;
  if (
    /^https?:\/\//.test(pathOrUrl) ||
    pathOrUrl.startsWith("/images/") ||
    pathOrUrl.startsWith("/files/") ||
    pathOrUrl.startsWith("/videos/")
  ) {
    return pathOrUrl;
  }
  return `${STRAPI_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

async function strapiGet<T>(path: string): Promise<T | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${STRAPI_URL}${path}`, {
      headers: authHeaders(),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export type CmsUnit = {
  id: string;
  unitNumber: string;
  unitType: "apartment" | "duplex" | "penthouse" | "villa";
  floor?: number;
  areaSqm?: number;
  bedrooms?: number;
  bathrooms?: number;
  price?: number;
  currency: string;
  availability: "available" | "reserved" | "sold";
  floorPlan?: string;
};

export type CmsBuilding = {
  id: string;
  name: string;
  floors?: number;
  status?: "planned" | "under_construction" | "delivered";
  units: CmsUnit[];
};

export type CmsProject = {
  id: string;
  title: string;
  heading: string;
  location: string;
  kicker: string;
  city?: string;
  metaDescription: string;
  statusTone: ProjectTone;
  image: string;
  hero: string;
  about: string;
  coords: { lat: number; lng: number };
  mapsUrl?: string;
  stats: Array<{ label: string; value: string }>;
  quote: string;
  aboutParagraphs: string[];
  modelTabs?: Array<{ label: string; image: string }>;
  features?: FeatureKey[];
  gallery?: string[];
  video?: string;
  brochure?: string;
  buildings: CmsBuilding[];
};

export function getStaticCmsProjects(lang: Locale): CmsProject[] {
  const dict = getDictionary(lang);
  return projectList.map((base) => staticToCmsProject(base, dict));
}

function staticToCmsProject(base: ProjectData, dict: ReturnType<typeof getDictionary>): CmsProject {
  const card = dict.projects[base.id];
  const detail = dict.projectDetails[base.id];
  return {
    id: base.id,
    title: card.title,
    heading: detail.heading,
    location: card.location,
    kicker: detail.kicker,
    city: detail.city,
    metaDescription: detail.metaDescription,
    statusTone: base.statusTone,
    image: base.image,
    hero: base.hero,
    about: base.about,
    coords: base.coords,
    mapsUrl: base.mapsUrl,
    stats: detail.stats,
    quote: detail.quote,
    aboutParagraphs: detail.about,
    modelTabs:
      base.models && detail.models
        ? base.models.map((image, i) => ({ label: detail.models?.[i] ?? String(i + 1), image }))
        : undefined,
    features: base.features,
    gallery: base.gallery,
    video: base.video,
    brochure: base.brochure,
    buildings: [],
  };
}

type StrapiMedia = { url?: string } | null | undefined;

type StrapiUnitItem = {
  documentId?: string;
  id?: number;
  unitNumber: string;
  unitType?: CmsUnit["unitType"];
  floor?: number;
  areaSqm?: number | string;
  bedrooms?: number;
  bathrooms?: number;
  price?: number | string;
  currency?: string;
  availability?: CmsUnit["availability"];
  floorPlan?: StrapiMedia;
};

type StrapiBuildingItem = {
  documentId?: string;
  id?: number;
  name: string;
  floors?: number;
  status?: CmsBuilding["status"];
  units?: StrapiUnitItem[];
};

type StrapiProjectItem = {
  documentId?: string;
  slug: string;
  name?: string;
  heading?: string;
  kicker?: string;
  city?: string;
  location?: string;
  description?: string;
  about?: string;
  quote?: string;
  saleStatus?: ProjectTone;
  latitude?: number;
  longitude?: number;
  mapsUrl?: string;
  stats?: Array<{ label?: string; value?: string }>;
  models?: Array<{ label?: string; image?: StrapiMedia; imagePath?: string }>;
  cover?: StrapiMedia;
  hero?: StrapiMedia;
  aboutImage?: StrapiMedia;
  gallery?: Array<{ url?: string }> | null;
  video?: StrapiMedia;
  brochure?: StrapiMedia;
  coverPath?: string;
  heroPath?: string;
  aboutPath?: string;
  galleryPaths?: string[];
  modelPaths?: string[];
  modelLabels?: string[];
  features?: string[];
  brochurePath?: string;
  videoPath?: string;
  buildings?: StrapiBuildingItem[];
};

function mapStrapiProject(
  item: StrapiProjectItem,
  dict: ReturnType<typeof getDictionary>,
  byId: Map<string, ProjectData>,
): CmsProject {
  const base = byId.get(item.slug);
  const fallback = base ? staticToCmsProject(base, dict) : undefined;

  const title = item.name?.trim() || fallback?.title || item.slug;
  const coverUrl = strapiMediaUrl(item.cover?.url) ?? item.coverPath ?? fallback?.image ?? FALLBACK_IMAGE;
  const heroUrl = strapiMediaUrl(item.hero?.url) ?? item.heroPath ?? fallback?.hero ?? coverUrl;
  const aboutUrl = strapiMediaUrl(item.aboutImage?.url) ?? item.aboutPath ?? fallback?.about ?? coverUrl;

  const galleryFromMedia = item.gallery
    ?.map((g) => strapiMediaUrl(g?.url))
    .filter((u): u is string => Boolean(u));
  const gallery =
    galleryFromMedia && galleryFromMedia.length > 0
      ? galleryFromMedia
      : item.galleryPaths && item.galleryPaths.length > 0
        ? item.galleryPaths
        : fallback?.gallery;

  const modelsFromComponent = item.models
    ?.map((m, i) => {
      const img = strapiMediaUrl(m.image?.url) ?? m.imagePath;
      return img ? { label: m.label?.trim() || String(i + 1), image: img } : null;
    })
    .filter((m): m is { label: string; image: string } => Boolean(m));

  const modelsFromPaths =
    item.modelPaths && item.modelPaths.length > 0
      ? item.modelPaths.map((image, i) => ({
          label: item.modelLabels?.[i] ?? String(i + 1),
          image,
        }))
      : undefined;

  const modelTabs =
    modelsFromComponent && modelsFromComponent.length > 0
      ? modelsFromComponent
      : modelsFromPaths ?? fallback?.modelTabs;

  const statsFromCms = item.stats
    ?.filter((s): s is { label: string; value: string } => Boolean(s?.label && s?.value))
    .map((s) => ({ label: s.label, value: s.value }));
  const stats =
    statsFromCms && statsFromCms.length > 0 ? statsFromCms : fallback?.stats ?? [];

  const aboutParagraphs =
    typeof item.about === "string" && item.about.trim().length > 0
      ? item.about
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean)
      : fallback?.aboutParagraphs ?? [];

  const features =
    Array.isArray(item.features) && item.features.length > 0
      ? (item.features.filter((f) => VALID_FEATURES.has(f)) as FeatureKey[])
      : fallback?.features;

  const buildings: CmsBuilding[] = (item.buildings ?? []).map((b, bi) => ({
    id: b.documentId ?? String(b.id ?? bi),
    name: b.name,
    floors: b.floors,
    status: b.status,
    units: (b.units ?? []).map((u, ui) => ({
      id: u.documentId ?? String(u.id ?? ui),
      unitNumber: u.unitNumber,
      unitType: u.unitType ?? "apartment",
      floor: u.floor,
      areaSqm: u.areaSqm != null ? Number(u.areaSqm) : undefined,
      bedrooms: u.bedrooms,
      bathrooms: u.bathrooms,
      price: u.price != null ? Number(u.price) : undefined,
      currency: u.currency || "EGP",
      availability: u.availability ?? "available",
      floorPlan: strapiMediaUrl(u.floorPlan?.url),
    })),
  }));

  return {
    id: item.slug,
    title,
    heading: item.heading?.trim() || title,
    location: item.location?.trim() || fallback?.location || "",
    kicker: item.kicker?.trim() || fallback?.kicker || item.location?.trim() || "",
    city: item.city?.trim() || fallback?.city,
    metaDescription: item.description?.trim() || fallback?.metaDescription || title,
    statusTone: item.saleStatus ?? fallback?.statusTone ?? "soon",
    image: coverUrl,
    hero: heroUrl,
    about: aboutUrl,
    coords:
      typeof item.latitude === "number" && typeof item.longitude === "number"
        ? { lat: item.latitude, lng: item.longitude }
        : fallback?.coords ?? { lat: 30.054, lng: 31.563 },
    mapsUrl: item.mapsUrl || fallback?.mapsUrl,
    stats,
    quote: item.quote?.trim() || fallback?.quote || "",
    aboutParagraphs,
    modelTabs,
    features,
    gallery,
    video: strapiMediaUrl(item.video?.url) ?? item.videoPath ?? fallback?.video,
    brochure: strapiMediaUrl(item.brochure?.url) ?? item.brochurePath ?? fallback?.brochure,
    buildings,
  };
}

/** Fetch all published projects from Strapi with automatic fallback to static data. */
export async function getCmsProjects(lang: Locale): Promise<CmsProject[]> {
  "use cache";
  cacheLife({ revalidate: 15 });
  cacheTag(STRAPI_CACHE_TAG);

  const dict = getDictionary(lang);
  const res = await strapiGet<{ data?: StrapiProjectItem[] }>(
    `/api/projects?locale=${lang}&sort=sortOrder:asc&populate=cover`,
  );
  if (!res?.data?.length) return getStaticCmsProjects(lang);

  const byId = new Map<string, ProjectData>(projectList.map((p) => [p.id, p]));
  return res.data
    .filter((item) => Boolean(item.slug))
    .map((item) => mapStrapiProject(item, dict, byId));
}

/** Fetch one project by slug (including stats, models, gallery, buildings & units). */
export async function getCmsProjectBySlug(
  lang: Locale,
  slug: string,
): Promise<CmsProject | null> {
  "use cache";
  cacheLife({ revalidate: 15 });
  cacheTag(STRAPI_CACHE_TAG);

  const dict = getDictionary(lang);
  const byId = new Map<string, ProjectData>(projectList.map((p) => [p.id, p]));

  const populate = [
    "populate[0]=cover",
    "populate[1]=hero",
    "populate[2]=aboutImage",
    "populate[3]=gallery",
    "populate[4]=video",
    "populate[5]=brochure",
    "populate[6]=stats",
    "populate[7]=models.image",
    "populate[8]=buildings.units.floorPlan",
  ].join("&");

  const res = await strapiGet<{ data?: StrapiProjectItem[] }>(
    `/api/projects?locale=${lang}&filters[slug][$eq]=${encodeURIComponent(slug)}&${populate}`,
  );

  const found = res?.data?.[0];
  if (found) return mapStrapiProject(found, dict, byId);

  const base = byId.get(slug);
  return base ? staticToCmsProject(base, dict) : null;
}

export type SiteSettings = {
  phone: string;
  phoneHref: string;
  email: string;
  whatsappPhone: string;
  /** Empty string when not set in Strapi (the page then uses the dictionary copy). */
  address: string;
  hoursHq: string;
  hoursSales: string;
  footerText: string;
  social: {
    facebook: string;
    instagram: string;
    youtube: string;
    linkedin: string;
    whatsapp: string;
  };
};

type StrapiGlobalSetting = {
  data?: {
    phone?: string;
    email?: string;
    whatsappPhone?: string;
    address?: string;
    hoursHq?: string;
    hoursSales?: string;
    footerText?: string;
    facebook?: string;
    instagram?: string;
    youtube?: string;
    linkedin?: string;
  };
};

/** Fetch Global Settings from Strapi with automatic fallback to static `site`. */
export async function getSiteSettings(lang: Locale): Promise<SiteSettings> {
  "use cache";
  cacheLife({ revalidate: 30 });
  cacheTag(STRAPI_CACHE_TAG);

  const res = await strapiGet<StrapiGlobalSetting>(`/api/global-setting?locale=${lang}`);
  const d = res?.data;
  const whatsappPhone = d?.whatsappPhone || site.whatsappPhone;
  const phone = d?.phone || site.phone;
  const digits = phone.replace(/\D/g, "");
  return {
    phone,
    phoneHref: digits ? `tel:+20${digits.replace(/^0/, "")}` : site.phoneHref,
    email: d?.email || site.email,
    whatsappPhone,
    address: d?.address?.trim() || "",
    hoursHq: d?.hoursHq?.trim() || "",
    hoursSales: d?.hoursSales?.trim() || "",
    footerText: d?.footerText?.trim() || "",
    social: {
      facebook: d?.facebook || site.social.facebook,
      instagram: d?.instagram || site.social.instagram,
      youtube: d?.youtube || site.social.youtube,
      linkedin: d?.linkedin || site.social.linkedin,
      whatsapp: `https://wa.me/${whatsappPhone}`,
    },
  };
}

export type LeadInput = {
  fullName: string;
  email?: string;
  phone?: string;
  message?: string;
  source?: "contact" | "interest" | "careers" | "newsletter" | "project";
  projectSlug?: string;
  unitNumber?: string;
};

/** Forward a website lead to Strapi server-side. */
export async function createStrapiLead(input: LeadInput): Promise<{ ok: boolean; status: number }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${STRAPI_URL}/api/leads`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ data: input }),
      signal: controller.signal,
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 503 };
  } finally {
    clearTimeout(timeout);
  }
}

/** Forward a Join Us application (including optional CV file) to Strapi's Careers collection. */
export async function createStrapiCareer(
  formData: FormData,
): Promise<{ ok: boolean; status: number }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const headers: Record<string, string> = {};
  if (STRAPI_TOKEN) headers.Authorization = `Bearer ${STRAPI_TOKEN}`;
  try {
    const res = await fetch(`${STRAPI_URL}/api/careers`, {
      method: "POST",
      headers,
      body: formData,
      signal: controller.signal,
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 503 };
  } finally {
    clearTimeout(timeout);
  }
}

export type CmsSeo = {
  metaTitle?: string;
  metaDescription?: string;
  ogImage?: string;
  noIndex?: boolean;
};

export type CmsSection = {
  __component: string;
  id?: number;
  [key: string]: unknown;
};

export type CmsPage = {
  title: string;
  slug: string;
  sections: CmsSection[];
  seo?: CmsSeo;
};

export type CmsNavItem = {
  label: string;
  href: string;
  openInNewTab?: boolean;
  sortOrder?: number;
};

export type CmsNavigation = {
  items: CmsNavItem[];
  ctaLabel?: string;
  ctaHref?: string;
};

export type CmsProjectCategory = {
  name: string;
  slug: string;
  description?: string;
};

type RawPage = {
  title?: string;
  slug?: string;
  sections?: CmsSection[];
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    ogImage?: StrapiMedia;
    noIndex?: boolean;
  };
};

async function fetchCmsPage(lang: Locale, slug: string, draft: boolean): Promise<CmsPage | null> {
  const statusParam = draft ? "&status=draft" : "";
  const query = [
    `locale=${lang}`,
    `filters[slug][$eq]=${encodeURIComponent(slug)}`,
    `populate[sections][populate]=*`,
    `populate[seo][populate]=ogImage`,
  ].join("&");

  const res = await strapiGet<{ data?: RawPage[] }>(`/api/pages?${query}${statusParam}`);
  const item = res?.data?.[0];
  if (!item?.slug) return null;

  return {
    title: item.title || item.slug,
    slug: item.slug,
    sections: Array.isArray(item.sections) ? item.sections : [],
    seo: item.seo
      ? {
          metaTitle: item.seo.metaTitle,
          metaDescription: item.seo.metaDescription,
          ogImage: strapiMediaUrl(item.seo.ogImage?.url),
          noIndex: item.seo.noIndex,
        }
      : undefined,
  };
}

/** Fetch a published Page Builder page by slug. */
export async function getCmsPage(lang: Locale, slug: string): Promise<CmsPage | null> {
  "use cache";
  cacheLife({ revalidate: 15 });
  cacheTag(STRAPI_CACHE_TAG);
  return fetchCmsPage(lang, slug, false);
}

/** Fetch a draft Page Builder page for preview (uncached). */
export async function getCmsPageDraft(lang: Locale, slug: string): Promise<CmsPage | null> {
  return fetchCmsPage(lang, slug, true);
}

/** Fetch header navigation links from Strapi (returns null if not configured yet). */
export async function getCmsNavigation(lang: Locale): Promise<CmsNavigation | null> {
  "use cache";
  cacheLife({ revalidate: 30 });
  cacheTag(STRAPI_CACHE_TAG);

  const res = await strapiGet<{
    data?: { items?: CmsNavItem[]; ctaLabel?: string; ctaHref?: string };
  }>(`/api/navigation?locale=${lang}&populate=items`);
  if (!res?.data?.items?.length) return null;
  const items = [...res.data.items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return { items, ctaLabel: res.data.ctaLabel, ctaHref: res.data.ctaHref };
}

/** Fetch project categories from Strapi. */
export async function getCmsProjectCategories(lang: Locale): Promise<CmsProjectCategory[]> {
  "use cache";
  cacheLife({ revalidate: 30 });
  cacheTag(STRAPI_CACHE_TAG);

  const res = await strapiGet<{ data?: CmsProjectCategory[] }>(
    `/api/project-categories?locale=${lang}&sort=sortOrder:asc`,
  );
  return res?.data ?? [];
}

