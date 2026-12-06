import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/terms-and-conditions">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const { pages } = getDictionary(lang);
  return pageMetadata(lang, "/terms-and-conditions", {
    title: pages.terms.title,
    description: pages.terms.metaDescription,
  });
}

export default async function TermsPage({
  params,
}: PageProps<"/[lang]/terms-and-conditions">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { pages, termsSections } = getDictionary(lang);

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={pages.terms.eyebrow} title={pages.terms.title} />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-base leading-8 text-stone">{pages.terms.intro}</p>
          {termsSections.map((section) => (
            <article key={section.title}>
              <h2 className="font-display text-2xl text-white">{section.title}</h2>
              <p className="mt-4 text-base leading-8 text-stone">{section.body}</p>
            </article>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
