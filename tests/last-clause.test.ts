// web#529: on the allow page the sentence about a program on this computer breaks between its two clauses, not a
// character or two before its end. Where to cut is found in the sentence itself (src/last-clause.ts). These hold
// that the cut is found in both languages, where the user-experience review put it; that not a character changes;
// and that only that one sentence is cut.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { lastClause } from "../src/last-clause";
import { read, walk } from "./helpers";

// The two lines of each sentence as the review wrote them (web#529): put here by a program from its comment, not typed.
const LINES = {
  zh: ["这个助手运行在这台电脑上，", "内容会被送到这里。"],
  en: ["This assistant runs on this computer.", "Your content will be sent here."],
} as const;

describe("web#529: where the sentence about a program on this computer is cut", () => {
  it("the cut is found in both languages, where the review put it", () => {
    expect(lastClause(zh["authorize.sent_to.loopback"])).toEqual([LINES.zh[0], LINES.zh[1]]);
    // English writes a space after the full stop: it stays with the first clause, at the end of its line.
    expect(lastClause(en["authorize.sent_to.loopback"])).toEqual([`${LINES.en[0]} `, LINES.en[1]]);
  });

  it("the two put together are the sentence, character for character", () => {
    for (const sentence of [zh["authorize.sent_to.loopback"], en["authorize.sent_to.loopback"]]) expect(lastClause(sentence).join("")).toBe(sentence);
    for (const sentence of ["One. Two, three.", "一句，两句。", "no mark", ""]) expect(lastClause(sentence).join("")).toBe(sentence);
  });

  it("cuts after the first comma or full stop that has words after it, and only there", () => {
    expect(lastClause("一句，两句，三句。")).toEqual(["一句，", "两句，三句。"]);
    expect(lastClause("一句。两句，三句。")).toEqual(["一句。", "两句，三句。"]);
    expect(lastClause("One. Two, three.")).toEqual(["One. ", "Two, three."]);
    expect(lastClause("One, two. Three.")).toEqual(["One, ", "two. Three."]);
  });

  it("gives back whole a sentence with no such mark: one mark at the very end, a dot inside an address, no mark", () => {
    const whole = ["内容会被送到这里。", "Your content will be sent here.", "agent.example.com:8443", "Sent to agent.example.com", "1.70.5", "没有标点", "no mark", ""];
    for (const sentence of whole) expect(lastClause(sentence), sentence).toEqual([sentence, ""]);
  });

  it("is asked for that one sentence, on the allow page, and the stylesheet has the one rule for it", () => {
    const users = walk("src", [".tsx", ".ts"]).map((f) => f.replace(/\\/g, "/")).filter((f) => f !== "src/last-clause.ts" && /\blastClause\b|LastClauseWhole|last-clause/.test(read(f)));
    expect(users).toEqual(["src/pages/Authorize.tsx"]);
    const page = read("src/pages/Authorize.tsx");
    expect(page.match(/<LastClauseWhole /g)).toHaveLength(1);
    expect(page).toContain('<LastClauseWhole sentence={t("authorize.sent_to.loopback")} />');
    expect(page).toContain('{last ? <span class="last-clause">{last}</span> : null}');
    const rules = read("src/styles/app.css").split("\n").filter((l) => l.includes(".last-clause"));
    expect(rules).toEqual([".sent-to .last-clause { display: inline-block; }"]);
    // The paragraph itself is as it was: what was tried first and did not do (`text-wrap: pretty`) is not on it.
    expect(read("src/styles/app.css").split("\n").filter((l) => l.startsWith(".sent-to {"))).toEqual([".sent-to { padding-left: 12px; border-left: 2px solid var(--ke-text); overflow-wrap: anywhere; }"]);
  });
});
