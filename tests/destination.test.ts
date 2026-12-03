// internal-qa#145, F14–F16 (Project's ruling 7374066539, with 7374258828 for internal-qa#146): after "Seen" or "Not
// interested" the sentence names the group the item is in from then on, and the name is pressed to be taken to the
// item's row there. Before, it said "Marked seen." and the card was gone.
//
// Which group, and whether the item moved at all, is decided in `src/destination.ts` from the list that is on the screen
// and holds the item; that is checked here, with the words. The unit tests have no browser: that the name is pressed, the
// group opens and the row is found is in `e2e/qa-145-destination.spec.ts`.
import { describe, expect, it } from "vitest";
import { groupName, inDigest, inToday, markSentence, markWords } from "../src/destination";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n/fill";
import { zh } from "../src/i18n/zh";
import type { Analysis, Digest, Item } from "../src/types";
import { read } from "./helpers";

const analysis = { summary: "s", assistant: { id: "a", name: "A" } } as Analysis;
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at: "2026-12-03T01:00:00Z", stage: "analysed", analysis, ...more });
const digest = (worth: Digest["worth"], rest: Digest["rest"]): Pick<Digest, "worth" | "rest"> => ({ worth, rest });
/** The interface's dictionary, in one language. */
const t = (dict: typeof zh) => (key: keyof typeof zh, vars?: Record<string, string>) => fill(dict[key], vars);

describe("where a marked item is found (internal-qa#145)", () => {
  it("Today: an analysed item nobody dealt with moves to Handled today", () => {
    expect(inToday([item("a"), item("b")], "a")).toEqual({ group: "handled", moved: true });
  });

  it("Today: one that is marked or in the deep-dive queue is in Handled today already, and does not move", () => {
    expect(inToday([item("a", { signal: "seen" })], "a")).toEqual({ group: "handled", moved: false });
    expect(inToday([item("a", { signal: "not_interested" })], "a")).toEqual({ group: "handled", moved: false });
    expect(inToday([item("a", { in_queue: true })], "a")).toEqual({ group: "handled", moved: false });
  });

  it("Today: an item the list does not hold, a list not read yet, and an item nobody has analysed are not answered for", () => {
    expect(inToday([item("b")], "a")).toBeNull();
    expect(inToday(undefined, "a")).toBeNull();
    expect(inToday([], "a")).toBeNull();
    // No analysis: the item is among those waiting, has no actions, and would not be listed among the handled.
    expect(inToday([item("a", { analysis: null, stage: "saved" })], "a")).toBeNull();
  });

  it("a daily digest: a line worth a deep dive moves to The rest; a line of the rest stays there", () => {
    const d = digest([{ item_id: "w", line: "l" }], [{ item_id: "r", title: "r" }, { item_id: "s", title: "s", signal: "seen", can_restore: true }]);
    expect(inDigest(d, "w")).toEqual({ group: "rest", moved: true });
    expect(inDigest(d, "r")).toEqual({ group: "rest", moved: false });
    expect(inDigest(d, "s")).toEqual({ group: "rest", moved: false });
  });

  it("a daily digest: an item it does not hold, a digest not read yet, and a line whose item was deleted are not answered for", () => {
    const d = digest([{ item_id: "gone", line: "l", available: false }], [{ item_id: "gone2", title: "t", available: false }]);
    expect(inDigest(d, "other")).toBeNull();
    expect(inDigest(undefined, "w")).toBeNull();
    expect(inDigest(d, "gone")).toBeNull();
    expect(inDigest(d, "gone2")).toBeNull();
  });
});

