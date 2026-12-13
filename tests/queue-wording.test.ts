// web#81 and web#82: two places still spoke of the deep-dive queue in a way the rule does not bear out. Project's
// ruling: web#79, comment 7356147495; the words are in the two issues, and a change to them is a new ruling.
// - web#81: the Add-to-queue dialog, when nobody does the deep read, said that a queued item "is not deleted" and that
//   queueing "keeps the item". The queue only puts the usual clean-up on hold: an item at its hard limit (365 days
//   after it was saved) goes while it is in the queue (internal-qa#143, sample C: 200, then 404).
// - web#82: in Today, the row of an item nobody has analysed yet said "0 days left" when the queue held it at 0 days.
//   It now says "In the deep-dive queue", the very words of `digest.in_queue`.
// The rule itself, the contract and the core are not touched. The unit tests have no browser, so the two decisions are
// in `src/item-life.ts` and are checked there; `e2e/web-81-82.spec.ts` checks the same in the dialog and in the list.
import { afterEach, describe, expect, it, vi } from "vitest";
import { queueHintOf, queueIdleDays, waitingLifeOf } from "../src/item-life";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { fill } from "../src/i18n/fill";
import type { Item, Meta } from "../src/types";
import { read } from "./helpers";

/** What is shown for a decision, in one language. */
const words = (dict: typeof zh, life: ReturnType<typeof waitingLifeOf>) => life && fill(dict[life.key], life.vars);

// ---------------------------------------------------------------- web#81: the Add-to-queue dialog

// The four sentences of the issue, word for word.
const ZH_NO_READER = (days: number) =>
  `还没有精读助手，所以没有人会先替你精读。在队列里期间，普通到期清理会先暂缓，这一条排在笔记页的「在等深挖」里等你；${days} 天没有动静会自动移出队列。`;
const ZH_NOBODY = (days: number) =>
  `还没有能精读或深挖的助手。现在加入队列只是暂缓它的普通到期清理，并让它排在笔记页的「在等深挖」里；${days} 天没有动静会自动移出队列。接入能精读的助手之前，没有人会读它。`;
const EN_NO_READER = (days: number, s = "s") =>
  `No assistant does the deep read yet, so nothing is read ahead of you. While it is in the queue its usual clean-up is put on hold, and it waits for you under “Waiting for a deep dive” in Notes; after ${days} day${s} with no activity it leaves the queue.`;
const EN_NOBODY = (days: number, s = "s") =>
  `No assistant can deep read or deep dive yet. Adding it to the queue now only puts its usual clean-up on hold and places it under “Waiting for a deep dive” in Notes; after ${days} day${s} with no activity it leaves the queue. Nothing reads it until you connect an assistant that does deep reads.`;

const about = (limits: Meta["limits"]): Meta => ({ contract_version: "1.0.0", limits, shared_rules: {} as Meta["shared_rules"] });
/** What the dialog says: somebody does the deep read or not, somebody can deep dive or not. */
const hint = (dict: typeof zh, reader: boolean, canDive: boolean, days = 7) => words(dict, queueHintOf(reader, canDive, days));

