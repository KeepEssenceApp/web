// Narrower than the two columns (a phone, and 761 to 1023 px wide), a mark of an item, the one control of its state
// line and the "Undo" of the sentence about it are there no more once they are pressed: the card or the layer the
// item was in closes, or the item is drawn anew without that button. The keyboard the press had is then on nothing.
// It goes to the title of what is in front (web#681, the rule of web#666 for these widths): the item's, in the layer
// that slid in or on its own page; else the page's own. A title is not pressed: it is given the keyboard by hand,
// takes no stop of Tab, and has no ring.
//
// The rule is the one the column beside a list has (web#808): the person's last press, of a key or of the pointer,
// landed on such a control, the control is there no more, and the keyboard is on nothing. It is not taken from
// anything that can hold it: a person who has put it elsewhere keeps it there. On a wide screen the column has its
// own rules (src/pages/ItemPage.tsx, src/desk.ts) and this one does nothing.
//
// One thing that can hold it is not the person's choice: the pressed control itself, drawn anew in its place as
// another one ("Seen" on the item's page of the queue takes the item out, and the same node is then "Deep dive").
// The keyboard is on it still, and the next press of a hand that goes on would be that other control's. It is taken
// from there to the title, as beside the queue on a wide screen (web#793, web#816), and from nothing else.
//
// What is in front is not settled at the drawing that takes the button away: a layer that closes is still on the
// page for a moment, and the title given the keyboard there goes with it. So for a short while after the button
// went, every change of the page is looked at, and the keyboard that is on nothing again is given to the title that
// is in front then (a layer that closes gives the keyboard back to the row it was opened from, and that row may be
// drawn away a moment later: the mark moved it). The next press ends that while.
import { WIDE } from "./lib";

/** The controls that are there no more once they are pressed. */
const CONTROLS = '[data-act], [data-testid="item-state"] button, .said [data-said-action]';
/** How long after the control went the page is still settling, in milliseconds. */
const SETTLES = 1000;

let pressed: { control: HTMLElement; does: string } | null = null;
let until = 0;
/** The pressed control, on the page still and another one now. */
let became: HTMLElement | null = null;

/** What a control does, where it says so; else by its words: the same node can be drawn anew as another control. */
const doesOf = (control: HTMLElement) => control.dataset.act ?? control.dataset.does ?? control.textContent ?? "";

/** The title of what is in front: of the item in the layer that slid in, of the item on its own page, else of the page. */
const front = () =>
  document.querySelector<HTMLElement>('[data-testid="slide"] h1') ?? document.querySelector<HTMLElement>("[data-open-item] h1") ?? document.querySelector<HTMLElement>(".page-title h1");

function look() {
  if (pressed && (!pressed.control.isConnected || doesOf(pressed.control) !== pressed.does)) {
    became = pressed.control.isConnected ? pressed.control : null;
    pressed = null;
    until = performance.now() + SETTLES;
  }
  if (performance.now() > until) return;
  if (matchMedia(WIDE).matches) return;
  // A card or a dialog over the page is in front of every title.
  if (document.querySelector(".scrim, .compose-scrim")) return;
  const at = document.activeElement;
  if (at && at !== document.body && at !== became) return;
  const title = front();
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

let watching = false;
/** Started once, with the page. */
export function watchNarrowPresses() {
  if (watching || typeof MutationObserver !== "function") return;
  watching = true;
  const landed = (e: Event) => {
    const control = e.target instanceof Element ? e.target.closest<HTMLElement>(CONTROLS) : null;
    pressed = control && { control, does: doesOf(control) };
    until = 0;
    became = null;
  };
  document.addEventListener("pointerdown", landed, true);
  document.addEventListener("keydown", landed, true);
  new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-act", "data-does"], characterData: true });
}
