// The approval page the iPhone shortcut opens can be open in more than one tab for the same short code: every save
// that still waits for the answer opens the page again, and what the shortcut says in the address (`keep=1`, web#148)
// can differ from one opening to the next. Only the page opened last says what is true of the phone now. So the
// browser keeps, for each short code, the address the page was last opened with, and a page opened before that takes
// that address before it is answered: when it comes back to the front, and when "Allow" or "Refuse" is pressed on it.
//
// Not covered, and known: a private window, and a page left open in another browser. Neither shares what is kept here,
// so such a page keeps the words it was opened with.

/** What is kept for every tab of this browser. */
export type Shared = Pick<Storage, "getItem" | "setItem">;

/** Under this name: the newest address per short code, oldest first. */
export const LATEST_KEY = "ke.approve.latest";
/** A short code lasts ten minutes, so a handful is more than is ever waiting at once. */
export const LATEST_KEPT = 8;

/** What this browser keeps for every tab, or null where it lets a page keep nothing. */
export const browserShared = (): Shared | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Whether this document was opened: someone, or the shortcut, went to its address. The other ways a document comes to
 * be shown bring back a page that was there before: the tab was loaded again (by its owner, or by a phone that had put
 * it away), or was gone back or forward to, or was restored. A browser that does not say is taken to have opened it.
 */
export const openedAnew = (): boolean => {
  try {
    const how = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    return how !== "reload" && how !== "back_forward";
  } catch {
    return true;
  }
};

// What this document has noted already, as "code address": a page that is drawn again says nothing twice.
const NOTED = new Set<string>();

const pairs = (shared: Shared): [string, string][] => {
  try {
    const list: unknown = JSON.parse(shared.getItem(LATEST_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && typeof x[1] === "string") : [];
  } catch {
    return [];
  }
};

/**
 * Whether `address` is the approval page for `code` as the shortcut opens it: a path on this site and nothing else.
 * What is kept is only ever gone to when it is that.
 */
export const opensApproval = (address: string, code: string): boolean => {
  if (!code || !address.startsWith("/approve?")) return false;
  const query = new URLSearchParams(address.slice("/approve?".length));
  return query.get("from") === "shortcut" && (query.get("code") ?? "").trim().toUpperCase() === code;
};

/**
 * This document shows the approval page for `code` at `address`. If the document was opened (`anew`), that address is
 * now the newest for the code. A document that was only brought back is not newer than what was opened after it, and
 * changes nothing. `noted` is what the document has said already: it says each address once.
 */
export function noteOpened(code: string, address: string, shared: Shared, anew = openedAnew(), noted = NOTED): void {
  if (!opensApproval(address, code)) return;
  const mine = `${code} ${address}`;
  if (noted.has(mine)) return;
  noted.add(mine);
  if (!anew) return;
  try {
    const others = pairs(shared).filter(([c]) => c !== code);
    shared.setItem(LATEST_KEY, JSON.stringify([...others, [code, address]].slice(-LATEST_KEPT)));
  } catch {
    // The browser keeps nothing for this page: it stays as it was opened.
  }
}

/** The address the approval page for `code` was last opened with in this browser, when that is another than `address`. */
export function newerAddress(code: string, address: string, shared: Shared): string | null {
  const newest = pairs(shared).find(([c]) => c === code)?.[1];
  return newest && newest !== address && opensApproval(newest, code) ? newest : null;
}
