// The daily digest from 761 px wide (web#350): a month at the top of the list's column, a day's digest as rows under
// it, and what the chosen row holds beside it. What is decided without a browser is here: the month's grid, which row
// the address names, the rows in their order and the one to move on to.
import type { DigestDay } from "./digest-days";
import type { Digest } from "./types";

/** `YYYY-MM-DD` of a moment in a time zone; in the browser's own zone when the zone is not one it knows. */
export function dayIn(zone: string | undefined, now: Date = new Date()): string {
  const parts = (timeZone?: string) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).formatToParts(now);
  let got: Intl.DateTimeFormatPart[];
  try {
    got = parts(zone);
  } catch {
    got = parts();
  }
  const of = (type: string) => got.find((p) => p.type === type)?.value ?? "";
  return `${of("year")}-${of("month")}-${of("day")}`;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const monthOf = (day: string) => day.slice(0, 7);

/** The month `by` months after `month` (before it, when negative). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * A month as the cells of a grid seven wide: its days in order, with `null` for the cells before the first day and
 * after the last one, so that every row is whole. `firstDay` is the weekday a row starts with: 1 Monday … 7 Sunday.
 */
export function monthGrid(month: string, firstDay = 1): (string | null)[] {
  if (!MONTH.test(month)) return [];
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // 0 Sunday … 6 Saturday → how many cells stand before the 1st.
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() - (firstDay % 7) + 7) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** The weekdays of a row of the grid, as days that are known to fall on them (the first week of January 2024 starts on a Monday). */
export const weekdaysFrom = (firstDay = 1): string[] => Array.from({ length: 7 }, (_, i) => `2024-01-${String(((firstDay - 1 + i) % 7) + 1).padStart(2, "0")}`);

/** The digest before `day` and the one after it, among the days that have one (`days` in any order). A day that has none still has neighbours. */
export function neighbours(days: readonly DigestDay[], day: string | undefined): { previous: string | null; next: string | null } {
  if (!day) return { previous: null, next: null };
  let previous: string | null = null;
  let next: string | null = null;
  for (const d of days) {
    if (d.day < day && (previous === null || d.day > previous)) previous = d.day;
    if (d.day > day && (next === null || d.day < next)) next = d.day;
  }
  return { previous, next };
}

/** The day `by` days after `day` (before it, when negative): the calendar's day, whatever the clock does that night. */
export function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}

/**
 * A phone's calendar as the page opens: the week of the chosen day, or the whole month. The one place to change it
 * (ticket 904: which of the two is for Cheney to say). "week": the month is opened with the button beside the
 * page's name and closes itself when a day is chosen in it. "month": the month is open, and stays open.
 */
export const PHONE_CALENDAR: "week" | "month" = "week";

/** The seven days of the week `day` is in; the week begins on `firstDay` (1: Monday). */
export function weekOf(day: string, firstDay = 1): string[] {
  const [y, m, d] = day.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() - (firstDay % 7) + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => shiftDay(day, i - lead));
}

/**
 * The day before `day` and the day after it, one day at a time, whether those days have a digest or not (ticket 904).
 * Forward as far as today, back as far as the day of the first digest. `first`: that day; null when there is no
 * digest at all, and then neither way goes anywhere; undefined when the history could not be read, and then nothing
 * is known that would stop the way back.
 */
export function daysBeside(day: string | undefined, first: string | null | undefined, today: string): { previous: string | null; next: string | null } {
  if (!day || first === null) return { previous: null, next: null };
  return { previous: first === undefined || day > first ? shiftDay(day, -1) : null, next: day < today ? shiftDay(day, 1) : null };
}

/** The months the calendar can be turned to: from the month of the first digest to the later of this month and the last digest's. */
export function monthSpan(days: readonly DigestDay[], today: string): { first: string; last: string } {
  let first = monthOf(today);
  let last = first;
  for (const d of days) {
    const m = monthOf(d.day);
    if (m < first) first = m;
    if (m > last) last = m;
  }
  return { first, last };
}

/** What the address names of a day's digest: its summary, one of its items, its question. `null`: it names nothing. */
export type Picked = { part: "summary" } | { part: "item"; id: string } | { part: "question" };

export function pickedOf(search: string): Picked | null {
  const q = new URLSearchParams(search);
  const item = q.get("item");
  if (item) return { part: "item", id: item };
  const part = q.get("part");
  return part === "question" ? { part: "question" } : part === "summary" ? { part: "summary" } : null;
}

/** The address of a day's digest: `/digest` for the latest one, as the entry in the navigation has it. */
export const digestBase = (day: string) => (day === "latest" ? "/digest" : `/digest/${day}`);

/**
 * The address of a row. `named`: the summary's row names itself (`?part=summary`), where nothing named means nothing
 * open (761 to 1023 px wide); from 1024 the day's own address is the summary.
 */
export function rowHref(base: string, row: Picked, named = false): string {
  if (row.part === "item") return `${base}?item=${encodeURIComponent(row.id)}`;
  if (row.part === "question") return `${base}?part=question`;
  return named ? `${base}?part=summary` : base;
}

/** The rows of a day's digest that can be opened, in the order they stand: the summary, what is worth a deep dive, the rest, the question. An item that was deleted has a line and opens nothing. */
export function rowsOf(d: Pick<Digest, "worth" | "rest">): Picked[] {
  const item = (x: { item_id: string; available?: boolean }): Picked[] => (x.available === false ? [] : [{ part: "item", id: x.item_id }]);
  return [{ part: "summary" }, ...d.worth.flatMap(item), ...d.rest.flatMap(item), { part: "question" }];
}

/**
 * What the day's digest says of the item `id`, one of those worth a deep dive (`worth[].line`): shown over the item
 * when its row is the open one (web#352). Null when the item is not among them or the digest has no sentence for it.
 */
export function worthLine(d: Pick<Digest, "worth"> | null | undefined, id: string): string | null {
  const line = d?.worth.find((x) => x.item_id === id)?.line;
  return typeof line === "string" && line.trim() ? line.trim() : null;
}

/** The row under the item `id`, as the rows stand now (before a mark moves the item): where the column goes after the mark. */
export function rowAfter(rows: readonly Picked[], id: string): Picked | null {
  const at = rows.findIndex((r) => r.part === "item" && r.id === id);
  return at < 0 ? null : (rows[at + 1] ?? null);
}

/**
 * The digest after a mark made on one of its items elsewhere on the screen (the column beside it): an item worth a
 * deep dive that was marked or queued goes to the end of the rest; a line of the rest says its new mark. Null when
 * the digest has no such item, or nothing of it changes.
 */
export function afterChange<D extends Pick<Digest, "worth" | "rest">>(d: D, id: string, change: { signal?: string | null; in_queue?: boolean }): D | null {
  const w = d.worth.find((x) => x.item_id === id && x.available !== false);
  if (w) {
    if (!(change.signal || change.in_queue)) return null;
    return {
      ...d,
      worth: d.worth.filter((x) => x !== w),
      rest: [...d.rest, { item_id: id, title: w.title ?? "", signal: change.signal ?? null, in_queue: !!change.in_queue, available: true, can_restore: true, unreadable: w.unreadable }],
    };
  }
  if (!d.rest.some((r) => r.item_id === id && r.available !== false)) return null;
  return {
    ...d,
    rest: d.rest.map((r) => {
      if (r.item_id !== id) return r;
      const signal = change.signal !== undefined ? change.signal : (r.signal ?? null);
      const in_queue = change.in_queue !== undefined ? change.in_queue : !!r.in_queue;
      return { ...r, signal, in_queue, can_restore: !!signal || in_queue };
    }),
  };
}
