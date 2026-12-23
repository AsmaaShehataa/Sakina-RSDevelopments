/**
 * Language-neutral site data (contacts, URLs, images, ids).
 * All translatable copy lives in `src/i18n/dictionaries`.
 */
export const site = {
  phone: "015-0000-1696",
  phoneHref: "tel:+201500001696",
  email: "hello@sakinahegypt.com",
  /** Official WhatsApp (matches live site + user request). */
  whatsappPhone: "201500001696",
  whatsapp: "https://wa.me/201500001696",
  /** HR / Join Us WhatsApp number. */
  careersWhatsappPhone: "201500001689",
  /** Contact form WhatsApp redirect number. */
  contactWhatsappPhone: "201500001689",
  blogUrl: "https://sakinah.com.eg/blog",
  /** Verified against live sakinah.com.eg footer Global Section. */
  social: {
    facebook: "https://www.facebook.com/SakinahEgypt",
    instagram: "https://www.instagram.com/sakinahegypt/",
    youtube: "https://www.youtube.com/@SakinahDevelopments",
    linkedin: "https://www.linkedin.com/company/sakinah-developments/",
    whatsapp: "https://wa.me/201500001696",
  },
  logoWhite:
    "/images/logo-white.png",
  logoBlack:
    "/images/logo-black.png",
  /** Company profile PDF for the footer download button. */
  companyProfile: "/files/sakinah-company-profile.pdf",
  heroImage:
    "/images/hero.jpg",
  /** Full 1080p hero clip — desktop only. Phones show a still photo instead. */
  heroVideo: "/images/hero/slide-video.mp4",
  heroVideoPoster: "/images/hero/slide-video-poster.jpg",
  /** Single still for the phone hero. No video is loaded on phones. */
  heroMobileStill: "/images/projects/page-hero.jpg",
  /** Home hero slider — photo or video backgrounds (same copy for now). */
  heroSlides: [
    { type: "video", src: "/images/hero/slide-video.mp4" },
    { type: "image", src: "/images/projects/page-hero.jpg" },
    { type: "image", src: "/images/hero/slide-1.jpg" },
    { type: "image", src: "/images/hero/slide-2.jpg" },
    { type: "image", src: "/images/hero/slide-3.jpg" },
    { type: "image", src: "/images/hero/slide-4.jpg" },
    { type: "image", src: "/images/hero/slide-5.jpg" },
    { type: "image", src: "/images/hero/slide-6.jpg" },
  ] as const,
  /** Local copy of the company promo. The old Gardenia-Promo.mp4 URL now 404s. */
  aboutVideo: "/videos/seraya.mp4",
  aboutVideoPoster: "/images/about-video-poster.jpg",
} as const;

/** Build a WhatsApp chat URL for the official number (or a custom phone) with optional prefilled message. */
export function whatsappUrl(text?: string, phone: string = site.whatsappPhone) {
  // Same short link as live sakinah.com.eg — avoids api.whatsapp.com deep-link failures when the desktop app is missing.
  const base = `https://wa.me/${phone}`;
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text)}`;
}

export type NavKey = "home" | "about" | "projects" | "contact" | "careers" | "blog";

export const nav: Array<{ key: NavKey; href: string; external?: boolean }> = [
  { key: "home", href: "/" },
  { key: "about", href: "/about" },
  { key: "projects", href: "/projects" },
  { key: "contact", href: "/contact-us" },
  { key: "careers", href: "/careers" },
  { key: "blog", href: site.blogUrl, external: true },
];

export { projectList as projects } from "./projects";
export type { ProjectId, ProjectTone } from "./projects";

/**
 * Home company-numbers block — values live here (not in JSX).
 * Labels are translated in dictionaries under `companyStats`.
 */
export const companyStats = [
  { id: "projects", value: 6, suffix: "+" },
  { id: "units", value: 80, suffix: "+" },
  { id: "years", value: 30, suffix: "+" },
  { id: "areas", value: 5, suffix: "+" },
] as const;

export type CompanyStatId = (typeof companyStats)[number]["id"];

/** Tall side image next to the stats (Saqeefah-style split). */
export const companyStatsImage = "/images/hero/slide-5.jpg";

/** Order matches https://sakinah.com.eg clients row. */
export const partners = [
  {
    name: "ABB",
    src: "/images/partners/abb.png",
  },
  {
    name: "Elsewedy Cables",
    src: "/images/partners/elsewedy.png",
    /** Near-black mark; light silhouette for dark-section contrast. */
    srcOnDark: "/images/partners/elsewedy-light.png",
  },
  {
    name: "Jotun",
    src: "/images/partners/jotun.png",
  },
  {
    name: "Baenninger",
    src: "/images/partners/baenninger.png",
  },
  {
    name: "Ceramica Cleopatra",
    src: "/images/partners/cleopatra.png",
  },
  {
    name: "Schneider Electric",
    src: "/images/partners/schneider-electric.png",
  },
] as const;

/** Gallery images — alt text lives in the dictionaries (`pages.media.alts`, same order). */
export const mediaGallery = [
  "/images/media/01-liora-residence-project.webp",
  "/images/media/02-liora-residence.webp",
  "/images/media/03-beit-al-watan.webp",
  "/images/media/04-beit-al-watan-apartments.webp",
  "/images/media/05-fifth-settlement-area.png",
  "/images/media/06-fifth-settlement.webp",
  "/images/media/07-new-cairo-roads.jpg",
] as const;
