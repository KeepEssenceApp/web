// The iPhone shortcut that saves by itself as a device of the account (internal-qa#132; `ios/build.py`, out up to
// r7.5) asks for its save-only permission once, by opening /approve?code=…&from=shortcut&name=…. After "Allow"
// its owner runs it once more in the Shortcuts app, from its card: it then reads the save and the short code it kept
// in its own files, picks up its credential and finishes that save. The page hands the shortcut nothing and runs
// nothing by a name: the name a shortcut gets in the library is the name of the file it was added from, and a second
// download gets a number, so an address with the name the shortcut says finds nothing there (internal-qa#196
// c7787813767). The name is only said, in the sentence that tells which card to tap, and only when it is one of ours.
import { SHORTCUT_NAME, SHORTCUT_NAMES } from "./i18n/shortcut";
import type { DeviceCodeRequest, Tier } from "./types";

export { shortcutText } from "./i18n/shortcut";

/** The name to say: the one the shortcut gave, if it is ours; ours otherwise. */
export const shortcutName = (asked: string | null | undefined) => (asked && SHORTCUT_NAMES.test(asked) ? asked : SHORTCUT_NAME);

/**
 * Whether the approval page is the short one: it asks "was that you, just now, on this iPhone?" and
 * shows no short code to compare and no tier to pick. Only when all three hold: the page was opened
 * by the shortcut (`from=shortcut` in the address), the core says the one asking is the shortcut, and
 * the core says it asked for save-only. The address alone never decides it: what the core answers does.
 */
export const simpleApproval = (fromShortcut: boolean, asked: Pick<DeviceCodeRequest, "client" | "requested_tier"> | null | undefined): boolean =>
  fromShortcut && !!asked && asked.client === "shortcut" && asked.requested_tier === "save";

/** What "Allow" on the short page gives, whatever the page holds: save-only. */
export const SIMPLE_TIER: Tier = "save";

/**
 * The shortcut's build number, as it says it in the address of the approval page (`v=706`): the `seq` of
 * `public/ios/latest.json` (r7.5 is 705, r7.6 is 706), a whole number, so that a later 7.10 is not taken for less than
 * 7.6. The shortcuts before r7.6 say none. Only three to five digits are a number here; anything else (`7.6`, `abc`,
 * nothing at all) is no build.
 */
export const shortcutBuild = (v: string | null | undefined): number | null => (v && /^\d{3,5}$/.test(v) ? Number(v) : null);

/** The first build that keeps what is not saved yet in a queue and saves it along with the next thing saved (r7.6). */
export const QUEUES_FROM_BUILD = 706;

/**
 * What the route from the shortcut says of a code that was answered already or is too old. Nothing is lost either way,
 * what is saved is in Today, and a button leads there; what differs is how what is not saved yet gets in:
 * - "queued": it goes in with the next thing saved. True of a shortcut that keeps it in a queue (`QUEUES_FROM_BUILD` on).
 * - "again": save it again the way it was saved. True of the shortcuts before that (every phone today), which stop
 *   another save while one is unfinished and finish it when the same thing is given again: the same link shared, or for
 *   a kept screen the back of the phone tapped again.
 * The build only picks the sentence. It is no part of `simpleApproval` and gives nothing.
 */
export type ExpiredWords = "queued" | "again";
export const expiredWords = (build: number | null): ExpiredWords => (build !== null && build >= QUEUES_FROM_BUILD ? "queued" : "again");
