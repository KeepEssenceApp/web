// Today as one list (web#245): every item of today is one card of the same size, newest saved first. What each card
// says is decided here, apart from the page, so that the checks can go through every case without a browser. What the
// user dealt with is not a card among the others since web#368: it is a short line under "Handled" at the foot of the
// list (`today-handled.ts`), and a card only for as long as the sentence about its mark stands.
//
// - The order is the moment of saving and nothing else: an analysis that lands, a mark, the deep-dive queue change what
//   the card says and never where it stands.
// - Line 1 is the title, with one label at its right end that says how far the item got; line 2 is the site (or the
//   days left when few are left) and when it was saved; line 3, two lines high, says what the item is about.
// - "Being analysed" is said from the item's own field `working` (core#129) and from nothing else.
import { CORE_KIND_NAMES } from "./i18n/core-names";
import { waitingLifeOf, type Life } from "./item-life";
import { itemUnreadable } from "./unreadable";
import type { Item, ItemKind, LangText, Signal, Verdict } from "./types";

// ---------------------------------------------------------------- order

const savedAt = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? 0 : at;
};

/**
 * Newest saved first. Two items saved at the same moment keep one order between them (by id), whatever order they came
 * in: the core lists the analysed items first, so an analysis that lands changes the order the list arrives in, and
 * that must not move a card.
 */
