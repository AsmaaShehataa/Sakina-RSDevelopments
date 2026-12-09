"use client";

import { FeatureIcon } from "@/components/FeatureIcons";
import type { FeatureKey } from "@/data/projects";

type Item = { key: FeatureKey; title: string; text: string };

/**
 * Live-style “أهم المميزات”: icon cards in a continuous ticker marquee
 * (matches nectar-flickity ticker-rotate + color_box_hover on sakinah.com.eg).
 */
export function FeaturesMarquee({ items }: { items: Item[] }) {
  const loop = [...items, ...items];

  return (
    <div className="features-marquee relative overflow-x-hidden overflow-y-visible py-8" dir="ltr">
      <div className="features-marquee-track flex w-max gap-[5px]">
        {loop.map((item, i) => (
          <article
            key={`${item.key}-${i}`}
            className="feature-card group relative z-0 flex min-h-[250px] w-[min(72vw,280px)] shrink-0 cursor-pointer flex-col items-center justify-center overflow-visible border border-black/10 bg-transparent px-8 py-12 text-center transition-[border-color,transform] duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] hover:z-10 hover:border-transparent sm:w-[240px] md:w-[220px] lg:w-[200px] xl:w-[240px]"
          >
            {/* Soft accent glow (live ::before) */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-[1%] -z-10 opacity-0 shadow-[0_30px_90px_#895742] transition-opacity duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] group-hover:opacity-[0.33]"
            />
            {/* Accent fill (live .box-bg) */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 -z-10 bg-[#895742] opacity-0 transition-opacity duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] group-hover:opacity-100"
            />

            <span className="relative text-[#895742] transition-[color,transform] duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] group-hover:text-white">
              <FeatureIcon feature={item.key} className="h-[50px] w-[50px]" />
            </span>
            <h3 className="relative mt-6 text-[22px] font-normal leading-snug text-[#444] transition-colors duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] group-hover:text-white md:text-[24px]">
              {item.title}
            </h3>
            <p className="relative mt-3 text-[15px] font-normal leading-7 text-[#444]/75 transition-colors duration-[450ms] ease-[cubic-bezier(0.25,1,0.2,1)] group-hover:text-white/80 md:text-[17px]">
              {item.text}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
