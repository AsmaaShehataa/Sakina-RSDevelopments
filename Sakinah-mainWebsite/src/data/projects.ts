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
  },
  {
    id: "sakinah12",
    statusTone: "soon",
    image: "/images/projects/sakinah-12.png",
    hero: "/images/projects/sakinah12/hero.jpg",
    about: "/images/projects/sakinah12/about.jpg",
  },
  {
    id: "townhills",
    statusTone: "soon",
    image: "/images/projects/townhills.png",
    hero: "/images/projects/townhills/hero.jpg",
    about: "/images/projects/townhills/about.jpg",
  },
  {
    id: "liora",
    statusTone: "available",
    image: "/images/projects/liora.jpg",
    hero: "/images/projects/liora/hero.jpg",
    about: "/images/projects/liora/about.jpg",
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
