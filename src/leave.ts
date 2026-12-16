// What leaves the page is drawn a moment longer, going (docs/motion.md): a layer sinks or slides away, a notice goes
// back up, a card of a list fades where it stood while what is under it moves up into its room.
//
// The thing itself is gone at once, as before: it is taken off the page in the same step, with its focus, its keys
// and its place in the page's text. What stays for that moment is a picture of it: a copy that nothing can press,
// reach with the keyboard or read out, and that the page's own code and the tests cannot find (it stands in a
// closed shadow tree). So nothing that leaves holds up what comes after it.
import { useMemo, useRef } from "preact/hooks";

let styles: CSSStyleSheet | null = null;
/** The page's style sheets, as one sheet a shadow tree can take. Read once. */
function pageStyles(): CSSStyleSheet {
  if (styles) return styles;
  let text = "";
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) text += `${rule.cssText}\n`;
    } catch {
      // A sheet of another origin cannot be read: nothing of ours is in it.
    }
  }
  styles = new CSSStyleSheet();
  styles.replaceSync(text);
  return styles;
}

const lessMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A time of the tokens, in ms; `fallback` where it cannot be read. */
function tokenMs(name: string, fallback: number): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(value);
  return Number.isFinite(n) ? (value.endsWith("ms") ? n : n * 1000) : fallback;
}

/** What the page moves by itself whatever is done to it: it is left where it is. */
const held = (el: Element) => /^(fixed|sticky)$/.test(getComputedStyle(el).position);
/** What scrolls what is in it: the walk up from a row ends here. */
const scrolls = (el: Element) => el === document.body || /^(auto|scroll)$/.test(getComputedStyle(el).overflowY);

/**
 * What stands under the place `box` of a row that has left (`after`), or above it, as far up the page as what
 * scrolls them, and is on the screen or within `reach` px of it: the later (or earlier) siblings of `from`, which
 * stands in the row's place, and those of what it is in. What is beside the list (the other column of a wide screen)
 * and what the page holds in place (the row at the foot, a head that sticks) are not of them.
 */
function around(from: Element, box: DOMRect, after: boolean, reach: number): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let a: Element | null = from; a && !scrolls(a); a = a.parentElement) {
    for (let s = after ? a.nextElementSibling : a.previousElementSibling; s; s = after ? s.nextElementSibling : s.previousElementSibling) {
      if (!(s instanceof HTMLElement) || s.classList.contains("leaving")) continue;
      const b = s.getBoundingClientRect();
      // Farther down (or up) than the screen shows: so is everything after it.
      if (after ? b.top > innerHeight + reach : b.bottom < -reach) break;
      if ((after ? b.top >= box.top - 1 : b.bottom <= box.top + 1) && b.height > 0 && b.right > box.left && b.left < box.right && !held(s)) found.push(s);
    }
  }
  return found;
}

/**
 * Draw `el` going, in the place it has now; called just before it is taken off the page. `how` is which way it goes
 * (the style sheet's `[data-leaving="..."]`):
 * - "layer", "pulled": a layer with what is behind it, a notice. The copy lies where the thing lay.
 * - "row": a row of a list. The row is off the page at once and the list is laid out once, without it; nothing is
 *   laid out again while it goes. The copy lies over the place the row had, takes no room, and fades; what is under
 *   it is drawn where it stood and moves up into its new place (`translate`, over `--ke-dur-base`). With less motion
 *   asked for none of this is drawn: the row is simply gone.
 */
export function leave(el: HTMLElement | null, how: "layer" | "pulled" | "row"): void {
  const parent = el?.parentNode;
  if (!el || !parent || !el.isConnected || typeof CSSStyleSheet !== "function" || !("adoptedStyleSheets" in Document.prototype)) return;
  const less = lessMotion();
  if (how === "row" && less) return;
  const host = document.createElement("div");
  /** What was told to move into its new place. */
  const moved: HTMLElement[] = [];
  // Whatever happens after this line, the copy goes, and what was told to move is told no more.
  const over = () => {
    host.remove();
    for (const one of moved) {
      one.classList.remove("moves-up");
      one.style.removeProperty("--gone");
    }
  };
  try {
    host.className = "leaving";
    host.dataset.leaving = how;
    host.setAttribute("aria-hidden", "true");
    host.inert = true;
    parent.insertBefore(host, el);
    const ms = how === "row" ? tokenMs("--ke-dur-base", 260) : less ? tokenMs("--ke-dur-reduced", 120) : tokenMs("--ke-dur-base-exit", 180);
    window.setTimeout(over, ms + 34);
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [pageStyles()];
    const copy = el.cloneNode(true) as HTMLElement;
    copy.dataset.leaving = how;
    // What is around it, each as an empty box of no size of its own, so that the rules that name them still hold.
    let inner: HTMLElement = copy;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const shell = a.cloneNode(false) as HTMLElement;
      shell.removeAttribute("id");
      shell.style.setProperty("display", "contents", "important");
      shell.append(inner);
      inner = shell;
    }
    root.append(inner);
    // Where it was scrolled to: a copy starts at its top.
    const from = [el, ...Array.from(el.querySelectorAll<HTMLElement>("*"))];
    const to = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>("*"))];
    from.forEach((one, n) => {
      if (one.scrollTop) to[n]!.scrollTop = one.scrollTop;
      if (one.scrollLeft) to[n]!.scrollLeft = one.scrollLeft;
    });
    if (how === "row") closeUp(el, host, moved);
  } catch {
    // A browser without one of these, or anything else that went wrong: the thing is gone at once, as it always was.
    over();
  }
}

