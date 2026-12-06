import type { Metadata } from "next";
import { termsSections } from "@/data/site";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description: "الشروط والأحكام لموقع سكينة للتطوير العقاري.",
};

export default function TermsPage() {
  return (
    <PageShell>
      <PageHero eyebrow="القوانين" title="الشروط والأحكام" />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-base leading-8 text-stone">
            مرحبًا بكم في موقع سكينة للتطوير العقاري. عند استخدامكم لموقعنا، فإنكم توافقون على
            الالتزام بالشروط والأحكام التالية.
          </p>
          {termsSections.map((section) => (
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
