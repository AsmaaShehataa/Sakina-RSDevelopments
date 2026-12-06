import type { Metadata } from "next";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { about, site } from "@/data/site";

export const metadata: Metadata = {
  title: "عن سكينة",
  description: about.lead,
};

export default function AboutPage() {
  return (
    <PageShell>
      <PageHero eyebrow="عن سكينة" title="أسلوب حياة تستحقه" description={about.lead} />

      <section className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="font-display text-sm tracking-[0.28em] text-accent">قصتنا</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <p className="mt-8 text-lg leading-9 text-mist md:text-xl md:leading-10">{about.detail}</p>
          </div>
          <div className="overflow-hidden border border-white/10 bg-ink-soft">
            <video
              className="aspect-video w-full object-cover"
              controls
              playsInline
              preload="metadata"
              poster={site.heroImage}
            >
              <source src={site.aboutVideo} type="video/mp4" />
            </video>
          </div>
        </div>
      </section>

      <section id="ourvalues" className="bg-ink-soft px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-display text-sm tracking-[0.28em] text-accent">قيمنا</p>
            <div className="section-rule mt-5" />
            <h2 className="mt-8 font-display text-3xl text-white md:text-5xl">ما نؤمن به</h2>
          </div>
          <div className="mt-16 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {about.values.map((value) => (
              <article key={value.title} className="border-t border-white/10 pt-6">
                <h3 className="font-display text-2xl text-white">{value.title}</h3>
                <p className="mt-4 text-sm leading-7 text-stone">{value.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="ourpromise" className="bg-ink px-6 py-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-2">
          <div>
            <p className="font-display text-sm tracking-[0.28em] text-accent">رؤيتنا</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <h2 className="mt-8 font-display text-3xl leading-relaxed text-white md:text-4xl">
              {about.vision}
            </h2>
          </div>
          <div>
            <p className="font-display text-sm tracking-[0.28em] text-accent">فلسفتنا</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
            <ol className="mt-8 space-y-5">
              {about.process.map((step, index) => (
                <li key={step} className="flex items-start gap-4 border-b border-white/10 pb-5">
                  <span className="font-display text-sm text-accent">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="text-lg text-white">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
