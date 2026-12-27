"use client";

import { useEffect, useState } from "react";

/**
 * Keeps a layer mounted through a short exit.
 * `shown` turns on after the closed frame paints, so enter and exit can fade.
 * The layer stays mounted while `open` is true, even if the exit flag drops.
 */
export function usePresence(open: boolean, durationMs = 240) {
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(false);
  const [tracked, setTracked] = useState(open);

  if (open !== tracked) {
    setTracked(open);
    if (open) {
      setPresent(true);
      setShown(false);
    } else {
      setShown(false);
    }
  }

  useEffect(() => {
    if (open) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        const id = window.setTimeout(() => setShown(true), 0);
        return () => window.clearTimeout(id);
      }
      const id = window.setTimeout(() => setShown(true), 20);
      return () => window.clearTimeout(id);
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setPresent(false), reduce ? 0 : durationMs);
    return () => window.clearTimeout(id);
  }, [open, durationMs]);

  return { present: open || present, shown };
}
