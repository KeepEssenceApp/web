// The words of the page at `/save` (`src/save-link/`), which is built apart from the app. "Saved" and "already saved"
// are the core's own sentences; the words for signing in, for a save still on its way and for one that may have gone
// through are the app's (`zh.ts`, `en.ts`). `tests/save-link.test.ts` holds these to the same word rules.
export const saveLinkZh = {
  "nothing": "没有收到要存的东西。",
  "not_saved": "没存进去。",
  "offline": "现在没有网，没存进去。",
  "again": "再存一次",
  "undo": "撤销",
  "undone": "已撤销，这一条删掉了。",
  "undo_failed": "还没撤销，再试一次就好。",
  "signin": "先登录，登录完就把这一条存进来。",
};

export const saveLinkEn: Record<keyof typeof saveLinkZh, string> = {
  "nothing": "Nothing to save was received.",
  "not_saved": "Not saved.",
  "offline": "No connection right now. It was not saved.",
  "again": "Save again",
  "undo": "Undo",
  "undone": "Undone. The item is deleted.",
  "undo_failed": "Not undone yet. Try again.",
  "signin": "Sign in first. This is saved as soon as you are in.",
};
