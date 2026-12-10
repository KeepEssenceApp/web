// internal-qa#145, F14–F16 (Project's ruling 7374066539, with 7374258828 for internal-qa#146): after "Seen" or "Not
// interested" the sentence names the group the item is in from then on, and the name is pressed to be taken to the
// item's row there. Before, it said "Marked seen." and the card was gone.
//
// Which group, and whether the item moved at all, is decided in `src/destination.ts` from the list that is on the screen
// and holds the item; that is checked here, with the words. Since web#245 only a daily digest has such a group: Today is
// one list in which a marked item stays where it is, so a mark made there is said with the plain sentence. The unit tests have no browser: that the name is pressed, the
// group opens and the row is found is in `e2e/qa-145-destination.spec.ts`.
import { describe, expect, it } from "vitest";
import * as destination from "../src/destination";
import { groupName, inDigest, markSentence, markWords } from "../src/destination";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n/fill";
import { zh } from "../src/i18n/zh";
import type { Digest } from "../src/types";
import { read } from "./helpers";

const digest = (worth: Digest["worth"], rest: Digest["rest"]): Pick<Digest, "worth" | "rest"> => ({ worth, rest });
/** The interface's dictionary, in one language. */
const t = (dict: typeof zh) => (key: keyof typeof zh, vars?: Record<string, string>) => fill(dict[key], vars);

describe("where a marked item is found (internal-qa#145)", () => {
  it("Today answers for nothing (web#245): a marked item stays in the one list, and the page names no group", () => {
    expect(Object.keys(destination)).not.toContain("inToday");
    expect(read("src/pages/Today.tsx")).not.toContain("useDestinations");
    expect(read("src/pages/Today.tsx")).not.toContain("useShown");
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
    expect(zh[groupName("rest")]).toBe("其余的");
    expect(en[groupName("rest")]).toBe("The rest");
    const table = read("design/terms.md");
    expect(table).toContain("| 其余的 | The rest |");
    // The heading of each group on the page starts with the same name, so the sentence and the group read alike.
    for (const dict of [zh, en]) expect(dict["digest.rest_n"].startsWith(dict["digest.rest"])).toBe(true);
  });

  it("the Chinese sentences, word for word", () => {
    const say = t(zh);
    expect(markWords("not_interested", { group: "rest", moved: true }, say).text).toBe("标了不感兴趣，已移到「其余的」。");
    expect(markWords("seen", { group: "rest", moved: true }, say).text).toBe("标了看过了，已移到「其余的」。");
    // Already in the group: it is not said to have moved.
    expect(markWords("not_interested", { group: "rest", moved: false }, say).text).toBe("标了不感兴趣，仍在「其余的」里。");
    expect(markWords("seen", { group: "rest", moved: false }, say).text).toBe("标了看过了，仍在「其余的」里。");
  });

  it("the English sentences, word for word", () => {
    const say = t(en);
    expect(markWords("not_interested", { group: "rest", moved: true }, say).text).toBe("Marked not interested. Moved to “The rest”.");
    expect(markWords("seen", { group: "rest", moved: true }, say).text).toBe("Marked seen. Moved to “The rest”.");
    expect(markWords("not_interested", { group: "rest", moved: false }, say).text).toBe("Marked not interested. Still in “The rest”.");
    expect(markWords("seen", { group: "rest", moved: false }, say).text).toBe("Marked seen. Still in “The rest”.");
  });

  it("says where in the sentence the group's name stands: that is the part that is pressed", () => {
    for (const dict of [zh, en])
      for (const signal of ["seen", "not_interested"] as const)
        for (const group of ["rest"] as const)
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
        const key = markSentence(signal, { group: "rest", moved });
        expect(zh[key], key).toContain("「{group}」");
        expect(en[key], key).toContain("“{group}”");
      }
  });
});

describe("the column beside Today lists no handled item (internal-qa#146)", () => {
  it("the column only counts them; the cards of Today's one list are the one place a handled item stands", () => {
    expect(read("src/components/Panels.tsx")).not.toContain("data-handled");
    expect(read("src/components/Panels.tsx")).not.toContain("rest-handled");
    // The attribute as the markup writes it: once, on the card.
    expect(read("src/components/Cards.tsx").split("data-handled={")).toHaveLength(2);
    expect(read("src/pages/Today.tsx")).not.toContain("data-handled");
  });
});
