// web#139 (f), as web#245 left it: Today has no group of what was just saved any more. The item just saved is the first
// card of the one list, labelled "received" (and "analysing" only while an assistant holds it); the two sentences
// "received, …" are the item page's alone. Neither the cards nor that line say "dispatch" or "triage" in either language, and a card
// names no assistant. What the page draws with them is in `e2e/web-245.spec.ts`.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

const PAGE_KEYS = ["today.received_working", "today.received_reading"] as const;
const CARD_KEYS = ["today.list_n", "today.label.received", "today.label.working", "today.label.analysed", "today.label.unreadable", "today.open_text", "today.open_image", "today.open_file", "today.about_received", "today.about_working", "today.about_unreadable", "today.when.minutes", "today.when.today", "today.when.yesterday"] as const;

describe("what was just saved, on Today's cards and on the item's page: the words", () => {
  it("the item page's two sentences are the settled ones in Chinese, and each has an English one", () => {
    expect(PAGE_KEYS.map((k) => zh[k])).toEqual(["已收到，正在处理", "已收到，正在解读"]);
    expect(PAGE_KEYS.map((k) => en[k])).toEqual(["Received, working on it", "Received, reading it"]);
    // Only the item's page says them.
    for (const file of ["src/components/Cards.tsx", "src/pages/Today.tsx", "src/today-list.ts"]) for (const k of PAGE_KEYS) expect(read(file), file).not.toContain(k);
    expect(read("src/pages/ItemPage.tsx")).toContain("today.received_working");
  });

  it("the cards' new words are user experience's (web#245), in both languages", () => {
    expect(CARD_KEYS.map((k) => zh[k])).toEqual(["新的在前 · 共 {n} 条", "已收到", "解读中", "已解读", "没能解读", "点开看全文", "点开看这张图", "点开看这个文件", "已收到，正在处理。", "已收到，正在解读。", "没读出来。点开看看存下了什么。", "{n} 分钟前", "今天 {time}", "昨天 {time}"]);
    expect(CARD_KEYS.map((k) => en[k])).toEqual(["Newest first · {n} item{s:n}", "Received", "Analysing", "Analysed", "Couldn't analyse", "Open to read it all", "Open to see the image", "Open to see the file", "Received. Working on it.", "Received. Reading it now.", "Couldn’t read this one. Open it to see what was kept.", "{n} min ago", "Today {time}", "Yesterday {time}"]);
    // "Couldn't analyse" is this page's label only: elsewhere the same thing keeps its name (cto's default 5).
    expect(zh["today.unreadable"]).toBe("没读出来");
    expect(en["today.unreadable"]).toBe("Couldn't read");
    expect(read("src/components/Cards.tsx").slice(read("src/components/Cards.tsx").indexOf("function labelWordsOf"))).not.toContain('"today.unreadable"');
  });

  it("the group's own words are gone from both tables, with the keys that held them", () => {
    const z = Object.keys(zh), e = Object.keys(en);
    for (const k of ["today.just_saved", "today.waiting", "today.more_waiting", "today.analyses", "today.handled_n", "today.unreadable_n", "today.n"]) {
      expect(z, k).not.toContain(k);
      expect(e, k).not.toContain(k);
    }
    expect(Object.values(zh).join("\n")).not.toMatch(/等分派/);
    expect(Object.values(en).join("\n")).not.toMatch(/waiting for triage/i);
  });

  it("none of these sentences says 分派, 初筛, triage or dispatch", () => {
    for (const k of [...PAGE_KEYS, ...CARD_KEYS]) {
      expect(zh[k], k).not.toMatch(/分派|初筛/);
      expect(en[k], k).not.toMatch(/triage|dispatch/i);
    }
  });

  it("a card names no assistant: it uses neither the sentence that does nor the fields that hold a name", () => {
    const source = read("src/components/Cards.tsx");
    const card = source.slice(source.indexOf("export function TodayCard"));
    expect(card).not.toContain("today.given_to");
    expect(card).not.toContain("today.signed");
    expect(card).not.toContain("dispatch_to");
    expect(card).not.toContain("assistant");
    expect(read("src/today-list.ts")).not.toMatch(/dispatch_to|assistant\b/);
  });
});