describe("what the Add-to-queue dialog says when nobody does the deep read (web#81)", () => {
  it("the dictionary holds the issue's four sentences, word for word", () => {
    expect(zh["dive.queue_no_reader"]).toBe(ZH_NO_READER(0).replace("0 天", "{days} 天"));
    expect(zh["dive.queue_nobody"]).toBe(ZH_NOBODY(0).replace("0 天", "{days} 天"));
    expect(en["dive.queue_no_reader"]).toBe(EN_NO_READER(0).replace("0 days", "{days} day{s:days}"));
    expect(en["dive.queue_nobody"]).toBe(EN_NOBODY(0).replace("0 days", "{days} day{s:days}"));
  });

  it("somebody can deep dive and nobody does the deep read: the first sentence, in both languages", () => {
    expect(queueHintOf(false, true, 7)).toEqual({ key: "dive.queue_no_reader", vars: { days: 7 } });
    expect(hint(zh, false, true)).toBe(ZH_NO_READER(7));
    expect(hint(en, false, true)).toBe(EN_NO_READER(7));
  });

  it("no assistant at all for the deep read or the deep dive: the second sentence, in both languages", () => {
    expect(queueHintOf(false, false, 7)).toEqual({ key: "dive.queue_nobody", vars: { days: 7 } });
    expect(hint(zh, false, false)).toBe(ZH_NOBODY(7));
    expect(hint(en, false, false)).toBe(EN_NOBODY(7));
  });

  it("somebody does the deep read: the sentence that was there, unchanged, whoever can deep dive", () => {
    for (const canDive of [true, false]) {
      expect(queueHintOf(true, canDive, 7)).toEqual({ key: "dive.queue_hint" });
      expect(hint(zh, true, canDive)).toBe("精读助手下次来时先精读这一条，读好了在笔记页的「在等深挖」里等你。");
      expect(hint(en, true, canDive)).toBe("The deep-read assistant reads it on its next visit. It then waits for you under “Waiting for a deep dive” in Notes.");
    }
  });

  it("the idle period is the core's limit, and one day is said in the singular", () => {
    expect(hint(en, false, true, 1)).toBe(EN_NO_READER(1, ""));
    expect(hint(en, false, false, 1)).toBe(EN_NOBODY(1, ""));
    expect(hint(en, false, true, 12)).toBe(EN_NO_READER(12));
    expect(hint(zh, false, false, 12)).toBe(ZH_NOBODY(12));
    // The dialog passes the one read of the limit, as before.
    expect(hint(zh, false, true, queueIdleDays(about({ queue_idle_days: 3 })))).toBe(ZH_NO_READER(3));
    expect(hint(zh, false, true, queueIdleDays(null))).toBe(ZH_NO_READER(7));
  });

  it("no sentence of the dialog says that the item is not deleted, is kept or stays; none counts down or names the hard limit", () => {
    for (const key of ["dive.queue_hint", "dive.queue_no_reader", "dive.queue_nobody"] as const) {
      expect(zh[key], key).not.toMatch(/不会删除|不会被删|留住|一定保留|保留/);
      expect(en[key], key).not.toMatch(/not deleted|never deleted|keeps the item|\bkept\b|\bkeeps?\b|\bstays\b/i);
      // The only value is the idle period; no number is written into a sentence (no 365, no countdown).
      expect([...new Set([...zh[key].matchAll(/\{(?:s:)?(\w+)\}/g)].map((m) => m[1]))], key).toEqual(key === "dive.queue_hint" ? [] : ["days"]);
      expect([...new Set([...en[key].matchAll(/\{(?:s:)?(\w+)\}/g)].map((m) => m[1]))], key).toEqual(key === "dive.queue_hint" ? [] : ["days"]);
      expect(zh[key], key).not.toMatch(/\d/);
      expect(en[key], key).not.toMatch(/\d/);
    }
  });

  it("the old sentences are in no dictionary any more", () => {
    const all = (dict: typeof zh) => Object.values(dict).join("\n");
    for (const old of ["在队列里期间这一条不会删除", "只是把这一条留住", "在队列里期间它不会删除", "不会删除"]) expect(all(zh), old).not.toContain(old);
    for (const old of ["While it is in the queue the item is not deleted", "only keeps the item", "while it is in the queue it is not deleted"]) expect(all(en), old).not.toContain(old);
    // Nothing about the queue says "not deleted". The one sentence left with these words is about taking a mark back
    // (`action.restore_hint`), which is another matter and is not part of this change.
    const notDeleted = Object.entries(en).filter(([, text]) => /not deleted/i.test(text)).map(([key]) => key);
    expect(notDeleted).toEqual(["action.restore_hint"]);
  });

  it("the dialog asks here and chooses no sentence itself", () => {
    const source = read("src/components/DeepDive.tsx");
    expect(source).toContain("queueHintOf(Boolean(data?.reader), able.length > 0, idleDays)");
    expect(source).not.toMatch(/dive\.queue_(hint|no_reader|nobody)/);
  });
});

