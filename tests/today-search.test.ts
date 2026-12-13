// web#247: Today's search sifts the list that is on the page. What counts as a match is decided in
// `src/today-search.ts`; every case is gone through here, without a browser. What the page does with it (the magnifier,
// the box, the keyboard, the readings of the list, coming back) is in `e2e/web-247.spec.ts`.
import { describe, expect, it } from "vitest";
import { searchTextOf, shownTitleOf, siftToday, termsOf, type CardWords } from "../src/today-search";
import type { Analysis, Item } from "../src/types";

const said = { id: "a", name: "A" };
const analysis = (more: Partial<Analysis> = {}): Analysis => ({ unavailable: false, summary: "一句概述。", verdict: "good_to_know", assistant: said, ...more });
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at: "2026-12-09T08:00:00Z", stage: "triaged", ...more });

const LIST: Item[] = [
  item("llm", { title: "本地跑大模型的三种省内存办法", site: "devnotes.example", url: "https://devnotes.example/llm-memory", stage: "analysed", analysis: analysis({ summary: "比较了三种做法各省多少内存，附可照抄的参数。" }) }),
  item("meet", { title: "Why Small Teams Stopped Holding a Weekly Meeting", site: "longform.example", url: "https://www.longform.example/essays/no-weekly-meetings" }),
  item("note", { kind: "text", title: "下周跟物业确认：车位续租要在 15 号之前交表", site: null, url: null }),
  item("gone", { title: "members.example", site: "members.example", url: "https://members.example/article/2291", content_unavailable: true, stage: "analysed", analysis: analysis({ unavailable: true, summary: "这个页面的内容取不到。", verdict: undefined }) }),
  // Put aside before it was read: no label of "received" or "analysing", so its line 3 is still its address (web#245).
  item("aside", { title: "Notes on Soil", site: "garden.example", url: "https://garden.example/beds/raised-compost", signal: "not_interested" }),
  item("hike", { title: "周末徒步路线", site: "trails.example", url: "https://trails.example/coast", stage: "analysed", signal: "seen", analysis: analysis({ summary: "全程 11 公里，中段没有补水点。Bring water." }) }),
];
const found = (typed: string) => siftToday(LIST, typed).map((i) => i.id);

describe("the words", () => {
  it("spaces before and after are dropped, and a space between makes two words", () => {
    expect(termsOf("  内存  ")).toEqual(["内存"]);
    expect(termsOf("weekly  meeting")).toEqual(["weekly", "meeting"]);
    // The wide space a Chinese keyboard types is a space too.
    expect(termsOf("内存　参数")).toEqual(["内存", "参数"]);
  });

  it("nothing typed, or spaces alone, is no words: the list itself comes back, the same one", () => {
    expect(termsOf("")).toEqual([]);
    expect(termsOf("   ")).toEqual([]);
    expect(siftToday(LIST, "")).toBe(LIST);
    expect(siftToday(LIST, " 　 ")).toBe(LIST);
  });
});

describe("gate 2: what is looked through", () => {
  it("a word of the title", () => {
    expect(found("大模型")).toEqual(["llm"]);
    expect(found("车位")).toEqual(["note"]);
  });

  it("the site, and the host of the address", () => {
    expect(found("devnotes")).toEqual(["llm"]);
    expect(found("trails.example")).toEqual(["hike"]);
    // The host as the address has it, when the site is said without its "www.".
    expect(found("www.longform")).toEqual(["meet"]);
  });

  it("a word of the summary", () => {
    expect(found("参数")).toEqual(["llm"]);
    expect(found("补水")).toEqual(["hike"]);
  });

  it("the address, whole, where the card shows it in line 3: a word of its path finds the card", () => {
    // "aside" was put aside before it was read: its line 3 is its address, without the scheme.
    expect(found("beds")).toEqual(["aside"]);
    expect(found("raised-compost")).toEqual(["aside"]);
    expect(found("garden.example/beds")).toEqual(["aside"]);
  });

  it("a card labelled “received” or “couldn't analyse” shows a sentence about that in line 3, not its address: the address is looked through all the same (web#281)", () => {
    // "meet" is received, "gone" could not be analysed.
    expect(found("essays")).toEqual(["meet"]);
    expect(found("no-weekly-meetings")).toEqual(["meet"]);
    expect(found("2291")).toEqual(["gone"]);
    expect(found("longform.example")).toEqual(["meet"]);
    // The sentence itself is every such card's, and is not looked through.
    expect(found("正在处理")).toEqual([]);
  });

  it("the address is looked through whether the card shows it or not: the path of a card whose line 3 is its summary finds it; the scheme is no part of it", () => {
    expect(found("https")).toEqual([]);
    expect(found("llm-memory")).toEqual(["llm"]);
    expect(found("coast")).toEqual(["hike"]);
    expect(found("trails.example/coast")).toEqual(["hike"]);
  });

  it("an item that could not be analysed is found by its title and its host, not by what its analysis says", () => {
    expect(found("members")).toEqual(["gone"]);
    expect(found("取不到")).toEqual([]);
    expect(searchTextOf(LIST[3])).not.toContain("取不到");
  });

  it("an item not analysed has no summary to be found by, and one with no site or address only its title", () => {
    expect(found("一句概述")).toEqual([]);
    expect(searchTextOf(LIST[2])).toBe("下周跟物业确认：车位续租要在 15 号之前交表\n\n\n\n");
  });
});

