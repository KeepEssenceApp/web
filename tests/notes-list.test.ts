// web#281, part 2: what a note's card says and which group it is in (`src/notes-list.ts`), without a browser.
import { describe, expect, it } from "vitest";
import { emptyNotesKey, groupNotes, nobodyReadAhead, noteTitleOf, plainExcerpt, weekStartOf } from "../src/notes-list";

describe("a note's title on its card", () => {
  it("is shown without the words put before a deep-dive note's title", () => {
    expect(noteTitleOf("深挖笔记：Orca 爆火背后")).toBe("Orca 爆火背后");
    expect(noteTitleOf("深挖笔记: Orca 爆火背后")).toBe("Orca 爆火背后");
    expect(noteTitleOf("Deep-dive note: Orca")).toBe("Orca");
    expect(noteTitleOf("Deep dive notes：Orca")).toBe("Orca");
  });
  it("is left alone otherwise, and a title that is only those words stays", () => {
    expect(noteTitleOf("关于深挖笔记：怎么写")).toBe("关于深挖笔记：怎么写");
    expect(noteTitleOf("  周末徒步路线  ")).toBe("周末徒步路线");
    expect(noteTitleOf("深挖笔记：")).toBe("深挖笔记：");
    expect(noteTitleOf(null)).toBe("");
  });
});

describe("an excerpt as plain words", () => {
  it("has no # of a heading, at the start or after a blank", () => {
    expect(plainExcerpt("# Orca 是什么 ## 背景 微信公众号文章，介绍开源工具 Orca。")).toBe("Orca 是什么 背景 微信公众号文章，介绍开源工具 Orca。");
    expect(plainExcerpt("###### 小标题 正文")).toBe("小标题 正文");
    expect(plainExcerpt("# ")).toBe("");
  });
  it("has no mark of a list, a quote, emphasis, code or a link; the words stay", () => {
    expect(plainExcerpt("- 第一条 - 第二条 * 第三条")).toBe("第一条 第二条 第三条");
    expect(plainExcerpt("> 引的一句 **要紧的** 和 *斜的* 以及 `code`")).toBe("引的一句 要紧的 和 斜的 以及 code");
    expect(plainExcerpt("见 [这篇文章](https://example.com/a) 和 ![图](https://example.com/a.png)")).toBe("见 这篇文章 和 图");
  });
  it("leaves words that only carry such a sign: C#, a-b, 3 * 4 is read as a list mark only after a blank", () => {
    expect(plainExcerpt("用 C# 写的 a-b 工具")).toBe("用 C# 写的 a-b 工具");
    expect(plainExcerpt("")).toBe("");
    expect(plainExcerpt(undefined)).toBe("");
  });
});

describe("the two groups", () => {
  // Monday 14 December 2026, 09:00 in Sydney (UTC+11).
  const now = Date.parse("2026-12-13T22:00:00Z");
  const note = (id: string, created_at: string) => ({ id, created_at });
  it("the week begins on Monday, in the reader's time zone", () => {
    expect(weekStartOf(now, "Australia/Sydney")).toBe("2026-12-14");
    // The same moment is still Sunday in London: the week there began the Monday before.
    expect(weekStartOf(now, "Europe/London")).toBe("2026-12-07");
    expect(weekStartOf(Date.parse("2026-12-17T03:00:00Z"), "Australia/Sydney")).toBe("2026-12-14");
  });
  it("a note written since that Monday is of this week, anything before it is earlier, each group in the order it came", () => {
    const notes = [note("a", "2026-12-13T21:30:00Z"), note("b", "2026-12-13T13:00:00Z"), note("c", "2026-12-13T12:59:00Z"), note("d", "2026-12-03T02:00:00Z")];
    const { week, earlier } = groupNotes(notes, now, "Australia/Sydney");
    // 13:00Z on the 13th is midnight of Monday the 14th in Sydney; a minute before is Sunday.
    expect(week.map((n) => n.id)).toEqual(["a", "b"]);
    expect(earlier.map((n) => n.id)).toEqual(["c", "d"]);
  });
  it("a note whose moment cannot be read is among the earlier ones; a zone that is none is the browser's own", () => {
    expect(groupNotes([note("x", "not a date")], now, "Australia/Sydney")).toEqual({ week: [], earlier: [note("x", "not a date")] });
    expect(() => groupNotes([note("y", "2026-12-13T21:30:00Z")], now, "Nowhere/None")).not.toThrow();
  });
});

describe("what is said with no note, and at the head of the queue's page", () => {
  it("with entries in the queue the page says only that there is no note yet; with none it says how one comes about", () => {
    expect(emptyNotesKey(6)).toBe("notes.empty");
    expect(emptyNotesKey(0)).toBe("notes.empty_start");
  });
  it("“nobody has read these ahead” is said only while it is true of every entry", () => {
    expect(nobodyReadAhead([{ deep_read: "waiting" }, { deep_read: "none" }])).toBe(true);
    expect(nobodyReadAhead([{ deep_read: "waiting" }, { deep_read: "ready" }])).toBe(false);
    expect(nobodyReadAhead([{ deep_read: "reading" }])).toBe(false);
    expect(nobodyReadAhead([])).toBe(false);
  });
});