export function bySaved(a: Pick<Item, "id" | "created_at">, b: Pick<Item, "id" | "created_at">): number {
  const later = savedAt(b.created_at) - savedAt(a.created_at);
  if (later !== 0) return later;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The whole list in the order of the page. */
export const todayList = <T extends Pick<Item, "id" | "created_at">>(items: readonly T[]): T[] => [...items].sort(bySaved);

// ---------------------------------------------------------------- the label

/**
 * What a card's label says. One of these for every item. The three verdicts are an analysed item's, said alone ("Worth a
 * deep dive"); `analysed` is an analysis that carries no verdict.
 */
export type Mark = "queued" | Signal | "unreadable" | Verdict | "analysed" | "working" | "received";

/** The four labels of how far an item got, and `handled` for what the user has dealt with. */
export type Label = "handled" | "unreadable" | "analysed" | "working" | "received";

/**
 * Which label, the first that applies from the top (cto on web#245, c7515332768):
 *
 * 1. handled by the user: in the deep-dive queue, or marked seen / not interested;
 * 2. could not be analysed: nothing was fetched (`content_unavailable`), or the analysis says only that;
 * 3. analysed: there is an analysis, said with its verdict;
 * 4. being analysed: `working === true`, the item is held for reading at this moment (core#129);
 * 5. received: everything else.
 *
 * `working` absent (a core older than the field) or `false` is "received". Nothing is guessed from `stage` or from the
 * status line: `triaged` means sorted and waiting, and an account nobody comes to read for would show a page of moving
 * marks that never stop.
 */
export function markOf(i: Pick<Item, "analysis" | "signal" | "in_queue" | "content_unavailable" | "working">): Mark {
  if (i.in_queue) return "queued";
  if (i.signal) return i.signal;
  if (itemUnreadable(i)) return "unreadable";
  if (i.analysis) return i.analysis.verdict ?? "analysed";
  return i.working === true ? "working" : "received";
}

/** Handled by the user: the card is drawn fainter while it still stands; after that the item is a line under "Handled" (web#368). */
export const isHandledMark = (m: Mark) => m === "queued" || m === "seen" || m === "not_interested";

/** The label a mark belongs to: the card's light background goes by it. */
export const labelOf = (m: Mark): Label => (isHandledMark(m) ? "handled" : m === "unreadable" || m === "working" || m === "received" ? m : "analysed");

// ---------------------------------------------------------------- line 1: the title

/** The host of an address; nothing for no address, or one that is none. */
export const hostOf = (url: string | null | undefined) => {
  try {
    return url ? new URL(url).hostname : "";
  } catch {
    return "";
  }
};
const bare = (host: string) => host.trim().toLowerCase().replace(/^www\./, "");

/**
 * Whether the title the core sent is a stand-in and not a name of the item's own. The item carries no field that says
 * so, so this reads it off the way the core names an item without a title today (core `displayTitle`, and the save in
 * `handlers/items.ts`): a link is called by the host of its address; an item with an empty title is called by its kind
 * (its kind's name, `i18n/core-names.ts`), or by the sentence "content unavailable" when nothing was fetched. When the core changes how it
 * names them, this follows (web#245, cto's point 1, way (b)).
 */
export function isStandInTitle(i: Pick<Item, "title" | "kind" | "site" | "url">, unavailableWords?: LangText): boolean {
  const title = (i.title ?? "").trim();
  if (!title) return true;
  if (CORE_KIND_NAMES[i.kind]?.includes(title)) return true;
  if (unavailableWords && (title === unavailableWords.zh || title === unavailableWords.en)) return true;
  if (i.kind === "link") {
    const name = bare(title);
    if ((i.site && name === bare(i.site)) || (hostOf(i.url) && name === bare(hostOf(i.url)))) return true;
  }
  return false;
}

/**
 * The address that stands on line 1 in a title's place, or nothing. A link with no title of its own, on a card labelled
 * "received", "analysing" or "couldn't analyse": those cards say one sentence about that state in the second block, so
 * the address is what tells one from the next (web#281, the same rule as the first seconds of a link just saved,
 * web#283). The address is as `addressOf` gives it: no scheme. Every other card without a title is named as before.
 */
export function titleAddressOf(i: Pick<Item, "title" | "kind" | "site" | "url" | "analysis" | "signal" | "in_queue" | "content_unavailable" | "working">, unavailableWords?: LangText): string | null {
  if (i.kind !== "link" || !i.url) return null;
  const mark = markOf(i);
  if (mark !== "received" && mark !== "working" && mark !== "unreadable") return null;
  return isStandInTitle(i, unavailableWords) ? addressOf(i.url) || null : null;
}

/** The key of the sentence a notification names such an item by ("A page you saved"): the same words here. */
export const untitledKey = (kind: ItemKind) => `one_untitled_${kind}` as const;

// ---------------------------------------------------------------- line 3: what it is about

/**
 * `summary`: the analysis's; `video`: the video is being read; `about_…`: the sentence of a card labelled "received",
 * "analysing" or "couldn't analyse"; `address`: the link without its scheme; the rest: one sentence by kind.
 */
export type Second =
  | { is: "summary" | "address"; text: string }
  | { is: "video" }
  | { is: "about_received" | "about_working" | "about_unreadable" }
  | { is: "open_text" | "open_image" | "open_file" };

/** The address as line 3 shows it: no scheme, no slash at the end of a bare host. */
export const addressOf = (url: string) => url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^([^/?#]+)\/$/, "$1");

/**
 * Line 3. An analysed item: its summary. While the item's video is being read, the sentence about that. A card whose
 * label is "received", "analysing" or "couldn't analyse" says one sentence about that state (web#281), whatever its
 * analysis holds. Any other card without a summary (handled before it was analysed, or an analysis that says nothing)
 * says what it is, as before (web#245): a link its address, text, an image and a file a sentence each.
 */
export function secondOf(i: Pick<Item, "kind" | "url" | "analysis" | "video_state" | "content_unavailable" | "signal" | "in_queue" | "working">): Second {
  const summary = i.analysis && !itemUnreadable(i) ? (i.analysis.summary ?? "").trim() : "";
  if (summary) return { is: "summary", text: summary };
  if (i.video_state === "reading") return { is: "video" };
  const mark = markOf(i);
  if (mark === "received" || mark === "working" || mark === "unreadable") return { is: `about_${mark}` };
  if (i.kind === "link" && i.url) return { is: "address", text: addressOf(i.url) };
  return { is: i.kind === "image" ? "open_image" : i.kind === "file" ? "open_file" : "open_text" };
}

// ---------------------------------------------------------------- line 2: where from, how long left, when

/** Fewer days left than this, and the card says so in the site's place. */
export const EXPIRING_DAYS = 3;

/**
 * What stands before the time of saving: the site, or, when fewer than three days are left, the words about the time left
 * ("2 days left", "Ends today"). Which words, and when there are none, is `waitingLifeOf`'s (`item-life.ts`), the one
 * place that decides it: kept items and items just saved (nothing decided yet, QA #32) have no days to show, and an
 * item the deep-dive queue holds with no days left does not say "ends today" (web#82). All of those keep the site.
 * An item without a site (text, an image) has the time alone.
 */
export type Where = { is: "site"; text: string } | { is: "life"; life: Life } | null;

export function whereOf(i: Pick<Item, "site" | "stage" | "pinned" | "days_left" | "in_queue">): Where {
  const site = (i.site ?? "").trim();
  const life = waitingLifeOf(i);
  const few = !!life && (life.key === "today.last_day" || (life.key === "today.days_left" && (life.vars?.n ?? EXPIRING_DAYS) < EXPIRING_DAYS));
  return few ? { is: "life", life: life! } : site ? { is: "site", text: site } : null;
}

/** When it was saved, as the card writes it. `time` is "19:42", `date` is the day's own words. */
export type When = { is: "just_now" } | { is: "minutes"; n: number } | { is: "today" | "yesterday"; time: string } | { is: "date"; date: string };

const dayOf = (at: number, timeZone?: string) => {
  const parts = (zone?: string) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(new Date(at));
  try {
    return parts(timeZone);
  } catch {
    return parts();
  }
};
const fmt = (at: number, locale: string, options: Intl.DateTimeFormatOptions, timeZone?: string) => {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(at));
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(new Date(at));
  }
};
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
/** How many days of the calendar ago a moment was, in the user's time zone: 0 today, 1 yesterday. */
export const daysBackOf = (iso: string, now: number, timeZone?: string) => dayNumber(dayOf(now, timeZone)) - dayNumber(dayOf(savedAt(iso), timeZone));

/**
 * Under a minute: "just now". Under an hour: the minutes. The same day: "Today 19:42"; the day before: "Yesterday
 * 21:40"; earlier: the date, with the year when it is not this year. Days are the account's (its time zone), as the
 * days left are. The clock is 24 hours in both languages. A time ahead of this device's clock reads "just now".
 */
export function whenOf(created_at: string, now: number, timeZone: string | undefined, locale: string): When {
  const at = savedAt(created_at);
  const ms = now - at;
  if (ms < 60_000) return { is: "just_now" };
  if (ms < 3_600_000) return { is: "minutes", n: Math.floor(ms / 60_000) };
  const day = dayOf(at, timeZone);
  const today = dayOf(now, timeZone);
  const back = dayNumber(today) - dayNumber(day);
  if (back <= 1) {
    const time = fmt(at, "en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone);
    return { is: back === 1 ? "yesterday" : "today", time };
  }
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  const options: Intl.DateTimeFormatOptions = locale.startsWith("zh")
    ? { month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }
    : { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) };
  return { is: "date", date: fmt(at, locale, options, timeZone) };
}

// ---------------------------------------------------------------- a press not read back yet

/**
 * A change the user pressed (a mark, the queue, or the way back from either) that this page has not read back from the
 * core yet. `settled` is the refresh that the core's answer to it started, yes or no; absent while the write is on its way.
 */
export interface PendingChange {
  change: { signal?: Signal | null; in_queue?: boolean };
  settled?: number;
}

/**
 * The list as the user has it now: what was read, with the presses that are not read back yet put over it. `readFor` is
 * the refresh the list was read for. On a wide screen the three actions are pressed in the panel beside the list; the
 * card changes its mark at that moment, and a read of the list asked while the write was still on its way (the quiet ask
 * every 15 s) must not put the old mark back for a moment (web#245, gate 4). A press counts from the moment it is made
 * until the list has been read again after the core answered it: that read is the core's own word, a yes or a no, and
 * is what stays.
 */
export function withPending<T extends Pick<Item, "id" | "signal" | "in_queue">>(items: readonly T[], pending: Readonly<Record<string, PendingChange>>, readFor: number): T[] {
  let changed = false;
  const next = items.map((i) => {
    const p = pending[i.id];
    if (!p || (p.settled !== undefined && p.settled <= readFor)) return i;
    changed = true;
    return { ...i, ...p.change };
  });
  return changed ? next : (items as T[]);
}
