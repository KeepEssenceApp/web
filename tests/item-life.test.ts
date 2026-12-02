// web#79 (internal-qa#143): an item the deep-dive queue keeps read "0 days left" on its own page, beside "In the
// deep-dive queue", and nothing said how the two fit together. The rule is right and is not touched here (the queue
// holds the item; an entry nothing happens to for the idle period leaves the queue, and the hourly clean-up then removes
// an item whose time is up). What changed is the wording of that one case.
// The two sentences are Project's ruling on web#79 (comment 7355297623), word for word; a change to them is a new ruling.
// Two earlier wordings said too much, and each was withdrawn after a sample of QA's:
// - "Its time is up …": the core's `days_left` is 0 for the whole of the last day, so the page cannot tell whether the
//   time is up (comment 7355038339; the conditions and the two Sydney moments below are ruling 7355078049).
// - "It is not deleted while it is in the deep-dive queue …": an item at its hard limit goes while it is in the queue
//   (comment 7355271162), so the sentence only says that the usual clean-up is put on hold.
import { afterEach, describe, expect, it, vi } from "vitest";
import { lifeOf, queueIdleDays } from "../src/item-life";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { fill } from "../src/i18n/fill";
import type { ItemDetail, Meta } from "../src/types";
import { read } from "./helpers";

const ZH = (days: number) => `在深挖队列里期间，普通到期清理会先暂缓；${days} 天没有动静会移出队列，之后到期就删除。`;
const EN = (days: number, s = "s") =>
  `While it is in the deep-dive queue, its usual clean-up is put on hold. After ${days} day${s} with no activity it leaves the queue, and is deleted once its time is up.`;

const about = (limits: Meta["limits"]): Meta => ({ contract_version: "1.0.0", limits, shared_rules: {} as Meta["shared_rules"] });
/** What the page shows for a case, in one language. */
const shown = (dict: typeof zh, ...args: Parameters<typeof lifeOf>) => {
  const life = lifeOf(...args);
  return life && fill(dict[life.key], life.vars);
};

describe("the sentence for an item the deep-dive queue keeps (web#79)", () => {
  it("is the ruling's wording in both languages", () => {
    expect(zh["item.queue_hold"]).toBe("在深挖队列里期间，普通到期清理会先暂缓；{days} 天没有动静会移出队列，之后到期就删除。");
    expect(en["item.queue_hold"]).toBe(
      "While it is in the deep-dive queue, its usual clean-up is put on hold. After {days} day{s:days} with no activity it leaves the queue, and is deleted once its time is up.",
    );
  });

  it("does not say that the item's time is up or that it ends today, nor that it is kept or not deleted", () => {
    expect(zh["item.queue_hold"]).not.toMatch(/已到期|今天到期|^到期/);
    expect(en["item.queue_hold"]).not.toMatch(/^Its time is up|Ends today|ends today/);
    // In the queue is no promise that the item stays: its hard limit still ends it.
    expect(zh["item.queue_hold"]).not.toMatch(/不会删除|一定保留/);
    expect(en["item.queue_hold"]).not.toMatch(/not deleted|\bkept\b|\bstays\b/i);
    // The words the other cases use are not in it either.
    expect(zh["item.queue_hold"]).not.toContain(zh["today.last_day"]);
    expect(en["item.queue_hold"]).not.toContain(en["today.last_day"]);
  });

  it("names the idle period the way the Add-to-queue dialog does, and nothing else: no countdown, no other limit", () => {
    // The same placeholder as the dialog's two sentences, so the same value fills all of them.
    for (const dict of [zh, en]) {
      for (const key of ["dive.queue_no_reader", "dive.queue_nobody", "item.queue_hold"] as const) expect(dict[key], key).toContain("{days}");
      // One value goes in, and no number is written into the sentence itself.
      expect([...new Set([...dict["item.queue_hold"].matchAll(/\{(?:s:)?(\w+)\}/g)].map((m) => m[1]))]).toEqual(["days"]);
      expect(dict["item.queue_hold"]).not.toMatch(/\d/);
    }
    // English says the plural through the existing `{s:…}` (QA #50), exactly as the dialog does.
    expect(en["item.queue_hold"]).toContain("{days} day{s:days} with no activity it leaves the queue");
    expect(en["dive.queue_no_reader"]).toContain("{days} day{s:days} with no activity it leaves the queue");
    expect(zh["item.queue_hold"]).toContain("{days} 天没有动静会");
    expect(zh["dive.queue_no_reader"]).toContain("{days} 天没有动静会");
  });

  it("says one day in the singular and any other number in the plural", () => {
    expect(fill(en["item.queue_hold"], { days: 1 })).toBe(EN(1, ""));
    expect(fill(en["item.queue_hold"], { days: 7 })).toBe(EN(7));
    expect(fill(zh["item.queue_hold"], { days: 1 })).toBe(ZH(1));
    expect(fill(zh["item.queue_hold"], { days: 7 })).toBe(ZH(7));
  });
});

