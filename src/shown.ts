// The lists that answer where a marked item goes, and the way from the sentence to the item's row (internal-qa#145,
// F14–F16). What a list answers is decided in `destination.ts`; this is the part that needs the page.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { Found, Group } from "./destination";
import { said } from "./lib";
import { go } from "./router";
import { createStore, useStore } from "./store";

/** What a list answered, with the address the list was at. */
export interface Destination extends Found {
  at: string;
}

type Finder = (id: string) => Found | null;
const lists = new Set<Finder>();

/** A list answers for its items for as long as it is on the screen, with what it shows at the moment it is asked. */
export function useDestinations(find: Finder) {
  const latest = useRef(find);
  latest.current = find;
  useEffect(() => {
    const ask: Finder = (id) => latest.current(id);
    lists.add(ask);
    return () => void lists.delete(ask);
  }, []);
}

/** Where the item goes when it is marked now, or null when no list on the screen holds it. Asked before the mark is shown. */
export function destinationOf(id: string): Destination | null {
  for (const find of lists) {
    const found = find(id);
    if (found) return { ...found, at: location.pathname + location.search };
  }
  return null;
}

/**
 * The row the user asked to be shown, by pressing the group's name in a sentence. `said` is that sentence: the request
 * lasts as long as the sentence is on the screen, so one that could not be met (the core refused the mark, and the item
 * never came into the group) does not open anything later.
 */
export const wanted = createStore<{ group: Group; id: string; said: number } | null>(null);

/**
 * Pressed on the group's name: ask for the row. While a list that holds the item is on the screen the address stays as
 * it is; when the user has left the list meanwhile, the page goes back to where it was.
 */
export function show(to: Destination, id: string, sentence: number) {
  wanted.set({ group: to.group, id, said: sentence });
  if (!destinationOf(id)) go(to.at);
}

/**
 * The list's side. Once the row that was asked for is in this list's group (`has`), the group is opened, and the row is
 * brought into view and takes the keyboard. The row may come a moment after the press: a mark made in the panel beside
 * the list reaches the list with the core's answer.
 */
export function useShown(group: Group, has: (id: string) => boolean, box: RefObject<HTMLDetailsElement>, row: (id: string) => string) {
  const want = useStore(wanted);
  const here = want && want.group === group && has(want.id) ? want : null;
  useEffect(() => {
    if (!here) return;
    wanted.set(null);
    const details = box.current;
    if (!details || said.get()?.id !== here.said) return;
    details.open = true;
    reveal(details.querySelector<HTMLElement>(row(here.id)));
  }, [here]);
}

/**
 * Brings a row into view and gives it the keyboard. Nothing moves by itself: the list is put where the row is, and the
 * row is marked (`data-found`) until the keyboard leaves it, since a focus the page sets after a click shows no ring.
 */
export function reveal(row: HTMLElement | null) {
  if (!row) return;
  const link = row.querySelector<HTMLElement>("a[href]") ?? row;
  if (link === row) row.tabIndex = -1;
  row.dataset.found = "";
  const left = (ev: FocusEvent) => {
    if (ev.relatedTarget instanceof Node && row.contains(ev.relatedTarget)) return;
    delete row.dataset.found;
    row.removeEventListener("focusout", left);
  };
  row.addEventListener("focusout", left);
  row.scrollIntoView({ block: "center" });
  link.focus({ preventScroll: true });
}
