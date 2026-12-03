// Where an item is found after the user marks it "seen" or "not interested" (internal-qa#145, F14–F16).
//
// The sentence said about the mark names the group the item is in from then on, and the name can be pressed: the group
// opens and the item's row is brought into view (`shown.ts`). Before, the sentence only said "Marked seen.": the card was
// gone from where it was pressed and nothing said where to.
//
// Only a list that is on the screen and holds the item knows the answer: Today's list for an item no daily digest has
// taken yet ("Handled today"), a daily digest for an item of its own ("The rest"). The item's own page does not: the
// core does not say which of the two an item is in. So the lists answer, with the functions here, and when none does
// (the item's page on a narrow screen, an item opened beside Notes, an item that is not in the list it is open beside)
// the sentence names no group, as before.
import type { Key } from "./i18n";
import type { Digest, Item, Signal } from "./types";

/** `handled`: "Handled today", on Today. `rest`: "The rest", in a daily digest. */
export type Group = "handled" | "rest";
/** What a list says of one of its items that is about to be marked. */
export interface Found {
  group: Group;
  /** False when the item is in that group already: the mark changes what its line says, the item does not move. */
  moved: boolean;
}

/** Today's list: an analysed item that is marked is among "Handled today"; one marked or queued before is there already. */
export function inToday(items: readonly Item[] | undefined, id: string): Found | null {
  const item = items?.find((i) => i.id === id);
  if (!item || !item.analysis) return null;
  return { group: "handled", moved: !(item.signal || item.in_queue) };
}

/** A daily digest: a marked item of it is in "The rest"; a line of the rest stays there. A line whose item was deleted is not answered for. */
export function inDigest(digest: Pick<Digest, "worth" | "rest"> | undefined, id: string): Found | null {
  if (!digest) return null;
  if (digest.worth.some((w) => w.item_id === id && w.available !== false)) return { group: "rest", moved: true };
  if (digest.rest.some((r) => r.item_id === id && r.available !== false)) return { group: "rest", moved: false };
  return null;
}

/** The group's name, as the group's own heading and the term table write it. */
export const groupName = (group: Group) => (group === "handled" ? "rest.handled" : "digest.rest");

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
