// Today's list in its two parts (web#368): what was not dealt with yet, as cards, and under them one line that holds
// what was ("Handled · 3"), shut until it is pressed. With nothing left above the line, the place of the cards says
// that the day is done. Which item is in which part, and what that sentence counts, is decided here, apart from the
// page, so that the checks can go through every case without a browser.
import { createStore } from "./store";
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

/**
 * How many are left to deal with, as the line above the cards says it (web#374): the cards, without the one that was
 * marked a moment ago and stays in its place for its sentence. So the number is one fewer the moment a card is marked,
 * and one more the moment the mark is taken back, while the card itself does not move. At none the line says nothing.
 */
export const leftOf = (cards: readonly Row[]) => cards.filter((i) => !isHandled(i)).length;

/** What the sentence of a day that is done counts: how many are on today's list, and how many of them the deep-dive queue holds. */
export function caughtUpOf(list: readonly Pick<Item, "in_queue">[]): { n: number; d: number } {
  return { n: list.length, d: list.filter((i) => i.in_queue).length };
}

/** The sentence's key: without the deep-dive half when nothing went there. */
export const caughtUpKey = (d: number): "today.caught_up.sum" | "today.caught_up.sum_none" => (d > 0 ? "today.caught_up.sum" : "today.caught_up.sum_none");

/**
 * Whether the card that stays (`staying`) is put under the line at once after all: on a wide screen, when it was the
 * last one. Nothing is left for it to jump away from, and the column beside the list says the day is done the moment
 * the mark is made, so the list's column says the same (the sentence with its way back stands at that column's foot).
 */
export const foldsAtOnce = <T extends Row>(list: readonly T[], staying: string | null, wide: boolean) => wide && staying !== null && list.every((i) => isHandled(i));

/**
 * What the day counts, for the column beside the list, while every item of today was dealt with; null otherwise, and
 * until the list has been read. Today says it; `TodayNone` reads it.
 */
export const dayDone = createStore<{ n: number; d: number } | null>(null);

/** The block that says the day is done is on the page now (`CaughtUp`). */
export const caughtUpShown = createStore(false);

// ---------------------------------------------------------------- the line, open or shut

const KEY = "ke.today.handled.open";

/**
 * How the line was left in this session (this tab, until it is closed): opened, shut, or null when it was not pressed.
 * Not pressed, it is shut; except on a wide screen with nothing left to deal with, where the list's column holds
 * nothing else and the line is open (`handledShownOpen`).
 */
export function handledOpen(): boolean | null {
  try {
    const kept = sessionStorage.getItem(KEY);
    return kept === "1" ? true : kept === "0" ? false : null;
  } catch {
    return null;
  }
}

/** Open or shut: as it was pressed, and with nothing pressed open only where the day is done on a wide screen. */
export const handledShownOpen = (pressed: boolean | null, wideAndDone: boolean) => pressed ?? wideAndDone;

export function keepHandledOpen(open: boolean) {
  try {
    sessionStorage.setItem(KEY, open ? "1" : "0");
  } catch {
    // A browser that keeps nothing: the line is as it was pressed until the page is left.
  }
}
