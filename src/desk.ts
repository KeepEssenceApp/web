// The two columns of a desktop (web#285): what the column beside Today's list has to know of the list.
//
// The list is read and drawn by Today, in the left column. The right column shows one item of it: the one the address
// names, or with none named the newest that has a reading and was not dealt with (the newest, with none such). After "seen" or "not interested" it moves on to the next item that was not
// dealt with. Which item is first and which is next is decided here, from the rows the list says it is showing, so
// that the checks can go through every case without a browser.
import { useRef } from "preact/hooks";
import { createStore } from "./store";
import { rowAfter, rowHref, type Picked } from "./digest-desk";
import type { EmptyKind } from "./pages/DigestEmpty";
import type { Digest, Status } from "./types";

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
 * The daily digest whose rows are in the list's column (web#350), for what is beside them: the digest as the list has
 * it (read once, by the list), whether the mark is on its way, and the way to mark it read. `none`: the list has no
 * digest to show, for this day ("day") or at all ("all"). Null until the list has answered. `asked`: the day in the
 * address the list was read for. What is beside the list goes by it only for that same address: the moment the
 * address goes to another day, the digest of the day that was left is not shown under it and cannot be marked read
 * there (QA #121).
 */
export const digestBeside = createStore<({ digest: Digest; busy: boolean; read: () => void; none?: undefined } | { none: EmptyKind; status: Status | undefined; retry?: () => void; digest?: undefined }) & { asked: string; came?: Came } | null>(null);
/**
 * How the day that is shown was come to from the one shown before it: from an earlier day or from a later one, and
 * which turn this is (0 or 1, the one after the other), so that what moves moves again when the way is the same
 * twice. Null: this is the first day shown, nothing moves (ticket 904).
 */
export type Came = { from: "before" | "after"; turn: 0 | 1 } | null;
/** The day shown last on the daily digest's page, and how many times the day has been changed. */
let dayBefore: string | null = null;
let turns = 0;
/**
 * How `day` was come to, the same answer for as long as it is the day shown. Null day: nothing is shown yet. The
 * page forgets the day when it is left (`forgetDay`), not what shows the day: that is made anew for every day.
 */
export function useCame(day: string | null): Came {
  const held = useRef<{ day: string | null; came: Came }>({ day: null, came: null });
  if (day && held.current.day !== day) {
    const came: Came = dayBefore && dayBefore !== day ? { from: day < dayBefore ? "before" : "after", turn: (turns++ % 2) as 0 | 1 } : null;
    held.current = { day, came };
    dayBefore = day;
  }
  return day ? held.current.came : null;
}
export const forgetDay = () => void (dayBefore = null);
/** What a day's block says of how it was come to: the side its content comes in from. */
export const cameAttrs = (came: Came | undefined) => (came ? { "data-from": came.from, "data-turn": came.turn } : {});
/** The rows of that digest that can be opened, in their order: where the column goes after a mark is read off them. */
export const digestRows = createStore<Picked[]>([]);

/** An item marked in the column beside a list: where the column goes next, and the way back to the item. */
export interface DeskNav {
  /** The address to go on to, read before the mark is shown; null: nothing to go on to. */
  next: (id: string) => string | null;
  /** The address of an item of this list. */
  href: (id: string) => string;
  /** Where the column is with nothing to go on to. */
  rest: string;
}

/** Beside a daily digest at `base`: after a mark the column goes to the row under the item, as the rows stood before the mark. */
export const digestNav = (base: string): DeskNav => ({
  next: (id) => {
    const to = rowAfter(digestRows.get(), id);
    return to && rowHref(base, to);
  },
  href: (id) => rowHref(base, { part: "item", id }),
  rest: base,
});

/** The address of an item beside Today's list: the one its card has. */
export const deskHref = (id: string) => `/item/${encodeURIComponent(id)}`;
/** Beside Today's list: after "seen" or "not interested" the column goes to the next item that was not dealt with. */
export const todayNav: DeskNav = {
  next: (id) => {
    const to = movedOnFrom(id);
    return to && deskHref(to);
  },
  href: deskHref,
  rest: "/",
};

/**
 * The column beside a list turned to something else under a press (web#666): on to the next item after a mark, back
 * to the item after "Undo" or a refusal, to nothing when the list is done. The button that was pressed went with what
 * the column held, and the keyboard would be left on `<body>`, from where the page is walked from its top. It goes to
 * the title of what came up instead, so that it is said which item this is before anything is pressed again.
 * `to` is the address the column went to; what is drawn there takes the turn once, when it has its title. That may
 * be seconds after the press, when the core is slow, and there is no clock in it (web#684): however late, the title
 * is given the keyboard, unless the person put the keyboard somewhere else meanwhile (the search box, the box that
 * saves, a card). Then it is left there, and what is typed goes where it was being typed. A turn to an address the
 * page has left is nobody's.
 */
let turned: string | null = null;
export const columnTurned = (to: string) => void (turned = to);
/**
 * Whether the column just turned to the address the page is at, and the keyboard is the title's to have: it is on
 * nothing (what had it went with what the column held). Asked once: the turn is used up, whatever the answer.
 */
export function takeColumnTurn(): boolean {
  const to = turned;
  if (to === null) return false;
  turned = null;
  if (to !== location.pathname + location.search) return false;
  const at = document.activeElement;
  return !at || at === document.body;
}
/**
 * The column was asked to turn to what it holds already ("Undo", with that item opened again from the list
 * meanwhile): nothing is drawn anew that could take the turn, so it is taken here, once the button that was pressed
 * is off the page (web#684). With the item still being read there is no title in the column yet: the turn is left
 * for the item to take when it is there (web#709), and not spent on the title of the list's page.
 */
export const columnStays = () => void requestAnimationFrame(() => document.querySelector('[data-testid="panel"] h1') && takeColumnTurn() && focusColumnTitle());
/**
 * The keyboard on the title of what the column holds; with no title there (the column says the list is done, or that
 * there is nothing), on the title of the list's page. A title is not pressed: it is given the keyboard by hand.
 */
export function focusColumnTitle() {
  const title = document.querySelector<HTMLElement>('[data-testid="panel"] h1') ?? document.querySelector<HTMLElement>('[data-testid="split-list"] .page-title h1');
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

/**
 * The item the column turned to could not be read (the core said no, or was not reached): the column holds one
 * sentence that says so and no title. The keyboard that was the title's to have goes to that sentence, in the block
 * that holds it, and is not left on `<body>` nor put on the title of the list's page: the column is not empty, and
 * what it says is what the person has to know (user experience, web#727; as the page that says an entry is not in the
 * queue any more takes it, web#660). When the item is read after all, the keyboard goes on to its title, if it is on
 * the sentence still or on nothing (the sentence went as the item came). `failedAt`: the address at which the
 * sentence was given the keyboard.
 */
const FAILED = '[data-testid="panel"] [data-read-failed]';
let failedAt: string | null = null;
export function focusColumnFailed() {
  const box = document.querySelector<HTMLElement>(FAILED);
  if (!box) return;
  box.focus({ preventScroll: true });
  failedAt = location.pathname + location.search;
}
/** Whether the sentence was given the keyboard at this address and the person has not put it elsewhere since. Asked once. */
export function takeFailedTurn(): boolean {
  const was = failedAt;
  failedAt = null;
  if (was !== location.pathname + location.search) return false;
  const at = document.activeElement;
  return !at || at === document.body || at.matches(FAILED);
}
/** The column is turned away from the item that could not be read: nothing is owed to it any more. */
export const leaveColumnFailed = () => void (failedAt = null);
/** As `columnStays`, where what the column holds already is the sentence that the item could not be read. */
export const columnFailedStays = () => void requestAnimationFrame(() => document.querySelector(FAILED) && takeColumnTurn() && focusColumnFailed());

/** From this width the reading column has a narrow column beside it (where from, when, how long, verdict, key fact). */
export const ASIDE = "(min-width: 1680px)";
/**
 * Below 1440 the English row of buttons says "Chat" and not "Chat about this item", the first time and after. The
 * row is as wide as what is read (web#427): 616 at 1024, 640 from 1180, 645 at 1280, 765 at 1440, 800 from 1487,
 * 1072 from 1680 with the narrow column. With the three actions' pictures the long words need 677 px, which the row
 * has from 1323 on. KE v2 用户体验 set 1440 (web#510): a whole step, with 88 to spare.
 */
export const TIGHT = "(max-width: 1439px)";
