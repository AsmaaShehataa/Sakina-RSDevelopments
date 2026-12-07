"use client";

import Image from "next/image";
import type { Dictionary } from "@/i18n/dictionaries";

/** Tall dark hover cards — same pattern as the live Salient “fancy box” careers row. */
export function CareersPillars({ pillars }: { pillars: Dictionary["careers"]["pillars"] }) {
  return (
    <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {pillars.map((pillar) => (
        <article
          key={pillar.id}
          className="group relative flex min-h-[420px] flex-col overflow-hidden bg-[#212224] p-8 md:min-h-[500px]"
        >
          <div className="relative z-10 h-16 w-16 shrink-0 opacity-90 transition duration-500 group-hover:opacity-100 md:h-20 md:w-20">
            <Image src={pillar.image} alt="" fill className="object-contain" sizes="80px" />
          </div>

          {/* Faint English watermark */}
          <p
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-1/3 select-none text-center font-display text-4xl tracking-[0.08em] text-white/[0.08] md:text-5xl"
          >
            {pillar.englishTitle}
          </p>

          <div className="relative z-10 mt-auto">
            <p className="max-h-0 overflow-hidden text-sm leading-7 text-white/75 opacity-0 transition-all duration-500 group-hover:max-h-40 group-hover:opacity-100">
              {pillar.body}
            </p>
            <h3 className="mt-4 font-display text-xl text-white md:text-2xl">{pillar.title}</h3>
          </div>

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-60 transition group-hover:opacity-90" />
        </article>
      ))}
    </div>
  );
}
