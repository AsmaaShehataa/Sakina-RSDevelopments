import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { mediaGallery } from "@/data/site";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/media-center">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const { pages } = getDictionary(lang);
  return pageMetadata(lang, "/media-center", {
    title: pages.media.title,
    description: pages.media.metaDescription,
  });
}

export default async function MediaCenterPage({ params }: PageProps<"/[lang]/media-center">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const page = getDictionary(lang).pages.media;

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={page.eyebrow} title={page.heading} description={page.description} />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mediaGallery.map((src, index) => (
            <figure key={src} className="relative aspect-[4/3] overflow-hidden bg-ink-soft">
              <Image
                src={src}
                alt={page.alts[index] ?? ""}
                fill
                className="object-cover transition duration-700 hover:scale-105"
                sizes="(max-width: 768px) 100vw, 33vw"
              />
            </figure>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