/**
 * The room of a row that leaves a list closes without the list being laid out more than the once the row's going
 * costs anyway. `host` (the copy) is laid over the row's place and takes no room. Once the row is off the page and
 * the page is laid out without it (before that is drawn), what is under its place is told how far it has just moved
 * up (`--gone`) and to be drawn that much lower at first (`.moves-up`): it is drawn where it stood, and from there
 * it moves up. What came onto the page in that step (the line "Handled", when this was the first card) moves with
 * them.
 *
 * At the foot of a page the page itself gets shorter and the browser brings all of it down by what is missing under
 * it. The copy stands in the same page, so how far it came down is how far everything did, and that is taken out
 * of what is drawn: what is above the row starts that much higher, what is under it that much less low, so that
 * nothing on the screen jumps.
 */
function closeUp(el: HTMLElement, host: HTMLElement, moved: HTMLElement[]) {
  const box = el.getBoundingClientRect();
  const room = box.height + (parseFloat(getComputedStyle(el).marginBottom) || 0);
  // The copy, where the row is. A list that is what its rows are placed by (`.today-list`) says where that is without
  // being laid out again for the copy; any other is asked where the copy came to stand.
  const list = el.parentElement;
  if (list && el.offsetParent === list) {
    const edge = list.getBoundingClientRect();
    host.style.top = `${box.top - edge.top - list.clientTop + list.scrollTop}px`;
    host.style.left = `${box.left - edge.left - list.clientLeft + list.scrollLeft}px`;
  } else {
    host.style.top = host.style.left = "0px";
    const at = host.getBoundingClientRect();
    host.style.top = `${box.top - at.top}px`;
    host.style.left = `${box.left - at.left}px`;
  }
  host.style.width = `${box.width}px`;
  host.style.height = `${box.height}px`;
  const tell = (all: HTMLElement[], by: number) => {
    if (Math.abs(by) < 0.5) return;
    for (const one of all) {
      one.style.setProperty("--gone", `${by}px`);
      one.classList.add("moves-up");
      moved.push(one);
    }
  };
  const gone = () => {
    if (!host.isConnected) return;
    try {
      const now = host.getBoundingClientRect();
      const down = now.top - box.top;
      tell(around(host, now, true, room), room - down);
      tell([host, ...around(host, now, false, Math.abs(down))], -down);
    } catch {
      // Nothing is told to move: what is under the row is in its new place at once.
    }
  };
  // Asked for at the one moment the page has just been laid out without the row and is not drawn yet: a watch on
  // the copy's size is told of it there the first time, whatever step of the page took the row away. So measuring
  // asks for no layout of its own, and what is told to move starts in the frame the row is first missing from.
  if (typeof ResizeObserver === "function") {
    const laid = new ResizeObserver(() => {
      laid.disconnect();
      gone();
    });
    laid.observe(host);
  } else queueMicrotask(gone);
}

/**
 * A `ref` for what is drawn going when it is taken off the page. `how`: which way, or a function asked at that moment
 * (it says no with `null`).
 */
export function useLeaving(how: "layer" | "pulled" | "row" | (() => "layer" | "pulled" | "row" | null)) {
  const way = useRef(how);
  way.current = how;
  return useMemo(() => {
    let last: HTMLElement | null = null;
    return (el: HTMLElement | null) => {
      if (el) return void (last = el);
      const w = typeof way.current === "function" ? way.current() : way.current;
      if (last && w) leave(last, w);
      last = null;
    };
  }, []);
}
