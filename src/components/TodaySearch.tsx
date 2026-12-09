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

/**
 * The box. It is on the page while shut too, hidden, so that the press that opens it can give it the keyboard. Nothing
 * is sent anywhere: Enter, or a phone keyboard's "search" key, leaves the page as it is, and on a touch screen puts the
 * keyboard away so that the list is seen.
 */
export function TodaySearchBox({ search }: { search: TodaySearchState }) {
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
