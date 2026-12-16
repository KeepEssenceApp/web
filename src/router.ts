import { createStore, useStore } from "./store";

const here = () => ({ path: location.pathname, search: location.search });
const route = createStore(here());

/** Which entry of the row at the foot a path is the page of; an item, the calendar, the account are of none. */
const entryOf = (path: string): string | null => {
  const first = path.split("/")[1] ?? "";
  return first === "" ? "today" : ["digest", "notes", "assistants"].includes(first) ? first : null;
};
let entry: string | null = null;
let anew = false;
/** The address changed (or the page was loaded): is the entry it is at another one than the last one that was on? */
function note() {
  const now = entryOf(location.pathname);
  if (!now) return;
  anew = now !== entry;
  entry = now;
}
note();
/**
 * Was the entry that is on the screen come to from another one, or by loading the page? Not so when it is come back
 * to from a page that is no entry (an item, the calendar, the account) or moved about in (`src/enter.ts`).
 */
export const enteredAnew = () => anew;

window.addEventListener("popstate", () => {
  note();
  route.set(here());
});

/**
 * `state` is for the entry this makes: only the ways from Today to an item and to the calendar give one (`today-back.ts`).
 * `stay`: the page under the new address is the one that is on the screen (a card that comes up over it, web#284), so
 * it is left where it stands.
 */
export function go(to: string, replace = false, state: object | null = null, stay = false) {
  if (to === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](state, "", to);
  note();
  route.set(here());
  if (!stay) window.scrollTo(0, 0);
}

export const useRoute = () => useStore(route);

/** Lets plain <a href> navigate inside the app. */
export function onLinkClick(ev: MouseEvent) {
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const a = (ev.target as Element | null)?.closest?.("a");
  if (!a || a.target || a.hasAttribute("download")) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//")) return;
  ev.preventDefault();
  go(href);
}
