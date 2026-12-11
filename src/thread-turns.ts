// The conversation about an item that the core keeps: what the page shows while a question is on its way, what the
// core's answer to a question means, and the sentence under an answer. No page and no browser here, so that it can be
// checked on its own.
import type { ThreadAnswer, ThreadTurn } from "./types";

/**
 * A question the page has sent (or a question it has asked again) while the request for it has not come back: the core
 * holds that request until the answer is there.
 */
export interface InFlight {
  turn_id: string;
  /** Which asking of the question this is: 1 for a new question, one more than the turn had for one asked again. */
  attempt: number;
  question: string;
  /** The last turn the page had seen when it asked (null: none). */
  after: string | null;
}

const waiting = (f: InFlight, question: string): ThreadTurn => ({ id: f.turn_id, question, attempt: f.attempt, status: "pending", answer: null, failure: null, note_id: null });

/**
 * The turns as the page shows them: the core's, and the question on its way as a waiting turn for as long as the core's
 * turns do not have it (a new question is shown at once, at the end; one asked again is shown as waiting in its place).
 */
export function shownTurns(turns: ThreadTurn[], sending: InFlight | null): ThreadTurn[] {
  if (!sending) return turns;
  const at = turns.findIndex((t) => t.id === sending.turn_id);
  if (at < 0) return [...turns, waiting(sending, sending.question)];
  return turns[at].attempt < sending.attempt ? turns.map((t, i) => (i === at ? waiting(sending, t.question) : t)) : turns;
}

/**
 * Whether what the core said already knows of the question on its way. An answer the core gave before it had the
 * question (a read that crossed the send) is not put in the place of what the page shows.
 */
export function hasCaughtUp(turns: ThreadTurn[], sending: InFlight | null): boolean {
  return !sending || turns.some((t) => t.id === sending.turn_id && t.attempt >= sending.attempt);
}

/**
 * Whether the conversation the core returned holds the question that was sent. A 200 alone does not say so: the
 * conversation may have been started anew elsewhere while the answer was awaited, and then the question is not in it.
 */
export function holds(turns: ThreadTurn[], sent: Pick<InFlight, "turn_id" | "attempt">): boolean {
  return turns.some((t) => t.id === sent.turn_id && t.attempt >= sent.attempt);
}

/**
 * A question's request failed, with this status (0 or none: it got no answer). Whether that leaves open what the core
 * did with the question: it does unless the status is a 4xx, which is the core's own word that the question was not
 * taken. A request that was cut, and a 5xx (a gateway's 502 while the core changes over), say nothing of it: the core
 * may have recorded the question, and goes on answering it (project#8 c7567717741).
 */
export function unknownOutcome(status: number | undefined): boolean {
  return status === undefined || status < 400 || status >= 500;
}

export interface ReadAgain<T> {
  /** One read of the conversation. */
  read: () => Promise<T>;
  /** Whether a failed read says the item is gone. */
  gone: (err: unknown) => boolean;
  /** Asked after each failed read: there is no use reading on. */
  enough: () => boolean;
  /** How long after a failed read the next one is made. */
  everyMs: number;
  /** For how long, from the start, a failed read is followed by another. 0: one read only. */
  forMs: number;
  now?: () => number;
  pause?: (ms: number) => Promise<void>;
}

/**
 * The conversation read again after a request about it failed: what the read gave, "gone" when a read says the item is
 * gone, or null when it could not be read. A read that fails is made again `everyMs` later, as long as the next one
 * would still start within `forMs` of the beginning and `enough` does not say otherwise.
 */
export async function readAgain<T>(o: ReadAgain<T>): Promise<T | "gone" | null> {
  const now = o.now ?? Date.now;
  const pause = o.pause ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const until = now() + o.forMs;
  for (;;) {
    try {
      return await o.read();
    } catch (err) {
      if (o.gone(err)) return "gone";
    }
    if (o.enough() || now() + o.everyMs > until) return null;
    await pause(o.everyMs);
    if (o.enough()) return null;
  }
}

type ReadKey = "ask.read" | "ask.read_item" | "ask.read_analysis" | "ask.read_deep_read" | "ask.read_rules" | "ask.read_preference" | "ask.read_notes" | "ask.sep";

/** What the assistant was given for an answer, in one sentence: always the item, then what else there was. `t` is the interface's own words. */
export function readSentence(read: ThreadAnswer["read"], t: (key: ReadKey, vars?: Record<string, string | number>) => string): string {
  const parts = [
    t("ask.read_item"),
    read.analysis ? t("ask.read_analysis") : "",
    read.deep_read ? t("ask.read_deep_read") : "",
    read.rules ? t("ask.read_rules") : "",
    read.preference ? t("ask.read_preference") : "",
    read.notes.length > 0 ? t("ask.read_notes", { n: read.notes.length, titles: read.notes.map((n) => n.title).join(t("ask.sep")) }) : "",
  ].filter(Boolean);
  return t("ask.read", { what: parts.join(t("ask.sep")) });
}

/**
 * The word on the way into an item's conversation: "continue" only when the core has said there is a turn in it. Not
 * known (not read yet, the read failed, nothing asked so far): the word for a first time.
 */
export function entryWord(thread: { turns: unknown[] } | null | undefined): "thread.open" | "thread.continue" {
  return thread && thread.turns.length > 0 ? "thread.continue" : "thread.open";
}
