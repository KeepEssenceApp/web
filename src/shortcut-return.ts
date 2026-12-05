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
