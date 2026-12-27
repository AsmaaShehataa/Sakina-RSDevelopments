import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { FeaturesMarquee } from "@/components/FeaturesMarquee";
import { ModelTabs } from "@/components/ModelTabs";
import { PageShell } from "@/components/PageShell";
import { Partners } from "@/components/Partners";
import { ProjectGallery } from "@/components/ProjectGallery";
import { iconForStat } from "@/components/ProjectStatIcons";
import { ProjectUnits } from "@/components/ProjectUnits";
import { RegisterInterest } from "@/components/RegisterInterest";
import { RelatedProjects } from "@/components/RelatedProjects";
import { Reveal } from "@/components/Reveal";
import { projectIds } from "@/data/projects";
import { hasLocale, locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";
import { getCmsProjectBySlug, getCmsProjects } from "@/lib/strapi";

/** Whole page is slug-specific — allow blocking instead of Suspense shell. */
export const instant = false;

export function generateStaticParams() {
  return locales.flatMap((lang) => projectIds.map((slug) => ({ lang, slug })));
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/projects/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const project = await getCmsProjectBySlug(lang, slug);
  if (!project) return {};
  return pageMetadata(lang, `/projects/${project.id}`, {
    title: project.title,
    description: project.metaDescription,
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

export default async function ProjectPage({
  params,
}: PageProps<"/[lang]/projects/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();

  const [project, allProjects] = await Promise.all([
    getCmsProjectBySlug(lang, slug),
    getCmsProjects(lang),
  ]);
  if (!project) notFound();

  const dict = getDictionary(lang);
  const ui = dict.projectUi;
  const title = project.title;
  const launched = project.aboutParagraphs.length > 0;

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      {/* Hero — full-bleed photo + title, matching the live page */}
      <ImageHero
        image={project.hero}
        alt={title}
        projectId={project.id}
        className="min-h-[78vh] py-28 md:py-36"
      >
        <div className="max-w-3xl">
          <p className="animate-rise type-lead text-white">
            <span aria-hidden="true">━ </span>
            {project.kicker}
            {project.city ? (
              <>
                <br />
                <span className="text-white/85">{project.city}</span>
              </>
            ) : null}
          </p>
          <h1 className="animate-rise-delay mt-4 type-h1 text-white">{project.heading}</h1>
        </div>
      </ImageHero>

      {/* Stats — cream row with accent icons, as on the live page */}
      {project.stats.length > 0 ? (
        <section className="border-b border-ink/10 bg-paper px-6 py-14 md:py-16">
          <Reveal>
            <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-10 md:grid-cols-4 md:gap-8">
              {project.stats.map((stat) => (
                <div key={`${stat.label}-${stat.value}`} className="text-center">
                  <div className="mx-auto flex h-12 items-center justify-center text-accent">
                    {iconForStat(stat.label)}
                  </div>
                  <dt className="mt-4 type-small text-ink/70">{stat.label}</dt>
                  <dd className="mt-2 type-h3 text-ink">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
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
          <Reveal>
            <p className="type-eyebrow text-accent">
              <span aria-hidden="true">━ </span>
              {ui.about}
            </p>
            <h2 className="mt-6 type-h2 text-ink">
              {launched && project.quote ? `“${project.quote}”` : `“${ui.notLaunchedQuote}”`}
            </h2>
            <div className="mt-6 space-y-4 type-body leading-8 text-ink/70">
              {launched ? (
                project.aboutParagraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
              ) : (
                <p>{ui.notLaunchedBody}</p>
              )}
            </div>
            {!launched ? (
              <RegisterInterest lang={lang} projectName={title} className="mt-8" />
            ) : null}
          </Reveal>
        </div>
      </section>

      {/* Unit models — match live: right-aligned copy + beige tab band */}
      {project.modelTabs && project.modelTabs.length > 0 ? (
        <section className="bg-paper pt-20 md:pt-28">
          <div className="mx-auto max-w-7xl px-6 text-start">
            <p className="type-eyebrow font-normal text-ink/70">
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
              tabs={project.modelTabs.map((tab, i) => ({
                image: tab.image,
                label: tab.label,
                alt: `${title} — ${ui.model} ${tab.label || i + 1}`,
              }))}
            />
          </div>
        </section>
      ) : null}

      {/* Buildings & Units inventory from Strapi */}
      <ProjectUnits lang={lang} projectTitle={title} buildings={project.buildings} />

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
      {project.features && project.features.length > 0 ? (
        <section className="overflow-hidden bg-paper py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-3xl text-start">
              <p className="text-[1.125rem] font-normal leading-snug text-ink/70 md:text-[1.25rem]">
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
      {project.features && project.features.length > 0 ? (
        <Partners lang={lang} tone="light" eyebrow={ui.partners} heading={ui.partnersBody} />
      ) : null}

      {/* Gallery — horizontal carousel + dash pagination (live Flickity) */}
      {project.gallery && project.gallery.length > 0 ? (
        <ProjectGallery images={project.gallery} alt={title} />
      ) : null}

      {/* Calls to action */}
      {launched ? (
        <section className="bg-paper px-6 pb-16 pt-4 md:pb-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 sm:flex-row">
            <RegisterInterest
              lang={lang}
              projectName={title}
              className="w-full sm:w-auto"
            />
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

      <RelatedProjects lang={lang} currentId={project.id} projects={allProjects} />

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
