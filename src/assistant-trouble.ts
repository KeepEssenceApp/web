// What a phone says of the assistants now that the status bar is not on every page (web#282): whether they are in
// trouble, where "take a look" leads, and which one line, if any, stands under Today's title.
import type { Status } from "./types";

/**
 * Something will be lost: items are waiting and nobody is coming for them. No assistant is working or came lately, and
 * none was just connected and is expected on its first visit. It is the rule the status bar turns red by, unchanged;
 * with nothing waiting there is no trouble, whoever has or has not come.
 */
export function assistantTrouble(s: Status | null | undefined): boolean {
  if (!s) return false;
  const active = s.assistants.some((a) => a.state === "working" || a.state === "recent");
  const expected = s.assistants.some((a) => a.state === "never");
  return s.waiting > 0 && !active && !expected;
}

/** Where "take a look" leads: with no assistant connected at all, the page that connects one; else the list of them. */
export const troubleHref = (s: Status): string => (s.assistants.length === 0 ? "/assistants/connect" : "/assistants");

/**
 * The assistant the trouble is about, by its id: the one that holds the analysis role, since what waits waits for an
 * analysis. Null without trouble, and when nobody holds the role or the one that does is not on the list.
 */
export function troubledAssistant(s: Status | null | undefined, analysis: string | null | undefined, ids: readonly string[]): string | null {
  return assistantTrouble(s) && analysis && ids.includes(analysis) ? analysis : null;
}

type Reason = NonNullable<Status["no_digest_reason"]>;
/** Today's daily digest is due and is not there: its hour has passed. Before that hour none is missing. */
export type DueReason = Exclude<Reason, "not_yet_time">;

export type TodayLine =
  | { kind: "trouble"; href: string }
  /** `n`: how many items the unread daily digest has. */
  | { kind: "digest"; n: number | null }
  | { kind: "no_digest"; reason: DueReason }
  | null;

/**
 * The one line under Today's title on a phone, or none. Most of the time there is none. One at a time, in this order:
 * 1. the assistants are in trouble;
 * 2. today's daily digest is due and is not there: why, in the sentence the status bar had for it. An older digest
 *    still unread does not take this line's place: the dot on the digest's entry says that one is waiting;
 * 3. the latest daily digest is unread, once it is known how many items it has (`unread`; null until then).
 */
export function todayLine(s: Status | null | undefined, unread: number | null): TodayLine {
  if (!s) return null;
  if (assistantTrouble(s)) return { kind: "trouble", href: troubleHref(s) };
  if (s.no_digest_reason && s.no_digest_reason !== "not_yet_time") return { kind: "no_digest", reason: s.no_digest_reason };
  if (unread !== null) return { kind: "digest", n: unread };
  return null;
}
