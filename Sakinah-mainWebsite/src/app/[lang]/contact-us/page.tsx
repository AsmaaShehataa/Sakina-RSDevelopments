import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { site } from "@/data/site";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/contact-us">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const { pages } = getDictionary(lang);
  return pageMetadata(lang, "/contact-us", {
    title: pages.contact.title,
    description: pages.contact.description,
  });
}

export default async function ContactPage({ params }: PageProps<"/[lang]/contact-us">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const page = dict.pages.contact;

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={page.eyebrow} title={page.heading} description={page.description} />
      <section className="border-b border-white/10 bg-ink-soft px-6 py-10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-6 text-sm text-stone">
          <a href={site.social.facebook} target="_blank" rel="noreferrer" className="hover:text-white">
            Facebook
          </a>
          <a href={site.social.instagram} target="_blank" rel="noreferrer" className="hover:text-white">
            Instagram
          </a>
          <a href={site.social.whatsapp} target="_blank" rel="noreferrer" className="hover:text-white">
            WhatsApp
          </a>
          <a href={`mailto:${site.email}`} className="hover:text-white" dir="ltr">
            {site.email}
          </a>
        </div>
      </section>
      <Contact labels={dict.contact} />
    </PageShell>
  );
}
