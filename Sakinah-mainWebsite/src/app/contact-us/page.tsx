import type { Metadata } from "next";
import { Contact } from "@/components/Contact";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { site } from "@/data/site";

export const metadata: Metadata = {
  title: "تواصل معنا",
  description: "فريقنا بكامل الاستعداد للإجابة على جميع استفساراتك.",
};

export default function ContactPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="تواصل معنا"
        title="تواصلك يسعدنا"
        description="فريقنا بكامل الاستعداد للإجابة على جميع استفساراتك."
      />
      <section className="border-b border-white/10 bg-ink-soft px-6 py-10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-6 text-sm text-stone">
          <a href={site.social.facebook} target="_blank" rel="noreferrer" className="hover:text-white">
            Facebook
          </a>
          <a href={site.social.instagram} target="_blank" rel="noreferrer" className="hover:text-white">
            Instagram
          </a>
          <a href={site.social.whatsapp} target="_blank" rel="noreferrer" className="hover:text-white">
            WhatsApp
          </a>
          <a href={`mailto:${site.email}`} className="hover:text-white" dir="ltr">
            {site.email}
          </a>
        </div>
      </section>
      <Contact />
    </PageShell>
  );
}
