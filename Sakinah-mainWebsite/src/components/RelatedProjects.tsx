"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProjectPhoto } from "@/components/ProjectPhoto";
import { Reveal } from "@/components/Reveal";
import { SliderBars } from "@/components/SliderBars";
import { relatedProjects, type ProjectId } from "@/data/projects";
import { useDesktopDragPages } from "@/hooks/useDesktopDragPages";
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
 * Related projects slider at the end of a project page —
 * same card language as the home projects track.
 */
export function RelatedProjects({
  lang,
  currentId,
  projects: cmsProjects,
}: {
  lang: Locale;
  currentId: string;
  projects?: CmsProject[];
}) {
  const dict = getDictionary(lang);
  const items = cmsProjects
    ? cmsProjects.filter((p) => p.id !== currentId)
    : relatedProjects(currentId as ProjectId).map((p) => ({
        id: p.id,
        title: dict.projects[p.id].title,
        location: dict.projects[p.id].location,
        image: p.image,
        statusTone: p.statusTone,
      }));
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(4);

  const pageCount = Math.max(1, Math.ceil(items.length / perPage));
  const touchUi = useTouchUi();
  const visibleId = useMostVisibleId(
    touchUi,
    scrollerRef,
    "[data-project-id]",
    `${perPage}-${items.length}`,
    true,
  );

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const pos = Math.abs(el.scrollLeft);
    const pageWidth = el.clientWidth || 1;
    setPage(Math.min(pageCount - 1, Math.max(0, Math.round(pos / pageWidth))));
  }, [pageCount]);

  useEffect(() => {
    const update = () => setPerPage(perPageForWidth(window.innerWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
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

  const dragProps = useDesktopDragPages(scrollerRef, pageCount, scrollToPage);

  if (items.length === 0) return null;

  return (
    <section className="overflow-x-clip bg-[#f3f3f3] py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <Reveal>
          <h2 className="text-center type-h2 text-ink">{dict.projectUi.related}</h2>
        </Reveal>
      </div>

      <div
        ref={scrollerRef}
        className="mt-10 flex cursor-grab snap-x snap-mandatory overflow-x-auto overscroll-x-contain active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mt-12"
        {...dragProps}
      >
        {items.map((project) => {
          const text = { title: project.title, location: project.location };
          const isActive = visibleId === project.id;
          return (
            <Link
              key={project.id}
              href={localePath(lang, `/projects/${project.id}`)}
              data-project-id={project.id}
              draggable={false}
              className={`group relative block h-[460px] w-full shrink-0 snap-start overflow-hidden bg-ink md:h-[500px] md:w-1/3 lg:w-1/4${
                isActive ? " is-active" : ""
              }`}
            >
              <ProjectPhoto id={project.id}>
                <Image
                  src={project.image}
                  alt={text.title}
                  fill
                  draggable={false}
                  className="object-cover transition duration-700 ease-out group-hover:scale-110 group-[.is-active]:scale-110 motion-reduce:transform-none motion-reduce:transition-none"
                  sizes="(min-width:1024px) 25vw, (min-width:768px) 33vw, 100vw"
                />
              </ProjectPhoto>
              <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/35 to-ink/10 transition duration-500 group-hover:from-ink/55 group-hover:via-ink/15 group-hover:to-transparent group-[.is-active]:from-ink/55 group-[.is-active]:via-ink/15 group-[.is-active]:to-transparent motion-reduce:transition-none" />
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

      {pageCount > 1 ? (
        <div className="mx-auto mt-8 flex max-w-7xl items-center justify-center px-6 md:mt-10 md:px-10">
          <SliderBars
            count={pageCount}
            active={page}
            onSelect={scrollToPage}
            label={dict.projectUi.related}
            tone="light"
          />
        </div>
      ) : null}
    </section>
  );
}
