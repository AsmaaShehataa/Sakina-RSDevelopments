"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { projects } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * Available Projects — Saqeefah-style single-row horizontal track
 * with prev/next + dot pagination. RTL/LTR aware: measurement uses card
 * bounding boxes (not raw scrollLeft) and the chevrons mirror in RTL.
 */
export function Projects({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const total = projects.length;

  /**
   * Direction-agnostic measurement: compare each card's bounding box with the
   * track's inline-start edge (left in LTR, right in RTL). Works regardless of
   * the browser's RTL scrollLeft convention (0 → negative in modern engines).
   */
  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const startEdge = rtl
      ? box.right - parseFloat(style.paddingRight || "0")
      : box.left + parseFloat(style.paddingLeft || "0");

    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    const start = pos <= 2;
    const end = max - pos <= 2;
    setAtStart(start);
    setAtEnd(end);

    if (end) {
      setActive(el.children.length - 1);
      return;
    }
    let best = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const r = (child as HTMLElement).getBoundingClientRect();
      const dist = Math.abs((rtl ? r.right : r.left) - startEdge);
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

  /** Scroll so card `index` sits at the track's inline-start edge (both directions). */
  const scrollToIndex = (index: number) => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const clamped = Math.max(0, Math.min(total - 1, index));
    const card = (el.children[clamped] as HTMLElement).getBoundingClientRect();
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const rtl = style.direction === "rtl";
    const delta = rtl
      ? card.right - (box.right - parseFloat(style.paddingRight || "0"))
      : card.left - (box.left + parseFloat(style.paddingLeft || "0"));
    el.scrollBy({ left: delta, behavior: "smooth" });
    setActive(clamped);
  };

  const goPrev = () => scrollToIndex(active - 1);
  const goNext = () => scrollToIndex(active + 1);

  return (
    <section id="projects" className="overflow-x-clip bg-ink-soft py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <Reveal className="mx-auto max-w-2xl text-center" stagger staggerMs={90}>
          <p className="type-eyebrow text-accent">
            {dict.projectsSection.eyebrow}
          </p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 type-h2 text-white">
            {dict.projectsSection.heading}
          </h2>
        </Reveal>
      </div>

      {/* Full-bleed horizontal track */}
      <Reveal className="relative mt-14 md:mt-16" delay={120}>
        <div
          ref={scrollerRef}
          className="flex snap-x snap-mandatory scroll-px-6 gap-4 overflow-x-auto overscroll-x-contain px-6 pb-2 md:scroll-px-10 md:gap-5 md:px-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {projects.map((project) => {
            const text = dict.projects[project.id];
            return (
              <Link
                key={project.id}
                href={localePath(lang, `/projects/${project.id}`)}
                className="group relative block h-[420px] w-[min(82vw,320px)] shrink-0 snap-start overflow-hidden rounded-md bg-ink sm:h-[460px] sm:w-[300px] md:h-[500px] md:w-[320px]"
              >
                <Image
                  src={project.image}
                  alt={text.title}
                  fill
                  className="object-cover transition duration-700 ease-out group-hover:scale-105"
                  sizes="320px"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/35 to-transparent opacity-90 transition group-hover:opacity-95" />
                <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                  <h3 className="type-h3 text-white">{text.title}</h3>
                  <p className="mt-1.5 type-small text-white/70">{text.location}</p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Prev / next + dots */}
        <div className="mx-auto mt-8 flex max-w-7xl items-center justify-center gap-5 px-6 md:mt-10 md:px-10">
          <button
            type="button"
            onClick={goPrev}
            disabled={atStart}
            aria-label={lang === "ar" ? "السابق" : "Previous"}
            className="flex h-11 w-11 items-center justify-center border border-white/25 text-white transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>

          <div className="flex items-center gap-2" role="tablist" aria-label={dict.projectsSection.eyebrow}>
            {projects.map((project, i) => (
              <button
                key={project.id}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={`${textIndex(i + 1, total)}`}
                onClick={() => scrollToIndex(i)}
                className={`h-2.5 rounded-full transition-all ${
                  i === active ? "w-7 bg-accent" : "w-2.5 bg-white/30 hover:bg-white/55"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={atEnd}
            aria-label={lang === "ar" ? "التالي" : "Next"}
            className="flex h-11 w-11 items-center justify-center border border-white/25 text-white transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="mt-10 text-center md:mt-12">
          <Link
            href={localePath(lang, "/projects")}
            className="inline-flex min-h-12 items-center justify-center border border-white/25 px-8 type-ui text-white transition hover:border-accent hover:text-accent"
          >
            {dict.projectsSection.viewAll}
          </Link>
        </div>
      </Reveal>
    </section>
  );
}

function textIndex(current: number, total: number) {
  return `${current} / ${total}`;
}
