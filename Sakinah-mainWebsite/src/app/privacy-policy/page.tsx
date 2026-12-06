import type { Metadata } from "next";
import { privacySections } from "@/data/site";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "سياسة الخصوصية لموقع سكينة للتطوير العقاري.",
};

export default function PrivacyPolicyPage() {
  return (
    <PageShell>
      <PageHero eyebrow="القوانين" title="سياسة الخصوصية" />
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
