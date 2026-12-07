// "How to get there": where, in this browser, notifications for this site are turned back on. It is the middle
// sentence of what the page says when the browser does not allow notifications, and it is said only for a browser
// on a platform whose screens were looked at (a "cell"). Every other browser gets the first and the last sentence
// only: rather not recognised than sent down a menu that is not there.
//
// The sentence follows the page's language. The names of the browser's own menus follow the browser's language
// (a Chinese page in a browser set to English names English menus), so the two are kept apart: a sentence with
// slots (`{name}`) for each cell and page language, and a table of menu names for each cell and browser language.
// A browser whose language is neither Chinese nor English, a cell without its sentence, or a slot without its
// name: no middle sentence.
//
// Neither table has an entry yet: the words come from user experience, after the screens were photographed. Adding
// them is adding entries here and nothing else.
import { platformOf, runsInstalled } from "./install-entry";
import type { Lang } from "./types";

/** A browser on a platform: Chrome on Android (in a tab), or the app opened from the main screen of an iPhone or iPad. */
export type Cell = "android-chrome" | "ios-main-screen";

export interface Surroundings {
  userAgent: string;
  maxTouchPoints: number;
  /** `navigator.userAgentData.brands`, where the browser has it. */
  brands?: readonly { brand: string }[];
  /** The page runs as the installed app (its own window, no browser bar). */
  installed: boolean;
}

/**
 * Which cell this browser is, or null when it is not known for sure.
 * Chrome on Android: the browser itself says "Google Chrome" among its brands (Samsung Internet, Edge, Opera and
 * the others built on the same engine say their own name there; Firefox and older browsers have no brands and are
 * not recognised), its name does not carry another browser's mark, and the page is in a tab: opened as the
 * installed app there is no browser menu to point at.
 */
export function cellOf(s: Surroundings): Cell | null {
  const platform = platformOf(s.userAgent, s.maxTouchPoints);
  if (platform === "iphone") return s.installed ? "ios-main-screen" : null;
  if (platform !== "android" || s.installed) return null;
  if (!/ Chrome\/\d/.test(s.userAgent) || /SamsungBrowser|EdgA?\/|OPR\/|Opera|Firefox|FxiOS|UCBrowser|YaBrowser|Vivaldi|DuckDuckGo|; wv\)/.test(s.userAgent)) return null;
  return s.brands?.some((b) => b.brand === "Google Chrome") ? "android-chrome" : null;
}

export type Sentences = Partial<Record<Cell, Partial<Record<Lang, string>>>>;
export type Menus = Partial<Record<Cell, Partial<Record<"zh" | "en", Record<string, string>>>>>;

/** The sentence for each cell, in each language of the page; `{name}` is a slot for a menu name. None yet. */
export const SENTENCES: Sentences = {};
/** The browser's own menu names for each cell, in each language of the browser. None yet. */
export const MENUS: Menus = {};

/**
 * The middle sentence for this cell, page language and browser language (`navigator.language`), or null when it
 * cannot be said whole.
 */
export function howTo(cell: Cell | null, page: Lang, browser: string, sentences: Sentences = SENTENCES, menus: Menus = MENUS): string | null {
  if (!cell) return null;
  const speaks = /^zh(-|$)/i.test(browser) ? "zh" : /^en(-|$)/i.test(browser) ? "en" : null;
  const sentence = sentences[cell]?.[page];
  if (!speaks || !sentence) return null;
  const names = menus[cell]?.[speaks] ?? {};
  let whole = true;
  const text = sentence.replace(/\{(\w+)\}/g, (_, slot: string) => {
    const name = names[slot];
    if (!name) whole = false;
    return name ?? "";
  });
  return whole ? text : null;
}

/** The middle sentence for the browser the page is in, or null. */
export function howToHere(page: Lang): string | null {
  const nav = navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } };
  return howTo(cellOf({ userAgent: nav.userAgent, maxTouchPoints: nav.maxTouchPoints, brands: nav.userAgentData?.brands, installed: runsInstalled() }), page, nav.language);
}
