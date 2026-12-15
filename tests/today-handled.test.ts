// web#368: Today's list in two parts. What was dealt with (seen, not interested, in the deep-dive queue) is under one
// line at the foot of the list; a card marked a moment ago stays in its place while its sentence stands; with nothing
// left, the place of the cards says the day is done. Which item is where, and what that sentence counts, is decided in
// `src/today-handled.ts` and gone through here; what the page draws with it is in `e2e/web-368.spec.ts`.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { caughtUpKey, caughtUpOf, foldsAtOnce, handledShownOpen, isHandled, leftOf, todayParts } from "../src/today-handled";
import type { Analysis, Item } from "../src/types";

const analysis: Analysis = { unavailable: false, summary: "一句概述。", verdict: "good_to_know", assistant: { id: "a", name: "A" } };
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at: "2026-12-15T00:00:00Z", stage: "analysed", analysis, ...more });

describe("which items are dealt with", () => {
  it("seen, not interested and the deep-dive queue are; nothing else is", () => {
    expect(isHandled(item("a", { signal: "seen" }))).toBe(true);
    expect(isHandled(item("a", { signal: "not_interested" }))).toBe(true);
    expect(isHandled(item("a", { in_queue: true }))).toBe(true);
    expect(isHandled(item("a"))).toBe(false);
    expect(isHandled(item("a", { analysis: null, stage: "triaged" }))).toBe(false);
    expect(isHandled(item("a", { analysis: { ...analysis, unavailable: true }, content_unavailable: true }))).toBe(false);
  });

  it("an item marked before it was analysed is dealt with too", () => {
    expect(isHandled(item("a", { analysis: null, stage: "triaged", signal: "seen" }))).toBe(true);
  });
});

describe("the two parts", () => {
  const list = [item("a"), item("b", { signal: "seen" }), item("c"), item("d", { in_queue: true }), item("e", { signal: "not_interested" })];

  it("each part keeps the list's order, and every item is in exactly one", () => {
    const { open, done } = todayParts(list);
    expect(open.map((i) => i.id)).toEqual(["a", "c"]);
    expect(done.map((i) => i.id)).toEqual(["b", "d", "e"]);
  });

  it("the head counts what is left without the card that stays (web#374): one fewer at the mark, none when it was the last", () => {
    expect(leftOf(todayParts(list).open)).toBe(2);
    expect(leftOf(todayParts(list, "d").open)).toBe(2);
    expect(todayParts(list, "d").open).toHaveLength(3);
    const last = [item("a", { signal: "seen" }), item("b", { in_queue: true })];
    expect(todayParts(last, "a").open).toHaveLength(1);
    expect(leftOf(todayParts(last, "a").open)).toBe(0);
    // Taken back: it is not dealt with, and is counted again.
    expect(leftOf(todayParts([item("a"), item("b", { in_queue: true })], "a").open)).toBe(1);
  });

  it("the item marked a moment ago stays among the cards, where it was", () => {
    const { open, done } = todayParts(list, "d");
    expect(open.map((i) => i.id)).toEqual(["a", "c", "d"]);
    expect(done.map((i) => i.id)).toEqual(["b", "e"]);
  });

  it("staying is nothing for an item that is not dealt with (it was taken back): it is where it was", () => {
    expect(todayParts(list, "c").open.map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("an item that stays and is the last one keeps the cards from being none", () => {
    const all = [item("a", { signal: "seen" }), item("b", { signal: "seen" })];
    expect(todayParts(all, "b").open.map((i) => i.id)).toEqual(["b"]);
    expect(todayParts(all).open).toEqual([]);
  });

  it("an empty list has two empty parts", () => {
    expect(todayParts([])).toEqual({ open: [], done: [] });
  });
});

describe("from 1024 px, with the day done", () => {
  const all = [item("a", { signal: "seen" }), item("b", { in_queue: true })];
  it("the last card marked does not stay: it goes under the line at once", () => {
    expect(foldsAtOnce(all, "b", true)).toBe(true);
  });
  it("a card that is not the last one stays, and on a narrower screen the last one stays too", () => {
    expect(foldsAtOnce([...all, item("c")], "b", true)).toBe(false);
    expect(foldsAtOnce(all, "b", false)).toBe(false);
    expect(foldsAtOnce(all, null, true)).toBe(false);
  });
  it("the line is open unless it was pressed; elsewhere it is shut unless it was pressed", () => {
    expect(handledShownOpen(null, true)).toBe(true);
    expect(handledShownOpen(false, true)).toBe(false);
    expect(handledShownOpen(null, false)).toBe(false);
    expect(handledShownOpen(true, false)).toBe(true);
  });
});

describe("the sentence of a day that is done", () => {
  it("counts the list, and those the deep-dive queue holds", () => {
    expect(caughtUpOf([item("a", { signal: "seen" }), item("b", { in_queue: true }), item("c", { in_queue: true })])).toEqual({ n: 3, d: 2 });
    expect(caughtUpOf([item("a", { signal: "seen" })])).toEqual({ n: 1, d: 0 });
  });

  it("leaves the deep-dive half out when nothing went there", () => {
    expect(caughtUpKey(0)).toBe("today.caught_up.sum_none");
    expect(caughtUpKey(1)).toBe("today.caught_up.sum");
  });

  it("the words are the ones that were asked for, in both languages", () => {
    expect(zh["today.done_n"]).toBe("已处理 · {n} 条");
    expect(en["today.done_n"]).toBe("Handled · {n}");
    expect(zh["today.list_n"]).toBe("新的在前 · 还有 {n} 条");
    expect(en["today.list_n"]).toBe("Newest first · {n} left");
    expect(zh["desk.all_done"]).toBe("今天的都看过了。");
    expect(en["desk.all_done"]).toBe("All caught up for today.");
    expect(zh["today.caught_up.sum"]).toBe("存进来 {n} 条，{d} 条去深挖，其余的放下了。");
    expect(en["today.caught_up.sum"]).toBe("{n} saved, {d} set aside for a deep dive, the rest let go.");
    expect(zh["today.caught_up.sum_none"]).toBe("存进来 {n} 条，都放下了。");
    expect(en["today.caught_up.sum_none"]).toBe("{n} saved, all let go.");
    expect(zh["today.caught_up.digest"]).toBe("去看每日摘要");
    expect(en["today.caught_up.digest"]).toBe("Read the daily digest");
  });
});