// ---------------------------------------------------------------- web#82: the row of an item nobody has analysed yet

const ZH_IN_QUEUE = "在深挖队列里";
const EN_IN_QUEUE = "In the deep-dive queue";
type Row = Parameters<typeof waitingLifeOf>[0];
/** What the row says about the time the item has left. */
const row = (dict: typeof zh, it: Row) => words(dict, waitingLifeOf(it));

describe("a row in Today for an item the deep-dive queue holds at 0 days (web#82)", () => {
  const held: Row = { stage: "triaged", pinned: false, days_left: 0, in_queue: true };

  it("says 'In the deep-dive queue', the very words of the digest's state", () => {
    expect(waitingLifeOf(held)).toEqual({ key: "digest.in_queue" });
    expect(row(zh, held)).toBe(ZH_IN_QUEUE);
    expect(row(en, held)).toBe(EN_IN_QUEUE);
    // The same key, so the two cannot come apart.
    expect(row(zh, held)).toBe(zh["digest.in_queue"]);
    expect(row(en, held)).toBe(en["digest.in_queue"]);
  });

  it("gives no number of days, and says neither that it ends today, that its time is up, nor that it is not deleted", () => {
    for (const dict of [zh, en]) {
      expect(row(dict, held)).not.toMatch(/\d/);
      expect(row(dict, held)).not.toBe(fill(dict["today.days_left"], { n: 0 }));
      expect(row(dict, held)).not.toContain(dict["today.last_day"]);
    }
    expect(row(zh, held)).not.toMatch(/到期|不会删除|还剩/);
    expect(row(en, held)).not.toMatch(/Ends today|time is up|not deleted|left/i);
  });

  it("the row asks here and compares no number itself", () => {
    // The card of Today (web#245) takes the words from what `today-list.ts` asks here, and names neither key itself.
    expect(read("src/today-list.ts")).toContain("waitingLifeOf(i)");
    expect(read("src/today-list.ts")).not.toMatch(/days_left\s*===\s*0/);
    const source = read("src/components/Cards.tsx");
    expect(source).toContain("t(where.life.key, where.life.vars)");
    expect(source).not.toMatch(/days_left\s*===\s*0/);
    expect(source).not.toMatch(/today\.(days_left|last_day)/);
  });
});

