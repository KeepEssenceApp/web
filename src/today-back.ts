// Today on a phone, left for an item and come back to (web#230). A phone shows one thing at a time: opening an item
// takes Today off the page, and the way back draws it again from nothing. Where the page stood goes with the entry of
// the browser's history Today was at. Coming back to that entry puts the page back there, whatever page the reader had
// gone to; Today entered anew (the bar at the foot, a link) is another entry and starts from the top. Today is one
// list now (web#245): nothing on it opens and shuts, so the place is all there is to keep.
//
// The entry carries only a name (`history.state.today`); what is kept under the name is in this page's memory. A reload
// of the page keeps the name and loses the memory, so a reloaded Today is at its top with nothing to clear.
//
// What is typed into Today's search goes with the entry in the same way (web#247): coming back from an item, the box
// is open with the same words in it, and the page stands where it stood in the list those words leave. Today entered
// anew has no search open. On a wide screen the list stays on the page beside the item, and keeps it itself.
//
// The item's own way back ("‹ Today", `backToToday`) is the same way back: an item entered by pressing a row of this
// Today has that written on its own entry (`history.state.fromToday`), and from such an entry the link goes one entry
// back instead of making a new Today. An item entered any other way (a notification, a link, the address) has no such
// mark, and its link enters Today anew.
//
// The calendar's way back ("‹ Today", `backFromCalendar`) is that way back too (web#237). The calendar makes an entry
// for every month turned to and every day chosen, so its entry says how many entries back Today is
// (`history.state.todayBack`): 1 on the entry made by leaving Today for the calendar, one more on each entry the
// calendar makes from a marked one. `toCalendar` writes both, and is the one way an entry of the calendar is made
// where the mark matters. A calendar entered any other way has no mark, and its link enters Today anew.
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { go, useRoute } from "./router";

interface Left {
  /** How far down the page stood. */
  y: number;
  /** The row that was pressed last (`data-open`), and how far from the top of the screen it was then. */
  row: { href: string; top: number } | null;
}

const left = new Map<string, Left>();
// Names are not reused after a reload: an entry named before it must not meet what a later one keeps.
const load = Math.random().toString(36).slice(2);
let named = 0;

const nameOf = (): string | null => {
  const state: unknown = history.state;
  const name = state && typeof state === "object" ? (state as { today?: unknown }).today : null;
  return typeof name === "string" ? name : null;
};

const typed = new Map<string, string>();

/** What Today's search held at this entry: the words (none typed yet is ""), or `null` when it was not open. */
export const searchKept = (): string | null => {
  const at = nameOf();
  return at === null ? null : (typed.get(at) ?? null);
};

/** Today's search changed: `null` is the box shut. Kept under the entry the browser is at, when it has a name. */
export function keepSearch(words: string | null) {
  const at = nameOf();
  if (at === null) return;
  if (words === null) typed.delete(at);
  else typed.set(at, words);
}

/**
 * The entry the browser is at is a Today that will be put back by the row that was pressed on it (`useLeftAsItWas`).
 * Its rows do not come in then (`enter.ts`): a row on its way in is not yet where it will stand, and the page would
 * be put back by that much off (web#386).
 */
export const backToRow = (): boolean => {
  const at = nameOf();
  return at !== null && !!left.get(at)?.row;
};

/** The item at this entry was entered by pressing a row of Today, which is the entry before it. */
const fromToday = (): boolean => {
  const state: unknown = history.state;
  return !!state && typeof state === "object" && (state as { fromToday?: unknown }).fromToday === true;
};

/** A press that is the page's to answer: the main button, no key held, nobody has answered it yet. */
const plain = (ev: MouseEvent) => !ev.defaultPrevented && ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;

// One press goes back once: until the browser has got there, another press does nothing.
let leaving = false;
window.addEventListener("popstate", () => (leaving = false));
// A page the browser kept whole and shows again was left in the middle of such a step: it is over.
window.addEventListener("pageshow", () => (leaving = false));

/**
 * The item page's own way back to Today is pressed. An item entered from a row of Today goes back to that Today, as the
 * browser's back does: nothing else is done here, the page is put back by what puts it back for the browser's back.
 * Otherwise the link is left to do what it did: enter Today anew. A press with a key held is the browser's.
 */
export function backToToday(ev: MouseEvent) {
  if (!plain(ev) || !fromToday()) return;
  ev.preventDefault();
  if (leaving) return;
  leaving = true;
  history.back();
}

/**
 * The card that comes up for an item on a phone (web#284) has an entry of its own, at `/?item=…`, so that the phone's
 * back closes it. Made by pressing a card of Today it says so (`history.state.sheet`), and the entry before it is that
 * Today, which stays on the page under the card.
 */
export const sheetFromToday = (): boolean => {
  const state: unknown = history.state;
  return !!state && typeof state === "object" && (state as { sheet?: unknown }).sheet === true;
};

