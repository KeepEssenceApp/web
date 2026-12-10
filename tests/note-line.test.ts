// project#8: several answers kept from one item's conversation are notes with the item's title, and the lists could not
// tell them apart. What a line says is decided in `src/note-line.ts`; every case is gone through here, without a browser.
// What the pages draw with it (two lines at most, the moment to the minute) is in `e2e/item-notes.spec.ts` and `e2e/notes.spec.ts`.
import { describe, expect, it } from "vitest";
import { leadOfItemNote, questionOf, secondOfNote } from "../src/note-line";
import { read } from "./helpers";

const ITEM = "Brewing green tea";
const KEPT = "> Question: Which passage is the advice based on? The text says cooler water.";

describe("a line of the item's notes", () => {
  it("a note kept from the conversation is shown by its question, whatever its title and excerpt are", () => {
    expect(leadOfItemNote({ title: ITEM, excerpt: KEPT, question: "Which passage is the advice based on?" }, ITEM)).toEqual({ from: "question", text: "Which passage is the advice based on?" });
    expect(leadOfItemNote({ title: "A title of its own", excerpt: "x", question: " And for tea bags? " }, ITEM)).toEqual({ from: "question", text: "And for tea bags?" });
  });

  it("two notes kept from one item differ by their questions", () => {
    const [a, b] = ["Which passage?", "And for tea bags?"].map((question) => leadOfItemNote({ title: ITEM, excerpt: `> Question: ${question} Answer.`, question }, ITEM).text);
    expect([a, b]).toEqual(["Which passage?", "And for tea bags?"]);
  });

  it("without a question: a title of its own is shown", () => {
    for (const question of [undefined, null, "", "   "]) {
      expect(leadOfItemNote({ title: "What came out of it", excerpt: "Cooler water.", question }, ITEM)).toEqual({ from: "title", text: "What came out of it" });
    }
  });

  it("without a question and with the item's title: the excerpt is shown, as the core gave it", () => {
    expect(leadOfItemNote({ title: ITEM, excerpt: "Cooler water, two minutes." }, ITEM)).toEqual({ from: "excerpt", text: "Cooler water, two minutes." });
    // Blanks around either title do not make it a title of its own.
    expect(leadOfItemNote({ title: ` ${ITEM} `, excerpt: "Cooler water." }, `${ITEM}  `).from).toBe("excerpt");
    // A note kept on a core that names no question: its excerpt is shown whole. Nothing is cut out of it.
    expect(leadOfItemNote({ title: ITEM, excerpt: KEPT }, ITEM)).toEqual({ from: "excerpt", text: KEPT });
    expect(leadOfItemNote({ title: ITEM, excerpt: "> 问：凭的是哪一段？ 第一段。" }, ITEM).text).toBe("> 问：凭的是哪一段？ 第一段。");
  });

  it("with nothing else to show, the title", () => {
    for (const excerpt of [undefined, "", "  "]) expect(leadOfItemNote({ title: ITEM, excerpt }, ITEM)).toEqual({ from: "title", text: ITEM });
  });
});

describe("the second line of a row on the Notes page", () => {
  it("the question stands in the place of the excerpt; without one, the excerpt as before; with neither, no line", () => {
    expect(secondOfNote({ excerpt: KEPT, question: "Which passage is the advice based on?" })).toBe("Which passage is the advice based on?");
    expect(secondOfNote({ excerpt: "Cooler water.", question: null })).toBe("Cooler water.");
    expect(secondOfNote({ excerpt: "Cooler water." })).toBe("Cooler water.");
    expect(secondOfNote({ excerpt: KEPT })).toBe(KEPT);
    expect(secondOfNote({})).toBe("");
    expect([questionOf({ question: " q " }), questionOf({ question: null }), questionOf({})]).toEqual(["q", "", ""]);
  });
});

describe("the pages do not read how a note's body is written", () => {
  it("neither list, nor what decides their lines, looks for the label a kept answer's body opens with", () => {
    for (const file of ["src/note-line.ts", "src/pages/ItemPage.tsx", "src/pages/NotesPage.tsx"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/问：|Question:|Q:/);
      expect(source, file).not.toMatch(/\.body\b[^\n]*(split|match|startsWith|replace)/);
    }
  });

  it("both lists show the moment with the clock", () => {
    const [item, notes] = [read("src/pages/ItemPage.tsx"), read("src/pages/NotesPage.tsx")];
    expect(item).toContain("dateTime(n.created_at, zone)");
    expect(notes).toContain("dateTime(n.created_at,");
    expect(item + notes).not.toContain("shortDate(n.created_at");
  });
});
