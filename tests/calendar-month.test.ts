// web#68 (QA #139): the calendar page shows the month in its address, or says that it is waiting for it. The month
// that was left is never shown under the new address, and neither is its failure.
//
// `useLoad` hands the page the last read until the next one answers. These cases give `monthView` what the page has on
// hand at each moment of a change of month, of a failed read, and of a refresh.
import { describe, expect, it } from "vitest";
import { calendarHref } from "../src/calendar-link";
import { monthView, readFor, type MonthRead } from "../src/calendar-month";
import type { Calendar } from "../src/types";

/** A month as the core answers it: its own days, and the months on either side when it says there are any. */
function monthOf(month: string, { earlier = true, later = true } = {}): Calendar {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (k: number) => new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
  return {
    month,
    today: "2026-12-02",
    days: Array.from({ length: n }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, "0")}`, mark: "empty" as const, has_digest: false })),
    counts: { saved: 0, digests: 0, read: 0, notes: 0 },
    previous_month: earlier ? shift(-1) : null,
    next_month: later ? shift(1) : null,
  };
}

const DEC = monthOf("2026-12", { later: false });
const NOV = monthOf("2026-11");
/** The read the page made at an address (`null`: `/calendar`, which names no month) and what came back. */
const answered = (asked: string | null, cal: Calendar): MonthRead => ({ asked, cal });
const refused = (asked: string | null, error: string): MonthRead => ({ asked, error });

describe("web#68: the address has gone to another month and that month has not answered", () => {
  for (const [from, to] of [
    [DEC, NOV],
    [NOV, DEC],
  ] as const) {
    it(`${from.month} → ${to.month}: nothing of ${from.month} is shown; the page waits and names ${to.month}`, () => {
      // The address already says the new month; the only answer on hand is the one for the month that was left.
      const view = monthView(to.month, answered(from.month, from));
      expect(view).toEqual({ state: "waiting", month: to.month });
      // No heading, no dots, no paging links and no day panel can be made from this: there is no month in it.
      expect(view).not.toHaveProperty("cal");
    });
  }

  it("back to the address with no month: the month that was left is not shown there either, and no month is named", () => {
    // `/calendar/2026-11` → Back → `/calendar`. Only the core knows which month the current one is.
    expect(monthView(undefined, answered("2026-11", NOV))).toEqual({ state: "waiting", month: null });
  });

  it("from the address with no month to a month: the current month's answer is not shown under the month's address", () => {
    // `/calendar` (answered with December) → Previous month → `/calendar/2026-11`.
    expect(monthView("2026-11", answered(null, DEC))).toEqual({ state: "waiting", month: "2026-11" });
  });

  it("nothing has answered at all (the page was just opened): waiting, with the month the address names", () => {
    expect(monthView("2026-11", undefined)).toEqual({ state: "waiting", month: "2026-11" });
    expect(monthView(undefined, undefined)).toEqual({ state: "waiting", month: null });
  });

  it("an address that names something that is not a month names no month while it waits", () => {
    for (const bad of ["2026-13", "2026-00", "2026-1", "nonsense", "2026-11-02", ""]) {
      expect(monthView(bad, answered("2026-12", DEC))).toEqual({ state: "waiting", month: null });
    }
  });
});

describe("web#68: the month in the address answers", () => {
  for (const [from, to] of [
    [DEC, NOV],
    [NOV, DEC],
  ] as const) {
    it(`${from.month} → ${to.month}: the heading, every day and both paging links are ${to.month}'s`, () => {
      expect(monthView(to.month, answered(from.month, from)).state).toBe("waiting");
      const view = monthView(to.month, answered(to.month, to));
      // The very answer of the month in the address, and nothing kept from the one before.
      expect(view).toEqual({ state: "ready", cal: to });
      if (view.state !== "ready") throw new Error("unreachable");
      expect(view.cal).toBe(to);
      // What the page makes from it: the heading's month, the dots, where Previous and Next lead.
      expect(view.cal.month).toBe(to.month);
      expect(view.cal.days.every((d) => d.day.startsWith(`${to.month}-`))).toBe(true);
      expect(view.cal.days).toHaveLength(to.month === "2026-11" ? 30 : 31);
      const links = [view.cal.previous_month, view.cal.next_month].map((m) => (m ? calendarHref("notes", { month: m }) : null));
      expect(links).toEqual(to.month === "2026-11" ? ["/calendar/2026-10", "/calendar/2026-12"] : ["/calendar/2026-11", null]);
    });
  }

  it("the address with no month shows whichever month the core answers it with", () => {
    expect(monthView(undefined, answered(null, DEC))).toEqual({ state: "ready", cal: DEC });
    // The month turned while the page was open: the same address is answered with the new current month.
    const jan = monthOf("2027-01", { later: false });
    expect(monthView(undefined, answered(null, jan))).toEqual({ state: "ready", cal: jan });
  });
});

