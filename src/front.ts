// When a page that was behind something else counts as having come back to the front (web#137).

/**
 * One coming back can be reported more than once: a page that the browser kept and brings back as it was left reports it
 * as a page shown again and as a page visible again. Reports this close together are one coming back.
 */
export const FRONT_ONCE_MS = 1000;

/**
 * Whether a report that the page is at the front, at `now`, is a coming back of its own: not when the last one that
 * counted, at `last`, was less than `FRONT_ONCE_MS` before it. A clock that was set back does not hold the next one up.
 */
export const comesBack = (now: number, last: number) => now < last || now - last >= FRONT_ONCE_MS;
