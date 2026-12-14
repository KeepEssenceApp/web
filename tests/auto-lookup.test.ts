// web#358: what an automatic lookup found, on the item's page. Which entries are shown and what each line says is
// decided in `src/auto-lookup.ts`; every case is gone through here, without a browser. What the page draws with it
// (where the card stands, how many lines, three at first) is in `e2e/web-358.spec.ts`.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LOOKUP_FIRST, lookupLines, lookupShown, lookupUrl } from "../src/auto-lookup";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

const RULES = {
  label: { zh: "自动查找，不是视频内容", en: "Found automatically, not from the video" },
  note: { zh: "根据这条帖子上的文字、作者和话题自动找到的。不是视频里说的，也不是帖子里写的，可能找错。", en: "Found automatically from this post's caption, author and topics. Not what the video says, and not written in the post. It may be wrong." },
};
const FULL = { kind: "repository", title: "keep/essence", url: "https://github.com/keep/essence", source: "GitHub", reason: "The post names this repository.", confidence: 0.92, summary: "A place to keep what you read." };

describe("the address of an entry", () => {
  it("http and https are links", () => {
    expect(lookupUrl("https://example.com/a?b=1#c")?.href).toBe("https://example.com/a?b=1#c");
    expect(lookupUrl(" http://example.com ")?.href).toBe("http://example.com/");
    expect(lookupUrl("HTTPS://EXAMPLE.COM/x")?.href).toBe("https://example.com/x");
  });

  it("anything else is not: another scheme, no scheme, no address, not a string", () => {
    for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", " javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/passwd", "ftp://example.com/a", "mailto:a@example.com", "blob:https://example.com/1", "//example.com/a", "example.com/a", "/item/1", "https://", "", "   ", null, undefined, 7, {}, ["https://example.com"]])
      expect(lookupUrl(bad), String(bad)).toBeNull();
  });
});

