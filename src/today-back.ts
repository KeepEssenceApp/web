// Today on a phone, left for an item and come back to (web#230). A phone shows one thing at a time: opening an item
// takes Today off the page, and the way back draws it again from nothing. What the reader had made of it goes with the
// entry of the browser's history Today was at: which of the parts that open and shut were open (the line that holds
// the older just-saved items, the group of what was handled today), and where the page stood. Coming back to that entry
// puts both back, whatever page the reader had gone to; Today entered anew (the bar at the foot, a link) is another
// entry and starts shut, from the top.
//
// The entry carries only a name (`history.state.today`); what is kept under the name is in this page's memory. A reload
// of the page keeps the name and loses the memory, so a reloaded Today is shut and at its top with nothing to clear.
//
// The item's own way back ("‹ Today", `backToToday`) is the same way back: an item entered by pressing a row of this
// Today has that written on its own entry (`history.state.fromToday`), and from such an entry the link goes one entry
// back instead of making a new Today. An item entered any other way (a notification, a link, the address) has no such
// mark, and its link enters Today anew.
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { go, useRoute } from "./router";

interface Left {
  /** The parts that were open, by the names the page gives them. */
  open: string[];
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

/** The item at this entry was entered by pressing a row of Today, which is the entry before it. */
const fromToday = (): boolean => {
  const state: unknown = history.state;
  return !!state && typeof state === "object" && (state as { fromToday?: unknown }).fromToday === true;
};

// One press goes one entry back: until the browser has got there, another press does nothing.
let leaving = false;
window.addEventListener("popstate", () => (leaving = false));

/**
 * The item page's own way back to Today is pressed. An item entered from a row of Today goes back to that Today, as the
 * browser's back does: nothing else is done here, the page is put back by what puts it back for the browser's back.
 * Otherwise the link is left to do what it did: enter Today anew. A press with a key held is the browser's.
 */
export function backToToday(ev: MouseEvent) {
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  if (!fromToday()) return;
  ev.preventDefault();
  if (leaving) return;
  leaving = true;
  history.back();
}

/** How long after the list is drawn the place is still held against parts of the page that arrive late. */
const SETTLE_MS = 1500;

/**
 * `on`: this is the layout that takes Today off the page for an item (not the wide one, where the list stays).
 * `drawn`: the list is on the page. `page` is Today, `boxes` its parts that open and shut, each under a name.
 */
export function useLeftAsItWas(on: boolean, drawn: boolean, page: RefObject<HTMLElement>, boxes: Record<string, RefObject<HTMLDetailsElement>>) {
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

  // What the reader makes of the page is kept as it happens, under the entry's name, and only while the browser is at
  // that entry: the scroll to the top that follows opening an item is the item's, not Today's.
  useEffect(() => {
    if (!on) return;
    const keep = (change: Partial<Left>) => {
      const at = name.current;
      if (at === null || nameOf() !== at || back.current) return;
      left.set(at, { open: [], y: 0, row: null, ...left.get(at), ...change });
    };
    const open = () => Object.keys(boxes).filter((part) => boxes[part].current?.open);
    const scrolled = () => keep({ y: window.scrollY });
    const toggled = (ev: Event) => {
      if (Object.values(boxes).some((box) => box.current === ev.target)) keep({ open: open() });
    };
    const pressed = (ev: MouseEvent) => {
      const row = ev.target instanceof Element ? ev.target.closest<HTMLElement>("[data-open]") : null;
      const href = row && page.current?.contains(row) ? row.dataset.open : undefined;
      keep({ open: open(), y: window.scrollY, row: row && href ? { href, top: row.getBoundingClientRect().top } : null });
    };
    // A row's own link to its item is pressed, plainly: the item's entry is made here, with the mark that it was
    // entered from this Today (`backToToday` goes one entry back on the strength of it). Any other press is left alone.
    // The entry before a marked one is this Today: nothing replaces an entry at `/` with another address. Whoever adds
    // such a replacement on Today has to look at this again (web#233, cto).
    const entered = (ev: MouseEvent) => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const a = ev.target instanceof Element ? ev.target.closest("a") : null;
      const href = a && !a.target && !a.hasAttribute("download") ? a.getAttribute("href") : null;
      if (!href || !href.startsWith("/item/") || a!.closest<HTMLElement>("[data-open]")?.dataset.open !== href) return;
      ev.preventDefault();
      go(href, false, { fromToday: true });
    };
    const el = page.current;
    window.addEventListener("scroll", scrolled, { passive: true });
    // `toggle` does not bubble: it is heard on its way down.
    el?.addEventListener("toggle", toggled, true);
    document.addEventListener("click", pressed, true);
    el?.addEventListener("click", entered);
    return () => {
      window.removeEventListener("scroll", scrolled);
      el?.removeEventListener("toggle", toggled, true);
      document.removeEventListener("click", pressed, true);
      el?.removeEventListener("click", entered);
    };
  }, [on]);

  // Come back to: once the list is drawn each part is opened if it was open, and the page is put where it stood, by the
  // row that was pressed when that row is still listed (it is then where the finger left it), else by how far down.
  useLayoutEffect(() => {
    const was = back.current;
    if (!on || !drawn || !was) return;
    back.current = null;
    for (const part of was.open) {
      const box = boxes[part]?.current;
      if (box) box.open = true;
    }
    const put = () => {
      const row = was.row ? page.current?.querySelector<HTMLElement>(`[data-open="${CSS.escape(was.row.href)}"]`) : null;
      if (was.row && row && row.getClientRects().length > 0) window.scrollBy(0, row.getBoundingClientRect().top - was.row.top);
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
