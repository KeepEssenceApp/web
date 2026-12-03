import { createStore, useStore } from "./store";

const here = () => ({ path: location.pathname, search: location.search });
const route = createStore(here());

/**
 * How many times the user has chosen where to be: by going somewhere (a link or a control of the app, the browser's
 * back and forward), or by asking to be shown a place on the page they are on (`chose`). Going to the address the page
 * is at already is one too (it is where the user last chose to be). The page rewriting its own address (`replace`) is
 * not.
 * Something promised before such a choice and due after it compares this number then and now, and not the two
 * addresses: someone who went away and came back has chosen since, and stays (internal-qa#145).
 */
let moves = 0;
export const moved = () => moves;
/**
 * The user chose a place without the address changing: the group's name pressed in the sentence about a mark, which
 * shows the item's row on the page they are on. A link pressed earlier that still waits for the core does not take
 * them from it (Project's ruling on internal-qa#145, comment 7379202868).
 */
export const chose = () => void moves++;

window.addEventListener("popstate", () => {
  moves++;
  route.set(here());
});

export function go(to: string, replace = false) {
  if (!replace) moves++;
  if (to === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](null, "", to);
  route.set(here());
  window.scrollTo(0, 0);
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
