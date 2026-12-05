// When a page that was behind something else counts as having come back to the front, and the list that was read at a
// coming back (web#137).
import type { Item } from "./types";

/**
 * One coming back can be reported more than once: a page that the browser kept and brings back as it was left reports it
 * as a page shown again and as a page visible again. Two reports this close together, with nothing between them that
 * said the page had gone anywhere, are one coming back.
 */
export const FRONT_ONCE_MS = 1000;

/**
 * Whether a report that the page is at the front, at `now`, is a coming back of its own.
 *
 * `away`: since the last report that counted, the page was reported behind something else, or left. Then it is one,
 * however soon after the last: someone who goes to another app and is back within the second has come back twice, and
 * what was saved there meanwhile must not wait for a third time (QA on web#140).
 *
 * Otherwise nothing said the page had gone anywhere since the last report that counted, at `last`. Less than
 * `FRONT_ONCE_MS` after it, this is the same coming back reported a second time. Later it counts: a going away that
 * was not reported is not held against the list, and one ask too many does no harm. A clock that was set back does not
 * hold the next one up.
 */
export const comesBack = (now: number, last: number, away: boolean) => away || now < last || now - last >= FRONT_ONCE_MS;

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
