import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "@/i18n/config";
import { getCmsPage, getCmsPageDraft, getCmsProjects } from "@/lib/strapi";
import { SectionRenderer } from "@/components/SectionRenderer";

type Props = {
  params: Promise<{ lang: string; slug: string }>;
  searchParams: Promise<{ preview?: string; secret?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const page = await getCmsPage(lang, slug);
  if (!page) return {};

  return {
    title: page.seo?.metaTitle || page.title,
    description: page.seo?.metaDescription,
    robots: page.seo?.noIndex ? { index: false, follow: false } : undefined,
    openGraph: page.seo?.ogImage ? { images: [page.seo.ogImage] } : undefined,
  };
}

async function CmsPageContent({ params, searchParams }: Props) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();

  const { preview, secret } = await searchParams;
  const allowDraft =
    preview === "1" &&
    Boolean(process.env.REVALIDATE_SECRET) &&
    secret === process.env.REVALIDATE_SECRET;

  const [page, projects] = await Promise.all([
    allowDraft ? getCmsPageDraft(lang, slug) : getCmsPage(lang, slug),
    getCmsProjects(lang),
  ]);

  if (!page) notFound();

  return (
    <main id="main-content" tabIndex={-1}>
      {allowDraft && (
        <div className="bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-900">
          Draft Preview Mode
        </div>
      )}
      <SectionRenderer sections={page.sections} lang={lang} projects={projects} />
    </main>
  );
}

export default function CmsDynamicPage(props: Props) {
  return (
    <Suspense fallback={<main id="main-content" tabIndex={-1} className="min-h-[60vh]" />}>
      <CmsPageContent {...props} />
    </Suspense>
  );
}
