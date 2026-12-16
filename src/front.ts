// When a page that was behind something else counts as having come back to the front, and the list that was read at a
// coming back (web#137).
import { createStore } from "./store";
import type { Item } from "./types";

/** A report from the browser that the page is at the front: when, and which of the two reports it is. */
export interface FrontReport {
  at: number;
  /**
   * `visible`: the page became visible again (`visibilitychange`). `shown`: a page the browser kept was shown again
   * (`pageshow`). `focused`: the window has the keyboard again after another window had it (`focus` after `blur`,
   * web#413): on a desktop a window that stood beside or behind others was visible all along, and says nothing else.
   */
  by: "visible" | "shown" | "focused";
}

/**
 * One coming back is reported twice by a browser that kept the page and brings it back as it was left: as a page shown
 * again and as a page visible again. Those two come this close together.
 */
export const FRONT_ONCE_MS = 1000;

/**
 * Whether `report` is the second report of the coming back that `last` was the first of, and so not one of its own.
 * `last` is the last report that counted, or null when none did or its second report has been found already.
 *
 * Only those two are taken for one: the other kind of report than `last`, less than `FRONT_ONCE_MS` after it, with
 * nothing in between that said the page had gone anywhere (`away`: it was reported behind something else, or left).
 * Every other report is a coming back of its own, however soon after the last: someone who goes to another app and is
 * back within the second has come back twice, and what was saved there meanwhile must not wait for a third time (QA on
 * web#140). So are two reports of the same kind: one ask too many does no harm, one too few leaves the list old. A
 * clock that was set back takes nothing for one either.
 */
export const sameComingBack = (report: FrontReport, last: FrontReport | null, away: boolean) =>
  !away && last !== null && report.by !== last.by && report.at >= last.at && report.at - last.at < FRONT_ONCE_MS;

/**
 * How many times the entry of the page that is already open was pressed in the row of pages (web#413). The address does
 * not change and nothing is loaded for such a press, so the page itself hears of it here: pressing "Today" on Today is
 * going back to Today, and Today asks for its list as it does at a coming back.
 */
export const pressedHere = createStore(0);

// The list Today read at a coming back, and the refresh of the page it raised for it.
let read: { tick: number; items: Item[] } | null = null;

/**
 * Today has read `items` at a coming back and is about to raise refresh `tick` for it: the rest of the page is told that
 * the list changed. The list itself is not read again for that refresh, by Today or by the column beside it: a second
 * read that failed took away the list that had just been read, and showed an error for it (QA on web#140).
 */
export function listReadFor(tick: number, items: Item[]) {
  read = { tick, items };
}

/** The list that was read for refresh `tick`, if that refresh was raised for a list read at a coming back. Not for any other. */
export const listOf = (tick: number): Item[] | undefined => (read?.tick === tick ? read.items : undefined);
