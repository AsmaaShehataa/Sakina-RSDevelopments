import type { Metadata } from "next";
import { locales, type Locale } from "./config";

/** Page metadata with canonical + hreflang alternates for every locale. */
export function pageMetadata(
  lang: Locale,
  path: string,
  meta: { title: string; description: string },
): Metadata {
  const suffix = path === "/" ? "" : path;
  return {
    title: meta.title,
    description: meta.description,
    alternates: {
      canonical: `/${lang}${suffix}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}${suffix}`])),
    },
  };
}
