"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { SliderBars } from "@/components/SliderBars";
import { projects } from "@/data/site";
import { useMostVisibleId } from "@/hooks/useMostVisibleId";
import { useTouchUi } from "@/hooks/useTouchUi";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import type { CmsProject } from "@/lib/strapi";

/** Phones show one large card. Wider screens follow Saqeefah: 3, then 4. */
function perPageForWidth(width: number) {
  if (width < 768) return 1;
  if (width < 1024) return 3;
  return 4;
}

/**
 * Available Projects — edge-to-edge page slider (Saqeefah-style):
 * full-width cards, rectangle page bars, desktop mouse-drag, ~10% zoom + lighter overlay.
 */
export function Projects({ lang, items }: { lang: Locale; items?: CmsProject[] }) {
  const dict = getDictionary(lang);
  const source: Array<{ id: string; title: string; location: string; image: string; statusTone: (typeof projects)[number]["statusTone"] }> =
    items ??
    projects.map((p) => ({
      id: p.id,
      title: dict.projects[p.id].title,
      location: dict.projects[p.id].location,
      image: p.image,
      statusTone: p.statusTone,
    }));
  const homeProjects = [
    ...source.filter((project) => project.id === "liora"),
    ...source.filter((project) => project.id !== "liora"),
  ];
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(4);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const total = homeProjects.length;
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const touchUi = useTouchUi();
  const visibleId = useMostVisibleId(
    touchUi,
    scrollerRef,
    "[data-project-id]",
    `${perPage}-${total}`,
    true,
  );

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const pos = Math.abs(el.scrollLeft);
    const pageWidth = el.clientWidth || 1;
    const nextPage = Math.min(
      pageCount - 1,
      Math.max(0, Math.round(pos / pageWidth)),
    );
    setPage(nextPage);
  }, [pageCount]);

  useEffect(() => {
    const updatePerPage = () => setPerPage(perPageForWidth(window.innerWidth));
    updatePerPage();
    window.addEventListener("resize", updatePerPage);
    return () => window.removeEventListener("resize", updatePerPage);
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
  }, [measure, perPage]);

  const scrollToPage = (next: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(pageCount - 1, next));
    const rtl = getComputedStyle(el).direction === "rtl";
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const target = Math.min(clamped * el.clientWidth, max);
    const delta = target - Math.abs(el.scrollLeft);
    el.scrollBy({ left: rtl ? -delta : delta, behavior: "smooth" });
    setPage(clamped);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return; // native touch scroll handles mobile
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      moved: false,
    };
    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    el.scrollLeft = drag.startScroll - dx;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    if (drag.moved) {
      suppressClickRef.current = true;
      // Snap to nearest page
      const pageWidth = el.clientWidth || 1;
      const nearest = Math.round(Math.abs(el.scrollLeft) / pageWidth);
      scrollToPage(nearest);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current = null;
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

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

      <Reveal className="relative mt-14 md:mt-16" delay={120}>
        <div
          ref={scrollerRef}
          className="flex cursor-grab snap-x snap-mandatory overflow-x-auto overscroll-x-contain active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {homeProjects.map((project) => {
            const text = { title: project.title, location: project.location };
            const isActive = visibleId === project.id;
            return (
              <Link
                key={project.id}
                href={localePath(lang, `/projects/${project.id}`)}
                data-project-id={project.id}
                onClick={(e) => {
                  if (suppressClickRef.current) e.preventDefault();
                }}
                draggable={false}
                className={`group relative block h-[460px] w-full shrink-0 snap-start overflow-hidden bg-ink md:h-[500px] md:w-1/3 lg:w-1/4${
                  isActive ? " is-active" : ""
                }`}
              >
                <Image
                  src={project.image}
                  alt={text.title}
                  fill
                  draggable={false}
                  className="object-cover transition duration-700 ease-out group-hover:scale-110 group-[.is-active]:scale-110 motion-reduce:transform-none motion-reduce:transition-none"
                  sizes="(min-width:1024px) 25vw, (min-width:768px) 33vw, 100vw"
                />
                {/* Overlay lightens on hover (Saqeefah), not darkens */}
                <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/40 to-ink/20 transition duration-500 group-hover:from-ink/55 group-hover:via-ink/15 group-hover:to-transparent group-[.is-active]:from-ink/55 group-[.is-active]:via-ink/15 group-[.is-active]:to-transparent motion-reduce:transition-none" />
                <span
                  className={`absolute end-4 top-4 z-10 inline-flex rounded-sm border px-3 py-1 type-caption tracking-wide text-white ${
                    project.statusTone === "available"
                      ? "border-[var(--available)]/80 bg-[var(--available)]/35"
                      : project.statusTone === "soon"
                        ? "border-[var(--soon)]/80 bg-[var(--soon)]/35"
                        : "border-[var(--sold)]/80 bg-[var(--sold)]/35"
                  }`}
                >
                  {dict.status[project.statusTone]}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                  <h3 className="type-h3 text-white">{text.title}</h3>
                  <p className="mt-1.5 type-small text-white/70">{text.location}</p>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mx-auto mt-8 flex max-w-7xl items-center justify-center px-6 md:mt-10 md:px-10">
          <SliderBars
            count={pageCount}
            active={page}
            onSelect={scrollToPage}
            label={dict.projectsSection.eyebrow}
            tone="dark"
          />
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
