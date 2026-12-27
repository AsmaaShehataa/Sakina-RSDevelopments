import Image from "next/image";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";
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
  const title = heading ?? dict.partners.heading;
  const label = eyebrow ?? dict.partners.eyebrow;

  return (
    <section
      className={`px-6 py-20 md:py-28 ${
        light ? "bg-paper" : "border-y border-white/10 bg-ink-soft"
      }`}
    >
      <div className="mx-auto max-w-7xl">
        <div className={light ? "max-w-3xl text-start" : "mx-auto max-w-2xl text-center"}>
          <Reveal stagger staggerMs={90}>
            <p
              className={`type-eyebrow font-normal ${
                light ? "text-ink/70" : "text-accent"
              }`}
            >
              <span aria-hidden="true">━ </span>
              {label}
            </p>
            {!light ? <div className="section-rule mt-5" /> : null}
          </Reveal>
          <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8} delay={0.08}>
            <p
              className={
                light
                  ? "mt-4 type-lead font-normal leading-8 text-ink md:text-[1.275rem]"
                  : "mt-8 type-h3 text-white"
              }
            >
              “{title}”
            </p>
          </BlurFade>
        </div>

        {/* Phones show brand color. Desktop stays greyscale until hover. */}
        <Reveal
          className="mt-16 grid grid-cols-2 items-center gap-x-8 gap-y-12 sm:grid-cols-3 md:grid-cols-6 md:gap-x-8 lg:gap-x-10"
          stagger
          staggerMs={70}
          delay={80}
        >
          {partners.map((partner) => (
            <div
              key={partner.name}
              className="group flex items-center justify-center"
              title={partner.name}
            >
              <div className="relative h-[72px] w-full max-w-[180px] transition duration-500 ease-out group-hover:-translate-y-1 sm:h-[88px] md:h-[110px] md:max-w-[200px]">
                <Image
                  src={
                    !light && "srcOnDark" in partner && partner.srcOnDark
                      ? partner.srcOnDark
                      : partner.src
                  }
                  alt={partner.name}
                  fill
                  className={`partner-logo object-contain transition duration-[450ms] ease-[cubic-bezier(0.3,0.4,0.1,1)] ${
                    light ? "partner-logo-light" : "partner-logo-dark"
                  }`}
                  sizes="200px"
                />
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
