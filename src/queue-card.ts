// The deep-dive queue's cards and what a card opens (web#286): what each says, decided here, without the page.
import { QUEUE_PATH } from "./notes-list";
import { daysBackOf, isStandInTitle, whenOf } from "./today-list";
import type { ItemDetail, LangText, QueueEntry } from "./types";

/**
 * How far an entry of the queue got, as its card says it. The core's `deep_read` has four values and none of them is a
 * failure; "not read" is an entry whose item could not be read (`unreadable`, spec#42) and that has no deep read.
 * - `ready`: there is a deep read to see.
 * - `failed`: the item could not be read, and nothing was read of it.
 * - `reading`, `waiting`: an assistant is at it, or will be.
 * - `none`: no assistant is set to read ahead; nobody will.
 */
export type QueueState = "waiting" | "reading" | "ready" | "failed" | "none";

export function queueStateOf(e: Pick<QueueEntry, "deep_read" | "report" | "unreadable">): QueueState {
  if (e.report) return "ready";
  if (e.unreadable === true) return "failed";
  // "Ready" without a report is not something to open: it is still being put down.
  return e.deep_read === "ready" ? "reading" : e.deep_read;
}

/** The key of a state's word on the card. */
export const queueLabelKey = (s: QueueState) => `queue.state.${s}` as const;

/**
 * The key of the one sentence the page of an entry without a deep read says. `chats`: the item has a conversation to go
 * on in. Without one, the sentences that end by saying so (waiting, being read, nobody reads) say nothing about it;
 * the one for an item that could not be read never did.
 */
export const queueSaidKey = (s: Exclude<QueueState, "ready">, chats: boolean) => (chats || s === "failed" ? (`queue.said.${s}` as const) : (`queue.said.${s}_plain` as const));

/**
 * When the entry was added, as its card says it: "Added today", "Added yesterday", or the day ("Added 10 Dec"), the
 * day written the way Today's cards write the day of saving (`whenOf`).
 */
export function queueAddedOf(addedAt: string, now: number, timeZone: string | undefined, locale: string): { key: "queue.added_today" | "queue.added_yesterday" } | { key: "queue.added"; vars: { date: string } } {
  // By the day of the calendar, not by the hours gone: added at 23:50 and looked at at 00:10, it was added yesterday.
  const back = daysBackOf(addedAt, now, timeZone);
  if (back <= 0) return { key: "queue.added_today" };
  if (back === 1) return { key: "queue.added_yesterday" };
  const when = whenOf(addedAt, now, timeZone, locale);
  return { key: "queue.added", vars: { date: when.is === "date" ? when.date : "" } };
}

/** Which of the card label's colours a state has: the ones Today's labels have for the same thing. */
export const queueToneOf = (s: QueueState): "received" | "working" | "known" | "failed" | undefined =>
  // Nobody reads it: the label is drawn like the one that waits (user experience, web PR #644 c8104973953).
  s === "waiting" || s === "none" ? "received" : s === "reading" ? "working" : s === "ready" ? "known" : s === "failed" ? "failed" : undefined;

/** What every card of the queue opens: the entry's own page (a page on a phone, the column beside the list on a desk). */
/**
 * The entry a press just opened, from a card of the queue or a line of the short list (a click, or Enter on the
 * link). On a wide screen the entry's column takes the keyboard then; an entry reached with the up and down keys, or
 * by its address, leaves the keyboard where it is (the list keeps it, web#285).
 */
let pressed: string | null = null;
export const entryPressed = (itemId: string) => void (pressed = itemId);
/** Whether `itemId` is the entry a press just opened. Asked once: the press is used up. */
export const takeEntryPress = (itemId: string) => {
  const was = pressed === itemId;
  pressed = null;
  return was;
};
/**
 * The entry that just left the queue from its own page ("Remove from the queue"): its card is still in the list for
 * the moment it takes to read the queue again, and is not where the keyboard goes (web#655).
 */
let left: string | null = null;
export const entryLeft = (itemId: string) => void (left = itemId);
/** Whether `itemId` is the entry that just left. Asked once, as the press is. */
export const takeEntryLeft = (itemId: string) => {
  const was = left === itemId;
  left = null;
  return was;
};
/**
 * Where the keyboard goes when the entry beside the queue is closed (web#655): the card it was opened from, by its
 * item, since the list was drawn again. With that card not in the list any more (`gone`: the entry left the queue; or
 * the queue was read again without it), the queue's own title: a heading is not pressed, so it is given the keyboard
 * by hand, and a screen reader says where this is. Never `<body>`, from where the page is walked from its top.
 */
export function focusQueue(itemId: string, gone = false) {
  const page = document.querySelector<HTMLElement>('[data-testid="queue-page"]');
  if (!page) return;
  const card = gone ? undefined : [...page.querySelectorAll<HTMLElement>("li.queue-item[data-item] a.tcard")].find((a) => a.closest<HTMLElement>("[data-item]")?.dataset.item === itemId);
  const title = page.querySelector<HTMLElement>(".page-title h1");
  if (!card && title) title.tabIndex = -1;
  (card ?? title)?.focus({ preventScroll: true });
}
/** For a list of entries: a plain press on one of its links says which entry is being opened. */
export const onEntryPress = (ev: MouseEvent) => {
  if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const id = (ev.target as Element | null)?.closest?.("a[href]")?.closest<HTMLElement>("[data-item]")?.dataset.item;
  if (id) entryPressed(id);
};

export const queueEntryHref = (itemId: string) => `${QUEUE_PATH}?read=${encodeURIComponent(itemId)}`;

/**
 * The item itself, opened from its entry of the queue ("Open this item"): `from=read` says that the way back is that
 * entry, not the list (cto, web#286 c8105686554). Without it the address is the one it always was, back to the queue.
 */
export const queueItemHref = (itemId: string) => `${QUEUE_PATH}?item=${encodeURIComponent(itemId)}&from=read`;
export const queueItemBack = (itemId: string, from: string | null) => (from === "read" ? queueEntryHref(itemId) : QUEUE_PATH);

const firstSentence = (s: string) => {
  const text = s.replace(/\s+/g, " ").trim();
  const end = text.search(/[。！？!?]|\.(\s|$)/);
  return end < 0 ? text : text.slice(0, end + 1).trim();
};

/**
 * What a card of the queue says in its first two blocks. The entry has the item's title and nothing else; the rest is
 * the item's own (`item`: read apart, absent while it is on its way or when it could not be read).
 * - The title: the entry's. An item that has no name of its own (a picture is called "Image") is called by the first
 *   sentence of its analysis.
 * - About: the analysis's summary; for such a picture, its key fact (the summary's first sentence is the title already).
 * - `picture`: the file of an image item, shown small on the card.
 */
export function queueCardOf(
  e: Pick<QueueEntry, "title">,
  item: Pick<ItemDetail, "title" | "kind" | "site" | "url" | "analysis" | "asset_id"> | null | undefined,
  untitled: string,
  unavailableWords?: LangText,
): { title: string; about: string; picture: string | null } {
  const own = (e.title ?? "").trim();
  const a = item?.analysis && !item.analysis.unavailable ? item.analysis : null;
  const summary = (a?.summary ?? "").trim();
  const picture = item?.kind === "image" && item.asset_id ? item.asset_id : null;
  if (item?.kind === "image" && summary && isStandInTitle({ ...item, title: own }, unavailableWords)) {
    return { title: firstSentence(summary), about: (a?.key_fact ?? "").trim(), picture };
  }
  return { title: own || untitled, about: summary, picture };
}
