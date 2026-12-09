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
  const title = heading ?? dict.partners.heading;
  const label = eyebrow ?? dict.partners.eyebrow;

  return (
    <section
      className={`px-6 py-20 md:py-28 ${
        light ? "bg-paper" : "border-y border-white/10 bg-ink-soft"
      }`}
    >
      <div className="mx-auto max-w-7xl">
        <Reveal
          className={light ? "max-w-3xl text-start" : "mx-auto max-w-2xl text-center"}
          stagger
          staggerMs={90}
        >
          <p
            className={`type-eyebrow font-normal ${
              light ? "text-[#999]" : "text-accent"
            }`}
          >
            <span aria-hidden="true">━ </span>
            {label}
          </p>
          {!light ? <div className="section-rule mt-5" /> : null}
          <p
            className={
              light
                ? "mt-4 type-lead font-normal leading-8 text-ink md:text-[1.275rem]"
                : "mt-8 type-h3 text-white"
            }
          >
            “{title}”
          </p>
        </Reveal>

        {/* Live six-cols clients: ~131px logos, greyscale → brand color on hover */}
        <Reveal
          className="mt-16 grid grid-cols-2 items-center gap-x-8 gap-y-12 sm:grid-cols-3 md:grid-cols-6 md:gap-x-8 lg:gap-x-10"
          stagger
          staggerMs={70}
          delay={80}
        >
          {partners.map((partner) => (
            <div
              key={partner.name}
              className="group flex cursor-pointer items-center justify-center"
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
                  className={`object-contain transition duration-[450ms] ease-[cubic-bezier(0.3,0.4,0.1,1)] ${
                    light
                      ? "opacity-80 grayscale group-hover:opacity-100 group-hover:grayscale-0"
                      : "opacity-75 grayscale group-hover:opacity-100 group-hover:grayscale-0"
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