import { createStore } from "../store";
import type { Lang, LangText } from "../types";
import { zh } from "./zh";
import { en } from "./en";
import { fill } from "./fill";
import { monthPieces as piecesOf } from "./month";
import { startLang } from "./start";

export type Key = keyof typeof zh;
const dict: Record<Lang, Record<Key, string>> = { zh, en };
const KEY = "ke.lang";

function initial(): Lang {
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(KEY);
  } catch {
    /* storage unavailable */
  }
  // The unit tests load this module with no page around it (no `location`): no address is as good as no parameter.
  const search = typeof location === "undefined" ? "" : location.search;
  const start = startLang(kept, search, navigator.language);
  // A language that came in with the address is kept the way `setLang` keeps one.
  if (start.keep) {
    try {
      localStorage.setItem(KEY, start.lang);
    } catch {
      /* storage unavailable */
    }
  }
  return start.lang;
}

export const langStore = createStore<Lang>(initial());
export const lang = () => langStore.get();

export function setLang(next: Lang) {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable */
  }
  document.documentElement.lang = next === "zh" ? "zh-Hans" : "en";
  langStore.set(next);
}
document.documentElement.lang = lang() === "zh" ? "zh-Hans" : "en";


export const t = (key: Key, vars?: Record<string, string | number>) => fill(dict[lang()][key], vars);
/** A sentence the core defines in both languages (shared rules). */
export const shared = (text: LangText | undefined, vars?: Record<string, string | number>) =>
  text ? fill(text[lang()] ?? text.en, vars) : "";

const locale = () => (lang() === "zh" ? "zh-CN" : "en-GB");

/** "2 hours ago" / "2小时前". */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("common.just_now");
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "always" });
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  return rtf.format(-Math.floor(s / 86400), "day");
}

const utc = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
/** A `YYYY-MM-DD` day as "24 November, Tue" / "11月24日周二". */
export const dayName = (day: string) =>
  new Intl.DateTimeFormat(locale(), { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" }).format(utc(day));
// One formatter for each language, kept: the month in Today's head asks for every day of it at every drawing of the
// page, and making a formatter each time was most of what a key pressed in Today's search cost (web#247, gate 5).
const shortDays = new Map<string, Intl.DateTimeFormat>();
export const shortDay = (day: string) => {
  const at = locale();
  let format = shortDays.get(at);
  if (!format) shortDays.set(at, (format = new Intl.DateTimeFormat(at, { month: "long", day: "numeric", timeZone: "UTC" })));
  return format.format(utc(day));
};
/** The weekday of a `YYYY-MM-DD` day, short: "Mon" / "周一". */
export const weekdayShort = (day: string) => new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(utc(day));
/** The same, as the head of a column of a month: "M" / "一". */
export const weekdayNarrow = (day: string) => new Intl.DateTimeFormat(locale(), { weekday: "narrow", timeZone: "UTC" }).format(utc(day));
/** A day between the two ways to the days beside it: "12月14日 周一"; in English as `dayName` writes it. */
export const dayAndWeekday = (day: string) => (lang() === "zh" ? `${shortDay(day)} ${weekdayShort(day)}` : dayName(day));
/**
 * The same for a phone's width, where the day stands between two things to press: in English the month is short,
 * "Tue 15 Dec" (web#913); in Chinese it is the same words, "12月15日 周二".
 */
export const dayAndWeekdayShort = (day: string) =>
  lang() === "zh" ? dayAndWeekday(day) : new Intl.DateTimeFormat(locale(), { month: "short", day: "numeric", weekday: "short", timeZone: "UTC" }).format(utc(day));
/** A `YYYY-MM` month as "November 2026" / "2026年11月". */
export const monthName = (month: string) =>
  new Intl.DateTimeFormat(locale(), { year: "numeric", month: "long", timeZone: "UTC" }).format(utc(`${month}-01`));
/** The month alone, short, for a button: "12月" / "Dec". */
export const monthShort = (month: string) => new Intl.DateTimeFormat(locale(), { month: "short", timeZone: "UTC" }).format(utc(`${month}-01`));
/** The same name in the pieces a heading keeps on one line each: "2026年" and "11月"; in English the one piece "November 2026". */
export const monthPieces = (month: string) => piecesOf(month, locale());
export const dateTime = (iso: string, timeZone?: string) => {
  try {
    return new Intl.DateTimeFormat(locale(), { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat(locale(), { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  }
};
/** The day of a moment, in the user's time zone: "24 November". */
export const shortDate = (iso: string, timeZone?: string) => {
  try {
    return new Intl.DateTimeFormat(locale(), { year: "numeric", month: "long", day: "numeric", timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat(locale(), { year: "numeric", month: "long", day: "numeric" }).format(new Date(iso));
  }
};
/** The day something ends, short: "23 Feb" / "2月23日"; with the year when it is not this year. */
export const endDay = (iso: string, timeZone?: string) => {
  const d = new Date(iso);
  const year = d.getFullYear() !== new Date().getFullYear() ? ({ year: "numeric" } as const) : {};
  try {
    return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", ...year, timeZone }).format(d);
  } catch {
    return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", ...year }).format(d);
  }
};
