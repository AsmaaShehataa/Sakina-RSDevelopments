import { PageTransition } from "@/components/PageTransition";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function PageShell({
  lang,
  children,
  headerVariant = "solid",
  mainClassName = "",
}: {
  lang: Locale;
  children: React.ReactNode;
  headerVariant?: "overlay" | "solid" | "overlay-light";
  /** Extra classes on `<main>` (e.g. cream background for project pages). */
  mainClassName?: string;
}) {
  const dict = getDictionary(lang);
  const overlay = headerVariant === "overlay" || headerVariant === "overlay-light";
  return (
    <>
      <SiteHeader
        lang={lang}
        variant={headerVariant}
        labels={{ nav: dict.nav, header: dict.header, brand: dict.brand }}
      />
      <PageTransition>
        <main className={`${overlay ? "" : "pt-20 md:pt-24"} ${mainClassName}`.trim()}>
          {children}
        </main>
      </PageTransition>
      <SiteFooter lang={lang} />
    </>
  );
}
