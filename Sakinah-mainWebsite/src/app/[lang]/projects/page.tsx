import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { PageShell } from "@/components/PageShell";
import { ProjectsGrid } from "@/components/ProjectsGrid";
import { Reveal } from "@/components/Reveal";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";
import { getCmsProjects } from "@/lib/strapi";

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
  const cmsProjects = await getCmsProjects(lang);

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      {/* Match live /projects: entrance veil + rise text + next-section arrow */}
      <ImageHero
        image="/images/projects/page-hero.jpg"
        className="min-h-[100svh]"
        contentAlign="end"
        animateBackground
        scrollHref="#project-list"
        scrollLabel={dict.hero.scrollDown}
      >
        <div className="max-w-2xl text-start">
          <p className="animate-rise type-lead text-white">
            {page.eyebrow}
          </p>
          <div className="animate-rise-delay mt-4 h-px w-10 bg-accent" />
          <h1 className="type-h1 sr-only">{page.heading}</h1>
          <p className="animate-rise-delay-2 mt-8 type-lead-lg text-white">
            {page.description}
          </p>
        </div>
      </ImageHero>

      <section id="project-list" className="scroll-mt-24 bg-paper px-6 py-16 md:py-24">
        <Reveal className="mx-auto max-w-7xl" delay={80}>
          <ProjectsGrid
            lang={lang}
            tone="light"
            items={cmsProjects}
            labels={{
              status: dict.status,
              projects: dict.projects,
              empty: dict.projectsSection.empty,
            }}
          />
        </Reveal>
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
