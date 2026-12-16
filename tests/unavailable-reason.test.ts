// web#415: why the content of an item could not be had (`Item.unavailable_reason`). Which values the page says a
// sentence of its own for, and which fall back to the sentence it always said, is decided in
// `src/unavailable-reason.ts`; every case is gone through here, without a browser. What the page draws is in
// `e2e/web-415.spec.ts`.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { UNAVAILABLE_REASONS, reasonOf, reasonWords } from "../src/unavailable-reason";

describe("the reason an item's content was not had", () => {
  it("the four values are the contract's, the null aside", () => {
    const contract = fs.readFileSync("contract/openapi.yaml", "utf8");
    const named = /^ {8}unavailable_reason:\n {10}type: \[string, "null"\]\n {10}enum: \[([^\]]+)\]/m.exec(contract)!;
    expect(named[1].split(",").map((v) => v.trim())).toEqual([...UNAVAILABLE_REASONS, "null"]);
  });

  it("each of the four is known, on an item whose content was not had", () => {
    for (const r of UNAVAILABLE_REASONS) expect(reasonOf({ content_unavailable: true, unavailable_reason: r })).toBe(r);
  });

  it("a value this page does not know, null, or no key at all: no reason", () => {
    for (const v of ["paywall", "VIDEO_ONLY", "video_only ", "", "null", "toString", "constructor"]) expect(reasonOf({ content_unavailable: true, unavailable_reason: v }), v).toBeNull();
    expect(reasonOf({ content_unavailable: true, unavailable_reason: null })).toBeNull();
    expect(reasonOf({ content_unavailable: true })).toBeNull();
    // Not a string at all, from a core that sends something else under the key.
    for (const v of [0, 1, true, {}, ["video_only"]]) expect(reasonOf({ content_unavailable: true, unavailable_reason: v as unknown as string })).toBeNull();
  });

  it("an item whose content was had has no reason, whatever the key says", () => {
    for (const had of [false, undefined]) for (const r of UNAVAILABLE_REASONS) expect(reasonOf({ content_unavailable: had, unavailable_reason: r })).toBeNull();
  });

  it("each of the four has a sentence in both languages", () => {
    expect(Object.keys(reasonWords).sort()).toEqual([...UNAVAILABLE_REASONS].sort());
    for (const r of UNAVAILABLE_REASONS) {
      expect(zh[reasonWords[r]], r).toBeTruthy();
      expect(en[reasonWords[r]], r).toBeTruthy();
    }
  });

  it("the sentence without a reason is the one the page always said, to the letter", () => {
    expect(zh["item.unavailable_hint"]).toBe("有些网站的内容只在它自己的应用里、或者通过验证之后才显示，从外面读不到。想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。");
    expect(en["item.unavailable_hint"]).toBe("Some sites only show their content inside their own app or after a check, so it cannot be read from outside. To get an analysis, copy the text there and save it here as text, or save a screenshot.");
  });
});
