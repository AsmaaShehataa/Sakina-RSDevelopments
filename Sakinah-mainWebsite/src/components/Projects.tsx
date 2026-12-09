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
 * with prev/next + dot pagination (RTL/LTR aware).
 */
export function Projects({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const total = projects.length;

  const updateActive = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const node = child as HTMLElement;
      const center = node.offsetLeft + node.offsetWidth / 2;
      const dist = Math.abs(center - mid);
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
    updateActive();
    el.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive);
    return () => {
      el.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, [updateActive]);

  const scrollToIndex = (index: number) => {
    const el = scrollerRef.current;
    if (!el || !el.children.length) return;
    const clamped = Math.max(0, Math.min(total - 1, index));
    const target = el.children[clamped] as HTMLElement;
    target.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
    setActive(clamped);
  };

  const goPrev = () => scrollToIndex(active - 1);
  const goNext = () => scrollToIndex(active + 1);

  return (
    <section id="projects" className="bg-ink-soft py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <Reveal className="mx-auto max-w-2xl text-center" stagger staggerMs={90}>
          <p className="font-display text-sm font-medium tracking-[0.28em] text-accent">
            {dict.projectsSection.eyebrow}
          </p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-3xl text-white md:text-5xl">
            {dict.projectsSection.heading}
          </h2>
        </Reveal>
      </div>

      {/* Full-bleed horizontal track */}
      <Reveal className="relative mt-14 md:mt-16" delay={120}>
        <div
          ref={scrollerRef}
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-6 pb-2 md:gap-5 md:px-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  <h3 className="font-display text-xl text-white md:text-2xl">{text.title}</h3>
                  <p className="mt-1.5 text-sm font-normal text-white/70">{text.location}</p>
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
            disabled={active <= 0}
            aria-label={lang === "ar" ? "السابق" : "Previous"}
            className="font-ui flex h-11 w-11 items-center justify-center border border-white/25 text-xl text-white transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
          >
            ‹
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
            disabled={active >= total - 1}
            aria-label={lang === "ar" ? "التالي" : "Next"}
            className="font-ui flex h-11 w-11 items-center justify-center border border-white/25 text-xl text-white transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-30"
          >
            ›
          </button>
        </div>

        <div className="mt-10 text-center md:mt-12">
          <Link
            href={localePath(lang, "/projects")}
            className="font-ui inline-flex min-h-12 items-center justify-center border border-white/25 px-8 text-sm text-white transition hover:border-accent hover:text-accent"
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
