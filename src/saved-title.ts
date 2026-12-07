// web#150: a link that has just come in is called by its site until the core has read the page; then it has the page's
// title. Under "saved" (the approval page, Today's card) the name follows: the one item is read again for a while, and
// the page's title replaces the site's name when it is there. Here: when that reading begins, what one reading says,
// and how the list under Today's card gets the title in the same drawing. The hook is in `use-saved-title.ts`.
import { createStore } from "./store";

/** While the page is in front, how often the item is read, and for how long from the moment the page first had it. */
export const READ_EVERY_MS = 2500;
export const READ_FOR_MS = 60000;
/** An item saved this long ago is not read at all: the core has long finished with its page. */
export const READ_UNTIL_AGE_MS = 10 * 60000;

/** What of an item decides it. */
export interface Named {
  kind?: string;
  title?: string | null;
  site?: string | null;
  url?: string | null;
  created_at?: string;
  content_unavailable?: boolean;
  video_state?: string | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const noWww = (host: string) => host.replace(/^www\./i, "");

/**
 * Whether a link is called by its site, not by a title: its `title` is its `site`, or the host of its address, with or
 * without `www.`. That is what the core calls a link that came without a title, until it has read the page. An item
 * with no title at all is not one of these (the core gives none).
 */
export function namedBySite(item: Named): boolean {
  const title = item.title?.trim();
  if (item.kind !== "link" || !title) return false;
  if (item.site?.trim() && same(noWww(title), noWww(item.site))) return true;
  try {
    const at = new URL(item.url ?? "");
    return [at.hostname, at.host].some((h) => same(noWww(title), noWww(h)));
  } catch {
    return false;
  }
}

/**
 * Whether the page's title may still come for an item as it was first read: a link called by its site, whose page the
 * core has not given up on (`content_unavailable`), which has no video (the core has read the page by the time it says
 * anything of a video), and which was saved less than ten minutes ago.
 */
export function mayGetTitle(first: Named, now: number): boolean {
  if (!namedBySite(first) || first.content_unavailable || first.video_state) return false;
  return !tooOld(first, now);
}

/** Saved ten minutes ago or more. A time that cannot be read counts as old: nothing is read for it. */
export function tooOld(item: Named, now: number): boolean {
  const at = Date.parse(item.created_at ?? "");
  return !Number.isFinite(at) || now - at >= READ_UNTIL_AGE_MS;
}

/**
 * What one later reading of the item says. `title`: it is called something else than when it was first read; that is
 * taken, and nothing more is read. It is not compared with `site`: the core may put the page's own site there at the
 * same moment. `nothing`: the name is the same and the core has finished with the page (it could not be read, or the
 * item's video is spoken of), so no title will come; the site's name stays, and nothing more is read, at a coming back
 * either. `wait`: neither yet. `stage` says nothing here: an item may be sorted before its page is read.
 */
export function readingSays(first: Named, next: Named): "title" | "nothing" | "wait" {
  if ((next.title ?? "") !== (first.title ?? "")) return "title";
  return next.content_unavailable || next.video_state ? "nothing" : "wait";
}

/** A title that was read for an item under "saved": what the item was called before (`from`), and what it is called now. */
export interface TitleRead {
  from: string;
  title: string;
  site?: string | null;
}

/** The titles read so, by item: a list on the same page shows them in the same drawing as the card does, without asking. */
export const titlesRead = createStore<Record<string, TitleRead>>({});

export function noteTitleRead(id: string, read: TitleRead) {
  titlesRead.set((all) => ({ ...all, [id]: read }));
}

/**
 * A list with the titles that were read put in. Only where the list still has the name from before: a list that was
 * read later knows better and is left as it is. Order and everything else of the items stay; the same list is given
 * back when nothing is put in.
 */
export function withTitlesRead<T extends { id: string; title: string; site?: string | null }>(items: T[], read: Record<string, TitleRead>): T[] {
  if (!items.some((i) => read[i.id]?.from === i.title)) return items;
  return items.map((i) => {
    const r = read[i.id];
    return r && r.from === i.title ? { ...i, title: r.title, site: r.site ?? i.site } : i;
  });
}
