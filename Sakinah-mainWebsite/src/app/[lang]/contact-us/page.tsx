import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { PageShell } from "@/components/PageShell";
import { site, whatsappUrl } from "@/data/site";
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
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      <section className="bg-paper px-6 pb-16 pt-28 md:pb-20 md:pt-36">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-base leading-8 text-ink/65 md:text-lg">{page.description}</p>
          <h1 className="mt-6 font-display text-4xl text-ink md:text-6xl">{page.heading}</h1>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-8 text-sm tracking-wide text-ink/70">
            <a
              href={site.social.facebook}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-accent"
            >
              Facebook
            </a>
            <a
              href={site.social.instagram}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-accent"
            >
              Instagram
            </a>
            <a
              href={whatsappUrl()}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-accent"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
