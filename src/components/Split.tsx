import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { go as plainGo } from "../router";
import { createStore, useStore } from "../store";
import { Said } from "./ui";

/** How many lists with a column beside them are on the screen: while one is, the sentence about what just happened is said in that column and not at the top of the screen (web#285). */
export const splitsOn = createStore(0);
/** How many things open in the column say that sentence themselves, above their own row of buttons (the item): the column then does not say it a second time. */
const footsOn = createStore(0);
/** What is open in the column has a foot of its own for the sentence, for as long as it is on the screen. */
export function usePanelFoot(on: boolean) {
  useLayoutEffect(() => {
    if (!on) return;
    footsOn.set((n) => n + 1);
    return () => footsOn.set((n) => n - 1);
  }, [on]);
}

/** What a row of the list says about itself: where it opens, and whether it is the one that is open. */
export const opens = (href: string | null | undefined, selected: boolean) =>
  href ? { "data-open": href, "aria-current": selected ? ("true" as const) : undefined } : {};

const TYPING = "input, textarea, select, [contenteditable]";
const PRESSABLE = "a, button, input, textarea, select, label, summary";
/** What the up and down keys already do something in, outside the list: there they are left alone. */
const OWN_KEYS = "summary, audio, video, [role=radio], [role=tab], [role=slider], [role=listbox], [role=option], [role=menuitem]";

/**
 * Wide screens: the list on the left, what is open on the right, one line between them.
 * A row that carries `data-open` opens in the panel when it is clicked. The up and down keys move from row to row:
 * with the keyboard in the list, and with `anywhere` (the lists of things to read: Today, the daily digest, the notes)
 * without the list having been pressed first (web#285), wherever the keyboard is on the page, except in a field and in
 * what uses those keys itself. A row reached with the keys takes the place of the entry before it in the browser's
 * history, so "back" does not walk through the rows one by one. Escape goes back to `close` (nothing open).
 * `go` makes the entry for what these open, when the page has a way of its own to make it (the calendar).
 * The sentence about what just happened stands at the foot of the panel, unless what is open says it itself.
 */
export function Split({ list, panel, close, label, at, go = plainGo, anywhere = false }: { list: ComponentChildren; panel: ComponentChildren; close?: string; label: string; at: string; go?: (to: string, replace?: boolean) => void; anywhere?: boolean }) {
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const ownFoot = useStore(footsOn) > 0;
  useLayoutEffect(() => {
    splitsOn.set((n) => n + 1);
    return () => splitsOn.set((n) => n - 1);
  }, []);

  // A newly opened thing starts at its top.
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [at]);

  useEffect(() => {
    if (!close) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || location.pathname + location.search === close) return;
      // A dialog closes itself first; Escape in a field belongs to the field.
      if (document.querySelector(".scrim") || (ev.target as Element | null)?.closest?.(TYPING)) return;
      const was = listRef.current?.querySelector<HTMLElement>("[data-open][aria-current]");
      go(close);
      focusRow(was);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, go]);

  const rows = () => [...(listRef.current?.querySelectorAll<HTMLElement>("[data-open]") ?? [])].filter((el) => el.offsetParent !== null && !el.closest("[data-out], [data-none]"));

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.key !== "ArrowDown" && ev.key !== "ArrowUp") || ev.defaultPrevented || ev.altKey || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      const target = ev.target instanceof Element ? ev.target : document.body;
      if (target.closest(TYPING) || document.querySelector(".scrim, .compose-scrim")) return;
      if (!listRef.current?.contains(target) && (!anywhere || target.closest(OWN_KEYS))) return;
      const all = rows();
      if (all.length === 0) return;
      let i = all.findIndex((el) => el.hasAttribute("aria-current"));
      // Nothing open: go on from the row that has the focus, or start at the nearer end.
      if (i < 0) i = all.findIndex((el) => el.contains(target));
      if (i < 0) i = ev.key === "ArrowDown" ? -1 : all.length;
      const next = all[Math.max(0, Math.min(all.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)))];
      ev.preventDefault();
      go(next.dataset.open!, true);
      focusRow(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, anywhere]);

  const onClick = (ev: MouseEvent) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const target = ev.target as Element;
    const row = target.closest<HTMLElement>("[data-open]");
    // Pressing a control inside a row does that control's job; selecting text selects text.
    if (!row || target.closest(PRESSABLE) || String(getSelection() ?? "") !== "") return;
    go(row.dataset.open!);
    focusRow(row);
  };

  return (
    <div class="split">
      <div class="split-list" ref={listRef} onClick={onClick} data-testid="split-list">
        {list}
      </div>
      <aside class="split-panel" ref={panelRef} aria-label={label} data-testid="panel">
        {panel}
        {!ownFoot && (
          <div class="split-said">
            <Said at="panel" />
          </div>
        )}
      </aside>
    </div>
  );
}

/** Keeps the keyboard in the list: focus goes to the row's own link (or the row itself). */
function focusRow(row: HTMLElement | null | undefined) {
  if (!row) return;
  const href = row.dataset.open ?? "";
  const link = row.matches("a") ? row : ([...row.querySelectorAll<HTMLElement>("a[href]")].find((a) => a.getAttribute("href") === href) ?? row);
  if (link === row && !row.matches("a, button")) row.tabIndex = -1;
  link.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
}
