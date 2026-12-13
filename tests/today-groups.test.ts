// One notification of a kind (cto, 2026-12-07): the number a notification about analyses carries is the number of the
// group it leads to on Today. The core counts with the same definition, written down once for both sides:
// - the analyses: on Today's list, has an analysis that is not "could not be read", not marked, not in the deep-dive
//   queue. Whether the item was opened is not looked at;
// - could not be read: the same, with an analysis that is.
// Here: the one sieve the page shows and counts by (`src/today-groups.ts`), and that every place that counts the
// analyses goes through it. What the page then draws is in `e2e/today-unreadable.spec.ts`.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { todayGroups } from "../src/today-groups";
import type { Analysis, Item } from "../src/types";
import { read, walk } from "./helpers";

const said = (created_at?: string): Analysis => ({ unavailable: false, summary: "s", assistant: { id: "a", name: "A" }, created_at });
const unread = (created_at?: string): Analysis => ({ unavailable: true, summary: "没读出来，存下的还在。", assistant: { id: "a", name: "A" }, created_at });
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at: "2026-12-07T01:00:00Z", stage: "analysed", analysis: said(), ...more });
const ids = (list: Item[]) => list.map((i) => i.id);
const groups = (list: Item[]) => {
  const g = todayGroups(list);
  return { analyses: ids(g.analyses), unreadable: ids(g.unreadable), waiting: ids(g.waiting), handled: ids(g.handled) };
};

describe("Today's list in its groups", () => {
  it("an analysis that says something is among the analyses; one that could not be read is in the part of its own", () => {
    expect(groups([item("a"), item("u", { analysis: unread() })])).toEqual({ analyses: ["a"], unreadable: ["u"], waiting: [], handled: [] });
  });

  it("what could not be read is not counted among the analyses, however many there are", () => {
    const g = todayGroups([item("a"), item("b"), item("u1", { analysis: unread() }), item("u2", { analysis: unread() }), item("u3", { analysis: unread() })]);
    expect([g.analyses.length, g.unreadable.length]).toEqual([2, 3]);
  });

  it("marked, or in the deep-dive queue: handled, whether the analysis says something or could not be read", () => {
    const list = [
      item("seen", { signal: "seen" }),
      item("no", { signal: "not_interested" }),
      item("queued", { in_queue: true }),
      item("u-seen", { analysis: unread(), signal: "seen" }),
      item("u-queued", { analysis: unread(), in_queue: true }),
    ];
    expect(groups(list)).toEqual({ analyses: [], unreadable: [], waiting: [], handled: ["seen", "no", "queued", "u-seen", "u-queued"] });
  });

  it("nobody has analysed it yet: waiting, also when its content could not be fetched", () => {
    const list = [item("w", { analysis: null, stage: "saved", created_at: "2026-12-07T02:00:00Z" }), item("w2", { analysis: undefined, stage: "triaged", content_unavailable: true })];
    expect(groups(list)).toEqual({ analyses: [], unreadable: [], waiting: ["w", "w2"], handled: [] });
  });

  it("the item's own `content_unavailable` does not decide: the analysis does", () => {
    // An assistant that read the content some other way hands in an analysis that says something.
    expect(groups([item("a", { content_unavailable: true })])).toEqual({ analyses: ["a"], unreadable: [], waiting: [], handled: [] });
    expect(groups([item("u", { content_unavailable: false, analysis: unread() })])).toEqual({ analyses: [], unreadable: ["u"], waiting: [], handled: [] });
  });

  it("whether the item was opened is not looked at: the list does not say, and the group does not ask", () => {
    const opened = { ...item("a"), viewed_at: "2026-12-07T02:00:00Z" } as Item;
    expect(groups([opened])).toEqual({ analyses: ["a"], unreadable: [], waiting: [], handled: [] });
  });

  it("every item is in exactly one group", () => {
    const list: Item[] = [];
    let n = 0;
    for (const analysis of [null, said(), unread()])
      for (const signal of [null, "seen", "not_interested"] as const)
        for (const in_queue of [false, true]) list.push(item(`i${n++}`, { analysis, signal, in_queue }));
    const g = todayGroups(list);
    const all = [...g.analyses, ...g.unreadable, ...g.waiting, ...g.handled];
    expect(all.length).toBe(list.length);
    expect(new Set(ids(all)).size).toBe(list.length);
    // Of the eighteen: six not analysed; of the twelve analysed, one each is neither marked nor queued.
    expect([g.waiting.length, g.analyses.length, g.unreadable.length, g.handled.length]).toEqual([6, 1, 1, 10]);
  });

  it("the analyses and what could not be read: the newest analysis first; an analysis that does not say when is as old as its item", () => {
    const list = [
      item("old", { analysis: said("2026-12-07T01:00:00Z") }),
      item("new", { analysis: said("2026-12-07T03:00:00Z") }),
      item("undated", { created_at: "2026-12-07T02:00:00Z", analysis: said() }),
      item("u-old", { analysis: unread("2026-12-07T01:30:00Z") }),
      item("u-new", { analysis: unread("2026-12-07T02:30:00Z") }),
    ];
    expect(groups(list)).toMatchObject({ analyses: ["new", "undated", "old"], unreadable: ["u-new", "u-old"] });
  });

  it("not analysed yet: the newest item first", () => {
    const list = [item("w-old", { analysis: null, created_at: "2026-12-07T01:00:00Z" }), item("w-new", { analysis: null, created_at: "2026-12-07T02:00:00Z" })];
    expect(groups(list).waiting).toEqual(["w-new", "w-old"]);
  });

  it("the list handed in is left as it was", () => {
    const list = [item("b", { analysis: said("2026-12-07T01:00:00Z") }), item("a", { analysis: said("2026-12-07T03:00:00Z") })];
    todayGroups(list);
    expect(ids(list)).toEqual(["b", "a"]);
  });
});

describe("every place that shows or counts the analyses goes through the one sieve", () => {
  it("the list calls it, and no other file of the app sorts the list by `analysis` itself", () => {
    expect(read("src/pages/Today.tsx")).toContain("todayGroups(all)");
    // The column beside the list counted the analyses too, until it became the open item (web#285): it counts nothing now.
    expect(read("src/components/Panels.tsx")).not.toContain("todayGroups(");
    // A filter over items that looks at `analysis` together with `signal` or `in_queue` is a sieve of its own.
    const own = walk("src", [".ts", ".tsx"])
      .filter((file) => file !== "src/today-groups.ts")
      .filter((file) => /\.filter\(\(i\) => [^)]*\banalysis\b[^)]*(signal|in_queue)/.test(read(file)));
    expect(own).toEqual([]);
  });
});

describe("the words of the part that could not be read", () => {
  it("the part has no heading of its own any more (web#245): the key that held it is gone", () => {
    expect(Object.keys(zh)).not.toContain("today.unreadable_n");
    expect(Object.keys(en)).not.toContain("today.unreadable_n");
  });

  it("the short word a card's mark carries is a word, and no sentence", () => {
    expect(zh["today.unreadable"]).toBe("没读出来");
    expect(en["today.unreadable"]).toBe("Couldn't read");
    for (const word of [zh["today.unreadable"], en["today.unreadable"]]) expect(word).not.toMatch(/[。.，,]/);
  });
});
