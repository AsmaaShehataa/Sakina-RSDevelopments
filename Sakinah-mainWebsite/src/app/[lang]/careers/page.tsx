import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { site } from "@/data/site";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/careers">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = getDictionary(lang);
  return pageMetadata(lang, "/careers", {
    title: dict.pages.careers.title,
    description: dict.careers.body,
  });
}

export default async function CareersPage({ params }: PageProps<"/[lang]/careers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { careers, pages } = getDictionary(lang);
  const page = pages.careers;

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={page.eyebrow} title={careers.headline} description={careers.body} />

      <section className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <p className="text-center font-display text-2xl text-white md:text-3xl">{careers.intro}</p>
          <div className="mt-16 grid gap-8 md:grid-cols-2">
            {careers.pillars.map((pillar) => (
              <article key={pillar.title} className="border border-white/10 bg-ink-soft p-8">
                <h2 className="font-display text-2xl text-white">{pillar.title}</h2>
                <p className="mt-4 text-sm leading-7 text-stone">{pillar.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-ink-soft px-6 py-20 md:py-28">
        <div className="mx-auto max-w-3xl text-center">
          <p className="font-display text-sm tracking-[0.28em] text-accent">{page.applyEyebrow}</p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-3xl text-white md:text-4xl">{page.applyHeading}</h2>
          <p className="mt-5 text-stone">{page.applyBody}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <a
              href={`mailto:${site.email}?subject=${encodeURIComponent(page.emailSubject)}`}
              className="inline-flex min-h-12 items-center justify-center bg-white px-8 text-sm text-ink transition hover:bg-accent"
            >
              {page.emailCta}
            </a>
            <a
              href={`${site.whatsapp}?text=${encodeURIComponent(page.whatsappMessage)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-12 items-center justify-center border border-white/25 px-8 text-sm text-white transition hover:border-accent hover:text-accent"
            >
              {page.whatsappCta}
            </a>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
