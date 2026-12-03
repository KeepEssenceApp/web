// What the row of a deep-dive queue entry says about its deep read, whether it may show the busy sign, and the address
// that lands on that row (internal-qa#145).
// The decisions are here, apart from the pages, so that the checks can go through every case without a browser.
import type { DotKind } from "./components/ui";
import type { Key } from "./i18n";
import type { QueueEntry } from "./types";

/** What a row shows: the sentence, its dot, and whether the dot is the busy sign. `state` is what the row is marked with. */
export interface QueueShown {
  state: QueueEntry["deep_read"] | "queued";
  key: Key;
  dot: DotKind;
  busy: boolean;
}

/**
 * The state of one queue entry, from what the core says about that entry and nothing else.
 *
 * The core works `deep_read` out entry by entry (`GET /v1/deep-read-queue`):
 * - `ready`: this entry has its deep read;
 * - `none`: nobody is set to do deep reads. Disconnecting the assistant that was, or taking the step from it, empties
 *   the setting, so those are `none` too;
 * - `reading`: this entry's own claim has not expired;
 * - `waiting`: somebody is set, and this entry has no claim that still holds.
 *
 * The busy sign goes with `reading` only, and only while that answer stands (`sure`): the page asks again while a row
 * waits or is being read, and when an ask fails the row says no more than that the item is in the queue, until the core
 * answers.
 * That an assistant came lately, holds a claim on something else, or has other work waiting is not looked at here: none
 * of it is about this entry. A value this build does not know says no more than "in the queue" either.
 */
export function queueStateOf(e: Pick<QueueEntry, "deep_read">, sure: boolean): QueueShown {
  switch (e.deep_read) {
    case "ready":
      return { state: "ready", key: "queue.ready", dot: "solid", busy: false };
    case "none":
      return { state: "none", key: "queue.none", dot: "small", busy: false };
    case "waiting":
      return { state: "waiting", key: "queue.waiting", dot: "ring", busy: false };
    case "reading":
      if (sure) return { state: "reading", key: "queue.reading", dot: "busy", busy: true };
  }
  return { state: "queued", key: "digest.in_queue", dot: "grey", busy: false };
}

/**
 * Whether an entry's deep read is still to come and somebody is set to do it: it waits for one, or is being read. What
 * the core says of such an entry changes with no act of the user's (the assistant claims it, the claim ends, the deep
 * read is handed in), so the page keeps asking for as long as one is there. An entry that has its deep read, or that
 * nobody is set to read, does not make the page ask.
 */
export const anyPending = (entries: Pick<QueueEntry, "deep_read">[] | undefined) => !!entries?.some((e) => e.deep_read === "waiting" || e.deep_read === "reading");

/**
 * Notes, at the row of this item in the deep-dive queue. The sentence that says an item was added to the queue, and
 * the item's own page, lead here. On a wide screen what the row opens is beside the list: the deep read when there is
 * one, otherwise the item.
 */
export const queueRowHref = (itemId: string) => `/notes?row=${encodeURIComponent(itemId)}`;
