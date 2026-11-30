// The iPhone shortcut's own words (internal-qa#132). A file of their own so that they do not
// touch the shared dictionaries, which another change is editing (web#53).
import { fill } from "./fill";
import { lang } from "./index";

/** The name the shortcut is published under; the approval page runs it back by this name. */
export const SHORTCUT_NAME = "存入 KeepEssence";
/** Our shortcut's names: the published one, and the numbered test builds. */
export const SHORTCUT_NAMES = /^存入 KeepEssence(?: r\d{1,2})?$/;

const TEXT = {
  zh: {
    allowed: "已允许。正在回到「快捷指令」存入刚才的链接。没有自动回去，就点下面的按钮，或在「快捷指令」里运行一次「{name}」。",
    back: "回到快捷指令",
  },
  en: {
    allowed: "Allowed. Going back to Shortcuts to save the link. If it does not go back by itself, tap the button below, or run “{name}” once in Shortcuts.",
    back: "Back to Shortcuts",
  },
} as const;

export const shortcutText = (key: keyof (typeof TEXT)["zh"], vars?: Record<string, string>) => fill(TEXT[lang()][key], vars);
