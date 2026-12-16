// The rows of a list come in one after another the first time its page is entered (docs/motion.md): from the top
// down, each --ke-stagger after the one before it. Only that once: rows that arrive later (the list is read again,
// one is marked, the page is scrolled) are simply there.
import { useLayoutEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";

/** How long the marks stay on the rows: past --ke-stagger-max, by when the last one has come. */
const OVER_MS = 600;

/**
 * `box`: what holds the rows. `ready`: the rows are on the page. `rows`: which of what is inside it come in, in the
 * page's order. The first time `ready` is true, each row is told its place (`--i`) and marked (`.enters`) before the
 * browser draws it; the style sheet does the rest, and does nothing when less motion is asked for. A row can be
 * pressed and read out from the first frame: it is on the page, only drawn fainter.
 */
export function useEntering(box: RefObject<HTMLElement>, ready: boolean, rows: string): void {
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!ready || done.current || !el) return;
    done.current = true;
    const marked = Array.from(el.querySelectorAll<HTMLElement>(rows));
    marked.forEach((row, n) => {
      row.style.setProperty("--i", String(n));
      row.classList.add("enters");
    });
    // The marks come off when it is over, and stay off: this page's rows do not come in a second time.
    window.setTimeout(() => {
      for (const row of marked) {
        row.classList.remove("enters");
        row.style.removeProperty("--i");
      }
    }, OVER_MS);
  }, [ready]);
}
