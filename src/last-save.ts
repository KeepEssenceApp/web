// The line at the top of Today about what became of the account's last save (web#224). It reads `Device.last_save`
// (spec#43): the last final answer the core gave a device on the way of a save. The save was pressed somewhere else (the
// share sheet, the shortcut), and whoever has notifications off was told nothing there: this line is what they see first
// when they open Today.
//
// Which device: the one whose `last_save.at` is the latest among the account's clients, NOT counting this browser's own
// (`this_device`): what this browser saved was answered on this page when it was saved.
// When: `saved`, `duplicate` and `attached` (web#234: a picture was added to the item saved last, spec#44) only when
// Today is opened within 10 minutes of the answer, and once (the page records the `at` as it shows the line); `refused` within 24 hours, until "Got it" is pressed, which records the `at` too. A value
// this page does not know (a `result`, a `kind` or a `reason` added later, or a `refused` without a `reason`) gets the
// one sentence that claims nothing, and is held to the rule of `refused`, the longer one: it asks the reader to look.
//
// What this line cannot say (web#224): a save whose request never reached the core (no network, the system's box
// answered "don't allow", a credential that no longer holds) wrote no `last_save`; and a refusal followed by a save of
// something else is covered by the later one, since only the latest is kept.
//
// While the assistants are in trouble `saved` is not said, and counts as shown (web#282, `sayLastSave` below).
import type { Device, ItemKind, LastSave } from "./types";

export const DONE_FOR_MS = 10 * 60000;
export const REFUSED_FOR_MS = 24 * 3600000;

const KINDS: readonly string[] = ["link", "text", "image", "file"] satisfies ItemKind[];
/** The sentence for each reason a save was refused for. Three reasons a reader cannot tell apart share one. */
const WHY: Record<string, LastSaveWhy> = {
  no_room: "no_room",
  too_large: "too_large",
  bad_address: "bad_address",
  file_gone: "upload",
  file_pending: "upload",
  wrong_type: "upload",
  invalid: "invalid",
  unsupported: "unsupported",
};
export type LastSaveWhy = "no_room" | "too_large" | "bad_address" | "upload" | "invalid" | "unsupported";

export type LastSaveLine =
  /** Quiet, nothing to press, shown once. */
  | { at: string; says: "saved" | "duplicate"; kind: ItemKind }
  /** As quiet as `saved`, by the same rule (web#234). Its sentence names no kind, so the line reads none. */
  | { at: string; says: "attached" }
  /** Stays until "Got it". `no_room` alone has a second thing to press, which leads to Account. */
  | { at: string; says: "refused"; kind: ItemKind; why: LastSaveWhy }
  /** A value this page does not know: stays until "Got it". */
  | { at: string; says: "unknown" };

/** The quiet lines: good news, nothing to press, shown once. */
export const isQuiet = (line: LastSaveLine): line is Extract<LastSaveLine, { says: "saved" | "duplicate" | "attached" }> =>
  line.says === "saved" || line.says === "duplicate" || line.says === "attached";

const time = (v: unknown) => (typeof v === "string" ? Date.parse(v) : NaN);

/** The last save of the account as this browser may speak of it: the latest one, not counting this browser's own device. */
export function lastSaveElsewhere(devices: readonly Device[]): LastSave | null {
  let found: LastSave | null = null;
  for (const d of devices) {
    if (d.this_device) continue;
    const s = d.last_save;
    if (!s || Number.isNaN(time(s.at))) continue;
    if (!found || time(s.at) > time(found.at)) found = s;
  }
  return found;
}

/**
 * The line to show, or null for none. `handled` is the `at` this browser has already shown (`saved`, `duplicate`, `attached`) or
 * was told "Got it" for; `showing` is the `at` of the line on the page now, which stays while the page does.
 */
export function lastSaveLine(devices: readonly Device[] | undefined, now: number, handled: string | null, showing: string | null = null): LastSaveLine | null {
  const s = devices ? lastSaveElsewhere(devices) : null;
  if (!s) return null;
  const kind = KINDS.includes(s.kind) ? (s.kind as ItemKind) : null;
  const why = s.result === "refused" && typeof s.reason === "string" && Object.hasOwn(WHY, s.reason) ? WHY[s.reason] : null;
  const line: LastSaveLine =
    kind && (s.result === "saved" || s.result === "duplicate") ? { at: s.at, says: s.result, kind }
    : s.result === "attached" ? { at: s.at, says: "attached" }
    : kind && why ? { at: s.at, says: "refused", kind, why }
    : { at: s.at, says: "unknown" };
  const done = isQuiet(line);
  if (s.at === handled && !(done && s.at === showing)) return null;
  // A clock of this browser that is behind the core's makes the age negative: that is not "too old".
  const age = now - time(s.at);
  if (age > (done ? DONE_FOR_MS : REFUSED_FOR_MS) && s.at !== showing) return null;
  return line;
}

/** What the page does with a line: says it; leaves it unsaid and counts it as shown; or waits, neither said nor counted. */
export type LastSaveSaid = "say" | "unsaid" | "wait";

/**
 * Whether a line is said (web#282, KE v2 用户体验 c7676979305). `trouble`: the assistants are in trouble (a phone has
 * the row for it under Today's title, a wider screen its red bar; `assistantTrouble`), or null while no status has
 * answered yet.
 * - `saved` is left unsaid while they are. The row says itself that what is saved is kept, and the item just saved is
 *   the first card of the list: the sentence would say it a third time, and on a small phone it cost a whole card.
 *   It counts as shown all the same, so it does not come once the trouble is over. Until the status has answered it
 *   is not known which of the two it is, and the sentence waits: said and then taken away, it would move the list twice.
 * - Every other line is said as before, at its place: `duplicate` and `attached` put no new card at the top of the
 *   list, so without the sentence the save would look lost; a refusal and the sentence that claims nothing ask the
 *   reader to do something.
 * A screen of any width goes by this, so that a phone and a desk do not say different things of the same save.
 */
export function sayLastSave(line: LastSaveLine, trouble: boolean | null): LastSaveSaid {
  if (line.says !== "saved") return "say";
  return trouble === null ? "wait" : trouble ? "unsaid" : "say";
}

const KEY = "ke.last_save.handled";
/** The `at` of the last save this browser has shown or was told "Got it" for. Kept on this device only. */
export function handledLastSave(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function keepHandledLastSave(at: string) {
  try {
    localStorage.setItem(KEY, at);
  } catch {
    // Nowhere to keep it: the line is shown again at the next opening, which says nothing untrue.
  }
}
