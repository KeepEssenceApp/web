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
function around(from: Element, box: { top: number; left: number; right: number }, after: boolean, reach: number): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let a: Element | null = from; a && !scrolls(a); a = a.parentElement) {
    for (let s = after ? a.nextElementSibling : a.previousElementSibling; s; s = after ? s.nextElementSibling : s.previousElementSibling) {
      if (!(s instanceof HTMLElement) || s.classList.contains("leaving")) continue;
      const b = s.getBoundingClientRect();
      // Farther down (or up) than the screen shows: so is everything after it.
      if (after ? b.top > innerHeight + reach : b.bottom < -reach) break;
      // Under the place or above it by where it rests: one that is still moving up from an earlier row's going is
      // drawn lower than it stands.
      const off = offOf(s);
      if ((after ? b.top - off >= box.top - 1 : b.bottom - off <= box.top + 1) && b.height > 0 && b.right > box.left && b.left < box.right && !held(s)) found.push(s);
    }
  }
  return found;
}

/** How far under (or, below zero, above) where it rests a thing that is moving into its place is drawn now. */
function offOf(el: HTMLElement): number {
  if (!el.classList.contains("moves-up")) return 0;
  return parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "") || 0;
}

/** What is moving into its place, each with the timer that lets it be if the browser never says it has arrived. */
const moving = new WeakMap<HTMLElement, number>();
/** It is in its place (or is to be left alone): nothing of the move is left on it. */
function settle(el: HTMLElement) {
  window.clearTimeout(moving.get(el));
  moving.delete(el);
  el.removeEventListener("animationend", arrived);
  el.classList.remove("moves-up", "again");
  el.style.removeProperty("--gone");
}
function arrived(ev: AnimationEvent) {
  if (ev.target === ev.currentTarget && ev.animationName.startsWith("ke-move-up")) settle(ev.currentTarget as HTMLElement);
}
/**
 * `el` has just been laid out `by` px higher (lower, below zero): it is drawn where it was drawn until now and moves
 * from there into its place, over `ms`. One that was already on its way (a second row left while the room of the
 * first was closing) goes on from where it is drawn at this moment, the whole way that is now left, as one move: it
 * is not put back to where the first move began and not let go at the first move's end. Its move is over when the
 * browser says so, not when a clock of ours runs out (a first frame that comes late would be cut short and jump).
 */
function move(el: HTMLElement, by: number, ms: number) {
  const on = el.classList.contains("moves-up");
  const from = by + offOf(el);
  if (Math.abs(from) < 0.5) return on ? settle(el) : undefined;
  el.style.setProperty("--gone", `${from}px`);
  // The same move under its other name: the browser starts it anew, from `--gone` as it is now.
  if (on) el.classList.toggle("again");
  else el.classList.add("moves-up");
  el.addEventListener("animationend", arrived);
  window.clearTimeout(moving.get(el));
  moving.set(el, window.setTimeout(() => settle(el), ms + 400));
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
  // Whatever happens after this line, the copy goes. What was told to move into its place is not this clock's: each
  // such thing is let be when its own move ends (`move`), so a row that leaves does not end what a later one began.
  const over = () => host.remove();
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
    if (how === "row") closeUp(el, host, ms);
  } catch {
    // A browser without one of these, or anything else that went wrong: the thing is gone at once, as it always was.
    over();
  }
}

/**
 * The room of a row that leaves a list closes without the list being laid out more than the once the row's going
 * costs anyway. `host` (the copy) is laid over the row's place and takes no room. As soon as the step of the page
 * that takes the row away is done (and so before anything is drawn, and before anything else of the page runs), the
 * page is laid out without the row, and what is under its place is told how far it has just moved up (`--gone`) and
 * to be drawn that much lower at first (`.moves-up`): it is drawn where it stood, and from there it moves up. What
 * came onto the page in that step (the line "Handled", when this was the first card) moves with them.
 *
 * The new layout and where the move starts from are one step of the page: no frame begins, and none is drawn, with
 * a card in its new place and not yet drawn at its old one (internal-qa#210: told only once the next frame had been
 * laid out, a look at that frame's start found the card a whole row higher, then back, then moving).
 *
 * At the foot of a page the page itself gets shorter and the browser brings all of it down by what is missing under
 * it. The copy stands in the same page, so how far it came down is how far everything did, and that is taken out
 * of what is drawn: what is above the row starts that much higher, what is under it that much less low, so that
 * nothing on the screen jumps.
 */
function closeUp(el: HTMLElement, host: HTMLElement, ms: number) {
  const box = el.getBoundingClientRect();
  const room = box.height + (parseFloat(getComputedStyle(el).marginBottom) || 0);
  // Where the row rests: it may itself be on its way up, drawn lower than it stands. Its copy lies where it is drawn.
  const off = offOf(el);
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
    for (const one of all) move(one, by, ms);
  };
  const gone = () => {
    if (!host.isConnected) return;
    try {
      const now = host.getBoundingClientRect();
      const down = now.top - box.top;
      const place = { top: now.top - off, left: now.left, right: now.right };
      tell(around(host, place, true, room), room - down);
      tell([host, ...around(host, place, false, Math.abs(down))], -down);
    } catch {
      // Nothing is told to move: what is under the row is in its new place at once.
    }
  };
  // Right after the step that is taking the row away, in the same turn of the page: the row is off it, nothing has
  // been drawn or looked at since. Measuring lays the page out, the once it is laid out for the row's going anyway.
  queueMicrotask(gone);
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
