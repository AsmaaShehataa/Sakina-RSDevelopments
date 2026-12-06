import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/privacy-policy">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const { pages } = getDictionary(lang);
  return pageMetadata(lang, "/privacy-policy", {
    title: pages.privacy.title,
    description: pages.privacy.metaDescription,
  });
}

export default async function PrivacyPolicyPage({
  params,
}: PageProps<"/[lang]/privacy-policy">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { pages, privacySections } = getDictionary(lang);

  return (
    <PageShell lang={lang}>
      <PageHero eyebrow={pages.privacy.eyebrow} title={pages.privacy.title} />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto max-w-3xl space-y-10">
          {privacySections.map((section) => (
            <article key={section.title}>
              <h2 className="font-display text-2xl text-white">{section.title}</h2>
              <p className="mt-4 text-base leading-8 text-stone">{section.body}</p>
            </article>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
