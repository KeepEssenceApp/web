// The words of the page at `/save` (`src/save-link/`), which is built apart from the app. Every sentence the page says
// is here, as the table of web#158 has them; the button that signs in and the question about a text that looks like a
// password are the app's (`zh.ts`, `en.ts`, the core's shared rules). `tests/save-link.test.ts` holds these to the
// same word rules.
export const saveLinkZh = {
  "saving": "正在存…",
  "saved_link": "存好了 · 链接已存入",
  "saved_text": "存好了 · 文字已存入",
  "cut": "文字比较长，只存了前 2000 字。",
  "save_this": "存这一条",
  "undo": "撤销",
  "undone": "已撤销，这一条没有存。",
  "save_back": "存回来",
  "back": "回到刚才的网页",
  "undo_failed": "还没撤销，再试一次就好。",
  "duplicate": "这个之前已经存过了。",
  "signin": "先登录一下。登录完会自动帮你存好，内容没丢。",
  "signin_go": "登录",
  "failed": "这次没存上，内容还在。",
  "again": "再试一次",
  "unsure": "没等到回音，不确定存上没有。再存一次就好，不会存两份。",
  "unsupported": "没收到要存的东西。",
  "unsupported_way": "去你想存的网页，或选中一段文字，点「分享」，在列表里往下找到「存入 KeepEssence」。",
  "declined": "没有存。",
};

export const saveLinkEn: Record<keyof typeof saveLinkZh, string> = {
  "saving": "Saving…",
  "saved_link": "Saved · The link is saved",
  "saved_text": "Saved · The text is saved",
  "cut": "The text is long. Only the first 2,000 characters were saved.",
  "save_this": "Save this",
  "undo": "Undo",
  "undone": "Undone. This wasn’t saved.",
  "save_back": "Save it back",
  "back": "Back to the page",
  "undo_failed": "Not undone yet. Try again.",
  "duplicate": "This one was already saved before.",
  "signin": "Sign in and we’ll save this right away.",
  "signin_go": "Sign in",
  "failed": "Not saved this time. Nothing is lost.",
  "again": "Try again",
  "unsure": "We didn’t hear back, so we can’t tell if it saved. Try again — it won’t save twice.",
  "unsupported": "Nothing came through to save.",
  "unsupported_way": "Go to the page you want to save, or select some text, tap Share, then look down the list for “存入 KeepEssence”.",
  "declined": "Not saved.",
};
