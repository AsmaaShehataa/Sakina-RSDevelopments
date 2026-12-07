"use client";

import Image from "next/image";
import { useState } from "react";

/** Unit-model tabs (e.g. A / B / C / D) — each tab shows one floor-plan image. */
export function ModelTabs({
  tabs,
}: {
  tabs: Array<{ label: string; image: string; alt: string }>;
}) {
  const [active, setActive] = useState(0);
  const current = tabs[active];

  return (
    <div>
      <div role="tablist" className="flex flex-wrap items-center justify-center gap-3">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={active === i}
            onClick={() => setActive(i)}
            dir="ltr"
            className={`min-h-10 min-w-24 border px-6 text-sm transition ${
              active === i
                ? "border-accent bg-accent/10 text-accent"
                : "border-white/15 text-white/70 hover:border-white/40 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        className="relative mx-auto mt-10 aspect-[16/10] w-full max-w-5xl overflow-hidden bg-ink"
      >
        <Image
          key={current.image}
          src={current.image}
          alt={current.alt}
          fill
          className="object-contain"
          sizes="(max-width: 1024px) 100vw, 1024px"
        />
      </div>
    </div>
  );
}
