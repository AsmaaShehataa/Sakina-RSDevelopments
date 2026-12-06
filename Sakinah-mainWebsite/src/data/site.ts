/**
 * Language-neutral site data (contacts, URLs, images, ids).
 * All translatable copy lives in `src/i18n/dictionaries`.
 */
export const site = {
  phone: "015-0000-1696",
  phoneHref: "tel:+201500001696",
  email: "hello@sakinahegypt.com",
  whatsapp: "https://wa.me/201117666523",
  blogUrl: "https://sakinahegypt.com/blog",
  social: {
    facebook: "https://www.facebook.com/SakinahEgypt/",
    instagram: "https://www.instagram.com/sakinah_eg/",
    youtube: "https://www.youtube.com/@sakinahegypt",
    whatsapp: "https://wa.me/201117666523",
  },
  logoWhite:
    "https://sakinah.com.eg/wp-content/uploads/2025/01/White-Logo.png",
  logoBlack:
    "https://sakinah.com.eg/wp-content/uploads/2025/01/Black-Logo.png",
  heroImage:
    "https://sakinah.com.eg/wp-content/uploads/2025/11/Sakinah-Website-Image.png",
  aboutVideo:
    "https://sakinah.com.eg/wp-content/uploads/2025/01/Gardenia-Promo.mp4",
} as const;

export type NavKey = "home" | "about" | "projects" | "contact" | "careers" | "blog";

export const nav: Array<{ key: NavKey; href: string; external?: boolean }> = [
  { key: "home", href: "/" },
  { key: "about", href: "/about" },
  { key: "projects", href: "/projects" },
  { key: "contact", href: "/contact-us" },
  { key: "careers", href: "/careers" },
  { key: "blog", href: site.blogUrl, external: true },
];

export type ProjectTone = "soon" | "available" | "sold";
export type ProjectId =
  | "townhills"
  | "sakinah12"
  | "sakinah13"
  | "sakinah14"
  | "seraya"
  | "liora";

export const projects: Array<{
  id: ProjectId;
  statusTone: ProjectTone;
  image: string;
  href: string;
}> = [
  {
    id: "townhills",
    statusTone: "soon",
    image:
      "https://sakinah.com.eg/wp-content/uploads/2025/02/Image_fx-48-1024x559.png",
    href: "/projects",
  },
  {
    id: "sakinah12",
    statusTone: "soon",
    image:
      "https://sakinah.com.eg/wp-content/uploads/2021/11/Night-Panorama-02-1024x640.png",
    href: "/projects",
  },
  {
    id: "sakinah13",
    statusTone: "soon",
    image:
      "https://sakinah.com.eg/wp-content/uploads/2025/11/Shot-2-Day-1024x647.png",
    href: "/projects",
  },
  {
    id: "sakinah14",
    statusTone: "available",
    image:
      "https://sakinah.com.eg/wp-content/uploads/2026/09/Sakinah-14-1024x683.jpeg",
    href: "/projects",
  },
  {
    id: "seraya",
    statusTone: "sold",
    image:
      "https://sakinah.com.eg/wp-content/uploads/2021/11/Night-V1-1024x819.png",
    href: "/projects",
  },
  {
    id: "liora",
    statusTone: "available",
    image: "https://sakinah.com.eg/wp-content/uploads/2021/11/4-1024x688.jpg",
    href: "/projects",
  },
];

export const partners = [
  {
    name: "ABB",
    src: "https://sakinah.com.eg/wp-content/uploads/2021/11/abb-logo.png",
  },
  {
    name: "Jotun",
    src: "https://sakinah.com.eg/wp-content/uploads/2021/11/jotun-logo.png",
  },
  {
    name: "Cleopatra",
    src: "https://sakinah.com.eg/wp-content/uploads/2021/11/cleopatra_logo.png",
  },
  {
    name: "Schneider Electric",
    src: "https://sakinah.com.eg/wp-content/uploads/2021/11/Schneider_Electric_2007.svg_.png",
  },
  {
    name: "Baenninger",
    src: "https://sakinah.com.eg/wp-content/uploads/2021/11/represent_baenninger.png",
  },
] as const;

/** Gallery images — alt text lives in the dictionaries (`pages.media.alts`, same order). */
export const mediaGallery = [
  "https://sakinah.com.eg/wp-content/uploads/2026/08/مشروع-ليورا-ريزيدنس.webp",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/ليورا-ريزيدنس.webp",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/بيت-الوطن-التكميلي--1024x582.webp",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/شقق-بيت-الوطن-.webp",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/منطقة-التجمع-الخامس.png",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/التجمع-الخامس-1024x760.webp",
  "https://sakinah.com.eg/wp-content/uploads/2026/08/طرق-القاهرة-الجديدة-.jpg",
] as const;
