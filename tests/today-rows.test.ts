// internal-qa#145 (project open #87 a, b): beside the panel, Today's items not handled yet are one list, newest saved
// first. The order goes by the time an item was saved and by nothing else, so an analysis that lands does not move a row.
import { describe, expect, it } from "vitest";
import { bySaved, isHandled, openItems, rowStage, withPending } from "../src/today-rows";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { Analysis, Item } from "../src/types";

const analysis = (created_at: string): Analysis => ({ unavailable: false, summary: "s", assistant: { id: "a", name: "A" }, created_at });
const item = (id: string, created_at: string, over: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at, stage: "saved", ...over });
const ids = (list: { id: string }[]) => list.map((i) => i.id);

// A was saved an hour before B (the tester's pair in internal-qa#145 7373879352).
const A = item("itm_a", "2026-12-03T01:00:00Z");
const B = item("itm_b", "2026-12-03T02:00:00Z");

describe("internal-qa#145: one list, newest saved first", () => {
  it("B, saved later, stays above A through A's three states, in whatever order the core lists them", () => {
    const sorted = { ...A, stage: "triaged" as const, dispatch_to: { id: "a", name: "A" } };
    // The core lists analysed items first: once A is analysed it arrives before B.
    const analysed = { ...A, stage: "analysed" as const, analysis: analysis("2026-12-03T03:00:00Z") };
    for (const list of [[B, A], [A, B], [B, sorted], [sorted, B], [analysed, B], [B, analysed]]) expect(ids(openItems(list))).toEqual(["itm_b", "itm_a"]);
  });

  it("the time an analysis was written plays no part: an older save analysed last is still below a newer save analysed first", () => {
    const older = item("old", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T09:00:00Z") });
    const newer = item("new", "2026-12-03T02:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T03:00:00Z") });
    expect(ids(openItems([older, newer]))).toEqual(["new", "old"]);
  });

  it("analysed and not analysed are one list: neither group comes first", () => {
    const list = [
      item("w1", "2026-12-03T04:00:00Z"),
      item("a1", "2026-12-03T03:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T05:00:00Z") }),
      item("w2", "2026-12-03T02:00:00Z", { stage: "triaged" }),
      item("a2", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T06:00:00Z") }),
    ];
    expect(ids(openItems([list[1], list[3], list[0], list[2]]))).toEqual(["w1", "a1", "w2", "a2"]);
  });

  it("two items saved at the same moment keep one order between them, whichever arrives first", () => {
    const x = item("itm_x", "2026-12-03T01:00:00.000Z");
    const y = item("itm_y", "2026-12-03T01:00:00Z");
    expect(ids(openItems([x, y]))).toEqual(["itm_x", "itm_y"]);
    expect(ids(openItems([y, x]))).toEqual(["itm_x", "itm_y"]);
    expect(bySaved(x, x)).toBe(0);
  });

  it("the moment is compared, not the way it is written", () => {
    // 10:30 at +08:00 is 02:30 UTC: later than 02:00 UTC although its text sorts after neither consistently.
    const plus8 = item("p", "2026-12-03T10:30:00+08:00");
    const utc = item("u", "2026-12-03T02:00:00Z");
    expect(ids(openItems([utc, plus8]))).toEqual(["p", "u"]);
  });

  it("the list it is given is not reordered", () => {
    const given = [A, B];
    openItems(given);
    expect(ids(given)).toEqual(["itm_a", "itm_b"]);
  });
});

describe("internal-qa#145: what is in the list is what was in the two groups before", () => {
  const done = analysis("2026-12-03T03:00:00Z");
  it("an analysed item the user marked or queued is handled and not in the list", () => {
    for (const over of [{ signal: "seen" as const }, { signal: "not_interested" as const }, { in_queue: true }]) {
      const it = item("h", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: done, ...over });
      expect(isHandled(it)).toBe(true);
      expect(openItems([it, B])).toEqual([B]);
    }
  });

  it("an item nobody has analysed stays in the list even when it is in the queue, as it stayed among the waiting rows", () => {
    const queued = item("q", "2026-12-03T01:00:00Z", { stage: "triaged", in_queue: true });
    expect(isHandled(queued)).toBe(false);
    expect(ids(openItems([queued]))).toEqual(["q"]);
  });

  it("an analysed item with no mark and not queued is in the list; a null mark is no mark", () => {
    const it = item("a", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: done, signal: null, in_queue: false });
    expect(isHandled(it)).toBe(false);
    expect(ids(openItems([it]))).toEqual(["a"]);
  });
});

