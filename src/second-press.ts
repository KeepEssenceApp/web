// A mark of an item is there no more once it is pressed, and what is left of the row closes up, or the place turns
// to the next item: within a few milliseconds another control is where the pointer still is. A second press of a
// hand that pressed twice (a double click, a finger that tapped twice) then landed on that other control: "Seen"
// pressed twice marked the item "Not interested", and beside a list it marked the next item, which nobody had
// looked at (web#824).
//
// So for a short while after a mark is pressed with the pointer or a finger, a press at the same place does
// nothing when what is there now is another mark, or the same mark of another item. The same mark of the same item
// (still there while the core is slow) is pressed as before. Only the marks are held so: the "Undo" of the
// sentence, the control of the state line and everything else are pressed at once, wherever they are. The keyboard
// is not held at all: a key is pressed on what has the keyboard, and the keyboard is not on the control that came
// (src/narrow-title.ts, src/pages/ItemPage.tsx give it to the item's title). After that while the press counts.
//
// The row is not kept as it was instead, with a gap where the pressed mark stood: an item that is marked has two
// buttons in its row wherever it is shown, the first as wide as the row lets it be, and a gap would be another look
// for it; a gap that closes after a while would be the same move, later.

/**
 * How long after a mark is pressed another mark at that place is not pressed, in milliseconds. It is counted on the
 * presses' own times (`timeStamp`): a page whose clock stands still, as in the cases of web#717, does not stop them.
 */
const HELD = 500;

let last: { what: string; at: number; left: number; top: number; right: number; bottom: number } | null = null;

/** The mark a press is on, as what it does and to which item: null when it is on no mark. */
function markAt(target: EventTarget | null) {
  const control = target instanceof Element ? target.closest<HTMLElement>("[data-act]") : null;
  return control ? { control, what: `${control.dataset.act} ${control.closest<HTMLElement>("[data-of]")?.dataset.of ?? ""}` } : null;
}

/** A press of the pointer or a finger on another mark, where a mark was pressed a moment ago. */
function held(ev: MouseEvent) {
  if (!last || ev.detail === 0) return false;
  const mark = markAt(ev.target);
  if (!mark || mark.what === last.what) return false;
  return ev.timeStamp - last.at < HELD && ev.clientX >= last.left && ev.clientX <= last.right && ev.clientY >= last.top && ev.clientY <= last.bottom;
}

let watching = false;
/** Started once, with the page. */
export function watchSecondPresses() {
  if (watching) return;
  watching = true;
  // The press itself is not to move the keyboard to the control that came: it stays where the first press left it.
  document.addEventListener("mousedown", (ev) => void (held(ev) && ev.preventDefault()), true);
  document.addEventListener(
    "click",
    (ev) => {
      if (held(ev)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        return;
      }
      const mark = ev.detail === 0 ? null : markAt(ev.target);
      if (!mark) return;
      const box = mark.control.getBoundingClientRect();
      last = { what: mark.what, at: ev.timeStamp, left: box.left, top: box.top, right: box.right, bottom: box.bottom };
    },
    true,
  );
}
