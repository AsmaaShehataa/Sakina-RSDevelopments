"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { SliderBars } from "@/components/SliderBars";
import { BlurFade } from "@/components/ui/blur-fade";
import type { BlogPost } from "@/lib/blog";
import { site } from "@/data/site";
import { useDesktopDragPages } from "@/hooks/useDesktopDragPages";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

function perPageForWidth(width: number) {
  if (width < 640) return 1;
  if (width < 1024) return 2;
  return 4;
}

/** Saqeefah-style news cards + rectangle page bars, fed by live blog posts. */
export function NewsSlider({
  lang,
  posts,
}: {
  lang: Locale;
  posts: BlogPost[];
}) {
  const dict = getDictionary(lang).news;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(4);

  const pageCount = Math.max(1, Math.ceil(posts.length / perPage));

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const pageWidth = el.clientWidth || 1;
    const pos = Math.abs(el.scrollLeft);
    setPage(
      Math.min(pageCount - 1, Math.max(0, Math.round(pos / pageWidth))),
    );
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
    el.scrollTo({ left: 0 });
    setPage(0);
  }, [perPage]);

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

  if (!posts.length) return null;

  return (
    <section className="bg-[#f3f3f3] py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-eyebrow text-accent">{dict.eyebrow}</p>
            <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8}>
              <h2 className="mt-3 type-h2 text-ink">{dict.heading}</h2>
            </BlurFade>
          </div>
          <a
            href={site.blogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="type-ui text-ink/70 underline-offset-4 transition hover:text-accent hover:underline"
          >
            {dict.viewAll}
          </a>
        </div>

        <div
          ref={scrollerRef}
          className="-mx-2 mt-10 flex cursor-grab snap-x snap-mandatory overflow-x-auto overscroll-x-contain active:cursor-grabbing md:mt-12 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          {...dragProps}
        >
        {posts.map((post) => (
          <article
            key={post.id}
            className="w-full min-w-0 shrink-0 snap-start px-2 sm:w-1/2 lg:w-1/4"
          >
            <a
              href={post.link}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full flex-col overflow-hidden bg-white"
              draggable={false}
            >
              <div className="relative aspect-video overflow-hidden bg-[#f7f5f2]">
                {post.image ? (
                  <Image
                    src={post.image}
                    alt=""
                    fill
                    draggable={false}
                    className="object-contain"
                    sizes="(min-width:1024px) 20rem, (min-width:640px) 46vw, 92vw"
                  />
                ) : null}
              </div>
              <div className="flex flex-1 flex-col p-5 text-start md:p-6">
                <time
                  dateTime={post.date}
                  className="text-[0.8rem] font-normal text-ink/70"
                >
                  {post.date}
                </time>
                <h3 className="mt-2 line-clamp-2 text-[1.05rem] font-bold leading-7 text-ink">
                  {post.title}
                </h3>
                <p className="mt-2 line-clamp-3 flex-1 text-[0.9rem] leading-6 text-[#666]">
                  {post.excerpt}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[0.85rem] font-medium text-ink transition group-hover:text-accent">
                  {dict.readMore}
                  <svg
                    viewBox="0 0 16 16"
                    className="h-3.5 w-3.5 rtl:rotate-180"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    aria-hidden
                  >
                    <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            </a>
          </article>
        ))}
        </div>
      </div>

      {pageCount > 1 ? (
        <div className="mt-8 flex justify-center">
          <SliderBars
            count={pageCount}
            active={page}
            onSelect={scrollToPage}
            label={dict.heading}
            tone="light"
          />
        </div>
      ) : null}
    </section>
  );
}
