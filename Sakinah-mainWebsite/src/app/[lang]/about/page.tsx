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
}: PageProps<"/[lang]/about">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = getDictionary(lang);
  return pageMetadata(lang, "/about", {
    title: dict.pages.about.title,
    description: dict.about.lead,
  });
}

export default async function AboutPage({ params }: PageProps<"/[lang]/about">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { about, pages } = getDictionary(lang);
  const page = pages.about;

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={page.eyebrow} title={page.heading} description={about.lead} />

      <section className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="type-eyebrow text-accent">{page.story}</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <p className="mt-8 type-lead-lg text-mist">{about.detail}</p>
          </div>
          <div className="overflow-hidden border border-white/10 bg-ink-soft">
            <video
              className="aspect-video w-full object-cover"
              controls
              playsInline
              preload="metadata"
              poster={site.heroImage}
            >
              <source src={site.aboutVideo} type="video/mp4" />
            </video>
          </div>
        </div>
      </section>

      <section id="ourvalues" className="bg-ink-soft px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="type-eyebrow text-accent">{page.valuesEyebrow}</p>
            <div className="section-rule mt-5" />
            <h2 className="mt-8 type-h2 text-white">{page.valuesHeading}</h2>
          </div>
          <div className="mt-16 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {about.values.map((value) => (
              <article key={value.title} className="border-t border-white/10 pt-6">
                <h3 className="type-h3 text-white">{value.title}</h3>
                <p className="mt-4 type-small leading-7 text-stone">{value.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="ourpromise" className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-2">
          <div>
            <p className="type-eyebrow text-accent">{page.visionEyebrow}</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <h2 className="mt-8 type-statement text-white">
              {about.vision}
            </h2>
          </div>
          <div>
            <p className="type-eyebrow text-accent">
              {page.philosophyEyebrow}
            </p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <ol className="mt-8 space-y-5">
              {about.process.map((step, index) => (
                <li key={step} className="flex items-start gap-4 border-b border-white/10 pb-5">
                  <span className="type-eyebrow text-accent">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="type-h4 text-white">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
