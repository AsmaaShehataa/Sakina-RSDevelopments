"use client";
import { useCallback, useEffect, useState } from "react";
import { THEME_PREFS, THEME_STORAGE_KEY, type ThemePref } from "@/lib/shared/theme";

export type { ThemePref };

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY) as ThemePref | null;
    return v && THEME_PREFS.includes(v) ? v : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

/** Client-side theme preference (light / dark / system), stored in localStorage on this device. */
export function useThemePref(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>("light");
  useEffect(() => setPref(readThemePref()), []);
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);
  const update = useCallback((p: ThemePref) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, p);
    } catch {}
    applyTheme(p);
    setPref(p);
  }, []);
  return [pref, update];
}
