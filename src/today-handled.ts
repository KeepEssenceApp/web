// Today's list in its two parts (web#368): what was not dealt with yet, as cards, and under them one line that holds
// what was ("Handled · 3"), shut until it is pressed. With nothing left above the line, the place of the cards says
// that the day is done. Which item is in which part, and what that sentence counts, is decided here, apart from the
// page, so that the checks can go through every case without a browser.
import { isHandledMark, markOf } from "./today-list";
import type { Item } from "./types";

type Row = Pick<Item, "id" | "analysis" | "signal" | "in_queue" | "content_unavailable" | "working">;

/** Dealt with by the user: marked seen or not interested, or in the deep-dive queue (the card's own rule). */
export const isHandled = (i: Row) => isHandledMark(markOf(i));

/**
 * The list, which is in the page's order, as its two parts, each in that same order. `staying` is the item that was
 * marked a moment ago and whose sentence ("Marked seen." with its way back) still stands at the top: its card stays
 * where it was pressed until the sentence has gone, and only then goes under the line. Taken back meanwhile, it never
 * left its place.
 */
export function todayParts<T extends Row>(list: readonly T[], staying: string | null = null): { open: T[]; done: T[] } {
  const open: T[] = [];
  const done: T[] = [];
  for (const i of list) (isHandled(i) && i.id !== staying ? done : open).push(i);
  return { open, done };
}

/** What the sentence of a day that is done counts: how many are on today's list, and how many of them the deep-dive queue holds. */
export function caughtUpOf(list: readonly Pick<Item, "in_queue">[]): { n: number; d: number } {
  return { n: list.length, d: list.filter((i) => i.in_queue).length };
}

/** The sentence's key: without the deep-dive half when nothing went there. */
export const caughtUpKey = (d: number): "today.caught_up.sum" | "today.caught_up.sum_none" => (d > 0 ? "today.caught_up.sum" : "today.caught_up.sum_none");

// ---------------------------------------------------------------- the line, open or shut

const KEY = "ke.today.handled.open";

/** Whether the line was opened in this session (this tab, until it is closed). Shut when nothing says so. */
export function handledOpen(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function keepHandledOpen(open: boolean) {
  try {
    if (open) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {
    // A browser that keeps nothing: the line is as it was pressed until the page is left.
  }
}
