// W9: the interface only uses the words of design/terms.md; none of the banned words appears.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { zh } from "../src/i18n/zh";
import { en } from "../src/i18n/en";
import { ROOT, read, walk } from "./helpers";

/** Banned words, read from the two documents at test time. */
function banned() {
  const terms = read("design/terms.md").split("\n").find((l) => l.startsWith("不用的词"))!;
  const glossary = read("design/glossary.md");
  const section = glossary.slice(glossary.indexOf("## 不用的词"));
  const lines = section.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const plain = lines[0];
  const metaphors = lines[1].slice(lines[1].indexOf("包括：") + 3);
  const clean = (w: string) => w.replace(/（[^）]*）/g, "").replace(/[。.]$/, "").trim();
  const zhWords = new Set<string>();
  const enWords = new Set<string>();
  for (const part of terms.replace(/^不用的词（[^）]*）：/, "").replace(/，以及任何比喻。?$/, "").split("、")) {
    const m = clean(part).match(/^([一-鿿]+)?\s*([A-Za-z][A-Za-z ]*)?$/);
    if (m?.[1]) zhWords.add(m[1]);
    if (m?.[2]) enWords.add(m[2].trim().toLowerCase());
  }
  for (const part of [...plain.split("、"), ...metaphors.split("、")]) {
    const w = clean(part);
    if (!w) continue;
    if (/^[A-Za-z ]+$/.test(w)) enWords.add(w.toLowerCase());
    else zhWords.add(w);
  }
  // The glossary's metaphor list names 深挖, which is also the glossary's own word for
  // "deep dive" and is required by design/terms.md. The term table wins; reported upstream.
  zhWords.delete("深挖");
  return { zhWords, enWords };
}

