"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * On touch screens, treat the most visible project card as hovered
 * so the same zoom and overlay animation can play while scrolling.
 */
export function useMostVisibleId(
  enabled: boolean,
  rootRef: RefObject<HTMLElement | null>,
  selector: string,
  watchKey = "",
  useRoot = false,
) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setActiveId(null);
      return;
    }

    const root = rootRef.current;
    if (!root) return;

    const ratios = new Map<string, number>();
    const cards = [...root.querySelectorAll<HTMLElement>(selector)];

    const pick = () => {
      let bestId: string | null = null;
      let bestRatio = 0.4;
      for (const [id, ratio] of ratios) {
        if (ratio > bestRatio) {
          bestRatio = ratio;
          bestId = id;
        }
      }
      setActiveId(bestId);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.projectId;
          if (!id) continue;
          ratios.set(id, entry.intersectionRatio);
        }
        pick();
      },
      {
        root: useRoot ? root : null,
        threshold: [0, 0.25, 0.4, 0.55, 0.7, 0.85, 1],
      },
    );

    for (const card of cards) observer.observe(card);
    return () => observer.disconnect();
  }, [enabled, rootRef, selector, watchKey, useRoot]);

  return activeId;
}
