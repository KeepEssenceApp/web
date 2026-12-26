// project#8: several answers kept from one item's conversation are notes with the item's title, and the lists could not
// tell them apart. What a line says is decided in `src/note-line.ts`; every case is gone through here, without a browser.
// What the pages draw with it (two lines at most, the moment to the minute) is in `e2e/item-notes.spec.ts` and `e2e/notes.spec.ts`.
import { describe, expect, it } from "vitest";
import { itemTitleForms, leadOfItemNote, questionOf, secondOfNote } from "../src/note-line";
import { read } from "./helpers";

const ITEM = { title: "Brewing green tea", kind: "link" } as const;
const UNAVAILABLE = { zh: "内容暂时读不到。", en: "The content could not be read." };
const KEPT = "> Question: Which passage is the advice based on? The text says cooler water.";

describe("a line of the item's notes", () => {
  it("a note kept from the conversation is shown by its question, whatever its title and excerpt are", () => {
    expect(leadOfItemNote({ title: ITEM.title, excerpt: KEPT, question: "Which passage is the advice based on?" }, ITEM)).toEqual({ from: "question", text: "Which passage is the advice based on?" });
    expect(leadOfItemNote({ title: "A title of its own", excerpt: "x", question: " And for tea bags? " }, ITEM)).toEqual({ from: "question", text: "And for tea bags?" });
  });

  it("two notes kept from one item differ by their questions", () => {
    const [a, b] = ["Which passage?", "And for tea bags?"].map((question) => leadOfItemNote({ title: ITEM.title, excerpt: `> Question: ${question} Answer.`, question }, ITEM).text);
    expect([a, b]).toEqual(["Which passage?", "And for tea bags?"]);
  });

  it("without a question: a title of its own is shown", () => {
    for (const question of [undefined, null, "", "   "]) {
      expect(leadOfItemNote({ title: "What came out of it", excerpt: "Cooler water.", question }, ITEM)).toEqual({ from: "title", text: "What came out of it" });
    }
  });

  it("without a question and with the item's title: the excerpt is shown, as the core gave it", () => {
    expect(leadOfItemNote({ title: ITEM.title, excerpt: "Cooler water, two minutes." }, ITEM)).toEqual({ from: "excerpt", text: "Cooler water, two minutes." });
    // Blanks around either title do not make it a title of its own.
    expect(leadOfItemNote({ title: ` ${ITEM.title} `, excerpt: "Cooler water." }, { ...ITEM, title: `${ITEM.title}  ` }).from).toBe("excerpt");
    // A note kept on a core that names no question: its excerpt is shown whole. Nothing is cut out of it.
    expect(leadOfItemNote({ title: ITEM.title, excerpt: KEPT }, ITEM)).toEqual({ from: "excerpt", text: KEPT });
    expect(leadOfItemNote({ title: ITEM.title, excerpt: "> 问：凭的是哪一段？ 第一段。" }, ITEM).text).toBe("> 问：凭的是哪一段？ 第一段。");
  });

  it("an item without a title: a note that carries what the core calls such an item is not told apart by it, in either language", () => {
    // The core names it by its kind in the language of the moment the note was made; the page may be read in the other.
    for (const [kind, names] of [["link", ["网页", "Web page"]], ["text", ["文字", "Text"]], ["image", ["图片", "Image"]], ["file", ["文件", "File"]]] as const) {
      for (const itemTitle of ["", ...names]) {
        for (const noteTitle of names) {
          expect(leadOfItemNote({ title: noteTitle, excerpt: "Cooler water." }, { title: itemTitle, kind }, UNAVAILABLE), `${kind} "${itemTitle}" / "${noteTitle}"`).toEqual({ from: "excerpt", text: "Cooler water." });
        }
      }
    }
    // Nothing was fetched: the core calls the item by the sentence that says so.
    for (const noteTitle of [UNAVAILABLE.zh, UNAVAILABLE.en]) {
      expect(leadOfItemNote({ title: noteTitle, excerpt: "Cooler water." }, { title: UNAVAILABLE.zh, kind: "link" }, UNAVAILABLE).from).toBe("excerpt");
      expect(leadOfItemNote({ title: noteTitle, excerpt: "Cooler water." }, { title: "", kind: "link" }, UNAVAILABLE).from).toBe("excerpt");
    }
    // The name of another kind is a title of its own, and so is the sentence when the page does not know it.
    expect(leadOfItemNote({ title: "图片", excerpt: "x" }, { title: "", kind: "link" }, UNAVAILABLE).from).toBe("title");
    expect(leadOfItemNote({ title: UNAVAILABLE.en, excerpt: "x" }, { title: "", kind: "link" }).from).toBe("title");
  });

  it("an item whose title is longer than 200 characters: the note carries it cut as the core cuts it, and is not told apart by it", () => {
    // By characters, not code units: 150 two-unit characters stay whole, 201 are cut to 200; nothing is put at the end.
    const long = "租约".repeat(120) + "。";
    const cutByCore = [...long].slice(0, 200).join("");
    expect(leadOfItemNote({ title: cutByCore, excerpt: "Cooler water." }, { title: long, kind: "link" })).toEqual({ from: "excerpt", text: "Cooler water." });
    const faces = "😀".repeat(201);
    expect(leadOfItemNote({ title: "😀".repeat(200), excerpt: "x" }, { title: faces, kind: "text" }).from).toBe("excerpt");
    expect(itemTitleForms({ title: "😀".repeat(150), kind: "text" })).toContain("😀".repeat(150));
    // A cut that ends in a blank: the core stores the note's title without it.
    const blankAt200 = "a".repeat(199) + " tail";
    expect(leadOfItemNote({ title: "a".repeat(199), excerpt: "x" }, { title: blankAt200, kind: "link" }).from).toBe("excerpt");
    // Cut anywhere else it is the reader's own title.
    expect(leadOfItemNote({ title: [...long].slice(0, 199).join(""), excerpt: "x" }, { title: long, kind: "link" }).from).toBe("title");
  });

  it("the form that pastes a note back opens with the queue entry's title, which is what the core calls the item: whole, and not told apart", () => {
    // The form is on the queue entry's own page since web#286 (its row has nothing to press any more).
    expect(read("src/pages/QueueEntryPage.tsx")).toContain("useState(entry.title)");
    const long = "A long title ".repeat(30).trim();
    for (const [prefilled, item] of [[ITEM.title, ITEM], [long, { title: long, kind: "link" }], ["Web page", { title: "网页", kind: "link" }], ["文件", { title: "", kind: "file" }]] as const) {
      expect(leadOfItemNote({ title: prefilled, excerpt: "Pasted." }, item, UNAVAILABLE), prefilled.slice(0, 20)).toEqual({ from: "excerpt", text: "Pasted." });
    }
  });

  it("with nothing else to show, the title, without the blanks around it", () => {
    expect(leadOfItemNote({ title: `  ${ITEM.title} \n`, excerpt: " " }, ITEM)).toEqual({ from: "title", text: ITEM.title });
  });

  it("with nothing else to show, the title", () => {
    for (const excerpt of [undefined, "", "  "]) expect(leadOfItemNote({ title: ITEM.title, excerpt }, ITEM)).toEqual({ from: "title", text: ITEM.title });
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