const { zhWords, enWords } = banned();
// "设置 / settings" is banned as the name of an entry; 助手设置 is the glossary's own term,
// and the connect guides quote another product's menu ("Settings → Connected Apps").
// The browser's own settings are not an entry of ours either: the sentences that send the user there to allow
// notifications again say 浏览器的设置 / browser settings (user experience's words, 2026-12-07), and only that is let through.
// So is the system's own name for the phone's main screen, written as the system writes it, "Home Screen" (the same day:
// "add KeepEssence to your Home Screen", as in the system's "Add to Home Screen"); "home" in any other writing is not.
// Nor is the line that takes the place of such a sentence once the user is back from there with notifications allowed
// (`notify.one_more`, user experience's words, 2026-12-07, web#187): 设置里已经打开了 / It's on in settings. It speaks of
// those same settings and names nobody's on purpose. Only these very words are let through: the word list bans
// 设置 / settings "as the name of an entry" (作入口名), and any other use of the bare word is still caught here.
// The installed copy on a phone does not say whose settings they are (web#188, user experience's words the same day):
// 这台设备的设置 / this device's settings. The device's own settings are not an entry of ours either.
const entryOnly = new Set(["设置", "settings"]);
const notOurs = (text: string) =>
  text
    .replace(/助手设置/g, "")
    .replace(/浏览器的设置/g, "")
    .replace(/设置里已经打开了/g, "")
    .replace(/这台设备的设置/g, "")
    .replace(/\bbrowser settings\b/gi, "")
    .replace(/\bthis device's settings\b/g, "")
    .replace(/\bIt's on in settings\b/g, "")
    .replace(/\bHome Screen\b/g, "");

describe("words", () => {
  it("reads a real list of banned words", () => {
    for (const w of ["书签", "知识库", "搜索", "首页", "喜欢", "钥匙", "蜂巢", "token"]) expect(zhWords.has(w) || enWords.has(w)).toBe(true);
    for (const w of ["bookmark", "search", "home", "settings", "api key", "like"]) expect(enWords.has(w)).toBe(true);
  });

  it("has no banned Chinese word in the Chinese dictionary", () => {
    const hits: string[] = [];
    for (const [key, value] of Object.entries(zh)) {
      const text = notOurs(value);
      for (const w of zhWords) if (text.includes(w)) hits.push(`${key}: ${w}`);
      for (const w of enWords) if (!entryOnly.has(w) && new RegExp(`\\b${w}s?\\b`, "i").test(text)) hits.push(`${key}: ${w}`);
    }
    expect(hits).toEqual([]);
  });

  it("has no banned English word in the English dictionary", () => {
    const hits: string[] = [];
    for (const [key, raw] of Object.entries(en)) {
      const value = notOurs(raw);
      for (const w of enWords) {
        if (entryOnly.has(w) && key.startsWith("connect.")) continue;
        if (new RegExp(`\\b${w}s?\\b`, "i").test(value)) hits.push(`${key}: ${w}`);
      }
      for (const w of zhWords) if (value.includes(w)) hits.push(`${key}: ${w}`);
    }
    expect(hits).toEqual([]);
  });

  // The word table calls the step 初筛, in English triage (QA #98): not "the dispatch step", not "first sort".
  it("calls triage triage in English", () => {
    const hits: string[] = [];
    for (const [key, value] of Object.entries(en)) if (/dispatch step|first sort/i.test(value)) hits.push(key);
    expect(hits).toEqual([]);
    expect(en["step.triage"]).toBe("Triage");
  });

  // The same step in Chinese (QA #98): the word table's 初筛, not "分派助手", which is the name of who does it and not of the step.
  it("calls triage 初筛 in Chinese, and the rules and the two controls speak of it", () => {
    const hits: string[] = [];
    for (const [key, value] of Object.entries(zh)) if (/分派助手/.test(value)) hits.push(key);
    expect(hits).toEqual([]);
    expect(zh["step.triage"]).toBe("初筛");
    for (const key of ["item.yours_hint", "rules.hint", "rules.fallback"] as const) expect(zh[key], key).toContain("初筛");
  });

  // A6 (Cheney, 2026-11-26): the user is not told that tags exist. Not shown, and not mentioned.
  // The export file still carries them; the interface does not say so.
  it("never mentions tags to the user (A6)", () => {
    const hits: string[] = [];
    for (const [key, value] of Object.entries(zh)) if (/标签/.test(value)) hits.push(`zh ${key}`);
    for (const [key, value] of Object.entries(en)) if (/\btags?\b/i.test(value)) hits.push(`en ${key}`);
    expect(hits).toEqual([]);
  });

  it("names the four entries exactly as the term table does", () => {
    expect([zh["nav.today"], zh["nav.digest"], zh["nav.notes"], zh["nav.assistants"]]).toEqual(["今天", "每日摘要", "笔记", "助手设置"]);
    expect([en["nav.today"], en["nav.digest"], en["nav.notes"], en["nav.assistants"]]).toEqual(["Today", "Daily digest", "Notes", "Assistants"]);
    const table = read("design/terms.md");
    for (const [a, b] of [["读了，晚安", "Read. Good night"], ["加入深挖队列", "Add to the deep-dive queue"], ["把结果贴回来", "Paste the result back"], ["移出队列", "Remove from the queue"], ["看精读", "See the deep read"], ["接入一个助手", "Connect an assistant"], ["总用我的语言", "Always use my language"]]) {
      expect(table).toContain(`| ${a} | ${b} |`);
      expect(Object.values(zh)).toContain(a);
      expect(Object.values(en)).toContain(b);
    }
  });

  it("has both languages for every string, and none empty by accident", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    for (const [k, v] of Object.entries(zh)) if (k !== "calendar.mark.future") expect(v, k).not.toBe("");
  });

  it("keeps Chinese text out of the components: every visible string is in a dictionary", () => {
    const hits = walk("src", [".tsx", ".ts"])
      .filter((f) => !f.includes(`${path.sep}i18n${path.sep}`))
      .filter((f) => /[一-鿿]/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
    expect(hits).toEqual([]);
  });

  it("uses every dictionary key's vocabulary from the copies that match the spec repo", () => {
    for (const [mine, theirs] of [["design/tokens.css", "../spec/design/tokens.css"], ["design/terms.md", "../spec/design/terms.md"], ["design/glossary.md", "../spec/product/glossary.md"], ["contract/openapi.yaml", "../spec/contract/openapi.yaml"]]) {
      const spec = path.join(ROOT, theirs);
      if (fs.existsSync(spec)) expect(read(mine), `${mine} differs from the spec repo; run npm run sync:spec`).toBe(fs.readFileSync(spec, "utf8"));
    }
  });
});
