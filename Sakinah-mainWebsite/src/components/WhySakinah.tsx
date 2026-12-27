"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";
import { MagicCard } from "@/components/ui/magic-card";
import { useTouchUi } from "@/hooks/useTouchUi";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const icons = [
  // جودة عالية — diamond
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path
        d="M24 6 40 18 24 42 8 18 24 6Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M8 18h32M16.5 18 24 42 31.5 18" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  // استثمار آمن — circle check
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <circle cx="24" cy="24" r="16" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="m16.5 24.5 5 5 10-11"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  // مواقع استراتيجية — pin
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path
        d="M24 42s-12-11.5-12-20a12 12 0 1 1 24 0c0 8.5-12 20-12 20Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="22" r="4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  // أسعار مدروسة — dollar circle
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <circle cx="24" cy="24" r="16" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M24 14v20M28.5 18.5c0-1.5-1.5-3-4.5-3s-4.5 1.2-4.5 3.2c0 4 9 2.5 9 6.8 0 2.1-1.8 3.5-4.5 3.5s-4.5-1.4-4.5-3.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
  // تصميمات عصرية — paint roller
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <rect x="10" y="10" width="26" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M36 15h4a2 2 0 0 1 2 2v4a4 4 0 0 1-4 4H26a2 2 0 0 0-2 2v3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect x="21" y="30" width="6" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  // حلول متكاملة — pie / graph
  (props: { className?: string }) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <circle cx="24" cy="24" r="16" stroke="currentColor" strokeWidth="1.5" />
      <path d="M24 8v16l12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
];

const CYCLE_MS = 2600;
const TAP_PAUSE_MS = 5200;

export function WhySakinah({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const { why } = dict;
  const touchUi = useTouchUi();
  const sectionRef = useRef<HTMLElement | null>(null);
  const pauseUntilRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const isMobileViewport = useMediaQuery("(max-width: 1023px)", false);
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const mobileMotion = isMobileViewport && !prefersReducedMotion;
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (!entry.isIntersecting) setActiveIndex(null);
      },
      { threshold: 0.28 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mobileMotion || !inView) return;

    const start = window.setTimeout(() => {
      setActiveIndex((current) => current ?? 0);
    }, 700);

    const id = window.setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      setActiveIndex((current) => ((current ?? -1) + 1) % why.points.length);
    }, CYCLE_MS);

    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, [mobileMotion, inView, why.points.length]);

  const spotlight = mobileMotion && activeIndex !== null;

  return (
    <section ref={sectionRef} className="bg-ink px-6 py-24 md:py-32">
      <div className="mx-auto max-w-7xl">
        {/* Live-style start-aligned intro; keep our dark ink background */}
        <div className="max-w-3xl text-start">
          <Reveal stagger staggerMs={90}>
            <p className="type-eyebrow text-accent">{why.eyebrow}</p>
            <div className="mt-5 h-0.5 w-10 bg-accent" />
          </Reveal>
          <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8} delay={0.08}>
            <h2 className="mt-8 type-statement text-white">{why.heading}</h2>
          </BlurFade>
        </div>

        {/* Icon row — live layout + hover / stagger motion */}
        <Reveal
          as="ul"
          className={`why-points mt-16 grid grid-cols-2 gap-x-6 gap-y-14 sm:grid-cols-3 lg:mt-20 lg:grid-cols-6 lg:gap-x-4${
            spotlight ? " is-spotlight" : ""
          }`}
          stagger
          staggerMs={100}
          delay={120}
        >
          {why.points.map((point, index) => {
            const Icon = icons[index] ?? icons[0];
            const isActive =
              (mobileMotion && activeIndex === index) ||
              (!mobileMotion && touchUi && activeIndex === index);
            const isIdle = spotlight && activeIndex !== index;
            return (
              <li
                key={point.title}
                className="group relative"
              >
                <MagicCard
                  clip={false}
                  fill="var(--ink)"
                  restBorder="transparent"
                  gradientFrom="#c4a574"
                  gradientTo="#f0e2c8"
                  gradientColor="rgba(196, 165, 116, 0.28)"
                  gradientOpacity={0.7}
                  gradientSize={170}
                  className="h-full rounded-2xl px-2 py-3"
                >
                  <button
                    type="button"
                    className={`why-point flex w-full cursor-pointer flex-col items-center border-0 bg-transparent p-0 pb-2 text-center font-[inherit] text-inherit${
                      isActive ? " is-active" : ""
                    }${isIdle ? " is-idle" : ""}`}
                    aria-pressed={isActive}
                    onClick={() => {
                      if (!mobileMotion && !touchUi) return;
                      pauseUntilRef.current = Date.now() + TAP_PAUSE_MS;
                      setActiveIndex(index);
                    }}
                  >
                    <span
                      className={`why-point-icon flex h-14 w-14 items-center justify-center text-white transition duration-500 ease-out ${
                        isActive
                          ? "-translate-y-2 scale-110 text-accent"
                          : "lg:group-hover:-translate-y-2 lg:group-hover:scale-110 lg:group-hover:text-accent lg:group-focus-within:-translate-y-2 lg:group-focus-within:scale-110 lg:group-focus-within:text-accent"
                      }`}
                    >
                      <Icon className="h-10 w-10" />
                    </span>
                    <h3
                      className={`mt-5 type-h4 font-normal transition duration-500 ${
                        isActive
                          ? "text-accent"
                          : "text-white lg:group-hover:text-accent lg:group-focus-within:text-accent"
                      }`}
                    >
                      {point.title}
                    </h3>
                    <p
                      className={`why-point-body mt-2 type-small leading-6 text-stone transition duration-500 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-[calc(100%+2.75rem)] lg:mt-0 ${
                        isActive
                          ? "opacity-100"
                          : "opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
                      }`}
                    >
                      {point.body}
                    </p>
                  </button>
                </MagicCard>
              </li>
            );
          })}
        </Reveal>

        {mobileMotion ? (
          <div className="mt-8 flex flex-col items-center gap-4 lg:hidden">
            <div className="flex items-center justify-center gap-2" aria-hidden>
              {why.points.map((point, index) => (
                <span
                  key={point.title}
                  className={`h-1.5 rounded-full transition-all duration-500 ${
                    activeIndex === index ? "w-6 bg-accent" : "w-1.5 bg-white/25"
                  }`}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
