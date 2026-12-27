import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AboutMotion } from "@/components/AboutMotion";
import { AboutValues } from "@/components/AboutValues";
import { PageHero } from "@/components/PageHero";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";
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
  const dict = getDictionary(lang);
  const { about, pages } = dict;
  const page = pages.about;

  return (
    <PageShell lang={lang}>
      <div className="about-page relative isolate">
        <AboutMotion />
        <PageHero
          eyebrow={page.eyebrow}
          title={page.heading}
          description={about.lead}
          className="about-page-hero"
        />

        <section className="relative px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <Reveal>
            <p className="type-eyebrow text-accent">{page.story}</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8} delay={0.08}>
              <p className="mt-8 type-lead-lg text-mist">{about.detail}</p>
            </BlurFade>
          </Reveal>
          <Reveal delay={80} className="overflow-hidden border border-white/10 bg-ink-soft">
            <video
              className="aspect-video w-full object-cover"
              controls
              playsInline
              preload="metadata"
              poster={site.aboutVideoPoster}
            >
              <source src={site.aboutVideo} type="video/mp4" />
            </video>
          </Reveal>
        </div>
        </section>

        <AboutValues
          eyebrow={page.valuesEyebrow}
          heading={page.valuesHeading}
          values={about.values}
        />

        <section id="ourpromise" className="relative px-6 py-20 md:py-28">
          <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-2">
            <Reveal>
              <p className="type-eyebrow text-accent">{page.visionEyebrow}</p>
              <div className="mt-5 h-0.5 w-10 bg-accent" />
              <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8} delay={0.08}>
                <h2 className="mt-8 type-statement text-white">
                  {about.vision}
                </h2>
              </BlurFade>
            </Reveal>
            <Reveal delay={80}>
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
            </Reveal>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
