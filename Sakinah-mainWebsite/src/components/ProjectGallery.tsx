"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePresence } from "@/hooks/usePresence";

/**
 * Project image gallery — tall Flickity-style track + dash pagination,
 * plus a full-size lightbox (prev/next, counter, Esc / backdrop close).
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
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [shownIndex, setShownIndex] = useState(0);
  const titleId = useId();
  const { present, shown } = usePresence(lightbox !== null, 240);
  if (lightbox !== null && lightbox !== shownIndex) setShownIndex(lightbox);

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

  useEffect(() => {
    if (!present) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [present]);

  useEffect(() => {
    if (lightbox === null) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowRight") {
        setLightbox((i) => (i === null ? i : (i + 1) % images.length));
      }
      if (e.key === "ArrowLeft") {
        setLightbox((i) =>
          i === null ? i : (i - 1 + images.length) % images.length,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [lightbox, images.length]);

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

  const openAt = (index: number) => setLightbox(index);
  const close = () => setLightbox(null);
  const goPrev = () =>
    setLightbox((i) =>
      i === null ? i : (i - 1 + images.length) % images.length,
    );
  const goNext = () =>
    setLightbox((i) => (i === null ? i : (i + 1) % images.length));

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
            <button
              type="button"
              className="absolute inset-0 cursor-zoom-in"
              onClick={() => openAt(i)}
              aria-label={`${alt} — ${i + 1}`}
            >
              <span className="relative block h-full w-full">
                <Image
                  src={image}
                  alt=""
                  fill
                  className="object-cover transition duration-700 hover:scale-[1.03]"
                  sizes="(max-width: 640px) 72vw, (max-width: 1024px) 650px, 750px"
                />
              </span>
            </button>
          </figure>
        ))}
      </div>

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

      {present ? (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 transition-opacity duration-[240ms] ease-out motion-reduce:transition-none md:p-8 ${
            shown ? "opacity-100" : "opacity-0"
          }`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={close}
        >
          <p id={titleId} className="sr-only">
            {alt}
          </p>

          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="absolute end-4 top-4 z-10 flex h-11 w-11 items-center justify-center text-white/80 transition hover:text-white md:end-8 md:top-8"
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous"
            className="absolute start-2 z-10 flex h-12 w-12 items-center justify-center text-white/80 transition hover:text-white md:start-6"
          >
            <svg viewBox="0 0 24 24" className="h-8 w-8 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div
            className="relative h-[min(80vh,900px)] w-full max-w-6xl"
            onClick={(e) => e.stopPropagation()}
          >
            {images.map((src, i) => {
              const near =
                i === shownIndex ||
                i === (shownIndex + 1) % images.length ||
                i === (shownIndex - 1 + images.length) % images.length;
              if (!near) return null;
              return (
                <Image
                  key={`${src}-${i}`}
                  src={src}
                  alt={i === shownIndex ? `${alt} — ${i + 1}` : ""}
                  fill
                  aria-hidden={i !== shownIndex}
                  className={`object-contain transition-opacity duration-300 ease-in-out motion-reduce:transition-none ${
                    i === shownIndex ? "opacity-100" : "opacity-0"
                  }`}
                  sizes="100vw"
                  priority={i === shownIndex}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next"
            className="absolute end-2 z-10 flex h-12 w-12 items-center justify-center text-white/80 transition hover:text-white md:end-6"
          >
            <svg viewBox="0 0 24 24" className="h-8 w-8 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <p className="absolute bottom-5 left-1/2 -translate-x-1/2 type-ui text-white/80">
            {shownIndex + 1} / {images.length}
          </p>
        </div>
      ) : null}
    </section>
  );
}
