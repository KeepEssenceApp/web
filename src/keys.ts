// Fixed keys on "Settings › Devices" (web#434): what the page works out from what the core lists. Nothing here touches
// the page or the clipboard.
import { callerSaid } from "./browser-name";
import { KEY_NOTES, NOTE_ADDRESS, type NoteKind } from "./i18n/key-note";
import type { Key, KeyKind, KeySwitches, Lang } from "./types";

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
 * each left out when the core has none, or none this page has words for. Who came is as `callerSaid` shows it (web#631).
 */
export function lastUseOf(k: Pick<Key, "last_used_at" | "last_used_by" | "last_action">): { by: string | null; did: LastDid | null; at: string } | null {
  if (!k.last_used_at) return null;
  const did = (LAST_DID as readonly string[]).includes(k.last_action ?? "") ? (k.last_action as LastDid) : null;
  return { by: callerSaid(k.last_used_by), did, at: k.last_used_at };
}

/** Whether a key that works already has this name (compared as the core keeps names: trimmed). Told, never refused. */
export const nameTaken = (keys: readonly Key[], name: string) => {
  const n = name.trim();
  return n !== "" && workingKeys(keys).some((k) => k.name.trim() === n);
};

/**
 * A name the core refuses for a character in it (core v1.37.3, its `NOT_IN_A_NAME`), by the core's own rule: with the
 * blanks at its two ends taken off, it has a control character in it (Unicode Cc: a tab, a newline, NUL, U+0085, ...)
 * or a surrogate that is not half of a pair. A one-line field keeps a pasted tab, so such a name can be typed (web#572);
 * it is not sent, and the core's sentence for it is said at once. Nothing else is held back here: what the core does
 * not refuse yet is the core's to refuse.
 */
export const nameUnusable = (name: string) => /[\p{Cc}\p{Cs}]/u.test(name.trim());

/**
 * The key that was made since `before` was read, when the list has it: a key made here that works, of this kind and
 * with this name, that was not listed before (web#574: a request to make a key that got no answer). Null when the
 * list has none such; that is not "it was not made", the key may come a moment later.
 */
export const madeSince = (before: readonly Key[], now: readonly Key[], kind: KeyKind, name: string): Key | null =>
  workingKeys(now).find((k) => k.source === "key" && k.kind === kind && k.name.trim() === name.trim() && !before.some((b) => b.id === k.id)) ?? null;

/** The longest name a device connected earlier may have, as a device always could (`renameKey`). */
export const DEVICE_NAME_MAX = 60;
export const nameMaxOf = (k: Pick<Key, "source">) => (k.source === "key" ? KEY_NAME_MAX : DEVICE_NAME_MAX);

/**
 * Whether a key was not revoked, by a list read after a request to revoke it got no answer: the list has it, and not
 * as a revoked one. A key the list no longer has, or has as revoked (its record is still kept), was revoked.
 */
export const stillListed = (list: readonly Pick<Key, "id" | "revoked_at">[], id: string) => list.some((k) => k.id === id && !k.revoked_at);

/** How a key stands in the list: it works, its device ran out by idleness, or it was revoked and only its record is left. */
export const standingOf = (k: Pick<Key, "revoked_at" | "expired">): "works" | "expired" | "revoked" => (k.revoked_at ? "revoked" : k.expired ? "expired" : "works");

/** The keys in the order of the list: those that work or ran out as the core gives them, then the revoked ones. */
export const listedKeys = (keys: readonly Key[]) => [...keys.filter((k) => !k.revoked_at), ...keys.filter((k) => k.revoked_at)];

/** What is asked before a key is revoked: who used it last and when, that it was used, or that it never was. */
export function revokeAskOf(k: Pick<Key, "last_used_at" | "last_used_by">): { is: "never" } | { is: "used" } | { is: "used_by"; who: string; at: string } {
  if (!k.last_used_at) return { is: "never" };
  const who = callerSaid(k.last_used_by);
  return who ? { is: "used_by", who, at: k.last_used_at } : { is: "used" };
}

/** The actions a line of the record has words for. One with another action (added later) is not drawn. */
export const LINE_DID = ["read", "analyze", "save", "mark", "edit", "clear_thread", "attach", "delete", "copy", "blocked", "tried_after_revoke"] as const;
/** The two lines that are not a use of the key: it was refused, or it was sent after it was revoked (web#919). Their sentence has its own place for who came. */
export const LINE_REFUSED = ["blocked", "tried_after_revoke"] as const;
/**
 * A sentence with a place for who came, in the parts before and after that place. With no one to name, the place and
 * the space after it go, and a sentence that then begins with what was done begins with a capital.
 */
export function aroundWho(sentence: string, who: string | null | undefined): { before: string; who: string | null; after: string } {
  const at = sentence.indexOf("{who}");
  if (at < 0) return { before: "", who: null, after: sentence };
  const before = sentence.slice(0, at), rest = sentence.slice(at + "{who}".length);
  if (who) return { before, who, after: rest };
  const after = rest.replace(/^ /, "");
  return { before, who: null, after: before ? after : after.charAt(0).toUpperCase() + after.slice(1) };
}
/**
 * Who a line of the record says came, as `callerSaid` shows it: the same writing as the line "Last used: …" (web#631).
 * A copy is not a caller's: its line names the user's own device, by the name the user gave it, whole.
 */
export const lineWhoOf = (line: { action: string; client: string | null }) => (line.action === "copy" ? line.client?.trim() || null : callerSaid(line.client));
export const drawnLines = <L extends { action: string }>(lines: readonly L[]) => lines.filter((l) => (LINE_DID as readonly string[]).includes(l.action));

/** How many days back a day of the record is from today (both `YYYY-MM-DD`, the account's days). */
export const daysBack = (day: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);

/** The longest name a key made here may have (`key_name_max_chars`). */
export const KEY_NAME_MAX = 40;