describe("the title is looked through as the card shows it", () => {
  const zh: CardWords = { untitled: { link: "你存的网页", text: "你存的一段文字", image: "你存的图片", file: "你存的文件" }, unavailable: { zh: "内容暂不可用", en: "Content unavailable" }, video: true };
  const en: CardWords = { ...zh, untitled: { link: "A page you saved", text: "A note you saved", image: "An image you saved", file: "A file you saved" } };
  const BARE: Item[] = [
    // The core named it by its host: the card says "你存的网页" in its place.
    item("host", { title: "shop.example", site: "shop.example", url: "https://shop.example/orders/kettle-return?step=2", signal: "seen" }),
    // Nothing was fetched: the core's sentence is its title. The card is labelled "couldn't analyse": line 1 is its address.
    item("none", { title: "内容暂不可用", site: "paywall.example", url: "https://paywall.example/a/77", content_unavailable: true }),
    item("own", { title: "网页设计里的留白", site: "design.example", url: "https://design.example/space", stage: "analysed", analysis: analysis() }),
    item("pic", { kind: "image", title: "图片", site: null, url: null }),
  ];
  const by = (typed: string, words?: CardWords) => siftToday(BARE, typed, words).map((i) => i.id);

  it("“网页” finds the cards that say “你存的网页”, beside the one that has the word in its own title", () => {
    expect(shownTitleOf(BARE[0], zh)).toBe("你存的网页");
    expect(by("网页", zh)).toEqual(["host", "own"]);
    expect(by("你存的网页", zh)).toEqual(["host"]);
    expect(by("你存的图片", zh)).toEqual(["pic"]);
  });

  it("in English the same cards are found by “A page you saved”, in any case", () => {
    expect(by("a page you saved", en)).toEqual(["host"]);
    expect(by("PAGE saved", en)).toEqual(["host"]);
    // The other language's words are not on the card, and are not found.
    expect(by("你存的网页", en)).toEqual([]);
  });

  it("a title replaced on the card is not found by the words it was replaced for; the host still is, by line 2", () => {
    expect(by("内容暂不可用", zh)).toEqual([]);
    expect(by("shop.example", zh)).toEqual(["host"]);
  });

  it("a word of the address's path finds the card that shows its address, with the stand-in title or without the card's words", () => {
    expect(by("kettle-return", zh)).toEqual(["host"]);
    expect(by("orders", zh)).toEqual(["host"]);
    expect(by("step=2", zh)).toEqual(["host"]);
    expect(by("kettle-return")).toEqual(["host"]);
  });

  it("without the card's words (the rules not read yet) the title is the item's own", () => {
    expect(shownTitleOf(BARE[0])).toBe("shop.example");
    expect(by("网页")).toEqual(["own"]);
  });

  it("the card's words change (the language is switched): the same item is read again by the new words", () => {
    expect(by("网页", zh)).toContain("host");
    expect(by("page", en)).toContain("host");
    expect(by("网页", en)).toEqual(["own"]);
  });

  it("while a video is being read the card shows that sentence in line 3, not the address: the address finds it all the same", () => {
    const video = [item("v", { title: "video.example", site: "video.example", url: "https://video.example/watch/abc123", video_state: "reading", signal: "seen" })];
    expect(siftToday(video, "abc123", zh)).toEqual(video);
    expect(siftToday(video, "abc123", { ...zh, video: false })).toEqual(video);
  });

  it("a link with no title of its own that waits or could not be read: line 1 is its address, no scheme; once handled or analysed it is named as before (web#281)", () => {
    const wait = item("w", { title: "shop.example", site: "shop.example", url: "https://shop.example/orders/kettle-return?step=2" });
    expect(shownTitleOf(wait, zh)).toBe("shop.example/orders/kettle-return?step=2");
    expect(shownTitleOf({ ...wait, working: true }, zh)).toBe("shop.example/orders/kettle-return?step=2");
    expect(shownTitleOf(BARE[1], zh)).toBe("paywall.example/a/77");
    // Without the card's words too: the address is the item's own.
    expect(shownTitleOf(wait)).toBe("shop.example/orders/kettle-return?step=2");
    expect(shownTitleOf({ ...wait, signal: "seen" }, zh)).toBe("你存的网页");
    expect(shownTitleOf({ ...wait, analysis: analysis() }, zh)).toBe("你存的网页");
    // A link that has a title keeps it, and text, an image and a file are named as before.
    expect(shownTitleOf({ ...wait, title: "退水壶的三步" }, zh)).toBe("退水壶的三步");
    expect(shownTitleOf(BARE[3], zh)).toBe("你存的图片");
    // Found by the address before the analysis lands and after it.
    expect(siftToday([wait], "kettle-return", zh)).toEqual([wait]);
    const read = { ...wait, stage: "analysed", analysis: analysis() } as Item;
    expect(siftToday([read], "kettle-return", zh)).toEqual([read]);
  });
});

