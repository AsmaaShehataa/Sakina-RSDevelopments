import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { PageShell } from "@/components/PageShell";
import { ProjectsGrid } from "@/components/ProjectsGrid";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/projects">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const { pages } = getDictionary(lang);
  return pageMetadata(lang, "/projects", {
    title: pages.projects.title,
    description: pages.projects.metaDescription,
  });
}

export default async function ProjectsPage({ params }: PageProps<"/[lang]/projects">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const page = dict.pages.projects;

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      <ImageHero image="/images/projects/page-hero.jpg" className="min-h-[60vh] py-24 md:py-32">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-4xl text-white md:text-6xl">{page.heading}</h1>
          <div className="section-rule mt-6" />
          <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-white/85 md:text-lg">
            {page.description}
          </p>
        </div>
      </ImageHero>

      <section className="bg-paper px-6 py-16 md:py-24">
        <div className="mx-auto max-w-7xl">
          <ProjectsGrid
            lang={lang}
            tone="light"
            labels={{
              status: dict.status,
              projects: dict.projects,
              empty: dict.projectsSection.empty,
            }}
          />
        </div>
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
