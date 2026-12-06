import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/PageHero";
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
    <PageShell lang={lang}>
      <PageHero eyebrow={page.eyebrow} title={page.heading} description={page.description} />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto max-w-7xl">
          <ProjectsGrid
            lang={lang}
            labels={{
              status: dict.status,
              projects: dict.projects,
              empty: dict.projectsSection.empty,
            }}
          />
        </div>
      </section>
    </PageShell>
  );
}
