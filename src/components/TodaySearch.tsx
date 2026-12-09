// Today's search (web#247): a magnifier in the page's head opens a box above the list, and the list is sifted as
// words are typed (`today-search.ts`). The words, and whether the box is open, are the page's (`useTodaySearch`): they
// stay through every reading of the list, and on a phone they go with the entry of the browser's history, so that
// coming back from an item finds them (`today-back.ts`).
import { useEffect, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import { t } from "../i18n";
import { isTouch } from "../lib";
import { keepSearch, searchKept } from "../today-back";

export interface TodaySearchState {
  /** The box is on the page. */
  open: boolean;
  /** What is typed in it; "" while it is shut. */
  words: string;
  type: (words: string) => void;
  /** The magnifier is pressed: shut, the box opens and takes the keyboard; open, it is emptied and shut. */
  press: () => void;
  /** Emptied and shut (Esc); the keyboard goes back to the magnifier. */
  shut: () => void;
  box: RefObject<HTMLFormElement>;
  field: RefObject<HTMLInputElement>;
  button: RefObject<HTMLButtonElement>;
}

export function useTodaySearch(): TodaySearchState {
  // Come back to on a phone, the page is drawn from nothing: what this entry held is where it starts.
  const [words, setWords] = useState<string | null>(searchKept);
  const box = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => keepSearch(words), [words]);
  const shut = () => {
    setWords(null);
    button.current?.focus();
  };
  return {
    open: words !== null,
    words: words ?? "",
    type: setWords,
    press: () => {
      if (words !== null) return shut();
      // Shown and given the keyboard inside the press itself: a phone raises its keyboard only for a focus that the
      // press made, not for one made when the page is drawn again a moment later.
      if (box.current) box.current.hidden = false;
      field.current?.focus();
      setWords("");
    },
    shut,
    box,
    field,
    button,
  };
}

/** The magnifier, in the head of the page. */
export function TodaySearchButton({ search }: { search: TodaySearchState }) {
  return (
    <button class="today-search-open" type="button" ref={search.button} data-testid="today-search-open" aria-label={t("today.search")} title={t("today.search")} aria-expanded={search.open} aria-controls="today-search" onClick={search.press}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.7" />
        <path d="M15 15l5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      </svg>
    </button>
  );
}

/** A finger this far (CSS px) from where it came down is dragging, not pressing. */
const DRAG = 10;
/** The screen shows this much less (CSS px) than the page is tall: a keyboard is up. */
const KEYBOARD = 120;
/** A finger lifted is given its click, if it is given one, within this long (ms). */
const CLICK = 350;

/**
 * A phone's keyboard covers the foot of the page without making the page shorter: what the screen shows is then less
 * than the page's own height (the same two numbers `useVisualViewport` reads). Zoomed in, the same is true with no
 * keyboard at all, so that is left out.
 */
function keyboardUp() {
  const vv = window.visualViewport;
  return !!vv && Math.abs(vv.scale - 1) < 0.01 && document.documentElement.clientHeight - vv.height > KEYBOARD;
}

/**
 * A finger that comes down while the box has the keyboard, and the keyboard is up: the page does not move for that
 * finger, from its first move until it is lifted, and once it drags the keyboard is put away. The box, its words and
 * the sifted list stay. The next finger moves the page as ever, and the box keeps to the top of the screen
 * (web#247, KE v2 cto's c7560003974).
 *
 * Why: with the keyboard up a phone moves what the screen shows over a page that does not itself move, so the box,
 * which keeps to the top of the page, slid off the top of the screen (a Galaxy S23, web#247 c7559677437). The keyboard
 * takes a moment to go down after it is put away, and a page let go in that moment would carry the box off all the
 * same: so the whole of that one drag is held, not only its start.
 *
 * - It goes by the keyboard, not by where the keyboard's focus is: an Android "back" takes the keyboard down and
 *   leaves the focus in the box, and a drag then moves the page at once.
 * - A drag that starts in the box (the caret moved, words marked) holds the page too and leaves the keyboard up. A
 *   press that does not drag is left alone: a card pressed opens its item.
 * - Only a finger counts: a wheel or a key that moves the page reaches none of this.
 * - A card's sideways swipe reads the finger itself and not the page's moving, so it works as ever.
 * - The listener that can stop the page (`touchmove`, not passive) is on the page only while the box has the focus,
 *   and until the finger then down is lifted: left there, every move of every page would wait for it.
 * - A click that the dragging finger might still be given when it lifts is held back: the drag has put the keyboard
 *   away and must not open the card under it as well. (A browser gives none to a finger it took for a drag by its own
 *   measure; this is for one whose measure is wider than `DRAG`.) It is that finger's click alone: the watch starts
 *   when the finger lifts and ends at the first of the click itself, the next finger down, and `CLICK` ms. A press
 *   straight after the drag is a press of its own: it opens its card, and the cross empties the box.
 */