describe("the idle period has one source (web#79)", () => {
  it("is the core's limit, whatever number that is, and 7 when the core does not say", () => {
    expect(queueIdleDays(about({ queue_idle_days: 7 }))).toBe(7);
    expect(queueIdleDays(about({ queue_idle_days: 1 }))).toBe(1);
    expect(queueIdleDays(about({ queue_idle_days: 12 }))).toBe(12);
    expect(queueIdleDays(about({}))).toBe(7);
    expect(queueIdleDays(null)).toBe(7);
  });

  it("is read in one place: the dialog and the item's page both ask there, and neither reads the limit itself", () => {
    for (const file of ["src/components/DeepDive.tsx", "src/pages/ItemPage.tsx"]) {
      const source = read(file);
      expect(source, file).toContain("queueIdleDays(");
      expect(source, file).not.toContain("queue_idle_days");
    }
    // In the module: the comment that names the limit, and the one read.
    expect(read("src/item-life.ts").match(/queue_idle_days/g)?.length).toBe(2);
  });
});

// QA's counter-example on web#79 (comment 7355038339), measured with the core's own function (v1.13.0) and a set clock:
// the account lives in Australia/Sydney, the item is not kept and is in the queue, and its ordinary end is 2 December
// 2026 at 17:00 there. The core counts days on the calendar, so at 09:00 (eight hours to go) `days_left` is 0; past the
// end the queue holds the item and its end is "now", so at 18:00 `days_left` is 0 as well. The page gets the same number
// both times and cannot tell them apart, so it says the same sentence, and the sentence does not say which it is.
describe("the two moments of the last day in Sydney (web#79, QA's counter-example)", () => {
  const ZONE = "Australia/Sydney";
  const END = "2026-12-02T06:00:00.000Z"; // 2 December, 17:00 in Sydney
  const moments = [
    { name: "09:00, eight hours before the end", now: "2026-12-01T22:00:00.000Z", local: "02/12/2026, 09:00", expires_at: END },
    // Past the end, the core gives "now" as the end of an item the queue holds (`endsAt`).
    { name: "18:00, one hour after the end", now: "2026-12-02T07:00:00.000Z", local: "02/12/2026, 18:00", expires_at: "2026-12-02T07:00:00.000Z" },
  ];
  const local = (iso: string) =>
    new Intl.DateTimeFormat("en-AU", { timeZone: ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  /** The item as the core answers at that moment: not kept, sorted, in the queue, 0 days. */
  const item = (expires_at: string): ItemDetail =>
    ({ id: "itm_synthetic", kind: "text", title: "synthetic", created_at: "2026-11-25T06:00:00.000Z", stage: "analysed", pinned: false, in_queue: true, days_left: 0, expiry_days: 7, expires_at }) as ItemDetail;

  afterEach(() => vi.useRealTimers());

  it("the samples are what they are said to be", () => {
    expect(local(END)).toBe("02/12/2026, 17:00");
    for (const m of moments) expect(local(m.now), m.name).toBe(m.local);
  });

  for (const m of moments) {
    it(`${m.name}: 0 days and in the queue shows the sentence, with nothing about the time being up at its start`, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(m.now));
      expect(local(new Date().toISOString())).toBe(m.local);
      const it = item(m.expires_at);
      expect(lifeOf(it, true, 7)).toEqual({ key: "item.queue_hold", vars: { days: 7 } });
      expect(shown(zh, it, true, 7)).toBe(ZH(7));
      expect(shown(en, it, true, 7)).toBe(EN(7));
      expect(shown(zh, it, true, 7)).not.toMatch(/^(已到期|今天到期|到期)/);
      expect(shown(en, it, true, 7)).not.toMatch(/^(Its time is up|Ends today)/);
      // What the page said before for this item, and what it says for one that is not in the queue: neither is shown.
      for (const dict of [zh, en]) {
        expect(shown(dict, it, true, 7)).not.toContain(fill(dict["today.days_left"], { n: 0 }));
        expect(shown(dict, it, true, 7)).not.toContain(dict["today.last_day"]);
      }
    });
  }

  it("both moments show one and the same sentence", () => {
    const [morning, evening] = moments.map((m) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(m.now));
      return [shown(zh, item(m.expires_at), true, 7), shown(en, item(m.expires_at), true, 7)];
    });
    expect(morning).toEqual(evening);
    expect(morning).toEqual([ZH(7), EN(7)]);
  });
});

