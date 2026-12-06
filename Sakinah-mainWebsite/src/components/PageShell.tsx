import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function PageShell({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  const dict = getDictionary(lang);
  return (
    <>
      <SiteHeader
        lang={lang}
        variant="solid"
        labels={{ nav: dict.nav, header: dict.header, brand: dict.brand }}
      />
      <main className="pt-20 md:pt-24">{children}</main>
      <SiteFooter lang={lang} />
    </>
  );
}
