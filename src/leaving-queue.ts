// Items that are leaving the deep-dive queue, and have not left it at the core yet (web#717).
//
// An item in the queue that is marked "seen" or "not interested" leaves the queue with that mark. The mark is put at
// once; the request that takes the item out of the queue is sent when the notice that says so, the one with "Undo",
// goes: by itself, taken away by a newer notice, or with the page going behind something or away. Until then "Undo"
// only has the mark to take back, and the item's row in the queue was never touched: it is where it was, with what
// was read for it.
//
// Meanwhile the core still says "in the queue", and every page shows the item as marked and out of it. This is the one
// list of those items. Whatever shows whether an item is in the queue reads it here (`leftQueue`, `withLeaving`,
// `useQueue`), and does not decide for itself.
import { useMemo } from "preact/hooks";
import { api } from "./api";
import { said, sayError, useLoad } from "./lib";
import { refresh, sessionTurn } from "./session";
import { createStore, useStore } from "./store";
import type { QueueEntry } from "./types";

interface Leaving {
  /** The notice with "Undo": the request is sent when it is no longer the one that stands. */
  notice: number;
  /** Whether the core took the mark. Nothing is sent before that is known, and nothing after a refusal. */
  marked: Promise<boolean>;
  /** The mark has its answer, and it was yes. */
  ready: boolean;
  /** The sign-in the mark was pressed under. */
  turn: number;
  /** The request is out. */
  sent: boolean;
  /** Tells the page that pressed, and the lists, to read again. */
  after: () => void;
  /** What the page that pressed does when the core refuses to take the item out of the queue. */
  refused?: () => void;
  /**
   * The refresh that the answer to the request started, yes or no. What was read for that refresh or a later one is the
   * core's own word, and is shown as it is; what was read before it still has the item in the queue, and is not.
   */
  settled?: number;
}
export const leavingQueue = createStore<Readonly<Record<string, Leaving>>>({});

/** The refresh each answer was asked in. One that has none counts as read before everything. */
const askedIn = new WeakMap<object, number>();
/** A read whose answer is marked with the refresh it was asked in. */
export function stamped<T extends object>(read: Promise<T>): Promise<T> {
  const at = refresh.get();
  return read.then((answer) => (askedIn.set(answer, at), answer));
}
/** An answer changed by hand (a press shown before the core answers) is still the answer it was made from. */
export function sameRead<T extends object>(next: T, from: object | undefined): T {
  const at = from && askedIn.get(from);
  if (at !== undefined) askedIn.set(next, at);
  return next;
}

/** Whether `id` is shown as out of the queue, whatever `read` (the answer it is drawn from) says. */
export function leftQueue(id: string, read: object | undefined, list: Readonly<Record<string, Leaving>> = leavingQueue.get()): boolean {
  const entry = list[id];
  if (!entry) return false;
  return entry.settled === undefined || ((read && askedIn.get(read)) ?? -1) < entry.settled;
}
/** Items as they are shown: those leaving the queue are out of it. `read` is the answer the items were drawn from. */
export function withLeaving<T extends { id: string; in_queue?: boolean }>(items: readonly T[], read: object | undefined, list: Readonly<Record<string, Leaving>>): T[] {
  let changed = false;
  const next = items.map((i) => (i.in_queue && leftQueue(i.id, read, list) ? ((changed = true), { ...i, in_queue: false }) : i));
  return changed ? next : (items as T[]);
}
/** One item as it is shown. */
export function useLeft<T extends { id: string; in_queue?: boolean }>(item: T | undefined): T | undefined {
  const list = useStore(leavingQueue);
  return useMemo(() => (item && item.in_queue && leftQueue(item.id, item, list) ? { ...item, in_queue: false } : item), [item, list]);
}
/** A daily digest as it is shown: a line of the rest whose item is leaving the queue says the item's mark, not the queue. */
export function useRestLeft<R extends { item_id: string; signal?: string | null; in_queue?: boolean; can_restore?: boolean }, D extends { rest: R[] }>(digest: D | undefined): D | undefined {
  const list = useStore(leavingQueue);
  return useMemo(() => {
    if (!digest || !digest.rest.some((r) => r.in_queue && leftQueue(r.item_id, digest, list))) return digest;
    return { ...digest, rest: digest.rest.map((r) => (r.in_queue && leftQueue(r.item_id, digest, list) ? { ...r, in_queue: false, can_restore: !!r.signal } : r)) };
  }, [digest, list]);
}
/**
 * The queue as it is shown: read from the core, without the entries that are leaving it. `ask`: the read, for a page
 * that asks something more with it (an entry's page: what there is of an item that is not in the queue); `key`: what
 * that read depends on.
 */
