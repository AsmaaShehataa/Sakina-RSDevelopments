"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Unit-model tabs (e.g. G-R / G-L / T-R / T-L).
 * Light tone matches live sakinah.com.eg: beige band + black/grey segmented control.
 */
export function ModelTabs({
  tabs,
  tone = "dark",
}: {
  tabs: Array<{ label: string; image: string; alt: string }>;
  tone?: "dark" | "light";
}) {
  const [active, setActive] = useState(0);
  const light = tone === "light";

  const tablist = (
    <div
      role="tablist"
      className={
        light
          ? "inline-flex items-stretch justify-center"
          : "flex flex-wrap items-center justify-center gap-3"
      }
    >
      {tabs.map((tab, i) => (
        <button
          key={tab.label}
          type="button"
          role="tab"
          aria-selected={active === i}
          onClick={() => setActive(i)}
          dir="ltr"
          className={
            light
              ? `min-h-10 min-w-[4.5rem] px-5 type-ui transition ${
                  active === i
                    ? "bg-ink text-white"
                    : "bg-black/15 text-[#888] hover:bg-black/25 hover:text-ink/70"
                }`
              : `min-h-10 min-w-24 border px-6 type-ui transition ${
                  active === i
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-white/15 text-white/70 hover:border-white/40 hover:text-white"
                }`
          }
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  const panel = (
    <div
      role="tabpanel"
      className={`relative mx-auto aspect-[16/10] w-full max-w-5xl overflow-hidden ${
        light ? "bg-paper" : "bg-ink"
      }`}
    >
      {tabs.map((tab, i) => (
        <Image
          key={tab.image}
          src={tab.image}
          alt={i === active ? tab.alt : ""}
          fill
          aria-hidden={i !== active}
          className={`object-contain transition-opacity duration-300 ease-in-out motion-reduce:transition-none ${
            i === active ? "opacity-100" : "opacity-0"
          }`}
          sizes="(max-width: 1024px) 100vw, 1024px"
        />
      ))}
    </div>
  );

  if (light) {
    return (
      <div>
        {/* Live row bg ≈ #d8d2c4 */}
        <div className="flex justify-center bg-[#d8d2c4] px-6 py-5 md:py-6">{tablist}</div>
        <div className="bg-paper px-6 py-10 md:py-14">{panel}</div>
      </div>
    );
  }

  return (
    <div>
      {tablist}
      <div className="mt-10">{panel}</div>
    </div>
  );
}
