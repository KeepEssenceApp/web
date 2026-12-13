// The two columns of a desktop (web#285): what the column beside Today's list has to know of the list.
//
// The list is read and drawn by Today, in the left column. The right column shows one item of it: the one the address
// names, or with none named the newest that has a reading and was not dealt with (the newest, with none such). After "seen" or "not interested" it moves on to the next item that was not
// dealt with. Which item is first and which is next is decided here, from the rows the list says it is showing, so
// that the checks can go through every case without a browser.
import { createStore } from "./store";
import type { Digest } from "./types";

/** One card of Today's list as it stands on the screen, in the list's order (newest first). */
export interface DeskRow {
  id: string;
  /** Dealt with by the user: seen, not interested, or in the deep-dive queue. */
  handled: boolean;
  /** Has a reading: the card's label is "analysed" (`today-list.ts`), not received, being worked on or could not be read. */
  read: boolean;
}

/**
 * The cards of Today's list, or null until the list has been read. Those a search leaves out are among them: what is
 * open does not change with every key typed in the search box, and nothing beside the list is drawn again for a key.
 */
export const todayRows = createStore<DeskRow[] | null>(null);

/** The cards the words in the search box leave out now: in the list, not on the screen. The column never moves on to one. */
let leftOut: ReadonlySet<string> = new Set();
export const setLeftOut = (ids: ReadonlySet<string>) => void (leftOut = ids);

/**
 * The item to move on to after `id` was dealt with: the first one below it that was not dealt with; with none below,
 * the first one from the top; null when every other one was dealt with. `id` itself is never the answer, nor is a
 * card a search has left out.
 */
export function nextOf(rows: readonly DeskRow[], id: string, out: ReadonlySet<string> = new Set()): string | null {
  const at = rows.findIndex((r) => r.id === id);
  const open = (r: DeskRow) => !r.handled && !out.has(r.id) && r.id !== id;
  return (rows.slice(at + 1).find(open) ?? rows.slice(0, Math.max(at, 0)).find(open))?.id ?? null;
}

/**
 * What the right column shows when the address names no item: the newest item that has a reading and was not dealt
 * with, since what was saved a moment ago is mostly still being worked on and has nothing to read; with no such item,
 * the newest one. Nothing when the list is empty ("empty") or every item of it was dealt with ("done"). "wait": the
 * list has not been read.
 *
 * `was` is the item this opened the last time: while it is in the list and not dealt with it stays open, so that a
 * reading which arrives on a newer item does not take away the one being read.
 */
export function restOf(rows: readonly DeskRow[] | null, was: string | null = null): { open: string } | { none: "wait" | "empty" | "done" } {
  if (!rows) return { none: "wait" };
  if (rows.length === 0) return { none: "empty" };
  if (rows.every((r) => r.handled)) return { none: "done" };
  if (was !== null && rows.some((r) => r.id === was && !r.handled)) return { open: was };
  return { open: (rows.find((r) => r.read && !r.handled) ?? rows[0]).id };
}

/**
 * `id` is being marked in the right column: the rows say so at once (the list follows with the core's answer), and
 * the answer is where the column goes next.
 */
export function movedOnFrom(id: string): string | null {
  const rows = todayRows.get();
  if (!rows) return null;
  const next = nextOf(rows, id, leftOut);
  todayRows.set(rows.map((r) => (r.id === id ? { ...r, handled: true } : r)));
  return next;
}

/**
 * The newest note of the notes' list, for the column beside it, which opens that note when the address names none:
 * null with no note, undefined until the list has been read. What is typed into the list's quick find does not
 * change it.
 */
export const notesNewest = createStore<string | null | undefined>(undefined);

/**
 * The daily digest that is on the page in the list's column, for the column beside it, which shows its summary whole,
 * its question and "Read. Good night": the digest as the list has it (read once, by the list), whether the mark is on
 * its way, and the way to mark it. Null while the list has no digest (not read yet, none for the day, another day
 * asked for and not answered).
 */
export const digestBeside = createStore<{ digest: Digest; busy: boolean; read: () => void } | null>(null);

/** The address of an item beside Today's list: the one its card has. */
export const deskHref = (id: string) => `/item/${encodeURIComponent(id)}`;

/** From this width the reading column has a narrow column beside it (where from, when, how long, verdict, key fact). */
export const ASIDE = "(min-width: 1680px)";
/** Below this width the English row of buttons has no room for "Chat about this item": it says "Chat". */
export const TIGHT = "(max-width: 1179px)";