describe("how a match is decided", () => {
  it("case does not count, either way", () => {
    expect(found("weekly")).toEqual(["meet"]);
    expect(found("WEEKLY")).toEqual(["meet"]);
    expect(found("Bring WATER")).toEqual(["hike"]);
    expect(found("DevNotes.Example")).toEqual(["llm"]);
  });

  it("every word has to be there, in any of them, in any order", () => {
    expect(found("内存 devnotes")).toEqual(["llm"]);
    expect(found("devnotes 参数 大模型")).toEqual(["llm"]);
    expect(found("meeting small")).toEqual(["meet"]);
    expect(found("内存 trails")).toEqual([]);
  });

  it("Chinese is matched as the run of characters typed", () => {
    expect(found("省内存")).toEqual(["llm"]);
    expect(found("内省存")).toEqual([]);
    expect(found("徒步路线")).toEqual(["hike"]);
  });

  it("words with a space between them do not match across the title and the site as one word", () => {
    // "办法" ends the title and "devnotes" begins the site: typed as one run they are in neither.
    expect(found("办法devnotes")).toEqual([]);
    expect(found("办法 devnotes")).toEqual(["llm"]);
  });

  it("full and half width are not brought together", () => {
    expect(found("15")).toEqual(["note"]);
    expect(found("１５")).toEqual([]);
  });

  it("a word that is in nothing leaves nothing", () => {
    expect(found("对不上的词")).toEqual([]);
  });
});

describe("the order is the list's own", () => {
  it("what is sifted keeps its place among the rest", () => {
    expect(found("example")).toEqual(["llm", "meet", "gone", "aside", "hike"]);
    expect(siftToday([...LIST].reverse(), "example").map((i) => i.id)).toEqual(["hike", "aside", "gone", "meet", "llm"]);
  });

  it("the list handed in is not changed", () => {
    const before = LIST.map((i) => i.id);
    siftToday(LIST, "example");
    expect(LIST.map((i) => i.id)).toEqual(before);
  });

  it("a thousand items are looked through in a few milliseconds", () => {
    const many = Array.from({ length: 1000 }, (_, n) => item(`i${n}`, { title: `第 ${n} 条：标题有时候很长很长`, site: `site${n % 40}.example`, url: `https://site${n % 40}.example/p/${n}`, analysis: n % 2 ? analysis({ summary: `编的第 ${n} 条概述，说了三件事。` }) : null }));
    siftToday(many, "第");
    const t0 = performance.now();
    for (const typed of ["第 1", "第 17", "site3", "概述 三件事", "对不上"]) siftToday(many, typed);
    expect(performance.now() - t0).toBeLessThan(50);
    // "site17.example" is the site of every fortieth item from the 17th on, and each of those has "17" in it.
    expect(siftToday(many, "第 17 site17.").map((i) => i.id)).toEqual(many.filter((_, n) => n % 40 === 17).map((i) => i.id));
  });
});
