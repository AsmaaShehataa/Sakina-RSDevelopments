// Date-only values are plain 'YYYY-MM-DD' strings and are formatted without any Date/timezone maths.
/** Display-only task number from a key like `EJGZF-001` → `001` (full key still used for routing). */
export function taskNumber(key: string | null | undefined): string {
  if (!key) return "";
  const i = key.lastIndexOf("-");
  if (i >= 0 && i < key.length - 1) return key.slice(i + 1);
  return key;
}

/**
 * Friendly task ref: `Project Name · Task # 001`.
 * Pass localized templates via `withProject` / `numberOnly` (must include `{project}` / `{num}`).
 */
export function taskRefLabel(
  projectName: string | null | undefined,
  key: string | null | undefined,
  labels: { withProject: string; numberOnly: string },
): string {
  const num = taskNumber(key);
  if (!num) return "";
  const project = (projectName ?? "").trim();
  if (project) return labels.withProject.replaceAll("{project}", project).replaceAll("{num}", num);
  return labels.numberOnly.replaceAll("{num}", num);
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}

/** Timestamps are stored in UTC and shown in the workspace zone (Africa/Cairo) with 12-hour AM/PM. */
export function fmtTime(iso: string | null | undefined, lang: "en" | "ar" = "en", tz = "Africa/Cairo", hour12 = true): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return "";
  const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }).format(dt);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12,
  }).format(dt);
  return `${date} ${time.replace(/\u202f/g, " ")}`;
}

export function fmtTimeOnly(iso: string, lang: "en" | "ar" = "en", tz = "Africa/Cairo", hour12 = true) {
  const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
  return new Intl.DateTimeFormat(locale, { timeZone: tz, hour: "numeric", minute: "2-digit", hour12 }).format(new Date(iso));
}

export function todayCairo(tz = "Africa/Cairo"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

export function isOverdueDate(due: string | null | undefined, stage: string, tz = "Africa/Cairo") {
  return !!due && stage !== "successfully_done" && due < todayCairo(tz);
}

/** Friendly month day, year for ranges (e.g. October 1, 2024). */
export function fmtDateLong(d: string | null | undefined, lang: "en" | "ar" = "en"): string {
  if (!d) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

/** Compact due label (e.g. 20 Nov). */
export function fmtDateShort(d: string | null | undefined, lang: "en" | "ar" = "en"): string {
  if (!d) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

export function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
