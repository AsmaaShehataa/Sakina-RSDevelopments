"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en } from "./dict/en";
import { ar } from "./dict/ar";
import { teamSpaceAr, teamSpaceEn } from "./dict/team-space";
import { todayAr, todayEn } from "./dict/today";
import { settingsAr, settingsEn } from "./dict/settings";
import { navAr, navEn } from "./dict/nav";
import { sparksAr, sparksEn } from "./dict/sparks";
import { channelsAr, channelsEn } from "./dict/channels";
import { notificationsAr, notificationsEn } from "./dict/notifications";
import { memberWorkflowAr, memberWorkflowEn } from "./dict/team-space-member";

export type Lang = "en" | "ar";
const dicts: Record<Lang, Record<string, string>> = { en: { ...en, ...teamSpaceEn, ...todayEn, ...settingsEn, ...navEn, ...sparksEn, ...channelsEn, ...notificationsEn, ...memberWorkflowEn }, ar: { ...ar, ...teamSpaceAr, ...todayAr, ...settingsAr, ...navAr, ...sparksAr, ...channelsAr, ...notificationsAr, ...memberWorkflowAr } };

type I18n = { lang: Lang; dir: "ltr" | "rtl"; t: (key: string, vars?: Record<string, string | number>) => string; setLang: (l: Lang) => void };
const Ctx = createContext<I18n>({ lang: "en", dir: "ltr", t: (k) => k, setLang: () => {} });

export function I18nProvider({ preferred, children }: { preferred?: Lang | null; children: ReactNode }) {
  const [local, setLocal] = useState<Lang>("en");
  useEffect(() => {
    const saved = localStorage.getItem("sb_lang");
    if (saved === "ar" || saved === "en") setLocal(saved);
  }, []);
  const lang: Lang = preferred ?? local;
  const dir = lang === "ar" ? "rtl" : "ltr";
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    localStorage.setItem("sb_lang", lang);
  }, [lang, dir]);
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let s = dicts[lang][key] ?? dicts.en[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      return s;
    },
    [lang],
  );
  const value = useMemo(() => ({ lang, dir: dir as "ltr" | "rtl", t, setLang: setLocal }), [lang, dir, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);
