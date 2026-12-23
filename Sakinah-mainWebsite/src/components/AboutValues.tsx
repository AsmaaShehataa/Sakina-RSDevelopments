"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "@/components/Reveal";

type ValueItem = {
  title: string;
  body: string;
};

const CYCLE_MS = 2800;
const TAP_PAUSE_MS = 5200;

const icons: Array<(props: { className?: string }) => ReactNode> = [
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M24 6v8M24 34v8M6 24h8M34 24h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="m12.5 12.5 5.6 5.6M29.9 29.9l5.6 5.6M35.5 12.5l-5.6 5.6M18.1 29.9l-5.6 5.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="24" cy="24" r="6.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M24 7 38 13v11c0 9-6.2 15.4-14 17-7.8-1.6-14-8-14-17V13L24 7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m17.5 24 4.4 4.4 8.6-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <circle cx="24" cy="17" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 38c1.6-6.2 6.2-9.5 12-9.5S34.4 31.8 36 38" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M10 34V18l14-8 14 8v16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M18 34v-8h12v8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 34h28" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M24 7 39 18 24 41 9 18 24 7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 18h30M17 18 24 41 31 18" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  (props) => (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path d="M8 34c6-1 10-6 12-12 2 8 8 13 20 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M28 14h10v10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 14 24 28" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
];

export function AboutValues({
  eyebrow,
  heading,
  values,
}: {
  eyebrow: string;
  heading: string;
  values: ValueItem[];
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const pauseUntilRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [motionOn, setMotionOn] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotionOn(!reduce.matches);
    update();
    reduce.addEventListener("change", update);
    return () => reduce.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!motionOn) {
      setInView(false);
      setActiveIndex(null);
      return;
    }

    const node = sectionRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.22 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [motionOn]);

  useEffect(() => {
    if (!motionOn || !inView) {
      if (!inView) setActiveIndex(null);
      return;
    }

    const start = window.setTimeout(() => {
      setActiveIndex((current) => current ?? 0);
    }, 500);

    const id = window.setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      setActiveIndex((current) => ((current ?? -1) + 1) % values.length);
    }, CYCLE_MS);

    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, [motionOn, inView, values.length]);

  return (
    <section
      ref={sectionRef}
      id="ourvalues"
      className="relative px-6 py-20 md:py-28"
    >
      <div className="relative mx-auto max-w-7xl">
        <Reveal className="mx-auto max-w-2xl text-center" stagger staggerMs={90}>
          <p className="type-eyebrow text-accent">{eyebrow}</p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 type-h2 text-white">{heading}</h2>
        </Reveal>

        <Reveal
          className="mt-14 grid auto-rows-fr gap-4 md:mt-16 md:grid-cols-2 md:gap-5 lg:grid-cols-3"
          stagger
          staggerMs={90}
          delay={80}
        >
          {values.map((value, index) => {
            const Icon = icons[index] ?? icons[0];
            const isActive = activeIndex === index;
            return (
              <article key={value.title} className="h-full">
                <button
                  type="button"
                  className={`about-value-card group flex h-full w-full flex-col items-start border-0 bg-transparent p-5 text-start font-[inherit] text-inherit md:p-6${
                    isActive ? " is-active" : ""
                  }`}
                  aria-pressed={isActive}
                  onClick={() => {
                    pauseUntilRef.current = Date.now() + TAP_PAUSE_MS;
                    setActiveIndex(index);
                  }}
                >
                  <span className="flex w-full items-center justify-between gap-4">
                    <span className="about-value-icon flex h-12 w-12 items-center justify-center text-accent">
                      <Icon className="h-8 w-8" />
                    </span>
                    <span className="type-eyebrow text-accent/80">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </span>
                  <span className="about-value-rule mt-5" />
                  <h3 className="mt-5 type-h3 text-white">{value.title}</h3>
                  <p className="mt-3 type-small leading-7 text-stone">{value.body}</p>
                </button>
              </article>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
