// Today beside the panel (the web's two-column layout, from 1100 px): the items not handled yet are one list, newest
// saved first, and each is the same row whatever state it is in; the full analysis and the three actions are in the
// panel, for the selected item (spec form.md, "读的界面"; internal-qa#145).
// What is in the list and in which order is decided here, apart from the page, so that the checks can go through every
// case without a browser.
import type { Item, Signal } from "./types";

/** Handled today: analysed, and marked or queued by the user. These have a group of their own under the list. */
export const isHandled = (i: Pick<Item, "analysis" | "signal" | "in_queue">) => !!i.analysis && (!!i.signal || !!i.in_queue);

const savedAt = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? 0 : at;
};

/**
 * Newest saved first. Two items saved at the same moment keep one order between them (by id), whatever order they
 * came in: the core lists the analysed items first, so an analysis that lands changes the order the list arrives in,
 * and that must not move a row.
 */
export function bySaved(a: Pick<Item, "id" | "created_at">, b: Pick<Item, "id" | "created_at">): number {
  const later = savedAt(b.created_at) - savedAt(a.created_at);
  if (later !== 0) return later;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The items not handled yet, as one list: those with an analysis and those without, together, newest saved first.
 * The time an analysis was written plays no part, so an item stays where it is when its analysis lands.
 */
export const openItems = <T extends Pick<Item, "id" | "created_at" | "analysis" | "signal" | "in_queue">>(all: readonly T[]): T[] =>
  all.filter((i) => !isHandled(i)).sort(bySaved);

/** How far an item got, as its row says it: not sorted yet, sorted and waiting for its analysis, or analysed. */
export type RowStage = "saved" | "triaged" | "analysed";
export const rowStage = (i: Pick<Item, "analysis" | "stage">): RowStage => (i.analysis ? "analysed" : i.stage === "saved" ? "saved" : "triaged");

/**
 * A change the user pressed (a mark, the queue, or the way back from either) that this page has not read back from the
 * core yet. `settled` is the refresh that the core's answer to it started, yes or no; absent while the write is on its way.
 */
export interface PendingChange {
  change: { signal?: Signal | null; in_queue?: boolean };
  settled?: number;
}

/**
 * The list as the user has it now: what was read, with the changes that are not read back yet put over it. `readFor` is
 * the refresh the list was read for. Beside the panel the three actions are pressed in the panel, and the list shows a
 * press at once, as the card did. Without this a read of the list that was asked while the write was still on its way
 * (the quiet ask every 15 s) put the item back among the ones not handled, while the panel still showed the mark, and
 * moved it again when the write was answered (QA on internal-qa#145). A change counts from the press until the list has
 * been read again after the core answered it: that read is the core's own word, a yes or a no, and is what stays.
 */
export function withPending<T extends Pick<Item, "id" | "signal" | "in_queue">>(items: readonly T[], pending: Readonly<Record<string, PendingChange>>, readFor: number): T[] {
  return items.map((i) => {
    const p = pending[i.id];
    if (!p || (p.settled !== undefined && p.settled <= readFor)) return i;
    return { ...i, ...p.change };
  });
}
