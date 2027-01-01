// The line under Today's title must not push the list down under a finger (web#532).
//
// The list and what decides the line (the status, and whether the latest daily digest is unread) are asked at the
// same moment. Three things follow, and this file holds what they need to know of each other:
// 1. The list waits for that answer, 200 ms at most from the moment it is here itself (`heldForLine`): when both are
//    here the page is drawn once, the line in its place, and nothing moves afterwards.
// 2. After those 200 ms the list is drawn without the line and without room for it. A line that is known only then
//    comes late (`listCameFirst`): it grows into its place over `--ke-dur-base`, and only while the person has not
//    pressed or scrolled the list (`mayComeLate`). Once they have, it waits until they are back at the top of the
//    page (`returned`), or for the next time Today is opened. Where less motion is asked for it never grows in: it
//    is there the next time Today is opened.
// 3. A line that is called for later, on a page that had its first answer long ago (the assistants got into trouble
//    a minute ago), is drawn as it always was. That is not this ticket's.
import { createStore } from "./store";
import { digestAsked, statusSeen } from "./session";

/** How long the list waits for the line's answer once it is here itself. */
export const LINE_WAIT_MS = 200;

/** What decides the line is known: the status has been read, and whether a daily digest is unread. */
export const lineAnswered = () => statusSeen.get() !== null && digestAsked.get();

/** The first list of a visit to Today, kept back until the line is answered or `LINE_WAIT_MS` have passed. */
export function heldForLine<T>(list: T): Promise<T> {
  if (lineAnswered()) return Promise.resolve(list);
  return new Promise((resolve) => {
    let stops: (() => void)[] = [];
    const done = () => {
      stops.forEach((stop) => stop());
      stops = [];
      resolve(list);
    };
    const look = () => void (lineAnswered() && done());
    const timer = setTimeout(done, LINE_WAIT_MS);
    stops = [statusSeen.subscribe(look), digestAsked.subscribe(look), () => clearTimeout(timer)];
  });
}

/** Today's list is on the page. */
let listShown = false;
/** It was put there before the line was answered: a line that is called for by that answer comes late. */
let cameFirst = false;
/** The person has pressed or scrolled the list since. */
let touched = false;
/** They scrolled away from the top of the page. */
let away = false;
/** Counts the times the person came back to the top of the page after touching the list: a line that waited may come. */
export const returned = createStore(0);

export const listIsShown = () => listShown;
export const listCameFirst = () => cameFirst;
const lessMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A late line may grow into its place now: motion is not held back, and the list is not under a finger. */
export const mayComeLate = () => !lessMotion() && !touched;

/**
 * Today's page, from the moment its list is drawn until it is taken off the page: notes whether the list came before
 * the line's answer, and whether the person presses or scrolls it. `page` is the page's box; the head of the page
 * (its title, the line itself) is not the list.
 */
export function watchList(page: HTMLElement): () => void {
  listShown = true;
  cameFirst = !lineAnswered();
  touched = away = false;
  const press = (ev: Event) => {
    if (!(ev.target instanceof Element) || !ev.target.closest(".page-head")) touched = true;
  };
  const scroll = (ev: Event) => {
    const target = ev.target;
    const box = target === document ? document.scrollingElement : target instanceof Element && target.contains(page) ? target : null;
    if (!box) return;
    if (box.scrollTop > 0) {
      touched = away = true;
    } else if (away) {
      touched = away = false;
      returned.set((n) => n + 1);
    }
  };
  page.addEventListener("pointerdown", press, true);
  page.addEventListener("keydown", press, true);
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  return () => {
    page.removeEventListener("pointerdown", press, true);
    page.removeEventListener("keydown", press, true);
    document.removeEventListener("scroll", scroll, true);
    listShown = cameFirst = touched = away = false;
  };
}
