import type { Metadata } from "next";
import { careers, site } from "@/data/site";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";

export const metadata: Metadata = {
  title: "انضم لنا",
  description: careers.body,
};

export default function CareersPage() {
  return (
    <PageShell>
      <PageHero eyebrow="العمل في سكينة" title={careers.headline} description={careers.body} />

      <section className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <p className="text-center font-display text-2xl text-white md:text-3xl">{careers.intro}</p>
          <div className="mt-16 grid gap-8 md:grid-cols-2">
            {careers.pillars.map((pillar) => (
              <article key={pillar.title} className="border border-white/10 bg-ink-soft p-8">
                <h2 className="font-display text-2xl text-white">{pillar.title}</h2>
                <p className="mt-4 text-sm leading-7 text-stone">{pillar.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-ink-soft px-6 py-20 md:py-28">
        <div className="mx-auto max-w-3xl text-center">
          <p className="font-display text-sm tracking-[0.28em] text-accent">قدّم الآن</p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-3xl text-white md:text-4xl">انضم لعائلة سكينة</h2>
          <p className="mt-5 text-stone">
            يرجى إرسال بياناتك وسيرتك الذاتية عبر البريد أو واتساب، وسنتواصل معك.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <a
              href={`mailto:${site.email}?subject=${encodeURIComponent("تقديم وظيفة - سكينة")}`}
              className="inline-flex min-h-12 items-center justify-center bg-white px-8 text-sm text-ink transition hover:bg-accent"
            >
              أرسل عبر البريد
            </a>
            <a
              href={`${site.whatsapp}?text=${encodeURIComponent("مرحباً سكينة، أرغب في الانضمام لفريقكم.")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-12 items-center justify-center border border-white/25 px-8 text-sm text-white transition hover:border-accent hover:text-accent"
            >
              تواصل عبر واتساب
            </a>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
