// Today's search (web#247): the list that is on the page is sifted by what is typed, in the page, with no request.
// What counts as a match is decided here, apart from the page, so that the checks can go through every case without a
// browser.
//
// - What is looked through: the item's title, its site, the host of its address, and its analysis's summary. The list
//   carries no body, so a word that is only in the body is not found.
// - Case does not count; spaces before and after are dropped; words with a space between them must all be there, in
//   any of the four; Chinese is matched as the run of characters typed. Full and half width, and traditional and
//   simplified, are not brought together.
// - The order is the list's own: what is sifted out is left out, nothing moves.
import { hostOf } from "./today-list";
import { itemUnreadable } from "./unreadable";
import type { Item } from "./types";

type Sifted = Pick<Item, "title" | "site" | "url" | "analysis" | "content_unavailable">;

/** What was typed, as the words that must all be found. Nothing typed, or spaces alone, is no words: the whole list. */
export const termsOf = (typed: string): string[] => typed.toLowerCase().split(/\s+/).filter(Boolean);

// An item is read once for as long as the list it came in is on the page: every key pressed looks through the same text.
const texts = new WeakMap<object, string>();

/**
 * Everything of an item that is looked through, in one text. The summary counts only where the card shows one: an
 * item labelled "couldn't analyse" has an analysis that says only that, and it is not looked through.
 */
export function searchTextOf(i: Sifted): string {
  let text = texts.get(i);
  if (text === undefined) {
    const summary = i.analysis && !itemUnreadable(i) ? (i.analysis.summary ?? "") : "";
    // A line break between the four: words typed with a space between them never match across two of them as one.
    text = [i.title ?? "", i.site ?? "", hostOf(i.url), summary].join("\n").toLowerCase();
    texts.set(i, text);
  }
  return text;
}

/** The items that have every word, in the order they came in. With no words it is the list itself, untouched. */
export function siftToday<T extends Sifted>(items: readonly T[], typed: string): readonly T[] {
  const terms = termsOf(typed);
  if (terms.length === 0) return items;
  return items.filter((i) => {
    const text = searchTextOf(i);
    return terms.every((term) => text.includes(term));
  });
}
