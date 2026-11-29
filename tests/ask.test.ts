// W15: what the page sends as the earlier turns, and the sentence that says what the assistant was given.
import { describe, expect, it } from "vitest";
import { historyOf, readSentence } from "../src/ask-turns";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n/fill";
import { zh } from "../src/i18n/zh";

/** The interface's own words, as `t` gives them, without the page. */
const words = (dict: Record<string, string>) => (key: string, vars?: Record<string, string | number>) => fill(dict[key], vars);

const x = (n: number) => ({ question: `q${n}`, answer: { answer: `a${n}` } });

describe("the earlier turns of a conversation", () => {
  it("are a question, its answer, the next question ..., oldest first", () => {
    expect(historyOf([], 20)).toEqual([]);
    expect(historyOf([x(1), x(2)], 20)).toEqual([
      { role: "user", text: "q1" },
      { role: "assistant", text: "a1" },
      { role: "user", text: "q2" },
      { role: "assistant", text: "a2" },
    ]);
  });

  it("drop the oldest pairs once there are more than the core takes, and always begin with a question", () => {
    const many = Array.from({ length: 13 }, (_, i) => x(i + 1));
    const sent = historyOf(many, 20);
    expect(sent).toHaveLength(20);
    expect(sent[0]).toEqual({ role: "user", text: "q4" });
    expect(sent.at(-1)).toEqual({ role: "assistant", text: "a13" });
    // An odd limit is a whole number of pairs, never half of one.
    expect(historyOf(many, 5).map((t) => t.text)).toEqual(["q12", "a12", "q13", "a13"]);
    expect(historyOf(many, 0)).toEqual([]);
  });
});

describe("what the assistant was given, in one sentence", () => {
  const none = { analysis: false, deep_read: false, rules: false, preference: false, notes: [] };
  it("is the item alone when the owner has nothing on record", () => {
    expect(readSentence(none, words(zh))).toBe("它读了这一条。");
    expect(readSentence(none, words(en))).toBe("It read this item.");
  });

  it("names each thing of the owner's that was given, and the notes by their titles", () => {
    const all = { analysis: true, deep_read: true, rules: true, preference: true, notes: [{ id: "n1", title: "茶" }, { id: "n2", title: "水壶" }] };
    expect(readSentence(all, words(zh))).toBe("它读了这一条、它的解读、它的精读、你的规则、你的偏好说明、你的 2 份笔记（茶、水壶）。");
    expect(readSentence(all, words(en))).toBe("It read this item, its analysis, its deep read, your rules, your preference note, 2 of your notes (茶, 水壶).");
  });
});

describe("an answer's links", () => {
  it("are shown as their words and cannot be pressed; a note's links still can", async () => {
    const { Markdown } = await import("../src/markdown");
    const text = "See [the docs](https://example.com/docs) or https://example.com/more today.";
    const anchors = (node: any): any[] => (Array.isArray(node) ? node.flatMap(anchors) : node && typeof node === "object" ? [...(node.type === "a" ? [node] : []), ...anchors(node.props?.children)] : []);
    expect(anchors(Markdown({ text, links: false }))).toHaveLength(0);
    expect(JSON.stringify(Markdown({ text, links: false }))).toContain("the docs");
    expect(anchors(Markdown({ text })).map((a) => a.props.href)).toEqual(["https://example.com/docs", "https://example.com/more"]);
  });
});