describe("the cases beside it are as they were (web#79)", () => {
  const queued = { pinned: false, days_left: 0, in_queue: true };

  it("0 days and in the deep-dive queue: the sentence, with the queue's idle period", () => {
    expect(lifeOf(queued, true, 7)).toEqual({ key: "item.queue_hold", vars: { days: 7 } });
    expect(shown(en, queued, true, 1)).toBe(EN(1, ""));
    expect(shown(en, queued, true, 12)).toBe(EN(12));
    expect(shown(zh, queued, true, 12)).toBe(ZH(12));
  });

  it("0 days and not in the queue: it ends today", () => {
    for (const in_queue of [false, undefined]) {
      expect(lifeOf({ pinned: false, days_left: 0, in_queue }, true, 7)).toEqual({ key: "today.last_day" });
      expect(shown(zh, { pinned: false, days_left: 0, in_queue }, true, 7)).toBe("今天到期");
      expect(shown(en, { pinned: false, days_left: 0, in_queue }, true, 7)).toBe("Ends today");
    }
  });

  it("days left: the number, in the queue or not", () => {
    for (const in_queue of [true, false]) {
      expect(lifeOf({ pinned: false, days_left: 1, in_queue }, true, 7)).toEqual({ key: "today.days_left", vars: { n: 1 } });
      expect(shown(en, { pinned: false, days_left: 1, in_queue }, true, 7)).toBe("1 day left");
      expect(shown(en, { pinned: false, days_left: 30, in_queue }, true, 7)).toBe("30 days left");
      expect(shown(zh, { pinned: false, days_left: 30, in_queue }, true, 7)).toBe("还剩 30 天");
    }
  });

  it("kept: never deleted, whatever else is true", () => {
    for (const in_queue of [true, false]) {
      for (const days_left of [null, 0, 5]) {
        for (const decided of [true, false]) {
          expect(lifeOf({ pinned: true, days_left, in_queue }, decided, 7)).toEqual({ key: "today.kept" });
        }
      }
    }
    expect(shown(zh, { pinned: true, days_left: null, in_queue: true }, true, 7)).toBe("收藏了，不过期");
    expect(shown(en, { pinned: true, days_left: null, in_queue: true }, true, 7)).toBe("Kept, never deleted");
  });

  it("not decided yet, or no number from the core: nothing is said (QA #32)", () => {
    // Not sorted and nobody chose: the core's placeholder is not shown as a decision, in the queue or not.
    expect(lifeOf(queued, false, 7)).toBeNull();
    expect(lifeOf({ pinned: false, days_left: 30, in_queue: false }, false, 7)).toBeNull();
    expect(lifeOf({ pinned: false, days_left: null, in_queue: true }, true, 7)).toBeNull();
    expect(lifeOf({ pinned: false, in_queue: true }, true, 7)).toBeNull();
  });
});
