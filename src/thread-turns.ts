// The conversation about an item that the core keeps: what the page shows while a question is on its way, and who can be
// asked. No page and no browser here, so that it can be checked on its own.
import type { Assistant, ThreadTurn } from "./types";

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
  assistant: string;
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

/** An assistant the user made in the product: it carries the user's instructions for it. */
export const isMade = (a: Pick<Assistant, "instructions">): boolean => typeof a.instructions === "string";

/** Who can be asked about an item in the product: the built-in assistant first, then the assistants the user made, in the core's order. */
export function askable(assistants: Assistant[]): Assistant[] {
  return [...assistants.filter((a) => a.built_in && !isMade(a)), ...assistants.filter(isMade)];
}
