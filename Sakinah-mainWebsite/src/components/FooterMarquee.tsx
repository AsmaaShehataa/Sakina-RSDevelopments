"use client";

import { useEffect, useRef, useState } from "react";

/** Calm reading pace. The old strip ran about 115–180px per second. */
const SPEED_PX_PER_SEC = 70;

export function FooterMarquee({ text }: { text: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(4);
  const [duration, setDuration] = useState(36);

  useEffect(() => {
    const wrap = wrapRef.current;
    const group = groupRef.current;
    if (!wrap || !group) return;

    const update = () => {
      const item = group.firstElementChild as HTMLElement | null;
      if (!item) return;
      const itemWidth = item.getBoundingClientRect().width || 1;
      const nextCopies = Math.max(
        2,
        Math.ceil((wrap.clientWidth + itemWidth) / itemWidth),
      );
      setCopies(nextCopies);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [text]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const width = group.getBoundingClientRect().width;
    if (width > 0) {
      setDuration(Math.max(16, width / SPEED_PX_PER_SEC));
    }
  }, [copies, text]);

  const items = Array.from({ length: copies }, (_, i) => (
    <span
      key={i}
      className="inline-flex items-center gap-[1.4em] text-white"
    >
      {text}
      <span aria-hidden="true" className="text-white">
        …
      </span>
    </span>
  ));

  return (
    <div
      ref={wrapRef}
      className="overflow-hidden border-b border-white/10 py-4 md:py-5"
    >
      <div
        className="footer-marquee flex w-max items-center whitespace-nowrap text-[clamp(1rem,2vw,1.75rem)] font-medium leading-none tracking-wide text-white"
        style={{ animationDuration: `${duration}s` }}
      >
        <div
          ref={groupRef}
          className="flex items-center gap-[1.4em] pe-[1.4em]"
        >
          {items}
        </div>
        <div
          aria-hidden="true"
          className="flex items-center gap-[1.4em] pe-[1.4em]"
        >
          {items}
        </div>
      </div>
    </div>
  );
}
