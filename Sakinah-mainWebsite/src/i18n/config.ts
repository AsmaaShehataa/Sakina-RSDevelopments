export const locales = ["ar", "en"] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ar";
export const localeCookie = "NEXT_LOCALE";

export const hasLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

export const dirOf = (lang: Locale) => (lang === "ar" ? "rtl" : "ltr");

/** Prefix an internal path with the active locale ("/about" -> "/en/about"). */
export function localePath(lang: Locale, href: string) {
  if (/^(https?:|mailto:|tel:|#)/.test(href)) return href;
  return href === "/" ? `/${lang}` : `/${lang}${href}`;
}

/** Swap the locale segment of a pathname ("/ar/about" -> "/en/about"). */
export function switchLocalePath(pathname: string, target: Locale) {
  const segments = pathname.split("/");
  if (hasLocale(segments[1] ?? "")) {
    segments[1] = target;
    return segments.join("/") || `/${target}`;
  }
  return `/${target}${pathname === "/" ? "" : pathname}`;
}
