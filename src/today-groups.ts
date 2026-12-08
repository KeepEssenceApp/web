// Today's list in its groups: one sieve for every place that counts a group or decides by it.
//
// The page does not draw these groups any more (web#245: Today is one list of like cards, and what a card's mark says
// is decided in `today-list.ts`). The sieve still says what the empty list means (`today-empty.ts`), whether the page
// keeps asking for analyses, and the numbers in the column beside Today, which a notification's number must match.
//
// The list is what the core gives for today (`GET /v1/items?state=today`: not archived, in no daily digest yet). The
// number a notification carries is counted by the core with the same definition, so a notification that says
// "3 analyses are ready" leads to a group whose heading says 3:
// - the analyses: an analysis that says something, on an item that is neither marked nor in the deep-dive queue.
//   Whether the item was opened is not looked at;
// - could not be read: the same, with an analysis that says only that the content could not be read. These used to
//   be counted among the analyses. They are a part of their own below them, and no notification about analyses
//   counts them;
// - not analysed yet, and handled today (marked, or in the deep-dive queue), as before.
import type { Item } from "./types";

type Row = Pick<Item, "analysis" | "signal" | "in_queue" | "created_at">;

export interface TodayGroups<T> {
  analyses: T[];
  unreadable: T[];
  waiting: T[];
  handled: T[];
}

const newest = (a: { created_at: string }, b: { created_at: string }) => (a.created_at < b.created_at ? 1 : -1);
/** When the item's analysis was written; an analysis that does not say is as old as its item. */
const analysed = (i: Row) => ({ created_at: i.analysis!.created_at ?? i.created_at });

/** Every item of the list is in exactly one group. The analyses and what could not be read: newest analysis first; not analysed yet: newest item first. */
export function todayGroups<T extends Row>(items: readonly T[]): TodayGroups<T> {
  const groups: TodayGroups<T> = { analyses: [], unreadable: [], waiting: [], handled: [] };
  for (const i of items) {
    if (!i.analysis) groups.waiting.push(i);
    else if (i.signal || i.in_queue) groups.handled.push(i);
    else if (i.analysis.unavailable) groups.unreadable.push(i);
    else groups.analyses.push(i);
  }
  const byAnalysis = (a: T, b: T) => newest(analysed(a), analysed(b));
  groups.analyses.sort(byAnalysis);
  groups.unreadable.sort(byAnalysis);
  groups.waiting.sort(newest);
  return groups;
}