describe("what is said about the mark (internal-qa#145)", () => {
  it("names the group in the group's own words, the ones the term table has", () => {
    expect(zh[groupName("handled")]).toBe("今天处理过的");
    expect(en[groupName("handled")]).toBe("Handled today");
    expect(zh[groupName("rest")]).toBe("其余的");
    expect(en[groupName("rest")]).toBe("The rest");
    const table = read("design/terms.md");
    expect(table).toContain("| 今天处理过的 | Handled today |");
    expect(table).toContain("| 其余的 | The rest |");
    // The heading of each group on the page starts with the same name, so the sentence and the group read alike.
    for (const dict of [zh, en]) {
      expect(dict["today.handled_n"].startsWith(dict["rest.handled"])).toBe(true);
      expect(dict["digest.rest_n"].startsWith(dict["digest.rest"])).toBe(true);
    }
  });

  it("the Chinese sentences, word for word", () => {
    const say = t(zh);
    expect(markWords("not_interested", { group: "handled", moved: true }, say).text).toBe("标了不感兴趣，已移到「今天处理过的」。");
    expect(markWords("seen", { group: "handled", moved: true }, say).text).toBe("标了看过了，已移到「今天处理过的」。");
    expect(markWords("not_interested", { group: "rest", moved: true }, say).text).toBe("标了不感兴趣，已移到「其余的」。");
    expect(markWords("seen", { group: "rest", moved: true }, say).text).toBe("标了看过了，已移到「其余的」。");
    // Already in the group: it is not said to have moved.
    expect(markWords("not_interested", { group: "handled", moved: false }, say).text).toBe("标了不感兴趣，仍在「今天处理过的」里。");
    expect(markWords("seen", { group: "rest", moved: false }, say).text).toBe("标了看过了，仍在「其余的」里。");
  });

  it("the English sentences, word for word", () => {
    const say = t(en);
    expect(markWords("not_interested", { group: "handled", moved: true }, say).text).toBe("Marked not interested. Moved to “Handled today”.");
    expect(markWords("seen", { group: "handled", moved: true }, say).text).toBe("Marked seen. Moved to “Handled today”.");
    expect(markWords("not_interested", { group: "rest", moved: true }, say).text).toBe("Marked not interested. Moved to “The rest”.");
    expect(markWords("seen", { group: "rest", moved: true }, say).text).toBe("Marked seen. Moved to “The rest”.");
    expect(markWords("not_interested", { group: "handled", moved: false }, say).text).toBe("Marked not interested. Still in “Handled today”.");
    expect(markWords("seen", { group: "rest", moved: false }, say).text).toBe("Marked seen. Still in “The rest”.");
  });

  it("says where in the sentence the group's name stands: that is the part that is pressed", () => {
    for (const dict of [zh, en])
      for (const signal of ["seen", "not_interested"] as const)
        for (const group of ["handled", "rest"] as const)
          for (const moved of [true, false]) {
            const { text, place } = markWords(signal, { group, moved }, t(dict));
            expect(place).not.toBeNull();
            expect(place!.label).toBe(dict[groupName(group)]);
            expect(text.slice(place!.at, place!.at + place!.label.length)).toBe(place!.label);
            // Nothing of the frame is left in the sentence, and the name stands in it once.
            expect(text).not.toMatch(/[{}]/);
            expect(text.split(place!.label)).toHaveLength(2);
          }
  });

  it("with no list that holds the item the sentence is the one from before, and names nothing", () => {
    expect(markWords("seen", null, t(zh))).toEqual({ text: "标了看过了。", place: null });
    expect(markWords("not_interested", null, t(zh))).toEqual({ text: "标了不感兴趣。", place: null });
    expect(markWords("seen", null, t(en))).toEqual({ text: "Marked seen.", place: null });
    expect(markWords("not_interested", null, t(en))).toEqual({ text: "Marked not interested.", place: null });
    expect(markSentence("seen", null)).toBe("today.seen_done");
  });

  it("every sentence about a mark has its key in both dictionaries, with the group's place in it", () => {
    for (const signal of ["seen", "not_interested"] as const)
      for (const moved of [true, false]) {
        const key = markSentence(signal, { group: "handled", moved });
        expect(zh[key], key).toContain("「{group}」");
        expect(en[key], key).toContain("“{group}”");
      }
  });
});

describe("the column beside Today lists no handled item (internal-qa#146)", () => {
  it("`data-handled` is written in one place only: the group in Today's own list", () => {
    expect(read("src/components/Panels.tsx")).not.toContain("data-handled");
    expect(read("src/components/Panels.tsx")).not.toContain("rest-handled");
    // The attribute as the markup writes it (the list's own selector for the row is not a second place).
    expect(read("src/pages/Today.tsx").split("data-handled={")).toHaveLength(2);
  });
});
