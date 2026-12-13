// Today's search (web#247): the list that is on the page is sifted by what is typed, in the page, with no request.
// What counts as a match is decided here, apart from the page, so that the checks can go through every case without a
// browser.
//
// - What is looked through: every word the card shows of the item's own. Line 1, the title as the card shows it: the
//   item's own, or, where that only stands in for one, the words the card says in its place ("A page you saved").
//   Line 2's site, and the host of the address. Line 3: the analysis's summary, or, where the card shows the address
//   in its place, the whole address as it stands there (no scheme). The list carries no body, so a word that is only
//   in the body is not found; an address the card does not show is found by its host alone.
// - Case does not count; spaces before and after are dropped; words with a space between them must all be there, in
//   any of those; Chinese is matched as the run of characters typed. Full and half width, and traditional and
//   simplified, are not brought together.
// - The order is the list's own: what is sifted out is left out, nothing moves.
import { hostOf, isStandInTitle, secondOf } from "./today-list";
import type { Item, ItemKind, LangText } from "./types";

type Sifted = Pick<Item, "title" | "kind" | "site" | "url" | "analysis" | "content_unavailable" | "video_state" | "signal" | "in_queue" | "working">;

/**
 * The words the card says that are not the item's own, as the page has them now (the core's rules, in the language
 * shown). Without them an item is looked through by what it carries alone.
 */
export type CardWords = {
  /** What the card calls an item whose title only stands in for one, by kind ("A page you saved"). */
  untitled?: Partial<Record<ItemKind, string>>;
  /** The core's sentence for a page that could not be fetched: a title that is that sentence is a stand-in too. */
  unavailable?: LangText;
  /** Whether the card says a video is being read in line 3's place (a core that reads videos). */
  video?: boolean;
};

/** What was typed, as the words that must all be found. Nothing typed, or spaces alone, is no words: the whole list. */
export const termsOf = (typed: string): string[] => typed.toLowerCase().split(/\s+/).filter(Boolean);

// An item is read once for as long as the list it came in is on the page and the card's words are the same: every key
// pressed looks through the same text.
const texts = new WeakMap<object, { words: CardWords | undefined; text: string }>();

/** Line 1 as the card shows it: the item's title, or the words that stand in its place. */
export const shownTitleOf = (i: Sifted, words?: CardWords): string =>
  (isStandInTitle(i, words?.unavailable) && words?.untitled?.[i.kind]) || (i.title ?? "");

/**
 * Everything of an item that is looked through, in one text. Line 3 counts as the card shows it: the summary, or the
 * address where the card shows that; an item labelled "couldn't analyse" has an analysis that says only that, and it
 * is not looked through.
 */
export function searchTextOf(i: Sifted, words?: CardWords): string {
  const kept = texts.get(i);
  if (kept && kept.words === words) return kept.text;
  const second = secondOf(words?.video ? i : { ...i, video_state: null });
  const line3 = second.is === "summary" || second.is === "address" ? second.text : "";
  // A line break between them: words typed with a space between them never match across two of them as one.
  const text = [shownTitleOf(i, words), i.site ?? "", hostOf(i.url), line3].join("\n").toLowerCase();
  texts.set(i, { words, text });
  return text;
}

/** The items that have every word, in the order they came in. With no words it is the list itself, untouched. */
export function siftToday<T extends Sifted>(items: readonly T[], typed: string, words?: CardWords): readonly T[] {
  const terms = termsOf(typed);
  if (terms.length === 0) return items;
  return items.filter((i) => {
    const text = searchTextOf(i, words);
    return terms.every((term) => text.includes(term));
  });
}
