/**
 * Language-neutral project data (images, files, feature lists, order).
 * All translatable copy lives in `src/i18n/dictionaries` (`projects`, `projectDetails`, `features`).
 *
 * The order of `projectList` mirrors https://sakinah.com.eg/projects/.
 */
export type ProjectTone = "soon" | "available" | "sold";

export type ProjectId =
  | "sakinah14"
  | "sakinah13"
  | "sakinah12"
  | "townhills"
  | "liora"
  | "seraya";

export type FeatureKey =
  | "electricity"
  | "outdoor"
  | "security"
  | "doors"
  | "windows"
  | "elevator"
  | "plumbing"
  | "storage"
  | "intercom"
  | "lobby"
  | "facades"
  | "structure"
  | "gym"
  | "garage"
  | "mosque"
  | "pool";

export type ProjectData = {
  id: ProjectId;
  statusTone: ProjectTone;
  /** Card image (listing + homepage). */
  image: string;
  /** Full-bleed image at the top of the detail page. */
  hero: string;
  /** Side image of the "About the project" block. */
  about: string;
  /** Map pin — lat/lng for the home projects map. */
  coords: { lat: number; lng: number };
  /** Optional Google Maps share link. */
  mapsUrl?: string;
  /** Unit-model floor plans, one per tab (labels in the dictionary). */
  models?: string[];
  features?: FeatureKey[];
  gallery?: string[];
  video?: string;
  brochure?: string;
};

const numbered = (dir: string, count: number, ext: string) =>
  Array.from(
    { length: count },
    (_, i) => `${dir}/${String(i + 1).padStart(2, "0")}.${ext}`,
  );

const baseFeatures: FeatureKey[] = [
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
];

export const projectList: ProjectData[] = [
  {
    id: "sakinah14",
    statusTone: "available",
    image: "/images/projects/sakinah-14.jpeg",
    hero: "/images/projects/sakinah14/hero.jpeg",
    about: "/images/projects/sakinah14/about.jpeg",
    /** From client Google Maps pin. */
    coords: { lat: 30.0540134, lng: 31.5632191 },
    mapsUrl: "https://maps.app.goo.gl/HkYyDLXboDjqFEax7",
    models: [1, 2, 3, 4].map((n) => `/images/projects/sakinah14/models/${n}.jpeg`),
    features: baseFeatures,
    gallery: numbered("/images/projects/sakinah14/gallery", 10, "jpeg"),
    brochure: "/files/sakinah14-brochure.pdf",
  },
  {
    id: "sakinah13",
    statusTone: "soon",
    image: "/images/projects/sakinah-13.png",
    hero: "/images/projects/sakinah13/hero.jpg",
    about: "/images/projects/sakinah13/about.jpg",
    /** Approx. North House / Beit Al Watan — refine when exact pin is provided. */
    coords: { lat: 30.0665, lng: 31.573 },
  },
  {
    id: "sakinah12",
    statusTone: "soon",
    image: "/images/projects/sakinah-12.png",
    hero: "/images/projects/sakinah12/hero.jpg",
    about: "/images/projects/sakinah12/about.jpg",
    /** From client Google Maps pin. */
    coords: { lat: 30.0620131, lng: 31.5706619 },
    mapsUrl: "https://maps.app.goo.gl/oZjJoqYAG4NCPjTe8",
  },
  {
    id: "townhills",
    statusTone: "soon",
    image: "/images/projects/townhills.png",
    hero: "/images/projects/townhills/hero.jpg",
    about: "/images/projects/townhills/about.jpg",
    /** Approx. New Heliopolis — refine when exact pin is provided. */
    coords: { lat: 30.112, lng: 31.368 },
  },
  {
    id: "liora",
    statusTone: "available",
    image: "/images/projects/liora.jpg",
    hero: "/images/projects/liora/hero.jpg",
    about: "/images/projects/liora/about.jpg",
    /** Approx. North House — refine when exact pin is provided. */
    coords: { lat: 30.0688, lng: 31.5762 },
    models: [1, 2, 3, 4].map((n) => `/images/projects/liora/models/${n}.png`),
    features: [...baseFeatures, "gym", "garage", "mosque", "pool"],
    gallery: numbered("/images/projects/liora/gallery", 4, "jpg"),
    brochure: "/files/liora-brochure.pdf",
  },
  {
    id: "seraya",
    statusTone: "sold",
    image: "/images/projects/seraya.png",
    hero: "/images/projects/seraya/hero.jpg",
    about: "/images/projects/seraya/about.jpg",
    /** Approx. Gardenia Heights 02 — refine when exact pin is provided. */
    coords: { lat: 30.0205, lng: 31.448 },
    features: [...baseFeatures.filter((f) => f !== "outdoor"), "gym", "garage"],
    video: "/videos/seraya.mp4",
    brochure: "/files/seraya-brochure.pdf",
  },
];

export const projectIds = projectList.map((p) => p.id);

export const getProject = (id: string) => projectList.find((p) => p.id === id);

export const isProjectId = (id: string): id is ProjectId => projectIds.includes(id as ProjectId);

/**
 * Previous/next project — same behaviour as the live site: the first project has no
 * "previous", and the last one wraps around to the first as "next".
 */
export function neighbours(id: ProjectId) {
  const i = projectList.findIndex((p) => p.id === id);
  return {
    prev: i > 0 ? projectList[i - 1] : undefined,
    next: projectList[(i + 1) % projectList.length],
  };
}

/** Other projects for the related-projects slider (excludes the current one). */
export function relatedProjects(id: ProjectId) {
  return projectList.filter((p) => p.id !== id);
}
