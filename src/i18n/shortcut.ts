// The iPhone shortcut's own words (internal-qa#132). A file of their own so that they do not
// touch the shared dictionaries, which another change is editing (web#53).
import { fill } from "./fill";
import { lang } from "./index";

/** The name the shortcut is published under; the approval page says how the card's name begins by it. */
export const SHORTCUT_NAME = "存入 KeepEssence";
/** The debug build's own name (r7): its approval names the debug build, not the daily one. */
export const SHORTCUT_DEBUG_NAME = "存入 KeepEssence 调试";
/** Our shortcut's names: the published one, the numbered test builds, and the debug build by its exact name. */
export const SHORTCUT_NAMES = /^(?:存入 KeepEssence(?: r\d{1,2})?|存入 KeepEssence 调试)$/;

// `allowed`, settled by user experience as it was drafted (web#417 c7792358247): what to do once "Allow" was
// pressed, now that the page no longer runs the shortcut back by its name. It is put together from settled phrases:
// how the card is told (`install.help_empty`), the tap (`install.connect_next`) and that the shortcut carries on with
// the save (`install.carry_on`). "Once is enough": a second tap finds nothing left to finish and saves anew, by the
// shortcut's own setting the screen it is run on. The mark is written with U+FE0E after it, as everywhere.
// `open`, the button under it (the same ruling): it does not go "back", it goes there for one tap. The sentence does
// not say "the one with the highest number": that card may be a newer shortcut, which would connect, not finish the save.
const TEXT = {
  zh: {
    allowed: "已允许，还差一步。点下面的按钮打开「快捷指令」，找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 ▶︎；没有 ▶︎ 就点它本身。点一次就够，它会接着存。",
    open: "打开快捷指令",
  },
  en: {
    allowed: "Allowed. One more step: tap the button below to open the Shortcuts app, find the shortcut whose name starts with “{name}” (it may end in a number) and tap the ▶︎ in its top right corner. No ▶︎ there? Tap the shortcut itself. Once is enough: it will pick up where it left off and finish saving.",
    open: "Open Shortcuts",
  },
} as const;

export const shortcutText = (key: keyof (typeof TEXT)["zh"], vars?: Record<string, string>) => fill(TEXT[lang()][key], vars);