describe("internal-qa#145: the row says how far the item got", () => {
  it("saved, sorted, analysed; an analysis decides, whatever the stage field still says", () => {
    expect(rowStage(item("s", "2026-12-03T01:00:00Z"))).toBe("saved");
    expect(rowStage(item("t", "2026-12-03T01:00:00Z", { stage: "triaged" }))).toBe("triaged");
    expect(rowStage(item("a", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T02:00:00Z") }))).toBe("analysed");
    expect(rowStage(item("a", "2026-12-03T01:00:00Z", { stage: "triaged", analysis: analysis("2026-12-03T02:00:00Z") }))).toBe("analysed");
    // The stage says analysed and no analysis came with it: the row has none to show, so it waits.
    expect(rowStage(item("n", "2026-12-03T01:00:00Z", { stage: "analysed" }))).toBe("triaged");
  });
});

describe("internal-qa#145: a press in the panel stays over what the list reads until the list has read the core's answer", () => {
  // `it_know` has an analysis and is not handled; the list was read for refresh 4.
  const know = item("it_know", "2026-12-03T01:00:00Z", { stage: "analysed", analysis: analysis("2026-12-03T02:00:00Z"), signal: null, in_queue: false });
  const seen = { change: { signal: "seen" as const, in_queue: false } };
  const shown = (pending: Parameters<typeof withPending>[1], readFor: number) => openItems(withPending([know, B], pending, readFor)).map((i) => i.id);

  it("nothing pressed: the list is what was read", () => {
    expect(withPending([know, B], {}, 4)).toEqual([know, B]);
  });

  it("pressed, the write on its way: the item is handled in the list, whatever a read asked meanwhile says", () => {
    // The quiet ask answered with the core's state from before the write: the item unmarked, read for the same refresh.
    expect(shown({ it_know: seen }, 4)).toEqual(["itm_b"]);
    expect(withPending([know], { it_know: seen }, 4)[0]).toMatchObject({ signal: "seen", in_queue: false });
  });

  it("answered, the list not read again yet: still as pressed, a yes and a no alike (the next read says which)", () => {
    expect(shown({ it_know: { ...seen, settled: 5 } }, 4)).toEqual(["itm_b"]);
  });

  it("answered and read again: the read is what counts. Marked when the core took it, back in the list when it refused", () => {
    const marked = { ...know, signal: "seen" as const };
    expect(openItems(withPending([marked, B], { it_know: { ...seen, settled: 5 } }, 5)).map((i) => i.id)).toEqual(["itm_b"]);
    expect(shown({ it_know: { ...seen, settled: 5 } }, 5)).toEqual(["itm_b", "it_know"]);
    // A read for a later refresh as well.
    expect(shown({ it_know: { ...seen, settled: 5 } }, 9)).toEqual(["itm_b", "it_know"]);
  });

  it("the way back is a press too: a handled item returns to the list at once", () => {
    const handled = { ...know, signal: "not_interested" as const };
    expect(openItems([handled, B]).map((i) => i.id)).toEqual(["itm_b"]);
    expect(openItems(withPending([handled, B], { it_know: { change: { signal: null, in_queue: false } } }, 4)).map((i) => i.id)).toEqual(["itm_b", "it_know"]);
  });

  it("a press on an item that is not in the list changes nothing, and the list that was read is not altered", () => {
    const read = [know, B];
    const out = withPending(read, { other: seen }, 4);
    expect(out).toEqual(read);
    withPending(read, { it_know: seen }, 4);
    expect(know.signal).toBeNull();
  });
});

describe("internal-qa#145: the list's heading says the order, in both languages", () => {
  it("names the items as not handled yet and the order as by the time saved", () => {
    expect(zh["today.open"]).toBe("还没处理的 · 新存入的在前");
    expect(en["today.open"]).toBe("Not handled yet · newest saved first");
  });
});
