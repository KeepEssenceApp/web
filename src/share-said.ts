// What the page at /share said of the share it took, kept with the page's own entry in the browser's history
// (web#438). The page clears its address as soon as it has taken a share, so when it is come back to (the browser's
// Back, from the part in Account that the note under an old shortcut's share leads to) nothing is left in the address
// to take. It then says what it said, and saves nothing: without this it said that nothing was shared. Only the
// sentence is kept, and whether pictures were among what came; the parts of the share are no longer in hand, so
// nothing is sent again. The pure parts are here, so that they are tested alone.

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
 * What the entry holds of an earlier share, when the page is come to with nothing to take; null otherwise. An address
 * that brings a share is a share to take, whatever the entry holds. What is not a kept sentence is as nothing.
 */
export function saidBefore(search: string, state: unknown): Said | null {
  if (bringsShare(search) || state === null || typeof state !== "object") return null;
  const said = (state as Record<string, unknown>)[SAID] as Partial<Said> | null | undefined;
  if (!said || typeof said !== "object" || typeof said.ok !== "boolean" || typeof said.sentence !== "string") return null;
  return { ok: said.ok, sentence: said.sentence, images: said.images === true };
}

/** The entry's state with what the page said added to it; whatever else the entry holds stays. */
export function withSaid(state: unknown, said: Said): Record<string, unknown> {
  return { ...(state !== null && typeof state === "object" ? (state as Record<string, unknown>) : {}), [SAID]: said };
}
