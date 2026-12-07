import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { ModelTabs } from "@/components/ModelTabs";
import { PageShell } from "@/components/PageShell";
import { Partners } from "@/components/Partners";
import { getProject, neighbours, projectIds } from "@/data/projects";
import { hasLocale, localePath, locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export function generateStaticParams() {
  return locales.flatMap((lang) => projectIds.map((slug) => ({ lang, slug })));
}

const toneClass = {
  soon: "status-soon",
  available: "status-available",
  sold: "status-sold",
} as const;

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

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-center">
      <div className="section-rule" />
      <h2 className="mt-6 font-display text-3xl text-white md:text-4xl">{children}</h2>
    </div>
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
    <PageShell lang={lang}>
      {/* Hero */}
      <ImageHero image={project.hero} alt={title} className="min-h-[70vh] py-24 md:py-32">
        <div className="max-w-3xl">
          <span
            className={`inline-flex border px-3 py-1 text-xs tracking-wide ${toneClass[project.statusTone]}`}
          >
            {dict.status[project.statusTone]}
          </span>
          <p className="mt-6 font-display text-base tracking-wide text-accent md:text-lg">
            <span aria-hidden="true">━ </span>
            {detail.kicker}
            {detail.city ? (
              <>
                <br />
                <span className="text-white/80">{detail.city}</span>
              </>
            ) : null}
          </p>
          <h1 className="mt-4 font-display text-4xl text-white md:text-6xl">{detail.heading}</h1>
        </div>

        {detail.stats.length > 0 ? (
          <dl className="mt-12 flex flex-wrap gap-px border border-white/15 bg-white/15">
            {detail.stats.map((stat) => (
              <div key={stat.label} className="min-w-40 flex-1 basis-40 bg-ink/70 p-5 backdrop-blur-sm">
                <dt className="text-xs text-white/55">{stat.label}</dt>
                <dd className="mt-2 font-display text-lg text-white">{stat.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </ImageHero>

      {/* About */}
      <section className="bg-ink-soft px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2 lg:gap-20">
          <div className="relative aspect-[4/3] overflow-hidden bg-ink">
            <Image
              src={project.about}
              alt={title}
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
          </div>
          <div>
            <p className="font-display text-sm tracking-[0.28em] text-accent">
              <span aria-hidden="true">━ </span>
              {ui.about}
            </p>
            <h2 className="mt-6 font-display text-2xl leading-snug text-white md:text-4xl">
              {launched ? `“${detail.quote}”` : `“${ui.notLaunchedQuote}”`}
            </h2>
            <div className="mt-6 space-y-4 text-base leading-8 text-stone">
              {launched ? (
                detail.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
              ) : (
                <p>{ui.notLaunchedBody}</p>
              )}
            </div>
            {!launched ? (
              <a
                href="#contact"
                className="mt-8 inline-flex min-h-12 items-center justify-center bg-accent px-8 text-sm font-medium text-ink transition hover:brightness-110"
              >
                {ui.registerInterest}
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {/* Unit models */}
      {project.models && detail.models ? (
        <section className="bg-ink px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <SectionTitle>{ui.models}</SectionTitle>
            <p className="mx-auto mt-5 max-w-2xl text-center text-base leading-8 text-stone">
              {ui.modelsBody}
            </p>
            <div className="mt-12">
              <ModelTabs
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
        <section className="bg-ink px-6 py-20 md:py-28">
          <div className="mx-auto max-w-5xl">
            <SectionTitle>{ui.video}</SectionTitle>
            <video
              controls
              preload="metadata"
              playsInline
              poster={project.hero}
              className="mt-12 aspect-video w-full bg-black"
            >
              <source src={project.video} type="video/mp4" />
            </video>
          </div>
        </section>
      ) : null}

      {/* Features */}
      {project.features ? (
        <section className="bg-ink-soft px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <SectionTitle>{ui.features}</SectionTitle>
            <p className="mx-auto mt-5 max-w-2xl text-center text-base leading-8 text-stone">
              {ui.featuresBody}
            </p>
            <ul className="mt-14 grid gap-px border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
              {project.features.map((key) => (
                <li key={key} className="bg-ink-soft p-6">
                  <h3 className="font-display text-lg text-accent">{dict.features[key].title}</h3>
                  <p className="mt-2 text-sm leading-7 text-stone">{dict.features[key].text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Partners */}
      {project.features ? (
        <Partners lang={lang} eyebrow={ui.partners} heading={ui.partnersBody} />
      ) : null}

      {/* Gallery */}
      {project.gallery ? (
        <section className="bg-ink px-6 py-20 md:py-28">
          <div className="mx-auto max-w-7xl">
            <SectionTitle>{ui.gallery}</SectionTitle>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {project.gallery.map((image, i) => (
                <div key={image} className="relative aspect-[4/3] overflow-hidden bg-ink-soft">
                  <Image
                    src={image}
                    alt={`${title} — ${i + 1}`}
                    fill
                    className="object-cover transition duration-700 hover:scale-105"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Calls to action */}
      {launched ? (
        <section className="bg-ink-soft px-6 py-16">
          <div className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-4 sm:flex-row">
            <a
              href="#contact"
              className="inline-flex min-h-12 w-full items-center justify-center bg-accent px-8 text-sm font-medium text-ink transition hover:brightness-110 sm:w-auto"
            >
              {ui.registerInterest}
            </a>
            {project.brochure ? (
              <a
                href={project.brochure}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 w-full items-center justify-center border border-white/25 px-8 text-sm text-white transition hover:border-accent hover:text-accent sm:w-auto"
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
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/50 to-ink/30" />
              <div>
                <p className="text-sm text-accent">{label}</p>
                <p className="mt-2 font-display text-2xl text-white md:text-3xl">
                  {dict.projects[target.id].title}
                </p>
              </div>
            </Link>
          ) : (
            <div key={`empty-${i}`} className="hidden bg-ink-soft md:block" />
          ),
        )}
      </section>

      <Contact labels={dict.contact} />
    </PageShell>
  );
}