function useDragPutsKeyboardAway({ open, box, field }: TodaySearchState) {
  useEffect(() => {
    const input = field.current;
    if (!open || !input) return;
    /** The finger now down came down with the keyboard up: the page is held for it. */
    let held = false;
    /** Where it came down, while it may still become the drag that puts the keyboard away. */
    let from: { x: number; y: number } | null = null;
    /** The finger now down has put the keyboard away. */
    let dragged = false;
    /** The finger that did has lifted, and a click it may be given is watched for: the timer that ends the watch. */
    let watched: number | undefined;
    let listening = false;
    const unwatch = () => {
      if (watched === undefined) return;
      clearTimeout(watched);
      watched = undefined;
      document.removeEventListener("touchstart", unwatch, true);
      document.removeEventListener("click", click, true);
    };
    const click = (ev: MouseEvent) => {
      unwatch();
      ev.preventDefault();
      ev.stopImmediatePropagation();
    };
    const watch = () => {
      unwatch();
      watched = window.setTimeout(unwatch, CLICK);
      document.addEventListener("touchstart", unwatch, { passive: true, capture: true });
      document.addEventListener("click", click, true);
    };
    const down = (ev: TouchEvent) => {
      const at = ev.touches[0];
      // A second finger changes nothing about the first.
      if (ev.touches.length !== 1 || !at) return;
      held = document.activeElement === input && keyboardUp();
      const inBox = ev.target instanceof Node && !!box.current?.contains(ev.target);
      from = held && !inBox ? { x: at.clientX, y: at.clientY } : null;
    };
    const move = (ev: TouchEvent) => {
      if (!held) return;
      if (ev.cancelable) ev.preventDefault();
      const at = ev.touches[0];
      if (!from || !at || Math.hypot(at.clientX - from.x, at.clientY - from.y) < DRAG) return;
      from = null;
      dragged = true;
      input.blur();
    };
    const up = (ev: TouchEvent) => {
      if (ev.touches.length > 0) return;
      // A touch the browser took away (`touchcancel`) is given no click.
      if (dragged && ev.type === "touchend") watch();
      held = false;
      from = null;
      dragged = false;
      if (document.activeElement !== input) stop();
    };
    const listen = () => {
      if (listening) return;
      listening = true;
      document.addEventListener("touchstart", down, { passive: true, capture: true });
      document.addEventListener("touchmove", move, { passive: false, capture: true });
      document.addEventListener("touchend", up, { passive: true, capture: true });
      document.addEventListener("touchcancel", up, { passive: true, capture: true });
    };
    const stop = () => {
      listening = false;
      held = false;
      from = null;
      dragged = false;
      document.removeEventListener("touchstart", down, true);
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", up, true);
      document.removeEventListener("touchcancel", up, true);
    };
    // The focus gone in the middle of a held drag (this hook's own doing, most often): the finger is waited for.
    const left = () => {
      if (!held) stop();
    };
    input.addEventListener("focus", listen);
    input.addEventListener("blur", left);
    if (document.activeElement === input) listen();
    return () => {
      stop();
      unwatch();
      input.removeEventListener("focus", listen);
      input.removeEventListener("blur", left);
    };
  }, [open]);
}

/**
 * The box. It is on the page while shut too, hidden, so that the press that opens it can give it the keyboard. Nothing
 * is sent anywhere: Enter, or a phone keyboard's "search" key, leaves the page as it is, and on a touch screen puts the
 * keyboard away so that the list is seen; so does a finger dragging on the page outside the box
 * (`useDragPutsKeyboardAway`).
 */
export function TodaySearchBox({ search }: { search: TodaySearchState }) {
  useDragPutsKeyboardAway(search);
  return (
    <form
      class="today-search"
      id="today-search"
      role="search"
      ref={search.box}
      hidden={!search.open}
      onSubmit={(ev) => {
        ev.preventDefault();
        if (isTouch()) search.field.current?.blur();
      }}
    >
      <input
        ref={search.field}
        type="search"
        data-testid="today-search"
        enterkeyhint="search"
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        aria-label={t("today.search")}
        placeholder={t("today.search.hint")}
        value={search.words}
        onInput={(ev) => search.type(ev.currentTarget.value)}
        onKeyDown={(ev) => {
          if (ev.key !== "Escape" || ev.isComposing) return;
          ev.preventDefault();
          search.shut();
        }}
      />
      {search.words !== "" && (
        <button
          class="today-search-clear"
          type="button"
          data-testid="today-search-clear"
          aria-label={t("today.search.clear")}
          title={t("today.search.clear")}
          onClick={() => {
            search.type("");
            search.field.current?.focus();
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          </svg>
        </button>
      )}
    </form>
  );
}
