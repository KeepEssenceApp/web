// Fixed keys on "Settings › Devices" (web#434): what the page works out from what the core lists. Nothing here touches
// the page or the clipboard.
import { KEY_NOTES, NOTE_ADDRESS, type NoteKind } from "./i18n/key-note";
import type { Key, KeySwitches, Lang } from "./types";

/** The keys that open something: not revoked, and not a device connected earlier whose credential has run out. */
export const workingKeys = (keys: readonly Key[]) => keys.filter((k) => !k.revoked_at && !k.expired);

/**
 * The key that is selected when the page opens: the one used last; with none used yet, the first the core lists (the
 * newest). Null with no key that works.
 */
export function defaultKey(keys: readonly Key[]): Key | null {
  let best: Key | null = null;
  for (const k of workingKeys(keys)) {
    if (!best) best = k;
    else if (k.last_used_at && (!best.last_used_at || Date.parse(k.last_used_at) > Date.parse(best.last_used_at))) best = k;
  }
  return best;
}

/** Which note goes with a key: by its kind, and for an analyzer key by whether such a key may delete an item here. */
export const noteKindOf = (kind: Key["kind"], switches: Pick<KeySwitches, "analyzer_key_delete">): NoteKind =>
  kind === "writer" ? "writer" : switches.analyzer_key_delete ? "analyzer" : "analyzer_no_delete";

/**
 * The note, to the letter. Its address is this deployment's: on keepessence.app that is the address it was written
 * with; anywhere else (a deployment of one's own) the page's own `/mcp` stands in its place, and nothing else changes.
 */
export function noteOf(kind: NoteKind, lang: Lang, origin: string): string {
  const mine = `${origin}/mcp`;
  return mine === NOTE_ADDRESS ? KEY_NOTES[kind][lang] : KEY_NOTES[kind][lang].replace(NOTE_ADDRESS, mine);
}

/** What was done last, of the things the line "Last used: …" has words for. Copying the key is not one: the user did that, here. */
export const LAST_DID = ["read", "analyze", "save", "edit", "delete", "mark", "clear_thread", "attach"] as const;
export type LastDid = (typeof LAST_DID)[number];

/**
 * The line under a key: who came last, what they did and when. Null for a key that was never used. Who and what are
 * each left out when the core has none, or none this page has words for.
 */
export function lastUseOf(k: Pick<Key, "last_used_at" | "last_used_by" | "last_action">): { by: string | null; did: LastDid | null; at: string } | null {
  if (!k.last_used_at) return null;
  const did = (LAST_DID as readonly string[]).includes(k.last_action ?? "") ? (k.last_action as LastDid) : null;
  return { by: k.last_used_by?.trim() || null, did, at: k.last_used_at };
}

/** Whether a key that works already has this name (compared as the core keeps names: trimmed). Told, never refused. */
export const nameTaken = (keys: readonly Key[], name: string) => {
  const n = name.trim();
  return n !== "" && workingKeys(keys).some((k) => k.name.trim() === n);
};

/** The longest name a key made here may have (`key_name_max_chars`). */
export const KEY_NAME_MAX = 40;
