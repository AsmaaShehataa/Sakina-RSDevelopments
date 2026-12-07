import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { ModelTabs } from "@/components/ModelTabs";
import { PageShell } from "@/components/PageShell";
import { Partners } from "@/components/Partners";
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
    <p className="text-center font-display text-sm tracking-[0.2em] text-accent">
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
  const { prev, next } = neighbours(project.id);
  const launched = detail.about.length > 0;

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      {/* Hero — full-bleed photo + title, matching the live page */}
      <ImageHero image={project.hero} alt={title} className="min-h-[78vh] py-28 md:py-36">
        <div className="max-w-3xl">
          <p className="font-display text-base text-white md:text-lg">
            <span aria-hidden="true">━ </span>
            {detail.kicker}
            {detail.city ? (
              <>
                <br />
                <span className="text-white/85">{detail.city}</span>
              </>
            ) : null}
          </p>
          <h1 className="mt-4 font-display text-4xl text-white md:text-6xl">{detail.heading}</h1>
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
                <dt className="mt-4 text-sm text-ink/55">{stat.label}</dt>
                <dd className="mt-2 font-display text-xl text-ink md:text-2xl">{stat.value}</dd>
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
            <p className="font-display text-sm tracking-[0.2em] text-accent">
              <span aria-hidden="true">━ </span>
              {ui.about}
            </p>
            <h2 className="mt-6 font-display text-2xl leading-snug text-ink md:text-4xl">
              {launched ? `“${detail.quote}”` : `“${ui.notLaunchedQuote}”`}
            </h2>
            <div className="mt-6 space-y-4 text-base leading-8 text-ink/70">
              {launched ? (
                detail.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
              ) : (
                <p>{ui.notLaunchedBody}</p>
              )}
            </div>
            {!launched ? (
              <a
                href="#contact"
                className="mt-8 inline-flex min-h-12 items-center justify-center bg-accent px-8 text-sm font-medium text-white transition hover:brightness-110"
              >
                {ui.registerInterest}
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {/* Unit models */}
      {project.models && detail.models ? (
        <section className="bg-paper px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <SectionEyebrow>{ui.models}</SectionEyebrow>
            <p className="mx-auto mt-5 max-w-2xl text-center text-base leading-8 text-ink/70">
              {ui.modelsBody}
            </p>
            <div className="mt-12">
              <ModelTabs
                tone="light"
                tabs={project.models.map((image, i) => ({
                  image,
                  label: detail.models?.[i] ?? String(i + 1),
                  alt: `${title} — ${ui.model} ${detail.models?.[i] ?? i + 1}`,
                }))}
              />
            </div>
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

      {/* Features */}
      {project.features ? (
        <section className="bg-paper px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <SectionEyebrow>{ui.features}</SectionEyebrow>
            <p className="mx-auto mt-5 max-w-2xl text-center text-base leading-8 text-ink/70">
              {ui.featuresBody}
            </p>
            <ul className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {project.features.map((key) => (
                <li key={key} className="text-center">
                  <h3 className="font-display text-lg text-ink">{dict.features[key].title}</h3>
                  <p className="mt-2 text-sm leading-7 text-ink/60">{dict.features[key].text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Partners */}
      {project.features ? (
        <Partners lang={lang} tone="light" eyebrow={ui.partners} heading={ui.partnersBody} />
      ) : null}

      {/* Gallery — same order/count as the live site */}
      {project.gallery ? (
        <section className="bg-paper px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
              {project.gallery.map((image, i) => (
                <div key={`${image}-${i}`} className="mb-4 break-inside-avoid overflow-hidden">
                  <div className="relative aspect-[4/3]">
                    <Image
                      src={image}
                      alt={`${title} — ${i + 1}`}
                      fill
                      className="object-cover transition duration-700 hover:scale-105"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Calls to action */}
      {launched ? (
        <section className="bg-paper px-6 pb-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 sm:flex-row">
            <a
              href="#contact"
              className="inline-flex min-h-12 w-full items-center justify-center bg-accent px-8 text-sm font-medium text-white transition hover:brightness-110 sm:w-auto"
            >
              {ui.registerInterest}
            </a>
            {project.brochure ? (
              <a
                href={project.brochure}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 w-full items-center justify-center border border-ink/20 px-8 text-sm text-ink transition hover:border-accent hover:text-accent sm:w-auto"
              >
                {ui.brochure} 📄
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Previous / next project */}
      <section className="grid md:grid-cols-2">
        {[
          { target: prev, label: ui.previous },
          { target: next, label: ui.next },
        ].map(({ target, label }, i) =>
          target ? (
            <Link
              key={label}
              href={localePath(lang, `/projects/${target.id}`)}
              className="group relative isolate flex min-h-64 items-end overflow-hidden p-8 md:p-12"
            >
              <Image
                src={target.image}
                alt=""
                fill
                className="-z-20 object-cover transition duration-700 group-hover:scale-105"
                sizes="(max-width: 768px) 100vw, 50vw"
              />
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/50 to-ink/20" />
              <div>
                <p className="text-sm text-accent">{label}</p>
                <p className="mt-2 font-display text-2xl text-white md:text-3xl">
                  {dict.projects[target.id].title}
                </p>
              </div>
            </Link>
          ) : (
            <div key={`empty-${i}`} className="hidden bg-paper md:block" />
          ),
        )}
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
