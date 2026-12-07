import Image from "next/image";
import { partners } from "@/data/site";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function Partners({
  lang,
  eyebrow,
  heading,
}: {
  lang: Locale;
  /** Optional overrides (project pages use their own wording). */
  eyebrow?: string;
  heading?: string;
}) {
  const dict = getDictionary(lang);

  return (
    <section className="border-y border-white/10 bg-ink-soft px-6 py-20 md:py-24">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-display text-sm tracking-[0.28em] text-accent">{eyebrow ?? dict.partners.eyebrow}</p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-2xl text-white md:text-3xl">
            {heading ?? dict.partners.heading}
          </h2>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-center gap-10 md:gap-14">
          {partners.map((partner) => (
            <div
              key={partner.name}
              className="relative h-12 w-28 opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0 md:h-14 md:w-32"
            >
              <Image
                src={partner.src}
                alt={partner.name}
                fill
                className="object-contain"
                sizes="128px"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
