// The status bar's line that says why there is no daily digest today: what it says, and everything it can say.
//
// internal-qa#145 (Project's ruling 7379744109 §3): beside the panel that line may not change the bar's height when it
// changes what it says. It changes in the very moment an analysis lands: past the time for the digest, the day's first
// analysis turns "No analysis today, so no daily digest" into "Today's daily digest is due: … writes it on its next
// visit", and the digest being written takes the sentence away. So the bar keeps room for the longest of them, and for
// that it has to know all of them. The status answer is enough: an assistant's name is in it, whichever of them writes
// the digest, so nothing more is asked of the core to know how much room to keep.
import type { Key } from "./i18n";
import type { Status } from "./types";

type Assistant = Status["assistants"][number];
/** A sentence of the dictionary and what is filled into it. */
export interface Saying {
  key: Key;
  vars?: Record<string, string>;
}

/** Every reason the core gives (`Status.no_digest_reason` in the contract). */
export const NO_DIGEST_REASONS = ["not_yet_time", "nothing_analysed", "no_assistant", "waiting_for_assistant"] as const satisfies readonly NonNullable<Status["no_digest_reason"]>[];

/**
 * Why there is no daily digest today, in one line that never says no assistant has come. `writer`: the assistant that
 * writes the digest, once it is known; the sentence names it instead of speaking of "an assistant" (QA #29).
 */
export function noDigestSaying(reason: Status["no_digest_reason"], writer: Assistant | null): Saying | null {
  if (!reason) return null;
  if (reason === "waiting_for_assistant" && writer) return { key: "status.no_digest.waiting_for", vars: { name: writer.name } };
  return { key: `status.no_digest.${reason}` };
}

/**
 * Everything that line can say on this account: the four reasons as they are, and the one that names the writer with
 * each assistant's name in it. Whatever `noDigestSaying` gives for these assistants is one of them.
 */
export function everyNoDigestSaying(assistants: Assistant[]): Saying[] {
  return [
    ...NO_DIGEST_REASONS.map((reason): Saying => ({ key: `status.no_digest.${reason}` })),
    ...assistants.map((a): Saying => ({ key: "status.no_digest.waiting_for", vars: { name: a.name } })),
  ];
}
