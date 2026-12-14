// QA #44: what Today says when its list is empty is decided by a calendar that has answered, never by one that has not.
// web#66: with no digest today, the day's saved count (the totals line's own number) decides between "nothing saved
// today yet" and "nothing here is waiting", and it too has to have answered for this load.
import { describe, expect, it } from "vitest";
import { emptyToday, type CalendarState, type LoadState } from "../src/today-empty";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

// The day's count has answered and says nothing was saved today, unless a case says otherwise: what #44 was written against.
const base = { analyses: 0, unreadable: 0, waiting: 0, all: 0, inDigest: false, fresh: false, saved: "ready" as LoadState, savedToday: 0 };
const say = (calendar: CalendarState, over: Partial<typeof base> = {}) => emptyToday({ ...base, ...over, calendar });

describe("QA #44: the empty Today sentence waits for the calendar", () => {
  it("pending: an empty list never says that nothing was saved, whatever the calendar will say", () => {
    // Items and status finished first; the calendar has not. Whether it will say has_digest true or false.
    expect(say("pending")).toBe("pending");
    expect(say("pending", { inDigest: false })).toBe("pending");
    expect(say("pending", { fresh: true })).toBe("pending");
  });

  it("answered, with a digest written today: what was saved is in the digest", () => {
    expect(say("ready", { inDigest: true })).toBe("in_digest");
  });

  it("answered, with no digest and nothing saved ever: how a day goes; with no digest and earlier saves: nothing saved today", () => {
    expect(say("ready", { fresh: true })).toBe("start");
    expect(say("ready")).toBe("nothing");
  });

  it("failed: the list is empty and it could not be read whether a digest took the items; that is said, not 'nothing saved'", () => {
    expect(say("failed")).toBe("unknown");
    expect(say("failed", { fresh: true })).toBe("unknown");
  });

  it("items that are here, all handled, say so whatever the calendar says; anything to show means no empty sentence", () => {
    for (const calendar of ["pending", "failed", "ready"] as const) {
      expect(say(calendar, { all: 3 })).toBe("all_done");
      expect(say(calendar, { all: 3, analyses: 1 })).toBeNull();
      expect(say(calendar, { all: 1, waiting: 1 })).toBeNull();
    }
  });
});

// One notification of a kind (cto, 2026-12-07): what could not be read is a part of the list of its own, below the
// analyses, and is not counted among them. With no analysis and nothing waiting, the list used to count as "all handled".
describe("what could not be read is something to show: while it is there, no empty sentence is said", () => {
  it("the analyses are none and what could not be read is there: neither 'everything is handled' nor 'nothing is waiting'", () => {
    for (const calendar of ["pending", "failed", "ready"] as const) {
      expect(say(calendar, { all: 1, unreadable: 1 })).toBeNull();
      // Also beside items that are handled, and whatever the day's count says.
      expect(say(calendar, { all: 4, unreadable: 1 })).toBeNull();
      expect(say(calendar, { all: 2, unreadable: 2, savedToday: 3 })).toBeNull();
      expect(say(calendar, { all: 1, unreadable: 1, saved: "pending" })).toBeNull();
      expect(say(calendar, { all: 1, unreadable: 1, saved: "failed" })).toBeNull();
      expect(say(calendar, { all: 1, unreadable: 1, inDigest: true })).toBeNull();
    }
  });

  it("once it is handled too, the list says so again", () => {
    expect(say("ready", { all: 1, unreadable: 0 })).toBe("all_done");
    expect(say("ready", { all: 0, unreadable: 0, savedToday: 2 })).toBe("none_left");
  });
});

describe("web#66: with no digest today, the day's saved count says whether nothing was saved or only the list is empty", () => {
  const counts: { saved: LoadState; savedToday: number }[] = [
    { saved: "ready", savedToday: 0 },
    { saved: "ready", savedToday: 3 },
    { saved: "pending", savedToday: 0 },
    { saved: "failed", savedToday: 0 },
  ];

  it("saved today, the list empty, no digest: nothing here is waiting, never 'nothing saved today yet'", () => {
    expect(say("ready", { savedToday: 3 })).toBe("none_left");
    expect(say("ready", { savedToday: 1 })).toBe("none_left");
  });

  it("nothing saved today (count 0), no digest, earlier saves: 'nothing saved today yet' stays", () => {
    expect(say("ready", { savedToday: 0 })).toBe("nothing");
  });

  it("a digest written today: in the digest, whatever the count says and whether or not it has answered", () => {
    for (const c of counts) expect(say("ready", { inDigest: true, ...c })).toBe("in_digest");
  });

  it("the count has not answered for this load: still finding out; it could not be read: said, with a retry; neither says 'nothing saved'", () => {
    expect(say("ready", { saved: "pending" })).toBe("pending");
    expect(say("ready", { saved: "failed" })).toBe("unknown");
    // A number left over from an older load is not looked at while this load's has not answered or has failed.
    expect(say("ready", { saved: "pending", savedToday: 3 })).toBe("pending");
    expect(say("ready", { saved: "failed", savedToday: 3 })).toBe("unknown");
  });

  it("what #44 settled is not moved by the count: the calendar first, then a new account, items that are here, anything to show", () => {
    for (const c of counts) {
      expect(say("pending", c)).toBe("pending");
      expect(say("failed", c)).toBe("unknown");
      expect(say("ready", { fresh: true, ...c })).toBe("start");
      for (const calendar of ["pending", "failed", "ready"] as const) {
        expect(say(calendar, { all: 3, ...c })).toBe("all_done");
        expect(say(calendar, { all: 3, analyses: 1, ...c })).toBeNull();
        expect(say(calendar, { all: 1, waiting: 1, ...c })).toBeNull();
      }
    }
  });

  it("the new sentence says only that nothing here is waiting: not that nothing was saved, nothing about a digest, no word for tags", () => {
    expect(zh["today.none_left"]).toBe("现在这里没有等着处理的条目。");
    expect(en["today.none_left"]).toBe("Nothing here is waiting to be dealt with right now.");
    for (const text of [zh["today.none_left"], en["today.none_left"]]) {
      expect(text).not.toMatch(/存入|saved/i);
      expect(text).not.toMatch(/摘要|digest/i);
      expect(text).not.toMatch(/标签|tag/i);
    }
    // A key of its own: the sentence for a day with nothing saved is another one, and is not this PR's to reword.
    // (That one speaks of the "+" at the foot, at every width since web#285: `today.nothing_phone`.)
    expect(zh["today.none_left"]).not.toBe(zh["today.nothing_phone"]);
    expect(en["today.none_left"]).not.toBe(en["today.nothing_phone"]);
    expect(zh["today.nothing_phone"]).toMatch(/^今天还没存东西。/);
    expect(en["today.nothing_phone"]).toMatch(/^Nothing saved today yet\./);
  });
});
