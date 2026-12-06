// The approval page the iPhone shortcut opens can be open in more than one tab for the same short code: every save
// that still waits for the answer opens the page again, and what the shortcut says in the address (`keep=1`, web#148)
// can differ from one opening to the next. Only the page opened last says what is true of the phone now. So the
// browser keeps, for each short code, the address the page was last opened with, and a page opened before that takes
// that address before it is answered: when it comes back to the front, and when "Allow" or "Refuse" is pressed on it.
//
// Not covered, and known: a private window, and a page left open in another browser. Neither shares what is kept here,
// so such a page keeps the words it was opened with.

type Store = Pick<Storage, "getItem" | "setItem">;

/** `shared`: kept for every tab of this browser. `own`: kept for one tab, and still there when that tab is loaded again. */
export interface Kept {
  shared: Store;
  own: Store;
}

/** Under this name, for every tab: the newest address per short code, oldest first. */
export const LATEST_KEY = "ke.approve.latest";
/** Under this name, for one tab: the pages it has shown, as "code address". */
export const OPENED_KEY = "ke.approve.opened";
/** A short code lasts ten minutes, so a handful is more than is ever waiting at once. */
export const LATEST_KEPT = 8;

/** What this browser keeps, or null where it lets a page keep nothing. */
export const browserKept = (): Kept | null => {
  try {
    return { shared: window.localStorage, own: window.sessionStorage };
  } catch {
    return null;
  }
};

const pairs = (store: Store): [string, string][] => {
  try {
    const list: unknown = JSON.parse(store.getItem(LATEST_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && typeof x[1] === "string") : [];
  } catch {
    return [];
  }
};

const shown = (store: Store): string[] => {
  try {
    const list: unknown = JSON.parse(store.getItem(OPENED_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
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
 * This tab shows the approval page for `code` at `address`. The first time the tab shows it, that address becomes the
 * newest for the code. A tab that shows it once more (it was loaded again, or gone back to) is not newer than what
 * was opened after it, and changes nothing.
 */
export function noteOpened(code: string, address: string, kept: Kept): void {
  if (!opensApproval(address, code)) return;
  try {
    const mine = `${code} ${address}`;
    const before = shown(kept.own);
    if (before.includes(mine)) return;
    kept.own.setItem(OPENED_KEY, JSON.stringify([...before, mine].slice(-LATEST_KEPT)));
    const others = pairs(kept.shared).filter(([c]) => c !== code);
    kept.shared.setItem(LATEST_KEY, JSON.stringify([...others, [code, address]].slice(-LATEST_KEPT)));
  } catch {
    // The browser keeps nothing for this page: it stays as it was opened.
  }
}

/** The address the approval page for `code` was last opened with in this browser, when that is another than `address`. */
export function newerAddress(code: string, address: string, kept: Pick<Kept, "shared">): string | null {
  const newest = pairs(kept.shared).find(([c]) => c === code)?.[1];
  return newest && newest !== address && opensApproval(newest, code) ? newest : null;
}