/** A card of Today is pressed on a phone: the item's card comes up over Today, which stays where it stands. */
export const openSheet = (id: string) => go(`/?item=${encodeURIComponent(id)}`, false, { sheet: true }, true);

/**
 * The item's card is closed (pressed outside, pulled down, its handle, a mark made in it). Entered from Today, that is
 * one entry back, as the phone's back is; however many things close it at once, it goes back once. Entered by its
 * address, there is no Today before it: the address becomes Today's.
 */
export function closeSheet() {
  if (location.pathname !== "/" || !new URLSearchParams(location.search).has("item")) return;
  if (!sheetFromToday()) return go("/", true, null, true);
  if (leaving) return;
  leaving = true;
  history.back();
}

/** What slid in at this entry was entered by pressing a row of the daily digest's list, which is the entry before it. */
const fromDigest = (): boolean => {
  const state: unknown = history.state;
  return !!state && typeof state === "object" && (state as { fromDigest?: unknown }).fromDigest === true;
};

/** A row of the daily digest's list is pressed (761 to 1023 px wide, web#350): what it holds slides in, and the list stays where it stands. */
export const openSlide = (href: string) => go(href, false, { fromDigest: true }, true);

/**
 * What slid in from the right (761 to 1023 px wide) is closed: Escape, a press outside it, its "Close", a mark made
 * in it. That is an item over Today (web#285) or a row of a daily digest over the digest's list (web#350). Entered
 * from a row of the list under it, that is one entry back, as the browser's back is, and however many things close
 * it at once it goes back once. Entered by its address there is no list before it: the address becomes the list's.
 * Either way the list, which stayed on the page under it, is left where it stands.
 */
export function closeSlide() {
  const page = location.pathname.split("/")[1];
  const digest = page === "digest" && location.search !== "";
  if (page !== "item" && !digest) return;
  if (!(digest ? fromDigest() : fromToday())) return go(digest ? location.pathname : "/", true, null, true);
  if (leaving) return;
  leaving = true;
  history.back();
}

/** How many entries back Today is from this entry of the calendar, when the entry says so. */
const todayBack = (): number | null => {
  const state: unknown = history.state;
  const n = state && typeof state === "object" ? (state as { todayBack?: unknown }).todayBack : null;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n < history.length ? n : null;
};

/**
 * An entry of the calendar is made. Made from Today (the address is `/`, whichever way in was pressed) it is one entry
 * after Today; made from an entry of the calendar that says how far back Today is, it is one farther. Made from
 * anywhere else it says nothing, and neither does anything made from it.
 */
export function toCalendar(href: string) {
  const n = location.pathname === "/" ? 0 : location.pathname.split("/")[1] === "calendar" ? todayBack() : null;
  go(href, false, n === null ? null : { todayBack: n + 1 });
}

/** A link to the calendar is pressed, plainly: its entry is made by `toCalendar`. Any other press is left alone. */
export function enterCalendar(ev: MouseEvent) {
  if (!plain(ev)) return;
  const a = ev.target instanceof Element ? ev.target.closest("a") : null;
  const href = a && !a.target && !a.hasAttribute("download") ? a.getAttribute("href") : null;
  if (!href || href.split(/[/?]/)[1] !== "calendar") return;
  ev.preventDefault();
  toCalendar(href);
}

/**
 * The calendar's own way back to Today is pressed. From an entry that says how far back Today is, the browser goes
 * back that far, in one step, and nothing else is done here: Today is put back by what puts it back for the browser's
 * back. Otherwise the link is left to do what it did: enter Today anew. A press with a key held is the browser's.
 */
export function backFromCalendar(ev: MouseEvent) {
  if (!plain(ev)) return;
  const n = todayBack();
  if (n === null) return;
  ev.preventDefault();
  if (leaving) return;
  leaving = true;
  history.go(-n);
}

/** The second of two lengths a style gives ("0px 8px"); 0 when it gives one, or none. */
const second = (value: string) => {
  const n = parseFloat(value.split(" ")[1] ?? "");
  return Number.isFinite(n) ? n : 0;
};

/**
 * How far from the top of the screen `el` is laid out, whatever is drawn of it at this moment. A card gives under a
 * press, a row comes in from 8 px lower, what is under a card that leaves moves up (docs/motion.md): all of that is
 * drawn (`scale`, `translate`), and the place a page is put back by is where things come to rest (web#386).
 */
export function restTop(el: HTMLElement): number {
  let top = el.getBoundingClientRect().top;
  const scale = parseFloat(getComputedStyle(el).scale);
  // Drawn smaller about its middle, its top is drawn lower by half of what it lost.
  if (Number.isFinite(scale)) top -= ((1 - scale) * el.offsetHeight) / 2;
  for (let a: HTMLElement | null = el; a; a = a.parentElement) {
    const moved = getComputedStyle(a).translate;
    if (moved && moved !== "none") top -= second(moved);
  }
  return top;
}