export function useQueue<Q extends { entries: QueueEntry[] } = { entries: QueueEntry[] }>(tick: number, ask: () => Promise<Q> = api.queue as () => Promise<Q>, key?: string) {
  const list = useStore(leavingQueue);
  const queue = useLoad(() => stamped(ask()), [tick, key]);
  const read = queue.data;
  const data = useMemo(() => {
    if (!read || !read.entries.some((e: QueueEntry) => leftQueue(e.item_id, read, list))) return read;
    return { ...read, entries: read.entries.filter((e: QueueEntry) => !leftQueue(e.item_id, read, list)) };
  }, [read, list]);
  return { ...queue, data };
}

const drop = (id: string) =>
  leavingQueue.set((list) => {
    if (!(id in list)) return list;
    const { [id]: _gone, ...rest } = list;
    return rest;
  });
const change = (id: string, to: Partial<Leaving>) => leavingQueue.set((list) => (list[id] ? { ...list, [id]: { ...list[id], ...to } } : list));

/**
 * `id` was marked, and leaves the queue when `notice` goes. `marked`: whether the core took the mark. Called as soon as
 * the notice is said.
 */
export function leaveWithNotice(id: string, notice: number, marked: Promise<boolean>, after: () => void) {
  leavingQueue.set((list) => ({ ...list, [id]: { notice, marked, ready: false, turn: sessionTurn(), sent: false, after } }));
  const mine = (e: Leaving | undefined) => e?.notice === notice && !e.sent;
  void marked.then((ok) => {
    if (!mine(leavingQueue.get()[id])) return;
    // A mark the core refused: the item is as it was, in the queue with no mark, and has been said so.
    if (!ok) return drop(id);
    change(id, { ready: true });
    gone();
  });
}
/**
 * The item stays in the queue after all ("Undo", the way back, "Deep dive" pressed again): true when it was leaving and
 * nothing had been sent, so that there is nothing to ask of the queue. What was sent already is not taken back here.
 */
export function staysInQueue(id: string): boolean {
  const entry = leavingQueue.get()[id];
  if (!entry || entry.sent) return false;
  drop(id);
  return true;
}
/** `fn` is called if the core refuses to take `id`, which is leaving, out of the queue. */
export const whenLeaveRefused = (id: string, fn: () => void) => void (leavingQueue.get()[id]?.sent === false && change(id, { refused: fn }));
/** Something else is done with the item: what is left of an answered leaving no longer stands over what is shown. */
export function forgetLeft(id: string) {
  if (leavingQueue.get()[id]?.settled !== undefined) drop(id);
}

function send(id: string, entry: Leaving, last: boolean) {
  change(id, { sent: true });
  const answered = () => {
    change(id, { settled: refresh.get() + 1 });
    entry.after();
  };
  // `last`: the page may not be here for the answer. The request is one the browser sees through without the page.
  api.dequeue(id, last).then(answered, (err) => {
    // Refused, or never got there: the item is in the queue still, and that is what every read since the mark has
    // said. Nothing of the leaving is left to stand over them. It is taken off the list here and not when a later
    // read is drawn: a read that says the same again is not drawn again, and the page went on showing the item out
    // of the queue.
    const refused = leavingQueue.get()[id]?.refused;
    drop(id);
    entry.after();
    // Reading again puts back what the core really has: the item marked, and in the queue.
    sayError(err);
    refused?.();
  });
}
/** The notice that stands is not theirs any more: those go now. */
function gone() {
  const now = said.get()?.id;
  for (const id of Object.keys(leavingQueue.get())) {
    const entry = leavingQueue.get()[id];
    if (!entry || entry.sent || entry.notice === now || !entry.ready) continue;
    // Signed out, or in as someone else: nothing is sent for the one who was here.
    if (entry.turn !== sessionTurn()) drop(id);
    else send(id, entry, false);
  }
}
/**
 * The page goes behind something or away: what is leaving goes now, and its notice with it. "Undo" could no longer
 * keep what it says once the request is out, and a page that is put away may never hear of the notice's going.
 * An item whose mark has no answer yet waits for it: out of the queue with no mark is what it must never be.
 */
function leaves() {
  for (const id of Object.keys(leavingQueue.get())) {
    const entry = leavingQueue.get()[id];
    if (!entry || entry.sent || !entry.ready) continue;
    if (entry.turn !== sessionTurn()) {
      drop(id);
      continue;
    }
    send(id, entry, true);
    if (said.get()?.id === entry.notice) said.set(null);
  }
}

said.subscribe(gone);
// An answered leaving stands over what was read before its answer. Once the pages were told to read again after that,
// nothing of it is left to stand over.
refresh.subscribe(() => {
  const at = refresh.get();
  for (const [id, entry] of Object.entries(leavingQueue.get())) if (entry.settled !== undefined && at > entry.settled) drop(id);
});
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => void (document.visibilityState === "hidden" && leaves()));
  window.addEventListener("pagehide", leaves);
}