// The moments of QA's counter-example on web#79 (comment 7355038339), which the issue names for this row as well: the
// account lives in Australia/Sydney, the item is not kept and is in the queue, and its ordinary end is 2 December 2026
// at 17:00 there. The core counts days on the calendar, so `days_left` is 0 at 09:00 (eight hours to go) and, the queue
// holding the item past its end, 0 at 18:00 too. The row gets the same number both times and says the same words.
describe("the two moments of the last day in Sydney (web#82)", () => {
  const ZONE = "Australia/Sydney";
  const END = "2026-12-02T06:00:00.000Z"; // 2 December, 17:00 in Sydney
  const moments = [
    { name: "09:00, eight hours before the end", now: "2026-12-01T22:00:00.000Z", local: "02/12/2026, 09:00" },
    { name: "18:00, one hour after the end", now: "2026-12-02T07:00:00.000Z", local: "02/12/2026, 18:00" },
  ];
  const local = (iso: string) =>
    new Intl.DateTimeFormat("en-AU", { timeZone: ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  /** The item as the core lists it at either moment: sorted, nobody has analysed it, not kept, in the queue, 0 days. */
  const item = (): Item => ({ id: "itm_synthetic", kind: "text", title: "synthetic", created_at: "2026-11-25T06:00:00.000Z", stage: "triaged", pinned: false, in_queue: true, days_left: 0 });

  afterEach(() => vi.useRealTimers());

  it("the samples are what they are said to be", () => {
    expect(local(END)).toBe("02/12/2026, 17:00");
    for (const m of moments) expect(local(m.now), m.name).toBe(m.local);
  });

  for (const m of moments) {
    it(`${m.name}: the row says 'In the deep-dive queue'`, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(m.now));
      expect(local(new Date().toISOString())).toBe(m.local);
      expect(waitingLifeOf(item())).toEqual({ key: "digest.in_queue" });
      expect(row(zh, item())).toBe(ZH_IN_QUEUE);
      expect(row(en, item())).toBe(EN_IN_QUEUE);
      // What the row said before, and what it says for an item that is not in the queue: neither is shown.
      for (const dict of [zh, en]) {
        expect(row(dict, item())).not.toBe(fill(dict["today.days_left"], { n: 0 }));
        expect(row(dict, item())).not.toBe(dict["today.last_day"]);
      }
    });
  }

  it("both moments show one and the same words", () => {
    const [morning, evening] = moments.map((m) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(m.now));
      return [row(zh, item()), row(en, item())];
    });
    expect(morning).toEqual(evening);
    expect(morning).toEqual([ZH_IN_QUEUE, EN_IN_QUEUE]);
  });
});

describe("the rows beside it are as they were (web#82)", () => {
  it("days left: the number, in the queue as well", () => {
    for (const in_queue of [true, false, undefined]) {
      for (const stage of ["triaged", "analysed"] as const) {
        expect(waitingLifeOf({ stage, pinned: false, days_left: 1, in_queue })).toEqual({ key: "today.days_left", vars: { n: 1 } });
        expect(row(en, { stage, pinned: false, days_left: 1, in_queue })).toBe("1 day left");
        expect(row(en, { stage, pinned: false, days_left: 30, in_queue })).toBe("30 days left");
        expect(row(zh, { stage, pinned: false, days_left: 30, in_queue })).toBe("还剩 30 天");
      }
    }
  });

  it("0 days and not in the queue: it ends today", () => {
    for (const in_queue of [false, undefined]) {
      expect(waitingLifeOf({ stage: "triaged", pinned: false, days_left: 0, in_queue })).toEqual({ key: "today.last_day" });
      expect(row(zh, { stage: "triaged", pinned: false, days_left: 0, in_queue })).toBe("今天到期");
      expect(row(en, { stage: "triaged", pinned: false, days_left: 0, in_queue })).toBe("Ends today");
    }
  });

  it("kept: never deleted, whatever else is true", () => {
    for (const stage of ["saved", "triaged"] as const) {
      for (const in_queue of [true, false]) {
        for (const days_left of [null, 0, 5]) {
          expect(waitingLifeOf({ stage, pinned: true, days_left, in_queue })).toEqual({ key: "today.kept" });
        }
      }
    }
    expect(row(zh, { stage: "triaged", pinned: true, days_left: null, in_queue: true })).toBe("收藏了，不过期");
    expect(row(en, { stage: "triaged", pinned: true, days_left: null, in_queue: true })).toBe("Kept, never deleted");
  });

  it("just saved, not sorted yet: no days and no queue words, whatever number the core gives (QA #32)", () => {
    for (const in_queue of [true, false]) {
      for (const days_left of [0, 1, 30]) {
        expect(waitingLifeOf({ stage: "saved", pinned: false, days_left, in_queue })).toBeNull();
      }
    }
  });

  it("no number from the core: nothing is said", () => {
    expect(waitingLifeOf({ stage: "triaged", pinned: false, days_left: null, in_queue: true })).toBeNull();
    expect(waitingLifeOf({ stage: "triaged", pinned: false, in_queue: true })).toBeNull();
  });
});
