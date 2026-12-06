import { createStore, useStore } from "./store";

const here = () => ({ path: location.pathname, search: location.search });
const route = createStore(here());

window.addEventListener("popstate", () => route.set(here()));

/**
 * Goes to `to` inside the app. `stay`: the reader went nowhere, the page they are on only takes another address (the
 * approval page taking the newest one, web#148): it is left scrolled where it is. Every other going starts at the top.
 */
export function go(to: string, replace = false, stay = false) {
  if (to === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](null, "", to);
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