describe("web#68: the read of the month in the address fails", () => {
  const REASON = "Something went wrong. Try again later.";

  for (const [from, to] of [
    [DEC, NOV],
    [NOV, DEC],
  ] as const) {
    it(`${from.month} → ${to.month} fails: the failure is said for ${to.month}; ${from.month} does not come back`, () => {
      expect(monthView(to.month, answered(from.month, from)).state).toBe("waiting");
      const view = monthView(to.month, refused(to.month, REASON));
      expect(view).toEqual({ state: "failed", month: to.month, error: REASON });
      expect(view).not.toHaveProperty("cal");
    });
  }

  it("a failure of the month that was left is not shown under the new address: the page waits", () => {
    // December failed and shows its reason; the address goes to November, which has not answered.
    const view = monthView("2026-11", refused("2026-12", REASON));
    expect(view).toEqual({ state: "waiting", month: "2026-11" });
    expect(view).not.toHaveProperty("error");
  });

  it("the address with no month fails: the reason, and no month is named", () => {
    expect(monthView(undefined, refused(null, REASON))).toEqual({ state: "failed", month: null, error: REASON });
  });

  it("a refresh of the shown month that fails takes the month away and says why, as a failed load does", () => {
    expect(monthView("2026-12", answered("2026-12", DEC)).state).toBe("ready");
    expect(monthView("2026-12", refused("2026-12", REASON))).toEqual({ state: "failed", month: "2026-12", error: REASON });
  });
});

describe("web#68: the same month asked again (a refresh) does not flash", () => {
  it("while the refresh is on its way the page has the same month's earlier answer on hand, and goes on showing it", () => {
    // Before the refresh, during it (the read on hand is still the earlier one), and after it: never `waiting`.
    const earlier = answered("2026-12", DEC);
    const later = answered("2026-12", { ...DEC, counts: { ...DEC.counts, saved: 3 } });
    const states = [earlier, earlier, later].map((read) => monthView("2026-12", read));
    expect(states.map((v) => v.state)).toEqual(["ready", "ready", "ready"]);
    expect(states.map((v) => (v.state === "ready" ? v.cal.counts.saved : null))).toEqual([0, 0, 3]);
  });

  it("the same holds at the address with no month", () => {
    const earlier = answered(null, DEC);
    expect([earlier, earlier].map((read) => monthView(undefined, read).state)).toEqual(["ready", "ready"]);
  });
});

describe("web#68: a read that was not asked for this address never takes the place of one that was", () => {
  /** The page as it is drawn again and again: at each step its address and the read `useLoad` has on hand; what it then shows. */
  function page() {
    let mine: MonthRead | undefined;
    return (address: string | undefined, onHand: MonthRead | undefined) => {
      mine = readFor(address, onHand, mine);
      return monthView(address, mine);
    };
  }

  it("readFor: the read on hand when it was asked for this address, the one from before otherwise", () => {
    const dec = answered("2026-12", DEC);
    const nov = answered("2026-11", NOV);
    expect(readFor("2026-12", dec, undefined)).toBe(dec);
    expect(readFor("2026-12", dec, nov)).toBe(dec);
    expect(readFor("2026-12", nov, dec)).toBe(dec);
    expect(readFor("2026-12", undefined, dec)).toBe(dec);
    expect(readFor("2026-12", nov, undefined)).toBeUndefined();
    expect(readFor("2026-12", undefined, undefined)).toBeUndefined();
    // The address with no month is an address like any other.
    const none = answered(null, DEC);
    expect(readFor(undefined, none, nov)).toBe(none);
    expect(readFor(undefined, nov, none)).toBe(none);
    expect(readFor("2026-12", none, undefined)).toBeUndefined();
  });

  it("back at December before November answered, and November's answer comes in late: December stays, with no waiting in between", () => {
    const show = page();
    const dec = answered("2026-12", DEC);
    expect(show("2026-12", dec)).toEqual({ state: "ready", cal: DEC });
    // Previous month: November is asked for and does not answer.
    expect(show("2026-11", dec)).toEqual({ state: "waiting", month: "2026-11" });
    // Back: December's answer is still the one on hand.
    expect(show("2026-12", dec)).toEqual({ state: "ready", cal: DEC });
    // November's answer lands before the page has asked for December again. It is not December's: nothing changes.
    expect(show("2026-12", answered("2026-11", NOV))).toEqual({ state: "ready", cal: DEC });
    // December's own new answer replaces the earlier one.
    const again = { ...DEC, counts: { ...DEC.counts, saved: 2 } };
    expect(show("2026-12", answered("2026-12", again))).toEqual({ state: "ready", cal: again });
  });

  it("the same for a failure that comes in late: it is not said under the month the page is back at", () => {
    const show = page();
    const dec = answered("2026-12", DEC);
    show("2026-12", dec);
    show("2026-11", dec);
    show("2026-12", dec);
    expect(show("2026-12", refused("2026-11", "Something went wrong. Try again later."))).toEqual({ state: "ready", cal: DEC });
  });

  it("it brings no other month back: what the page went by before is shown only at its own address", () => {
    const show = page();
    const dec = answered("2026-12", DEC);
    const nov = answered("2026-11", NOV);
    expect(show("2026-12", dec).state).toBe("ready");
    // On to November, which answers; then to October, which has not: neither December nor November is shown there.
    expect(show("2026-11", dec)).toEqual({ state: "waiting", month: "2026-11" });
    expect(show("2026-11", nov)).toEqual({ state: "ready", cal: NOV });
    expect(show("2026-10", nov)).toEqual({ state: "waiting", month: "2026-10" });
    // December's refresh, started long ago, answers now: still waiting for October.
    expect(show("2026-10", dec)).toEqual({ state: "waiting", month: "2026-10" });
    // And back at December, the read on hand is November's or December's old one: only December's is shown there.
    expect(show("2026-12", nov)).toEqual({ state: "waiting", month: "2026-12" });
  });

  it("a failed refresh of the shown month still takes the month away: it was asked for this address", () => {
    const show = page();
    expect(show("2026-12", answered("2026-12", DEC)).state).toBe("ready");
    expect(show("2026-12", refused("2026-12", "No connection. Try again later."))).toEqual({ state: "failed", month: "2026-12", error: "No connection. Try again later." });
  });
});
