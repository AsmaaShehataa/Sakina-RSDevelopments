import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { Reveal } from "@/components/Reveal";

export function Intro({ lang }: { lang: Locale }) {
  const { intro } = getDictionary(lang);

  return (
    <section id="intro" className="relative bg-ink px-6 py-24 md:py-32">
      <Reveal className="mx-auto max-w-3xl text-center" stagger staggerMs={100}>
        <p className="font-display text-sm tracking-[0.28em] text-accent">{intro.eyebrow}</p>
        <div className="section-rule mt-5" />
        <h2 className="mt-8 font-display text-2xl leading-relaxed text-white md:text-4xl md:leading-[1.55]">
          {intro.heading}
        </h2>
        <p className="mt-8 text-base leading-8 text-stone md:text-lg">{intro.body}</p>
      </Reveal>
    </section>
  );
}
