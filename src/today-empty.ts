// What Today says when its list has nothing to show (QA #44). "Nothing saved today yet" is a statement about
// the account, and the list alone cannot make it: once today's daily digest is written, what was saved today is
// in the digest and the list is empty. Only the calendar says whether a digest is written. So until the calendar
// has answered for this very load, or when it could not, an empty list is not yet "nothing saved": it is "still
// finding out" or "could not find out", and only a calendar that answered and says no digest allows the other two.
//
// No digest is not yet "nothing saved" either (web#66): the list is also empty when what was saved today has left
// it some other way (deleted, say), and the totals line above the list still counts those saves, because the day's
// count records what was saved and is not lowered afterwards. So that same count (`saved_today`) decides between
// "nothing saved today yet" and "nothing here is waiting", under the calendar's rules: it has to have answered for
// this very load, and one that has not, or could not, is said as such.
//
// What could not be read is a part of the list of its own (`today-groups.ts`), below the analyses. It is something to
// show, not something handled: while it is there, no empty sentence is said, and least of all "everything for today is
// handled".

/** `pending`: asked and not answered (or answered for an older load); `failed`: the request did not succeed. */
export type LoadState = "pending" | "failed" | "ready";
export type CalendarState = LoadState;

export type EmptyToday =
  | "all_done" // everything that was saved today is handled and still here (the page draws this itself: `caughtUp` in Today, web#368)
  | "start" // an account that never saved anything: how a day goes
  | "in_digest" // today's daily digest took what was saved today
  | "nothing" // a calendar that answered says there is no digest, and the day's count says nothing was saved today
  | "none_left" // no digest today, and the day's count says something was saved today: only the list is empty
  | "pending" // the calendar, or the day's count where it decides, has not answered yet
  | "unknown"; // the calendar, or the day's count where it decides, could not be read

export function emptyToday(a: {
  analyses: number;
  /** Analysed, and the analysis says only that the content could not be read. */
  unreadable: number;
  waiting: number;
  all: number;
  calendar: CalendarState;
  inDigest: boolean;
  fresh: boolean;
  /** The read of the day's saved count for this load, and the count itself (only looked at when `ready`). */
  saved: LoadState;
  savedToday: number;
}): EmptyToday | null {
  // Something to show: no empty sentence at all.
  if (a.analyses > 0 || a.unreadable > 0 || a.waiting > 0) return null;
  // Items are here, all handled: true whatever the calendar says.
  if (a.all > 0) return "all_done";
  if (a.calendar === "pending") return "pending";
  if (a.calendar === "failed") return "unknown";
  // These two are the calendar's alone, whatever the count says and whether or not it has answered.
  if (a.fresh) return "start";
  if (a.inDigest) return "in_digest";
  // No digest today, in an account that has saved before: the day's count says which of the two it is.
  if (a.saved === "pending") return "pending";
  if (a.saved === "failed") return "unknown";
  return a.savedToday > 0 ? "none_left" : "nothing";
}
