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

/**
 * For this long after a press that was not carried out (the page took a newer address at that moment), neither button
 * takes a press: nothing is done, nothing more is said, and the page looks as it did, with no button greyed and
 * nothing moved. A second tap that follows the first at once would otherwise be carried out on words nobody has had
 * the time to read (cto, web#155 c7450983824: two taps on "Refuse" up to a second apart all ended refused, under the
 * new words). One second is user experience's figure. What the page says about the dropped press is there from the
 * first tap on; it does not wait for this to pass.
 */
export const DROPPED_QUIET_MS = 1000;
/** Whether a press at `now` comes too soon after the press that was dropped at `dropped` (null: none was). Both by the page's own clock. */
export const tooSoonAfterDrop = (now: number, dropped: number | null): boolean => dropped !== null && now >= dropped && now - dropped < DROPPED_QUIET_MS;

/**
 * After a dropped press the page asks the core once whether the code is still there to be answered. It waits this long
 * for the answer and no longer: one that comes later is not listened to, as if there had been no connection (cto,
 * web#155 c7451699543). The page is never turned into "this page cannot be used" by an answer nobody waited for.
 */
export const DROPPED_READ_MS = 3000;
/** Whether an answer at `now` to what was asked at `asked` comes too late to be listened to. Both by the page's own clock. */
export const tooLateToHear = (now: number, asked: number): boolean => !(now >= asked && now - asked < DROPPED_READ_MS);

/** The address the approval page for `code` was last opened with in this browser, when that is another than `address`. */
export function newerAddress(code: string, address: string, shared: Shared): string | null {
  const newest = pairs(shared).find(([c]) => c === code)?.[1];
  return newest && newest !== address && opensApproval(newest, code) ? newest : null;
}