/** How long after the list is drawn the place is still held against parts of the page that arrive late. */
const SETTLE_MS = 1500;

/**
 * `on`: this is the layout that takes Today off the page for an item (not the wide one, where the list stays).
 * `stays`: the item slides in over Today from the right (761 to 1023 px, web#285): Today stays on the page under it,
 * and is left where it stands when the item's entry is made.
 * `drawn`: the list is on the page. `page` is Today.
 */
export function useLeftAsItWas(on: boolean, drawn: boolean, page: RefObject<HTMLElement>, stays = false) {
  const route = useRoute();
  const name = useRef<string | null>(null);
  // What this entry kept, until it is put back; while it waits, nothing of the page as it is being drawn is kept over it.
  const back = useRef<Left | null>(null);

  // The entry Today is at has a name. An entry that has one already is one Today was at before.
  useLayoutEffect(() => {
    if (!on) return;
    const had = nameOf();
    if (had === null) {
      // A new entry, or this one's state was replaced with the address (`go(to, true)`): the name goes back on it.
      name.current ??= `${load}-${named++}`;
      history.replaceState({ ...(history.state as object | null), today: name.current }, "");
    } else if (had !== name.current) {
      back.current = name.current === null ? (left.get(had) ?? null) : null;
      name.current = had;
    }
  }, [on, route]);

  // Where the reader puts the page is kept as it happens, under the entry's name, and only while the browser is at
  // that entry: the scroll to the top that follows opening an item is the item's, not Today's.
  useEffect(() => {
    if (!on) return;
    const keep = (change: Partial<Left>) => {
      const at = name.current;
      if (at === null || nameOf() !== at || back.current) return;
      left.set(at, { y: 0, row: null, ...left.get(at), ...change });
    };
    const scrolled = () => keep({ y: window.scrollY });
    const pressed = (ev: MouseEvent) => {
      // A press while the item's card is up (web#284) is on the card, not on the list under it: the row that brought
      // the card up stays the one the page is put back by.
      if (sheetFromToday()) return;
      const row = ev.target instanceof Element ? ev.target.closest<HTMLElement>("[data-open]") : null;
      const href = row && page.current?.contains(row) ? row.dataset.open : undefined;
      keep({ y: window.scrollY, row: row && href ? { href, top: restTop(row) } : null });
    };
    // A row's own link to its item is pressed, plainly: the item's entry is made here, with the mark that it was
    // entered from this Today (`backToToday` goes one entry back on the strength of it). Any other press is left alone.
    // The entry before a marked one is this Today: nothing replaces an entry at `/` with another address. Whoever adds
    // such a replacement on Today has to look at this again (web#233, cto).
    const entered = (ev: MouseEvent) => {
      if (!plain(ev)) return;
      const a = ev.target instanceof Element ? ev.target.closest("a") : null;
      const href = a && !a.target && !a.hasAttribute("download") ? a.getAttribute("href") : null;
      if (!href || !href.startsWith("/item/") || a!.closest<HTMLElement>("[data-open]")?.dataset.open !== href) return;
      ev.preventDefault();
      go(href, false, { fromToday: true }, stays);
    };
    const el = page.current;
    window.addEventListener("scroll", scrolled, { passive: true });
    document.addEventListener("click", pressed, true);
    el?.addEventListener("click", entered);
    return () => {
      window.removeEventListener("scroll", scrolled);
      document.removeEventListener("click", pressed, true);
      el?.removeEventListener("click", entered);
    };
  }, [on, stays]);

  // Come back to: once the list is drawn the page is put where it stood, by the row that was pressed when that row is
  // still listed (it is then where the finger left it), else by how far down.
  useLayoutEffect(() => {
    const was = back.current;
    if (!on || !drawn || !was) return;
    back.current = null;
    const put = () => {
      const row = was.row ? page.current?.querySelector<HTMLElement>(`[data-open="${CSS.escape(was.row.href)}"]`) : null;
      if (was.row && row && row.getClientRects().length > 0) window.scrollBy(0, restTop(row) - was.row.top);
      else window.scrollTo(0, was.y);
    };
    put();
    // Parts of the page above the list answer on their own (the line about the last save, the install card): the place
    // is held while they arrive, and no longer once the reader touches the page.
    const el = page.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(put);
    watch.observe(el);
    const stop = () => {
      watch.disconnect();
      clearTimeout(timer);
      for (const kind of TOUCHES) window.removeEventListener(kind, stop, true);
    };
    const timer = setTimeout(stop, SETTLE_MS);
    for (const kind of TOUCHES) window.addEventListener(kind, stop, true);
    return stop;
  }, [on, drawn]);
}

const TOUCHES = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
