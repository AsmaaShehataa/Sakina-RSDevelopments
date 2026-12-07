import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { Hero } from "@/components/Hero";
import { Intro } from "@/components/Intro";
import { Partners } from "@/components/Partners";
import { Projects } from "@/components/Projects";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { PageTransition } from "@/components/PageTransition";
import { WhySakinah } from "@/components/WhySakinah";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = getDictionary(lang);
  return {
    ...pageMetadata(lang, "/", { title: dict.meta.title, description: dict.meta.description }),
    title: { absolute: dict.meta.title },
  };
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <>
      <SiteHeader
        lang={lang}
        labels={{ nav: dict.nav, header: dict.header, brand: dict.brand }}
      />
      <PageTransition>
      <main>
        <Hero lang={lang} />
        <Intro lang={lang} />
        <Projects lang={lang} />
        <WhySakinah lang={lang} />
        <Partners lang={lang} />
        <Contact lang={lang} labels={dict.contact} />
      </main>
      </PageTransition>
      <SiteFooter lang={lang} />
    </>
  );
}
