// Where an item is found after the user marks it "seen" or "not interested" (internal-qa#145, F14–F16).
//
// The sentence said about the mark names the group the item is in from then on, and the name can be pressed: the group
// opens and the item's row is brought into view (`shown.ts`). Before, the sentence only said "Marked seen.": the card was
// gone from where it was pressed and nothing said where to.
//
// Only a list that is on the screen and holds the item knows the answer, and only a daily digest has such a group now
// ("The rest"). Today used to have one too ("Handled today"), and has a line "Handled" again (web#368), under which a
// marked item goes once the sentence about its mark has gone: while the sentence stands the item is still where it was
// pressed, so Today names no group and the sentence about a mark made there is the plain one. The item's own page does not know either: the core does not say whether an item is in a digest. So the digest
// answers, with the function here, and when no list does the sentence names no group, as before.
import type { Key } from "./i18n";
import type { Digest, Signal } from "./types";

/** `rest`: "The rest", in a daily digest. */
export type Group = "rest";
/** What a list says of one of its items that is about to be marked. */
export interface Found {
  group: Group;
  /** False when the item is in that group already: the mark changes what its line says, the item does not move. */
  moved: boolean;
}

/** A daily digest: a marked item of it is in "The rest"; a line of the rest stays there. A line whose item was deleted is not answered for. */
export function inDigest(digest: Pick<Digest, "worth" | "rest"> | undefined, id: string): Found | null {
  if (!digest) return null;
  if (digest.worth.some((w) => w.item_id === id && w.available !== false)) return { group: "rest", moved: true };
  if (digest.rest.some((r) => r.item_id === id && r.available !== false)) return { group: "rest", moved: false };
  return null;
}

/**
 * Whether a line of the rest says what the user did with its item: a mark, or a place in the deep-dive queue. The part
 * "worth a deep dive" with nothing in it says "all dealt with" only then (ticket 999): its lines may have left with
 * their items instead, or the day never had one, and then the user dealt with nothing. A line whose item is gone
 * says nothing of a mark it had, so it does not count.
 */
export const dealtWithInRest = (digest: Pick<Digest, "rest">) =>
  digest.rest.some((r) => r.available !== false && (!!r.in_queue || r.signal === "not_interested" || r.signal === "seen"));

/** The group's name, as the group's own heading and the term table write it. */
export const groupName = (_group: Group) => "digest.rest" as const;

/** The sentence about a mark: it names the group when a list answered, and is the plain one from before when none did. */
export const markSentence = (signal: Signal, found: Found | null) =>
  found ? (`today.${signal}_${found.moved ? "moved" : "stays"}` as const) : (`today.${signal}_done` as const);

/** Stands where the group's name goes while the sentence is put together, so that where the name is can be read off. */
const HOLE = "\uE000";

/**
 * What is said about a mark: the sentence, and where in it the group's name stands (`place`), which is where it is
 * pressed. `t` is the interface's dictionary.
 */
export function markWords(signal: Signal, found: Found | null, t: (key: Key, vars?: Record<string, string>) => string) {
  if (!found) return { text: t(markSentence(signal, null)), place: null };
  const label = t(groupName(found.group));
  const frame = t(markSentence(signal, found), { group: HOLE });
  const at = frame.indexOf(HOLE);
  return { text: frame.replace(HOLE, label), place: at < 0 ? null : { label, at } };
}
