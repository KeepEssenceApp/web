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
 * What the route from the shortcut says of a code that was answered already or is too old: what is saved is in Today or
 * in a daily digest, a button leads to each, and what is in neither is saved again. The two kinds have a key each and,
 * since 2026-12-06, the same words: from r7.6 on a refusal given on another page takes what waited off the phone, so
 * "it goes in with the next thing saved" was not true of every such page. What the phone does still differs:
 * - "queued": a shortcut that keeps what is not saved yet in a queue (`QUEUES_FROM_BUILD` on).
 * - "again": the shortcuts before that (every phone today), which stop another save while one is unfinished and finish
 *   it when the same thing is given again: the same link shared, or for a kept screen the back of the phone tapped again.
 * The build only picks the key. It is no part of `simpleApproval` and gives nothing.
 */
export type ExpiredWords = "queued" | "again";
export const expiredWords = (build: number | null): ExpiredWords => (build !== null && build >= QUEUES_FROM_BUILD ? "queued" : "again");

/**
 * Whether the shortcut says, in the address of the approval page, that the phone also holds things this page does not
 * decide (`keep=1`, web#148). From r7.6 on a refusal takes off the phone only what waits for this very answer; what the
 * phone kept while it had its permission, and what an r7.5 left behind, stays there and goes in the next time "Allow"
 * is pressed. Only the phone knows whether it holds any, and it says so the way it says `v`. Only the literal `1` is
 * "keeps some": not said, `0`, `true`, `01`, ` 1` and anything else are "keeps none".
 * It only picks words on the refusing side of the short page. It is no part of `simpleApproval` and gives nothing.
 */
export const keepsSome = (keep: string | null | undefined): boolean => keep === "1";

/**
 * What the short page says of a refusal: in the small line under "Refuse" before it is pressed, and in the sentence
 * once it was.
 * - "before": a shortcut before r7.6 (every phone today). It keeps what was being saved and stops other saves until
 *   that is saved again the same way, which leads back to this page. No small lines.
 * - "all": r7.6 on, and the address says no `keep`: nothing that waited on the phone when the page was opened is saved.
 * - "some": r7.6 on, with `keep=1`: some of it is not saved, the rest stays and goes in at the next "Allow".
 * `keep` from a shortcut that says no build of r7.6 or later is not listened to: those shortcuts do not say it.
 */
export type RefusedWords = "before" | "all" | "some";
export const refusedWords = (build: number | null, keep: boolean): RefusedWords => (build !== null && build >= QUEUES_FROM_BUILD ? (keep ? "some" : "all") : "before");

/**
 * The small line under each of the short page's two buttons, by the words of a refusal: what pressing that button does
 * to what waits on the phone. None for a shortcut before r7.6. The line under "Allow" is the same for "all" and "some".
 */
export const choiceNotes = (refusal: RefusedWords) =>
  refusal === "before" ? null : ({ allow: "approve.shortcut_allow_note", refuse: refusal === "some" ? "approve.shortcut_refuse_note_keep" : "approve.shortcut_refuse_note" } as const);

/**
 * Which sentence the short page says for a press it did not carry out, because it took a newer address at that moment
 * (user experience, web#148 c7450971087; cto, web#155 c7450983824). It goes by what is under the two buttons once the
 * page has changed, not by the build:
 * - "refuse": "Refuse" was pressed, the words of a refusal changed with the address, and of the two small lines only the
 *   one under "Refuse" is another one. The sentence sends the reader to that line.
 * - "both": "Refuse" was pressed, those words changed, and more than that one line is new (both lines appeared, or the
 *   one under "Allow" changed too). The sentence sends the reader to what is under both buttons.
 * - "plain": everything else, which is "Allow" pressed, the words of a refusal unchanged, a page that has no small
 *   lines after the change (there is nothing to send the reader to), and the full page. It asks for the press once more.
 * `was`: the words of a refusal the page had when the button was pressed; `now`: the ones it has after the change.
 */
export type UpdatedWords = "plain" | "refuse" | "both";
export const updatedWords = (button: "allow" | "refuse", was: RefusedWords, now: RefusedWords, short = true): UpdatedWords => {
  if (button !== "refuse" || was === now || !short) return "plain";
  const [before, after] = [choiceNotes(was), choiceNotes(now)];
  if (!after) return "plain";
  const [allow, refuse] = [before?.allow !== after.allow, before?.refuse !== after.refuse];
  return refuse && !allow ? "refuse" : allow || refuse ? "both" : "plain";
};

/**
 * What the core has said of the code since a press was dropped. The page asks once (`press` in pages/Approve.tsx):
 * - "asking": nothing yet; the one reading is on its way.
 * - "waits": the code is still there to be answered.
 * - "unknown": nothing the page can go by: too many asks, no connection, or no answer in the time the page waits.
 * A code that is not there any more is no state of this: the page then is the one that says it cannot be used.
 */
export type DroppedRead = "asking" | "waits" | "unknown";

/**
 * What the short page does about a dropped press, from the sentence that is the press's own (`updatedWords`) and what
 * the core has said since (user experience, 2026-12-06, after reading web#148 c7452145640):
 * - `words`: which sentence it says. While the core is being asked, the plain one whatever was pressed: what is shown
 *   before the answer is back must be true whatever the answer is. After that, the press's own.
 * - `still`: whether that sentence says that what was waiting is still there. Only when the core has said that the
 *   code still waits. Without that the page says the press's own sentence short of that half: it cannot know.
 * - `holds`: whether neither button takes a press. While the core is being asked about a "Refuse" whose effect has
 *   changed: the plain sentence asks for the press once more, and a "Refuse" given on it would be carried out under
 *   words the reader has not been sent to yet. Every other dropped press holds the buttons for the quiet second only.
 */
export const afterDrop = (own: UpdatedWords, read: DroppedRead): { words: UpdatedWords; still: boolean; holds: boolean } => ({
  words: read === "asking" ? "plain" : own,
  still: read === "waits" && own !== "plain",
  holds: read === "asking" && own !== "plain",
});
