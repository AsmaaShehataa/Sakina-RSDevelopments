import type { Metadata } from "next";
import Image from "next/image";
import { mediaGallery } from "@/data/site";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";

export const metadata: Metadata = {
  title: "المركز الإعلامي",
  description: "صور ولقطات من مشروعات ومجتمعات سكينة.",
};

export default function MediaCenterPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="المركز الإعلامي"
        title="صور من عالم سكينة"
        description="لقطات من مشروعاتنا ومواقعنا في القاهرة الجديدة وبيت الوطن."
      />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mediaGallery.map((item) => (
            <figure key={item.src} className="relative aspect-[4/3] overflow-hidden bg-ink-soft">
              <Image
                src={item.src}
                alt={item.alt}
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
