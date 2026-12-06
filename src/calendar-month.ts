// What the calendar page may show for the month in its address (web#68, QA #139).
//
// `useLoad` keeps the last answer on the page until the next one comes. For a refresh of the same month that is right:
// the month stays where it is and nothing flashes. When the address goes to another month, the answer that is kept
// belongs to the month that was left: its heading, its dots, its paging links and its day panel stood under the new
// address until the new month answered, and they could be pressed there (Previous / Next counted from the month that
// was left; a day chosen on its grid got an address with the new month and a day of the old one).
//
// So every read carries the month its address named when it was asked, and only a read that was asked for the address
// the page is at now is shown. Anything else on hand is the month that was left: the page then waits, and names the
// month in its address when there is one to name.
import type { Calendar } from "./types";

/** A month as the address and the core write it. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * One read of the calendar, success or failure, with the month its address named when it was asked. `null`: the
 * address named none, which asks for the current month.
 */
export type MonthRead = { asked: string | null; cal: Calendar; error?: undefined } | { asked: string | null; cal?: undefined; error: string };

/**
 * The read the page goes by at `address`: the one on hand when it was asked for this address, otherwise the one it
 * went by before (`before`), whatever address that one was for (`monthView` then says whether it may be shown).
 *
 * A read that was not asked for this address never takes the place of one that was. `useLoad` starts the read for a
 * new address in an effect, after the page is drawn for it; until that effect has run, the read made for the address
 * before is still its latest one, and its answer is taken. So the answer for a month that was just left can come in
 * when the page is already back at another month and showing it. That answer is not for this address: the page keeps
 * what it shows, instead of dropping it and waiting again for a read that is only now on its way.
 */
export function readFor(address: string | null | undefined, onHand: MonthRead | undefined, before: MonthRead | undefined): MonthRead | undefined {
  return onHand && onHand.asked === (address ?? null) ? onHand : before;
}

/**
 * What the page shows.
 * - `ready`: the month the core answered for this address.
 * - `waiting`: this address has no answer yet. Nothing of another month is shown, and nothing of one can be pressed.
 * - `failed`: the read for this address failed. The reason is for this month; no other month stands in for it.
 * `month` (waiting, failed) is the month the address names, to say which month this is; `null` when it names none
 * (the current month, which only the core can name) or what it names is not a month.
 */
export type MonthView =
  | { state: "ready"; cal: Calendar }
  | { state: "waiting"; month: string | null }
  | { state: "failed"; month: string | null; error: string };

/**
 * `address`: the month in the address, if it names one. `read`: the read on hand, which may still be the one made for
 * the address before this one.
 *
 * A read belongs to an address by what was asked, not by the month in the answer: an address with no month is
 * answered with whichever month is the current one, and a failure names no month at all.
 */
export function monthView(address: string | null | undefined, read: MonthRead | undefined): MonthView {
  const at = address ?? null;
  const month = at !== null && MONTH.test(at) ? at : null;
  if (!read || read.asked !== at) return { state: "waiting", month };
  if (read.cal) return { state: "ready", cal: read.cal };
  return { state: "failed", month, error: read.error };
}
