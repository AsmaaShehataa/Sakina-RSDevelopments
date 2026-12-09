"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Project image gallery — tall Flickity-style track + dash pagination
 * (matches live nectar-flickity: ~630px-tall cells, ~5px gutters).
 */
export function ProjectGallery({
  images,
  alt,
}: {
  images: string[];
  alt: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const box = el.getBoundingClientRect();
    const center = box.left + box.width / 2;
    let best = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const r = (child as HTMLElement).getBoundingClientRect();
      const mid = r.left + r.width / 2;
      const dist = Math.abs(mid - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setActive(best);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [measure]);

  const scrollToIndex = (index: number) => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const clamped = Math.max(0, Math.min(images.length - 1, index));
    const card = el.children[clamped] as HTMLElement;
    const cardBox = card.getBoundingClientRect();
    const trackBox = el.getBoundingClientRect();
    const delta =
      cardBox.left + cardBox.width / 2 - (trackBox.left + trackBox.width / 2);
    el.scrollBy({ left: delta, behavior: "smooth" });
    setActive(clamped);
  };

  return (
    <section className="overflow-x-clip bg-paper py-12 md:py-16" aria-label={alt}>
      <div
        ref={scrollerRef}
        className="flex snap-x snap-mandatory gap-[5px] overflow-x-auto overscroll-x-contain px-4 md:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((image, i) => (
          <figure
            key={`${image}-${i}`}
            className="relative h-[min(58vw,320px)] w-[min(72vw,400px)] shrink-0 snap-center overflow-hidden bg-mist sm:h-[380px] sm:w-[480px] md:h-[520px] md:w-[650px] lg:h-[600px] lg:w-[750px]"
          >
            <Image
              src={image}
              alt={`${alt} — ${i + 1}`}
              fill
              className="cursor-pointer object-cover transition duration-700 hover:scale-[1.03]"
              sizes="(max-width: 640px) 72vw, (max-width: 1024px) 650px, 750px"
            />
          </figure>
        ))}
      </div>

      {/* Dash pagination — live flickity-page-dots (short bars) */}
      <div
        className="mt-8 flex items-center justify-center gap-1 md:mt-10"
        role="tablist"
        aria-label={alt}
      >
        {images.map((_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-label={`${i + 1} / ${images.length}`}
            onClick={() => scrollToIndex(i)}
            className="relative h-7 w-7 cursor-pointer md:h-[30px] md:w-[30px]"
          >
            <span
              className={`absolute inset-x-0 top-1/2 block h-[3px] -translate-y-1/2 transition-opacity duration-200 md:h-1 ${
                i === active ? "bg-[#333] opacity-100" : "bg-[#333] opacity-25 hover:opacity-50"
              }`}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
