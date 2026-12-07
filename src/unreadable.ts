// Which rows say, in small words, that their item could not be read.
//
// Three kinds of row carry a title and no analysis: a line of "Handled today", a row of the deep-read queue (in Notes
// and in the short list beside it) and a line of a daily digest (worth a deep dive, and everything else). An item
// without a title is named by its kind whether it was read or not ("A page you saved", core#120), so the title does
// not tell one that could not be read from one that was. The row says it itself: the words of `today.unreadable`,
// the same key the row of an item not analysed yet uses. Words, not a colour.
//
// "Could not be read" is one definition, the core's (`QueueEntry.unreadable` in the contract): nothing of the item
// was fetched (`content_unavailable`), or its analysis says only that it could not be read (`analysis.unavailable`,
// which is what the built-in assistant hands in after three tries that failed).
import type { Item } from "./types";

/** A row that carries the item itself (Today's lists): the two fields are there, so nothing is asked of the core. */
export const itemUnreadable = (i: Pick<Item, "content_unavailable" | "analysis">): boolean =>
  i.content_unavailable === true || i.analysis?.unavailable === true;

/**
 * A row the core marks (a deep-read queue entry, a line of a daily digest). Only `true` marks it: a core older than
 * the field does not send it, and a digest line whose item is gone never has it. Such a row is drawn as before.
 */
export const rowUnreadable = (row: { unreadable?: boolean }): boolean => row.unreadable === true;
