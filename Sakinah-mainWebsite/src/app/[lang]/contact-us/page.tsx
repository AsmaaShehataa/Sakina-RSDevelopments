import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ContactBrief } from "@/components/ContactBrief";
import { PageShell } from "@/components/PageShell";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";
import { getSiteSettings } from "@/lib/strapi";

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
  const settings = await getSiteSettings(lang);

  return (
    <PageShell lang={lang} headerVariant="light" mainClassName="bg-paper text-ink">
      <ContactBrief labels={dict.contact} settings={settings} />
      <Contact lang={lang} labels={dict.contact} showSideDetails={false} />

      {/* Saqeefah-style unified number callout */}
      <section className="bg-paper px-6 py-12 text-center md:py-14">
        <p className="type-eyebrow text-ink/45">{dict.contact.labels.phone}</p>
        <a
          href={settings.phoneHref}
          className="mt-3 inline-block type-h2 text-ink transition hover:text-accent"
          dir="ltr"
        >
          {settings.phone}
        </a>
      </section>
    </PageShell>
  );
}
