import type { Locale } from "../config";
import { ar, type Dictionary } from "./ar";
import { en } from "./en";

const dictionaries: Record<Locale, Dictionary> = { ar, en };

export type { Dictionary };

export const getDictionary = (lang: Locale): Dictionary => dictionaries[lang];
