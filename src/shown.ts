// The lists that answer where a marked item goes, and the way from the sentence to the item's row (internal-qa#145,
// F14–F16). What a list answers is decided in `destination.ts`; this is the part that needs the page.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { Found, Group } from "./destination";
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
 * The row the user asked to be shown, by pressing the group's name in the sentence about a mark. The press is kept until
 * that mark has its answer, however long the core takes: the sentence goes after its eight seconds, the press does not go
 * with it (QA's return on internal-qa#145: a mark answered after 9.5 s left the row folded away). It is void when the core
 * refuses the mark, when the user has left the list by the time the answer comes (`show`), and when the user does
 * something else with an item before it was met (`forget`), so that it opens nothing later.
 */
export const wanted = createStore<{ group: Group; id: string } | null>(null);

/** The user did something else with an item (marked one, took a mark back): a press that was not met yet is void. */
export const forget = () => wanted.set(null);

/**
 * Pressed on the group's name: ask for the row. `sent` is the mark the sentence is about: true once the core has taken
 * it, false when it refused. While a list that holds the item is on the screen the address stays as it is; when the user
 * has left the list meanwhile, the page goes back to where it was.
 */
export function show(to: Destination, id: string, sent: Promise<boolean>) {
  const want = { group: to.group, id };
  wanted.set(want);
  const here = !!destinationOf(id);
  if (!here) go(to.at);
  void sent.then((ok) => {
    if (wanted.get() !== want) return;
    // Refused: the item does not come into the group, and this press must not wait for a later mark of it.
    // Taken, but the list the press was made beside is gone from the screen: there is nothing to open, now or on the way back.
    if (!ok || (here && !destinationOf(id))) wanted.set(null);
  });
}

/**
 * The list's side. Once the row that was asked for is in this list's group (`has`), the group is opened, and the row is
 * brought into view and takes the keyboard. The row may come after the press, and after the sentence has gone: a mark
 * made in the panel beside the list reaches the list with the core's answer.
 */
export function useShown(group: Group, has: (id: string) => boolean, box: RefObject<HTMLDetailsElement>, row: (id: string) => string) {
  const want = useStore(wanted);
  const here = want && want.group === group && has(want.id) ? want : null;
  useEffect(() => {
    if (!here) return;
    wanted.set(null);
    const details = box.current;
    if (!details) return;
    details.open = true;
    reveal(details.querySelector<HTMLElement>(row(here.id)));
  }, [here]);
}

/**
 * A part of Today's list that was asked for from outside the page: the notification about what could not be read was
 * pressed, and the address it opens names the part (`public/sw.js`: `/?part=unreadable`). `list` is the list that was
 * on the page when it was asked for, or undefined when none was yet.
 */
export type Part = "unreadable";
export const wantedPart = createStore<{ part: Part; list: unknown } | null>(null);

/** The part an address asks for, or null. */
export const partOf = (search: string): Part | null => (new URLSearchParams(search).get("part") === "unreadable" ? "unreadable" : null);

/**
 * The list's side. Once the part that was asked for is on the page (`there`), its newest card (`row`) is brought into
 * view and takes the keyboard. A page that was behind when the push came may still show the list from before it: for that list the
 * asking waits, and the next list read decides. A list read after the asking that has no such part ends it, so that
 * nothing moves by itself later.
 */
export function usePart(part: Part, list: unknown, there: boolean, row: () => HTMLElement | null) {
  const want = useStore(wantedPart);
  useEffect(() => {
    if (!want || want.part !== part || list === undefined) return;
    if (there) {
      wantedPart.set(null);
      reveal(row());
    } else if (list !== want.list) wantedPart.set(null);
  }, [want, list, there]);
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
