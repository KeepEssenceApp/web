// What leaves the page is drawn a moment longer, going (docs/motion.md): a layer sinks or slides away, a notice goes
// back up, a card's room in the list closes.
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

/**
 * Draw `el` going, in the place it has now; called just before it is taken off the page. `how` is which way it goes
 * (the style sheet's `[data-leaving="..."]`):
 * - "layer", "pulled": a layer with what is behind it, a notice. The copy lies where the thing lay.
 * - "row": a row of a list. Its room closes over `--ke-dur-base`, and what is under it moves up as it closes. With
 *   less motion asked for it is not drawn at all: the row is simply gone.
 */
export function leave(el: HTMLElement | null, how: "layer" | "pulled" | "row"): void {
  const parent = el?.parentNode;
  if (!el || !parent || !el.isConnected || typeof CSSStyleSheet !== "function" || !("adoptedStyleSheets" in Document.prototype)) return;
  const less = lessMotion();
  if (how === "row" && less) return;
  try {
    const host = document.createElement("div");
    host.className = "leaving";
    host.dataset.leaving = how;
    host.setAttribute("aria-hidden", "true");
    host.inert = true;
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [pageStyles()];
    const copy = el.cloneNode(true) as HTMLElement;
    copy.dataset.leaving = how;
    // What is around it, each as an empty box of no size of its own, so that the rules that name them still hold.
    let inner: HTMLElement = copy;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const around = a.cloneNode(false) as HTMLElement;
      around.removeAttribute("id");
      around.style.setProperty("display", "contents", "important");
      around.append(inner);
      inner = around;
    }
    root.append(inner);
    let ms: number;
    if (how === "row") {
      const box = el.getBoundingClientRect();
      const under = parseFloat(getComputedStyle(el).marginBottom) || 0;
      host.style.height = `${box.height + under}px`;
      parent.insertBefore(host, el);
      // The height it starts from is laid out before the one it goes to is set.
      void host.offsetHeight;
      host.dataset.going = "";
      host.style.height = "0px";
      ms = tokenMs("--ke-dur-base", 260);
    } else {
      parent.insertBefore(host, el);
      ms = less ? tokenMs("--ke-dur-reduced", 120) : tokenMs("--ke-dur-base-exit", 180);
    }
    // Where it was scrolled to: a copy starts at its top.
    const from = [el, ...Array.from(el.querySelectorAll<HTMLElement>("*"))];
    const to = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>("*"))];
    from.forEach((one, n) => {
      if (one.scrollTop) to[n]!.scrollTop = one.scrollTop;
      if (one.scrollLeft) to[n]!.scrollLeft = one.scrollLeft;
    });
    window.setTimeout(() => host.remove(), ms + 34);
  } catch {
    // A browser without one of these: the thing is gone at once, as it always was.
  }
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
