// The iPhone shortcut's own words (internal-qa#132). A file of their own so that they do not
// touch the shared dictionaries, which another change is editing (web#53).
import { fill } from "./fill";
import { lang } from "./index";

/** The name the shortcut is published under; the approval page runs it back by this name. */
export const SHORTCUT_NAME = "存入 KeepEssence";
/** The debug build's own name from r7.5 on: its approval runs back the debug build, not the daily one. */
export const SHORTCUT_DEBUG_NAME = "存入 KeepEssence（显示每一步）";
/** The debug build's name in r7–r7.4. A phone that still holds that build is run back by this name. */
export const SHORTCUT_DEBUG_NAME_BEFORE = "存入 KeepEssence 调试";
/** Our shortcut's names: the published one, the numbered test builds, and the debug build by either of its two exact names. */
export const SHORTCUT_NAMES = /^(?:存入 KeepEssence(?: r\d{1,2})?|存入 KeepEssence（显示每一步）|存入 KeepEssence 调试)$/;

const TEXT = {
  zh: {
    allowed: "已允许。正在回到「快捷指令」存入刚才的内容。没有自动回去，就点下面的按钮，或在「快捷指令」里运行一次「{name}」。",
    back: "回到快捷指令",
  },
  en: {
    allowed: "Allowed. Going back to Shortcuts to save it. If it does not go back by itself, tap the button below, or run “{name}” once in Shortcuts.",
    back: "Back to Shortcuts",
  },
} as const;

export const shortcutText = (key: keyof (typeof TEXT)["zh"], vars?: Record<string, string>) => fill(TEXT[lang()][key], vars);