describe("the lines of an entry", () => {
  it("an entry with every field: its title, its source, why, how it begins; nothing of its kind or of how sure the lookup is", () => {
    const [line] = lookupLines([FULL]);
    expect(line).toEqual({ url: "https://github.com/keep/essence", title: "keep/essence", source: "GitHub", reason: "The post names this repository.", summary: "A place to keep what you read." });
    expect(JSON.stringify(line)).not.toMatch(/0\.92|repository"/);
  });

  it("without a title the host of the address is the link's words; without a source the host stands in its line", () => {
    expect(lookupLines([{ ...FULL, title: "" }])[0]).toMatchObject({ title: "github.com", source: "GitHub" });
    expect(lookupLines([{ ...FULL, source: "  " }])[0]).toMatchObject({ title: "keep/essence", source: "github.com" });
  });

  it("an entry that is only an address: the host is the link, and no line says it again (web#360)", () => {
    expect(lookupLines([{ url: "https://mp.weixin.qq.com/s/abc" }])).toEqual([{ url: "https://mp.weixin.qq.com/s/abc", title: "mp.weixin.qq.com", source: null, reason: null, summary: null }]);
  });

  it("where it was found is left out when the link says the same words, whatever is around them and whatever their case (web#360)", () => {
    // No title, and a source that is the host.
    expect(lookupLines([{ ...FULL, title: "", source: "github.com" }])[0]).toMatchObject({ title: "github.com", source: null });
    expect(lookupLines([{ ...FULL, title: undefined, source: "  GitHub.COM \n" }])[0]).toMatchObject({ title: "github.com", source: null });
    // The host of an address is lower case whatever the address says.
    expect(lookupLines([{ url: "HTTPS://Blog.Example.DEV/a", source: "Blog.Example.dev" }])[0]).toMatchObject({ title: "blog.example.dev", source: null });
    // A title of its own that repeats the source word for word: one of the two is enough.
    expect(lookupLines([{ ...FULL, title: " GITHUB ", source: "GitHub" }])[0]).toMatchObject({ title: "GITHUB", source: null });
    // Anything else stays: a title with its source, a title with the host under it, a source that only holds the host.
    expect(lookupLines([FULL])[0].source).toBe("GitHub");
    expect(lookupLines([{ ...FULL, source: "" }])[0]).toMatchObject({ title: "keep/essence", source: "github.com" });
    expect(lookupLines([{ ...FULL, title: "", source: "github.com 上的一个仓库" }])[0]).toMatchObject({ title: "github.com", source: "github.com 上的一个仓库" });
  });

  // The two fixed samples of web#360 (cto, c7707704513), as written there. The gate for the `related` switch.
  it("fixed sample 1: an entry whose title is its source's own word has no source (web#360)", () => {
    const [line] = lookupLines([{ url: "https://github.com/x/y", title: "GitHub", source: "GitHub" }]);
    expect(line.source).toBeNull();
    expect(line).toEqual({ url: "https://github.com/x/y", title: "GitHub", source: null, reason: null, summary: null });
  });

  it("fixed sample 2: an entry without a title whose source is its host has no source, and only the line of the link is left (web#360)", () => {
    const [line] = lookupLines([{ url: "https://blog.example.dev/p", source: "blog.example.dev" }]);
    expect(line.source).toBeNull();
    expect(line).toEqual({ url: "https://blog.example.dev/p", title: "blog.example.dev", source: null, reason: null, summary: null });
  });

  it("a kind nobody knows is an entry like any other, and null for how sure changes nothing", () => {
    expect(lookupLines([{ ...FULL, kind: "podcast_episode", confidence: null }])[0]).toEqual(lookupLines([FULL])[0]);
  });

  it("the core's order is kept, and what has no usable address is left out", () => {
    const lines = lookupLines([{ url: "https://a.example/1", confidence: 0.1 }, { url: "javascript:alert(1)", title: "bad" }, null, "https://b.example", { title: "no address" }, { url: "https://c.example/3", confidence: 0.9 }]);
    expect(lines.map((l) => l.url)).toEqual(["https://a.example/1", "https://c.example/3"]);
  });

  it("what is not a list gives nothing", () => {
    for (const none of [undefined, null, {}, "x", 3]) expect(lookupLines(none)).toEqual([]);
  });
});

describe("the block", () => {
  it("is shown under the core's own title and sentence, in the language of the page", () => {
    expect(lookupShown({ items: [FULL] }, RULES, "zh")).toMatchObject({ label: RULES.label.zh, note: RULES.note.zh });
    expect(lookupShown({ items: [FULL] }, RULES, "en")).toMatchObject({ label: RULES.label.en, note: RULES.note.en });
  });

  it("an older core, whose shared rules have no `auto_lookup`: nothing is shown, whatever the item holds", () => {
    expect(lookupShown({ items: [FULL] }, undefined, "zh")).toBeNull();
  });

  it("a title without the sentence, or the sentence without a title: nothing is shown", () => {
    expect(lookupShown({ items: [FULL] }, { label: RULES.label, note: { zh: "", en: "" } }, "zh")).toBeNull();
    expect(lookupShown({ items: [FULL] }, { note: RULES.note } as never, "en")).toBeNull();
  });

  it("an item without the field, with null, or with no entry: nothing is shown", () => {
    for (const none of [undefined, null, { items: [] }, {} as never]) expect(lookupShown(none, RULES, "zh")).toBeNull();
  });

  it("no entry left with an http or https address: nothing is shown", () => {
    expect(lookupShown({ items: [{ url: "javascript:alert(1)", title: "x" }, { url: "data:text/html,x" }, { url: "" }] }, RULES, "zh")).toBeNull();
  });

  it("five entries are all there for the page, which lists three at first", () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ url: `https://example.com/${i}` }));
    expect(lookupShown({ items: five }, RULES, "en")?.entries).toHaveLength(5);
    expect(LOOKUP_FIRST).toBe(3);
  });
});

describe("the words", () => {
  it("the page's only sentence of its own is the line that shows every entry", () => {
    expect(zh["item.lookup_all"]).toBe("看全部 {n} 项");
    expect(en["item.lookup_all"]).toBe("See all {n}");
  });

  it("the title and the sentence the fake core gives are the contract's, word for word", () => {
    const contract = fs.readFileSync(new URL("../contract/openapi.yaml", import.meta.url), "utf8");
    const fake = fs.readFileSync(new URL("../dev/fake-core.mjs", import.meta.url), "utf8");
    for (const text of [RULES.label, RULES.note]) {
      const line = `{ zh: ${JSON.stringify(text.zh)}, en: ${JSON.stringify(text.en)} }`;
      expect(contract).toContain(line);
      expect(fake).toContain(line);
    }
  });
});
