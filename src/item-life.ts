// What an item's own page says about the time the item has left, in the line under its title (web#79); what the row
// of an item nobody has analysed yet says about it in Today (web#82); and what the Add-to-queue dialog says queueing
// does (web#81).
// The decisions are here, apart from the page, so that the checks can go through every case without a browser.
import type { Key } from "./i18n";
import type { Item, ItemDetail, Meta } from "./types";

/**
 * The deep-dive queue's idle period: an entry nothing has happened to for this many days leaves the queue. It is the
 * core's limit `queue_idle_days`, and 7 when the core does not say. Every sentence that names the number reads it here
 * (the Add-to-queue dialog and the item's page), so the two cannot say different numbers.
 */
export const queueIdleDays = (about: Meta | null) => Number(about?.limits.queue_idle_days ?? 7);

/** A sentence of the dictionary and what goes into it. */
export interface Life {
  key: Key;
  vars?: Record<string, number>;
}

/**
 * The words about the time an item has left, or null when nothing is said.
 * - Kept: it is never deleted.
 * - Not decided yet (not sorted, and nobody chose): nothing, a placeholder is not shown as a decision (QA #32).
 * - No days left and in the deep-dive queue: the sentence says what the queue does (the usual clean-up is put on hold)
 *   and when that stops. Before, the page said "0 days left" beside "In the deep-dive queue", which read as "about to
 *   go". The sentence does not say whether the item's time is up, because the page cannot tell: the core counts days
 *   on the calendar, so the number is 0 for the whole of the last day, hours before the end as well as after it. It
 *   does not say that the item is not deleted either: its hard limit ends it while it is in the queue. `idleDays` is
 *   the queue's idle period. No countdown: the page does not know when something last happened to the entry.
 * - No days left and not in the queue: it ends today.
 * - Otherwise: the days left.
 */
export function lifeOf(it: Pick<ItemDetail, "pinned" | "days_left" | "in_queue">, decided: boolean, idleDays: number): Life | null {
  if (it.pinned) return { key: "today.kept" };
  if (!decided || typeof it.days_left !== "number") return null;
  if (it.days_left === 0) return it.in_queue ? { key: "item.queue_hold", vars: { days: idleDays } } : { key: "today.last_day" };
  return { key: "today.days_left", vars: { n: it.days_left } };
}

/**
 * The words about the time an item has left in its row among those nobody has analysed yet (Today), or null when
 * nothing is said.
 * - Kept: it is never deleted.
 * - Just saved, not sorted yet: nothing, how long it is kept is not decided (QA #32).
 * - No days left and in the deep-dive queue: "In the deep-dive queue", the very words of `digest.in_queue` (web#82).
 *   Before, the row said "0 days left", which read as "gone today" and did not say that the queue holds it. The row
 *   gives no number of days here, and says neither that the item ends today nor that its time is up (the core's number
 *   is 0 for the whole of the last day, so the row cannot tell), nor that it is not deleted (its hard limit still ends
 *   it). The sentence that explains the hold is on the item's own page (`lifeOf`).
 * - No days left and not in the queue: it ends today.
 * - Otherwise: the days left, in the queue as well.
 */
export function waitingLifeOf(it: Pick<Item, "stage" | "pinned" | "days_left" | "in_queue">): Life | null {
  if (it.pinned) return { key: "today.kept" };
  if (it.stage === "saved" || typeof it.days_left !== "number") return null;
  if (it.days_left === 0) return { key: it.in_queue ? "digest.in_queue" : "today.last_day" };
  return { key: "today.days_left", vars: { n: it.days_left } };
}

/**
 * What the Add-to-queue dialog says queueing does, for the assistants this user has:
 * - somebody does the deep read (`reader`): the item is read on that assistant's next visit;
 * - nobody does, and somebody can deep dive (`canDive`): nothing is read ahead of the user;
 * - nobody can do either: nothing reads it until an assistant that does deep reads is connected.
 * The last two name the queue's idle period (`idleDays`). They say that the usual clean-up is put on hold, and not that
 * the item is not deleted or is kept: its hard limit ends it while it is in the queue (web#81).
 */
export function queueHintOf(reader: boolean, canDive: boolean, idleDays: number): Life {
  if (reader) return { key: "dive.queue_hint" };
  return { key: canDive ? "dive.queue_no_reader" : "dive.queue_nobody", vars: { days: idleDays } };
}
