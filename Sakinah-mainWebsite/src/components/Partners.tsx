import Image from "next/image";
import { Reveal } from "@/components/Reveal";
import { partners } from "@/data/site";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function Partners({
  lang,
  eyebrow,
  heading,
  tone = "dark",
}: {
  lang: Locale;
  /** Optional overrides (project pages use their own wording). */
  eyebrow?: string;
  heading?: string;
  tone?: "dark" | "light";
}) {
  const dict = getDictionary(lang);
  const light = tone === "light";

  return (
    <section
      className={`px-6 py-20 md:py-24 ${
        light ? "border-y border-ink/10 bg-paper" : "border-y border-white/10 bg-ink-soft"
      }`}
    >
      <div className="mx-auto max-w-7xl">
        <Reveal className="mx-auto max-w-2xl text-center" stagger staggerMs={90}>
          <p className="font-display text-sm tracking-[0.28em] text-accent">
            <span aria-hidden="true">━ </span>
            {eyebrow ?? dict.partners.eyebrow}
          </p>
          <p
            className={`mx-auto mt-6 max-w-2xl text-base leading-8 ${
              light ? "text-ink/70" : "font-display text-2xl text-white md:text-3xl"
            }`}
          >
            {heading ?? dict.partners.heading}
          </p>
        </Reveal>

        <Reveal
          className="mt-14 flex flex-wrap items-center justify-center gap-10 md:gap-14"
          stagger
          staggerMs={70}
          delay={80}
        >
          {partners.map((partner) => (
            <div key={partner.name}>
              <div className="relative h-12 w-28 opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0 md:h-14 md:w-32">
                <Image
                  src={partner.src}
                  alt={partner.name}
                  fill
                  className="object-contain"
                  sizes="128px"
                />
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
