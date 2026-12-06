// The iPhone shortcut (internal-qa#132) asks for its save-only permission once, by opening
// /approve?code=…&from=shortcut&name=…. After "Allow" the page runs the shortcut back, which
// picks up its own credential and saves the link it was given. The page only ever runs back a
// shortcut whose name is one of ours, and only ever passes it the public short code.
import { SHORTCUT_NAME, SHORTCUT_NAMES } from "./i18n/shortcut";
import type { DeviceCodeRequest, Tier } from "./types";

export { shortcutText } from "./i18n/shortcut";

/** The name to run back: the one the shortcut gave, if it is ours; ours otherwise. */
export const shortcutName = (asked: string | null | undefined) => (asked && SHORTCUT_NAMES.test(asked) ? asked : SHORTCUT_NAME);

export const shortcutReturnUrl = (name: string, code: string) =>
  `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(`keepessence-approve:${code}`)}`;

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

/**
 * Whether the shortcut says, in the address of the approval page, that it comes again (`again=1`, web#134): this phone
 * was allowed before, that permission is no longer good (the device was removed from the list, or was not used for 90
 * days), and the next save opens this page once more with no box of the shortcut's own before it. The shortcut says it
 * from r7.6 on, in the same way it says `v`. Only the literal `1` is "again": not said, `0`, `true`, `01`, ` 1` and
 * anything else are the first time.
 * It only picks words: on the short page the sentence above the buttons, and whether the small line under them is
 * there; and, once what was being saved is in, which sentence the page that says "saved" has about from now on (only
 * its second half: that reader was told the first half the last time, and was interrupted all the same). It is no part
 * of `simpleApproval`, makes no page short, and gives nothing.
 */
export const comesAgain = (again: string | null | undefined): boolean => again === "1";
