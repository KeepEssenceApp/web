// The iPhone shortcut (internal-qa#132) asks for its save-only permission once, by opening
// /approve?code=…&from=shortcut&name=…. After "Allow" the page runs the shortcut back, which
// picks up its own credential and saves the link it was given. The page only ever runs back a
// shortcut whose name is one of ours, and only ever passes it the public short code.
import { SHORTCUT_NAME, SHORTCUT_NAMES } from "./i18n/shortcut";

export { shortcutText } from "./i18n/shortcut";

/** The name to run back: the one the shortcut gave, if it is ours; ours otherwise. */
export const shortcutName = (asked: string | null | undefined) => (asked && SHORTCUT_NAMES.test(asked) ? asked : SHORTCUT_NAME);

export const shortcutReturnUrl = (name: string, code: string) =>
  `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(`keepessence-approve:${code}`)}`;
