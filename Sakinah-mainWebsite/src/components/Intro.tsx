import Image from "next/image";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { companyStatsImage } from "@/data/site";
import { CompanyNumbers } from "@/components/CompanyNumbers";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";

/**
 * About / company numbers — neat Saqeefah-style split:
 * short display + company name + body | tall image
 * with company stats in a 2×2 grid on phones and desktop.
 */
export function Intro({ lang }: { lang: Locale }) {
  const { intro, hero } = getDictionary(lang);

  return (
    <section id="intro" className="relative overflow-hidden bg-paper px-6 py-16 text-ink md:py-20">
      <div className="mx-auto grid max-w-7xl items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-8">
          {/* Saqeefah: short display → company h3 (30px) → body 16/28 → stats */}
          <Reveal>
            <p className="text-[2rem] font-normal leading-[1.3] text-ink md:text-[2.5rem]">
              {hero.title}
            </p>
          </Reveal>

          <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8}>
            <h2 className="mt-2.5 text-[1.5rem] font-bold leading-snug text-ink md:text-[30px]">
              {intro.eyebrow}
            </h2>
          </BlurFade>

          <Reveal delay={80}>
            <p className="mt-2.5 max-w-2xl text-[16px] font-normal leading-7 text-[#444]">
              {intro.heading}
            </p>
            <p className="mt-2 max-w-2xl text-[16px] font-normal leading-7 text-[#666]">
              {intro.body}
            </p>

            <CompanyNumbers lang={lang} />
          </Reveal>
        </div>

        <Reveal
          className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden bg-mist sm:max-w-md lg:col-span-4 lg:mx-0 lg:max-w-none lg:aspect-auto lg:min-h-[640px] lg:self-stretch"
          delay={100}
        >
          <Image
            src={companyStatsImage}
            alt=""
            fill
            className="object-cover object-center"
            sizes="(max-width: 1024px) 90vw, 32vw"
          />
        </Reveal>
      </div>
    </section>
  );
}
