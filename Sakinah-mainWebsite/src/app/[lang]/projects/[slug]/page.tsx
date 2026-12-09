import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { FeaturesMarquee } from "@/components/FeaturesMarquee";
import { ModelTabs } from "@/components/ModelTabs";
import { PageShell } from "@/components/PageShell";
import { Partners } from "@/components/Partners";
import { ProjectGallery } from "@/components/ProjectGallery";
import { iconForStat } from "@/components/ProjectStatIcons";
import { getProject, neighbours, projectIds } from "@/data/projects";
import { hasLocale, localePath, locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export function generateStaticParams() {
  return locales.flatMap((lang) => projectIds.map((slug) => ({ lang, slug })));
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/projects/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const project = getProject(slug);
  if (!hasLocale(lang) || !project) return {};
  const dict = getDictionary(lang);
  const detail = dict.projectDetails[project.id];
  return pageMetadata(lang, `/projects/${project.id}`, {
    title: dict.projects[project.id].title,
    description: detail.metaDescription,
  });
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-center type-eyebrow text-accent">
      <span aria-hidden="true">━ </span>
      {children}
    </p>
  );
}

export default async function ProjectPage({ params }: PageProps<"/[lang]/projects/[slug]">) {
  const { lang, slug } = await params;
  const project = getProject(slug);
  if (!hasLocale(lang) || !project) notFound();

  const dict = getDictionary(lang);
  const ui = dict.projectUi;
  const detail = dict.projectDetails[project.id];
  const title = dict.projects[project.id].title;
  const { next } = neighbours(project.id);
  const launched = detail.about.length > 0;

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      {/* Hero — full-bleed photo + title, matching the live page */}
      <ImageHero image={project.hero} alt={title} className="min-h-[78vh] py-28 md:py-36">
        <div className="max-w-3xl">
          <p className="type-lead text-white">
            <span aria-hidden="true">━ </span>
            {detail.kicker}
            {detail.city ? (
              <>
                <br />
                <span className="text-white/85">{detail.city}</span>
              </>
            ) : null}
          </p>
          <h1 className="mt-4 type-h1 text-white">{detail.heading}</h1>
        </div>
      </ImageHero>

      {/* Stats — cream row with accent icons, as on the live page */}
      {detail.stats.length > 0 ? (
        <section className="border-b border-ink/10 bg-paper px-6 py-14 md:py-16">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-10 md:grid-cols-4 md:gap-8">
            {detail.stats.map((stat) => (
              <div key={stat.label} className="text-center">
                <div className="mx-auto flex h-12 items-center justify-center text-accent">
                  {iconForStat(stat.label)}
                </div>
                <dt className="mt-4 type-small text-ink/55">{stat.label}</dt>
                <dd className="mt-2 type-h3 text-ink">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {/* About */}
      <section className="bg-paper px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2 lg:gap-20">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-t-[50%] bg-mist lg:max-w-none">
            <Image
              src={project.about}
              alt={title}
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
          </div>
          <div>
            <p className="type-eyebrow text-accent">
              <span aria-hidden="true">━ </span>
              {ui.about}
            </p>
            <h2 className="mt-6 type-h2 text-ink">
              {launched ? `“${detail.quote}”` : `“${ui.notLaunchedQuote}”`}
            </h2>
            <div className="mt-6 space-y-4 type-body leading-8 text-ink/70">
              {launched ? (
                detail.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
              ) : (
                <p>{ui.notLaunchedBody}</p>
              )}
            </div>
            {!launched ? (
              <a
                href="#contact"
                className="mt-8 inline-flex min-h-12 items-center justify-center bg-accent px-8 type-ui text-white transition hover:brightness-110"
              >
                {ui.registerInterest}
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {/* Unit models — match live: right-aligned copy + beige tab band */}
      {project.models && detail.models ? (
        <section className="bg-paper pt-20 md:pt-28">
          <div className="mx-auto max-w-7xl px-6 text-start">
            <p className="type-eyebrow font-normal text-[#999]">
              <span aria-hidden="true">━ </span>
              {ui.models}
            </p>
            <p className="mt-4 max-w-3xl type-lead font-normal leading-8 text-ink md:text-[1.275rem]">
              {ui.modelsBody}
            </p>
          </div>
          <div className="mt-10 md:mt-12">
            <ModelTabs
              tone="light"
              tabs={project.models.map((image, i) => ({
                image,
                label: detail.models?.[i] ?? String(i + 1),
                alt: `${title} — ${ui.model} ${detail.models?.[i] ?? i + 1}`,
              }))}
            />
          </div>
        </section>
      ) : null}

      {/* Video */}
      {project.video ? (
        <section className="bg-paper px-6 py-20 md:py-28">
          <div className="mx-auto max-w-5xl">
            <SectionEyebrow>{ui.video}</SectionEyebrow>
            <video
              controls
              preload="metadata"
              playsInline
              poster={project.hero}
              className="mt-12 aspect-video w-full bg-ink"
            >
              <source src={project.video} type="video/mp4" />
            </video>
          </div>
        </section>
      ) : null}

      {/* Features — live-style: start-aligned intro + icon ticker */}
      {project.features ? (
        <section className="overflow-hidden bg-paper py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-3xl text-start">
              <p className="text-[1.125rem] font-normal leading-snug text-[#999] md:text-[1.25rem]">
                <span aria-hidden="true">━ </span>
                {ui.features}
              </p>
              <p className="mt-4 text-[1.35rem] font-bold leading-[1.5] text-ink md:text-[1.6rem]">
                “{ui.featuresBody}”
              </p>
            </div>
          </div>
          <div className="mt-12 md:mt-16">
            <FeaturesMarquee
              items={project.features.map((key) => ({
                key,
                title: dict.features[key].title,
                text: dict.features[key].text,
              }))}
            />
          </div>
        </section>
      ) : null}

      {/* Partners */}
      {project.features ? (
        <Partners lang={lang} tone="light" eyebrow={ui.partners} heading={ui.partnersBody} />
      ) : null}

      {/* Gallery — horizontal carousel + dash pagination (live Flickity) */}
      {project.gallery ? (
        <ProjectGallery images={project.gallery} alt={title} />
      ) : null}

      {/* Calls to action */}
      {launched ? (
        <section className="bg-paper px-6 pb-16 pt-4 md:pb-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 sm:flex-row">
            <a
              href="#contact"
              className="inline-flex min-h-12 w-full items-center justify-center bg-accent px-8 type-ui text-white transition hover:brightness-110 sm:w-auto"
            >
              {ui.registerInterest}
            </a>
            {project.brochure ? (
              <a
                href={project.brochure}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 w-full items-center justify-center border border-ink/20 px-8 type-ui text-ink transition hover:border-accent hover:text-accent sm:w-auto"
              >
                {ui.brochure} 📄
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Next project — nearly full-bleed centered banner (live `.next-project.only`) */}
      {next ? (
        <section className="bg-paper px-4 pb-16 md:px-8 md:pb-24">
          <Link
            href={localePath(lang, `/projects/${next.id}`)}
            className="group relative mx-auto flex h-[240px] w-full max-w-[1300px] items-center justify-center overflow-hidden sm:h-[300px] md:h-[360px] lg:h-[380px]"
          >
            <Image
              src={next.image}
              alt=""
              fill
              className="object-cover transition duration-700 group-hover:scale-105"
              sizes="(max-width: 1440px) 100vw, 1300px"
            />
            <div className="absolute inset-0 bg-ink/40 transition group-hover:bg-ink/50" />
            <div className="relative z-10 px-6 text-center text-white">
              <p className="text-[1.15rem] font-normal tracking-wide text-white md:text-[1.5rem] lg:text-[2rem]">
                Next Project
              </p>
              <p className="mt-1 text-[1.75rem] font-normal leading-tight text-white sm:text-[2.25rem] md:text-[2.75rem] lg:text-[4rem]">
                {dict.projects[next.id].title}
              </p>
            </div>
          </Link>
        </section>
      ) : null}

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
