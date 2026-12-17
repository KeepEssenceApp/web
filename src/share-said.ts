// What the page at /share said of the share it took, kept with the page's own entry in the browser's history
// (web#438). The page clears its address as soon as it has taken a share, so when it is come back to (the browser's
// Back, from the part in Account that the note under an old shortcut's share leads to) nothing is left in the address
// to take. It then says what it said, and saves nothing: without this it said that nothing was shared. Only the
// sentence is kept, and whether pictures were among what came; the parts of the share are no longer in hand, so
// nothing is sent again. Only a coming back through the history is answered so: the page loaded anew where it
// stands, or opened by its bare address, says that nothing was shared, as it always did (QA #123). The pure parts
// are here, so that they are tested alone.

/** What is kept of what the page said. */
export interface Said {
  ok: boolean;
  sentence: string;
  images: boolean;
}

/** The name it is kept under in the entry's state. The entries of Today keep their own things under other names (`today-back.ts`). */
export const SAID = "shareSaid";

/** Whether an address brings a share for the page to take: any of the things a share is handed over in. */
export function bringsShare(search: string): boolean {
  try {
    const q = new URLSearchParams(search);
    return ["title", "text", "url", "files", "lost"].some((k) => q.has(k));
  } catch {
    return false;
  }
}

/**
 * Whether the page is come back to through the browser's history (Back, Forward), and is not the page as it was
 * loaded. No link of the app leads to /share, so it is one of three things. The page was on the screen before since
 * the app was loaded (`shownBefore`): it was left and is here again. Or the app was loaded at another address
 * (`loadedHere` is false): it is at /share by the history. Or the browser loaded it by the history (`loadedBy`, the
 * kind of the navigation that loaded the app: "back_forward"), as a phone does that had let the page go. Loaded anew
 * where it stands ("reload") or opened by its address ("navigate"), and on the screen for the first time, it is not.
 */
export const comesBack = (shownBefore: boolean, loadedHere: boolean, loadedBy: string | undefined): boolean => shownBefore || !loadedHere || loadedBy === "back_forward";

/**
 * What the entry holds of an earlier share, when the page is come back to (`back`) with nothing to take; null
 * otherwise. An address that brings a share is a share to take, whatever the entry holds. What is not a kept sentence
 * is as nothing.
 */
export function saidBefore(search: string, state: unknown, back: boolean): Said | null {
  if (!back || bringsShare(search) || state === null || typeof state !== "object") return null;
  const said = (state as Record<string, unknown>)[SAID] as Partial<Said> | null | undefined;
  if (!said || typeof said !== "object" || typeof said.ok !== "boolean" || typeof said.sentence !== "string") return null;
  return { ok: said.ok, sentence: said.sentence, images: said.images === true };
}

/** The entry's state with what the page said added to it; whatever else the entry holds stays. */
export function withSaid(state: unknown, said: Said): Record<string, unknown> {
  return { ...(state !== null && typeof state === "object" ? (state as Record<string, unknown>) : {}), [SAID]: said };
}
