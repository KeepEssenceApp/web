// Where the keyboard goes when the core refuses an action on an item (internal-qa#145, Project's ruling 7377338501 §2).
//
// An action shows at once, and what it shows takes the pressed button off the page: the card leaves the list, the item's
// page puts the mark and its way back where the button was. The keyboard was on that button and is on nothing from then
// on. When the core refuses, the change is taken back and the button is there again. The keyboard goes back to it, so that
// Enter or Space tries again, and does not stay on nothing:
//
// - a button of the item was pressed: the same action's button of the same item, in the column it was pressed in;
// - the group's name was pressed in the sentence since (the keyboard went to the item's row in that group, which the
//   refusal takes away): the item's row, back where it was;
// - a swipe (no button), or the button is not on the page any more: the item's row, back where it was;
// - the user has the keyboard somewhere else by then (opened another item, is typing, pressed another control), or the
//   list is gone from the screen: nothing. The keyboard is never taken from where the user put it.
//
// The reason is said by the sentence as before; the keyboard does not go to the sentence.

/** The control of an item that was pressed: which action it is, and the column it stands in (a list and a panel can both have one). */
export interface Press {
  act: string;
  holder: Element | null;
}
export const pressOf = (el: Element | null | undefined): Press | null => {
  const act = el instanceof HTMLElement ? el.dataset.act : undefined;
  return act ? { act, holder: el!.closest(".split-panel, .split-list") } : null;
};

/** What a refused action had shown: the item among the handled ones (a mark, the queue) or back among the open ones (a way back). */
export type Shown = "handled" | "open";

/**
 * Where the keyboard goes: to the button, to the row, or nowhere. `free`: the keyboard is on nothing. `named`: the group's name
 * was pressed in the sentence. `button`, `row`: that one is on the page now.
 */
export function backTo(o: { free: boolean; named: boolean; button: boolean; row: boolean }): "button" | "row" | null {
  if (!o.free) return null;
  if (!o.named && o.button) return "button";
  return o.row ? "row" : null;
}

const esc = (id: string) => CSS.escape(id);
const buttonOf = (id: string, press: Press) =>
  (press.holder?.isConnected ? press.holder : document).querySelector<HTMLElement>(`[data-act="${esc(press.act)}"][data-of="${esc(id)}"]`);
/** The item's row where the refusal puts it back: among the open ones after a refused mark, among the handled ones after a refused way back. */
const rowOf = (id: string, shown: Shown) =>
  document.querySelector<HTMLElement>(
    shown === "handled" ? `.today-row[data-item="${esc(id)}"], .card[data-item="${esc(id)}"]` : `[data-handled="${esc(id)}"], .rest-line[data-item="${esc(id)}"]`,
  );

/** Gives a row the keyboard: its own link, or the row itself. It is brought into view only when it is not in view. */
function focusRow(row: HTMLElement) {
  const link = row.querySelector<HTMLElement>("a[href]") ?? row;
  if (link === row && !row.matches("a, button")) row.tabIndex = -1;
  link.focus({ preventScroll: true });
  const box = row.getBoundingClientRect();
  const column = row.closest(".split-list")?.getBoundingClientRect();
  // The two ways to save lie over the foot of the list: a row under them is not in view.
  const foot = document.querySelector(".savebar")?.getBoundingClientRect().top ?? Infinity;
  if (box.top < (column?.top ?? 0) || box.bottom > Math.min(column?.bottom ?? innerHeight, foot, innerHeight)) row.scrollIntoView({ block: "center" });
}

/** How long the taking back is waited for: a list without a panel puts the item back with its next read of the core. */
const WAIT_MS = 3000;
const EVERY_MS = 50;

/**
 * Called when the core has refused. `pressed`: the button (if one was pressed), the address then, and whether the group's name
 * was pressed since. `shown`: what the refused action had shown. The item is back on the page by the next turn where the page
 * takes its own change back (Today, the item's page); a daily digest puts it back with its next read of the core, and that is
 * waited for, for at most three seconds, and not once the keyboard is somewhere or the user has gone to another address.
 */
export function focusBack(id: string, pressed: { press: Press | null; at: string; named: boolean }, shown: Shown) {
  const until = Date.now() + WAIT_MS;
  const look = () => {
    const on = document.activeElement;
    const free = !on || on === document.body || !on.isConnected;
    const button = pressed.press ? buttonOf(id, pressed.press) : null;
    const row = rowOf(id, shown);
    const to = backTo({ free, named: pressed.named, button: !!button, row: !!row });
    if (to === "button") return button!.focus();
    if (to === "row") return focusRow(row!);
    // Neither is on the page: the item is not put back yet (its list reads the core first), or the user has left.
    if (!free || Date.now() >= until || location.pathname + location.search !== pressed.at) return;
    window.setTimeout(look, EVERY_MS);
  };
  // After this turn: the taking back is on the page by then.
  window.setTimeout(look, 0);
}
