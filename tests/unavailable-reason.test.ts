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

  // The words are KE v2 用户体验's (web#415 c7786107921), to the letter.
  const WORDS = {
    video_only: {
      zh: ["这一条是视频，作者几乎没写字，视频本身没读到。", "想要解读的话，在那边截一张屏存进来，或者把你想记的写一句存入。"],
      en: ["This one is a video with almost nothing written beside it, and the video itself couldn’t be read.", "To get an analysis, save a screenshot of it, or save a line about what you want to remember."],
    },
    app_only: {
      zh: ["这一页只在它自己的 App 里打得开，从外面读不到。", "想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。"],
      en: ["This page only opens inside its own app, so it can’t be read from outside.", "To get an analysis, copy the text there and save it here as text, or save a screenshot."],
    },
    login: {
      zh: ["这个网站要先登录才给看，从外面读不到。", "想要解读的话，登录后把正文复制下来当文字存入，或者存一张截图。"],
      en: ["This site asks for a login before it shows the page, so it can’t be read from outside.", "To get an analysis, log in there, copy the text and save it here as text, or save a screenshot."],
    },
    not_found: {
      zh: ["这一页已经不在了，可能被删了，或者链接失效了。", "你存的链接还留着。记得它讲的是什么，可以写一句存入。"],
      en: ["This page is gone. It may have been deleted, or the link no longer works.", "The link you saved is still here. If you remember what it was about, you can save a line about it."],
    },
  } as const;

  it("each of the four has its two sentences in both languages, to the letter", () => {
    expect(Object.keys(reasonWords).sort()).toEqual([...UNAVAILABLE_REASONS].sort());
    for (const r of UNAVAILABLE_REASONS) {
      expect([zh[reasonWords[r].said], zh[reasonWords[r].hint]], r).toEqual(WORDS[r].zh);
      expect([en[reasonWords[r].said], en[reasonWords[r].hint]], r).toEqual(WORDS[r].en);
    }
  });

  it("none of the sentences names a source, or says the word the ticket keeps off the screen", () => {
    for (const r of UNAVAILABLE_REASONS)
      for (const said of [...WORDS[r].zh, ...WORDS[r].en]) {
        for (const word of ["标签", "视频号", "微信"]) expect(said, r).not.toContain(word);
        expect(said, r).not.toMatch(/\btags?\b|wechat|weixin|channels/i);
      }
  });

  it("the two sentences without a reason are the ones the page always said, to the letter", () => {
    // The first is the core's (`shared_rules.content_unavailable`); this repository's contract copy holds it.
    expect(fs.readFileSync("contract/openapi.yaml", "utf8")).toContain('content_unavailable: { zh: "没取到内容", en: "Content could not be fetched" }');
    expect(zh["item.unavailable_hint"]).toBe("有些网站的内容只在它自己的应用里、或者通过验证之后才显示，从外面读不到。想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。");
    expect(en["item.unavailable_hint"]).toBe("Some sites only show their content inside their own app or after a check, so it cannot be read from outside. To get an analysis, copy the text there and save it here as text, or save a screenshot.");
  });
});
