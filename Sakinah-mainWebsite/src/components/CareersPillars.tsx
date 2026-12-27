"use client";

import type { Dictionary } from "@/i18n/dictionaries";
import { careersIcons, type CareersIconId } from "@/components/CareersIcons";
import { Reveal } from "@/components/Reveal";

/** Tall dark hover cards — same pattern as the live Salient “fancy box” careers row. */
export function CareersPillars({ pillars }: { pillars: Dictionary["careers"]["pillars"] }) {
  return (
    <Reveal className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" stagger staggerMs={80}>
      {pillars.map((pillar) => {
        const Icon = careersIcons[pillar.id as CareersIconId];
        return (
          <article
            key={pillar.id}
            tabIndex={0}
            className="group relative flex min-h-[420px] flex-col overflow-hidden bg-[#212224] p-8 outline-none focus-visible:ring-2 focus-visible:ring-accent md:min-h-[500px]"
          >
            {Icon ? (
              <div className="relative z-10 text-white opacity-90 transition duration-500 group-hover:opacity-100">
                <Icon className="h-14 w-14 md:h-[50px] md:w-[50px]" />
              </div>
            ) : null}

            {/* Faint English watermark */}
            <p
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-1/3 select-none whitespace-nowrap px-4 text-center font-display text-3xl tracking-[0.06em] text-white/[0.08] lg:text-[22px] xl:text-[28px]"
            >
              {pillar.englishTitle}
            </p>

            <div className="relative z-10 mt-auto">
              <p className="type-small leading-7 text-white/80 md:max-h-0 md:overflow-hidden md:opacity-0 md:transition-all md:duration-500 md:group-hover:max-h-40 md:group-hover:opacity-100 md:group-focus-within:max-h-40 md:group-focus-within:opacity-100">
                {pillar.body}
              </p>
              <h3 className="mt-4 type-h3 text-white">{pillar.title}</h3>
            </div>

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-60 transition group-hover:opacity-90" />
          </article>
        );
      })}
    </Reveal>
  );
}
