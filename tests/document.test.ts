// W18: the name the file of a document gets, and the words beside the button. What the page sends is checked in e2e/document.spec.ts.
import { describe, expect, it } from "vitest";
import { documentFileName } from "../src/ask-turns";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

describe("the name of the file", () => {
  it("is the item's title with the ending of a Markdown file", () => {
    expect(documentFileName("溪流自动监测记录")).toBe("溪流自动监测记录.md");
    expect(documentFileName("Brewing green tea")).toBe("Brewing green tea.md");
  });

  it("holds nothing a file name cannot, is never empty and never long", () => {
    expect(documentFileName('a/b\\c:d*e?f"g<h>i|j\nk')).toBe("a b c d e f g h i j k.md");
    expect(documentFileName("  ..hidden.. ")).toBe("hidden.md");
    expect(documentFileName("///")).toBe("document.md");
    expect(documentFileName("")).toBe("document.md");
    const long = documentFileName("字".repeat(200));
    expect([...long]).toHaveLength(83);
    // A title cut in the middle of a pair of code units would not be a name: it is cut by characters.
    expect(documentFileName("😀".repeat(100))).toBe(`${"😀".repeat(80)}.md`);
  });
});

describe("the words beside the button", () => {
  it("are the term table's, in both languages", () => {
    const terms = read("design/terms.md");
    expect(terms).toContain("| 生成文稿 | Write a document |");
    expect(zh["ask.document"]).toBe("生成文稿");
    expect(en["ask.document"]).toBe("Write a document");
  });

  it("say what is sent to the model service, that it counts as a question, and that the document is not kept", () => {
    for (const part of ["标题和解读", "这段问答", "发送给模型服务", "算今天的一问", "不会留在这里"]) expect(zh["ask.document_hint"], part).toContain(part);
    for (const part of ["title and analysis", "these questions and answers", "sent to the model service", "one of today's questions", "not kept here"]) expect(en["ask.document_hint"], part).toContain(part);
    // More than twenty rounds: only the latest twenty are used, and the page says the number (project#4 7279357345).
    expect(zh["ask.document_cut"]).toBe("问答超过 {n} 轮，文稿只用最近的 {n} 轮。");
    expect(en["ask.document_cut"]).toBe("There are more than {n} rounds: the document uses only the latest {n}.");
  });

  it("the page takes the most turns from the contract's own limit", () => {
    const contract = read("contract/openapi.yaml");
    expect(contract).toMatch(/\n {2}document_max_messages: 40\n/);
    expect(contract.slice(contract.indexOf("\n    DocumentRequest:"), contract.indexOf("\n    ItemDocument:"))).toMatch(/maxItems: 40\n/);
  });
});
