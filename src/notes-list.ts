// The first screen of the notes (web#281, part 2): what a note's card says, and which of the two groups it is in. The
// decisions are here, apart from the page, so that the checks can go through every case without a browser.
import { NOTE_TITLE_PREFIX } from "./i18n/note-prefix";
import type { NoteSummary } from "./types";

/** Where the deep-dive queue is: a page of its own (cto on web#281, c7672075120). */
export const QUEUE_PATH = "/notes/queue";

/**
 * A note's title as its card shows it: without the words an assistant puts before the title of a deep-dive note
 * (`i18n/note-prefix.ts`). A title that is nothing but those words is left as it is.
 */
export function noteTitleOf(title: string | null | undefined): string {
  const whole = (title ?? "").trim();
  const rest = whole.replace(NOTE_TITLE_PREFIX, "").trim();
  return rest || whole;
}

/**
 * An excerpt as plain words: no mark of Markdown is left in it. The core sends the excerpt with every line break
 * pressed to a blank, so which words were a heading or a line of a list cannot be told here (that is core#136): the
 * marks go, the words stay. No `#` of a heading is left, at the start or after a blank.
 */
export function plainExcerpt(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/```+/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, "$1")
    .replace(/(^|\s)#{1,6}(?=\s|$)/g, "$1")
    .replace(/(^|\s)>+(?=\s)/g, "$1")
    .replace(/(^|\s)[-*+](?=\s)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A moment's day in a time zone, as `2026-12-14`; in the browser's own zone when the zone is none or not known. */
function dayIn(at: Date, timeZone?: string): string {
  const parts = (zone?: string) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(at);
  try {
    return parts(timeZone);
  } catch {
    return parts();
  }
}

/** The Monday the week of `now` began with, in the reader's time zone, as `2026-12-14`. */
export function weekStartOf(now: number, timeZone?: string): string {
  const today = dayIn(new Date(now), timeZone);
  const noon = new Date(`${today}T12:00:00Z`);
  const sinceMonday = (noon.getUTCDay() + 6) % 7;
  return new Date(noon.getTime() - sinceMonday * 86400000).toISOString().slice(0, 10);
}

/**
 * The notes in their two groups, each in the order they came in (newest first): written this week (since Monday, in the
 * reader's time zone), and earlier. A note whose moment cannot be read is among the earlier ones.
 */
export function groupNotes<T extends Pick<NoteSummary, "created_at">>(notes: readonly T[], now: number, timeZone?: string): { week: T[]; earlier: T[] } {
  const monday = weekStartOf(now, timeZone);
  const week: T[] = [];
  const earlier: T[] = [];
  for (const n of notes) {
    const at = new Date(n.created_at);
    (!Number.isNaN(at.getTime()) && dayIn(at, timeZone) >= monday ? week : earlier).push(n);
  }
  return { week, earlier };
}

/**
 * What the page says when there is no note. With entries in the queue it says only that there is no note yet: the line
 * above it leads to the queue, and nothing is promised about who writes what (the queue's own page says nobody has
 * read those ahead). With an empty queue it says how a note comes about, in a desktop's word ("Click") from 1024 px.
 */
export const emptyNotesKey = (queued: number, wide = false): "notes.empty" | "notes.empty_start" | "notes.empty_start_desk" =>
  queued > 0 ? "notes.empty" : wide ? "notes.empty_start_desk" : "notes.empty_start";

/**
 * Whether the queue's page says nobody has read these ahead: true only while that holds for every entry (none has a
 * deep read done or being done).
 */
export const nobodyReadAhead = (entries: readonly { deep_read: string }[]) => entries.length > 0 && entries.every((e) => e.deep_read === "waiting" || e.deep_read === "none");

/**
 * Where a phone's list of notes stood when a note was opened from it (ticket 295): the note deleted, the list is
 * come back to at that place. Kept for the one note that was opened, and only until another is.
 */
let listPlace: { id: string; y: number } | null = null;
export const keepListPlace = (id: string, y: number) => void (listPlace = { id, y });
export const listPlaceOf = (id: string): number | null => (listPlace && listPlace.id === id ? listPlace.y : null);
