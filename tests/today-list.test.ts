// web#245: Today is one list of like cards, newest saved first. What a card says (its label, its three lines) and where
// it stands is decided in `src/today-list.ts`; every case is gone through here, without a browser. What the page draws
// with it (the heights, the first screen, the colours, the swipe, coming back) is in `e2e/web-245.spec.ts`.
import { describe, expect, it } from "vitest";
import { addressOf, bySaved, isHandledMark, isStandInTitle, labelOf, markOf, secondOf, todayList, untitledKey, whenOf, whereOf, withPending, type Mark } from "../src/today-list";
import type { Analysis, Item } from "../src/types";
import { read } from "./helpers";

const NOW = Date.parse("2026-12-08T10:00:00Z"); // 21:00 on 8 December in Sydney, 18:00 in Shanghai
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const said = { id: "a", name: "A" };
const analysis = (more: Partial<Analysis> = {}): Analysis => ({ unavailable: false, summary: "一句概述。", verdict: "good_to_know", assistant: said, ...more });
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: "link", title: id, created_at: ago(HOUR), stage: "triaged", ...more });

describe("gate 4: the order is the moment of saving and nothing else", () => {
  const a = item("a", { created_at: ago(3 * HOUR) });
  const b = item("b", { created_at: ago(2 * HOUR) });
  const c = item("c", { created_at: ago(1 * HOUR) });

  it("newest saved first, whatever order the core sends them in", () => {
    expect(todayList([a, b, c]).map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect(todayList([b, c, a]).map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("an analysis that lands, a mark and the deep-dive queue move nothing", () => {
    const before = todayList([a, b, c]).map((i) => i.id);
    const after = [
      { ...a, in_queue: true, analysis: analysis({ created_at: ago(0) }) },
      { ...b, stage: "analysed" as const, analysis: analysis({ created_at: ago(0) }) },
      { ...c, signal: "seen" as const, analysis: analysis() },
    ];
    // The core lists the analysed ones first: the list arrives in another order, and is drawn in the same one.
    expect(todayList([after[1], after[0], after[2]]).map((i) => i.id)).toEqual(before);
  });

  it("two saved at the same moment keep one order between them, by id", () => {
    const x = item("x", { created_at: a.created_at }), y = item("y", { created_at: a.created_at });
    expect(todayList([y, x]).map((i) => i.id)).toEqual(["x", "y"]);
    expect(todayList([x, y]).map((i) => i.id)).toEqual(["x", "y"]);
    expect(bySaved(x, x)).toBe(0);
  });

  it("the list handed in is not sorted in place", () => {
    const given = [a, b, c];
    todayList(given);
    expect(given.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
});

describe("the label: one for every item, and which one when several things are true", () => {
  const mark = (more: Partial<Item>) => markOf(item("i", more));

  it("not analysed: received, however long ago it was saved and whether or not it was sorted", () => {
    expect(mark({ created_at: ago(0) })).toBe("received");
    expect(mark({ created_at: ago(3 * DAY) })).toBe("received");
    expect(mark({ created_at: ago(MIN), stage: "saved" })).toBe("received");
    expect(mark({ created_at: ago(HOUR), stage: "triaged" })).toBe("received");
  });

  it("being analysed: only when the item's own field says so, never guessed from the stage or from an assistant's name", () => {
    expect(mark({ working: true })).toBe("working");
    expect(mark({ working: true, stage: "saved" })).toBe("working");
    // A core older than the field sends none: received. So does `false`.
    expect(mark({ working: false, stage: "triaged", dispatch_to: said })).toBe("received");
    expect(mark({ stage: "triaged", dispatch_to: said, video_state: "reading" })).toBe("received");
    // Only `true` counts.
    expect(mark({ working: "yes" as unknown as boolean })).toBe("received");
    const rule = read("src/today-list.ts");
    const body = rule.slice(rule.indexOf("export function markOf"), rule.indexOf("export const isHandledMark"));
    expect(body).not.toMatch(/stage|dispatch_to|video_state/);
  });

  it("analysed: the verdict, each of the three; an analysis without one is analysed and no more", () => {
    for (const verdict of ["worth_deep_dive", "good_to_know", "skippable"] as const) expect(mark({ analysis: analysis({ verdict }) })).toBe(verdict);
    expect(mark({ analysis: analysis({ verdict: undefined }) })).toBe("analysed");
  });

  it("could not be analysed: nothing was fetched, or the analysis says only that", () => {
    expect(mark({ content_unavailable: true })).toBe("unreadable");
    expect(mark({ analysis: analysis({ unavailable: true, verdict: undefined }) })).toBe("unreadable");
    expect(mark({ content_unavailable: true, analysis: analysis({ unavailable: true, verdict: undefined }) })).toBe("unreadable");
  });

  it("the order between them: handled, could not be analysed, analysed, being analysed, received", () => {
    // Handled goes before everything, the queue first.
    expect(mark({ signal: "seen", analysis: analysis({ verdict: "worth_deep_dive" }) })).toBe("seen");
    expect(mark({ signal: "not_interested", analysis: analysis({ unavailable: true }) })).toBe("not_interested");
    expect(mark({ signal: "seen", content_unavailable: true })).toBe("seen");
    expect(mark({ in_queue: true, analysis: analysis() })).toBe("queued");
    expect(mark({ in_queue: true, signal: "seen", analysis: analysis() })).toBe("queued");
    expect(mark({ in_queue: true, working: true })).toBe("queued");
    // Nothing was fetched goes before an analysis, whatever the analysis says.
    expect(mark({ content_unavailable: true, analysis: analysis({ verdict: "worth_deep_dive" }) })).toBe("unreadable");
    // Could not be analysed goes before being analysed: saved five minutes ago, nothing fetched, an assistant holding it.
    expect(mark({ created_at: ago(5 * MIN), content_unavailable: true, working: true })).toBe("unreadable");
    // Analysed goes before being analysed.
    expect(mark({ analysis: analysis(), working: true })).toBe("good_to_know");
  });

  it("which label each belongs to, and which are drawn fainter", () => {
    const all: Mark[] = ["queued", "seen", "not_interested", "unreadable", "worth_deep_dive", "good_to_know", "skippable", "analysed", "working", "received"];
    expect(all.filter(isHandledMark)).toEqual(["queued", "seen", "not_interested"]);
    expect(all.map(labelOf)).toEqual(["handled", "handled", "handled", "unreadable", "analysed", "analysed", "analysed", "analysed", "working", "received"]);
  });
});

describe("line 1: a title that only stands in for one is told from a name of the item's own", () => {
  const words = { zh: "没取到内容", en: "Content could not be fetched" };

  it("a link called by the host of its address, with or without www, in any case", () => {
    expect(isStandInTitle({ kind: "link", title: "video.example", site: "video.example", url: "https://video.example/watch?v=1" })).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "www.xiaohongshu.com", site: "xiaohongshu.com", url: "https://www.xiaohongshu.com/explore/1" })).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "Video.Example", site: null, url: "https://www.video.example/a" })).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "video.example", site: "video.example", url: null })).toBe(true);
  });

  it("an item called by its kind, in either language, or by the sentence for nothing fetched, or by nothing", () => {
    expect(isStandInTitle({ kind: "image", title: "图片", site: null, url: null })).toBe(true);
    expect(isStandInTitle({ kind: "image", title: "Image", site: null, url: null })).toBe(true);
    expect(isStandInTitle({ kind: "file", title: "文件", site: null, url: null })).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "Web page", site: null, url: null })).toBe(true);
    expect(isStandInTitle({ kind: "text", title: "文字", site: null, url: null })).toBe(true);
    expect(isStandInTitle({ kind: "file", title: "没取到内容", site: null, url: null }, words)).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "Content could not be fetched", site: null, url: null }, words)).toBe(true);
    expect(isStandInTitle({ kind: "link", title: "  ", site: null, url: null })).toBe(true);
  });

  it("a name of its own is kept: a real title, another kind's name, a host that is not this link's, text that names a site", () => {
    expect(isStandInTitle({ kind: "link", title: "为什么越来越多的小团队不再开周会", site: "longform.example", url: "https://longform.example/a" })).toBe(false);
    expect(isStandInTitle({ kind: "link", title: "other.example", site: "video.example", url: "https://video.example/a" })).toBe(false);
    expect(isStandInTitle({ kind: "image", title: "文件", site: null, url: null })).toBe(false);
    expect(isStandInTitle({ kind: "text", title: "video.example", site: "video.example", url: null })).toBe(false);
    expect(isStandInTitle({ kind: "link", title: "没取到内容", site: null, url: null })).toBe(false);
  });

  it("the words for it are the ones a notification names such an item by", () => {
    expect((["link", "text", "image", "file"] as const).map(untitledKey)).toEqual(["one_untitled_link", "one_untitled_text", "one_untitled_image", "one_untitled_file"]);
    const card = read("src/components/Cards.tsx");
    expect(card).toContain("shared(rules?.notifications[untitledKey(item.kind)])");
  });
});

describe("line 3: never empty", () => {
  it("an analysis that says something: its summary", () => {
    expect(secondOf(item("i", { url: "https://a.example/x", analysis: analysis({ summary: " 比较了三种做法。 " }) }))).toEqual({ is: "summary", text: "比较了三种做法。" });
  });

  it("received, analysing, couldn't analyse: one sentence about that state each, whatever the kind (web#281)", () => {
    expect(secondOf(item("i", { url: "https://video.example/watch?v=8fK2mQx71&t=42s" }))).toEqual({ is: "about_received" });
    expect(secondOf(item("i", { kind: "image" }))).toEqual({ is: "about_received" });
    expect(secondOf(item("i", { url: "https://a.example/x", working: true }))).toEqual({ is: "about_working" });
    expect(secondOf(item("i", { kind: "file", working: true }))).toEqual({ is: "about_working" });
    const notRead = analysis({ unavailable: true, summary: "没取到内容", verdict: undefined });
    expect(secondOf(item("i", { url: "https://members.example/article/2291", analysis: notRead }))).toEqual({ is: "about_unreadable" });
    expect(secondOf(item("i", { kind: "image", analysis: notRead }))).toEqual({ is: "about_unreadable" });
    // Nothing was fetched and an analysis that says something: the label is "couldn't analyse", and the line follows it.
    expect(secondOf(item("i", { url: "https://members.example/a", content_unavailable: true, analysis: analysis({ summary: "讲了三件事。" }) }))).toEqual({ is: "about_unreadable" });
  });

  it("any other card without a summary says what it is, as before: a link its address without the scheme, the rest one sentence by kind", () => {
    // Handled before it was read: the label is what the user did, not "received".
    expect(secondOf(item("i", { url: "https://video.example/watch?v=8fK2mQx71&t=42s", signal: "seen" }))).toEqual({ is: "address", text: "video.example/watch?v=8fK2mQx71&t=42s" });
    expect(secondOf(item("i", { kind: "text", signal: "not_interested" }))).toEqual({ is: "open_text" });
    expect(secondOf(item("i", { kind: "image", in_queue: true }))).toEqual({ is: "open_image" });
    expect(secondOf(item("i", { kind: "file", signal: "seen" }))).toEqual({ is: "open_file" });
    // A link that came without an address still says something.
    expect(secondOf(item("i", { kind: "link", url: null, signal: "seen" }))).toEqual({ is: "open_text" });
    // Could not be analysed, then handled: the label is the user's, the line is the address.
    expect(secondOf(item("i", { url: "https://members.example/article/2291", signal: "seen", analysis: analysis({ unavailable: true, summary: "没取到内容", verdict: undefined }) }))).toEqual({ is: "address", text: "members.example/article/2291" });
    // An analysis with no summary (labelled "analysed") is not an empty line either.
    expect(secondOf(item("i", { url: "https://a.example/x", analysis: analysis({ summary: "" }) }))).toEqual({ is: "address", text: "a.example/x" });
  });

  it("while the item's video is being read: the sentence about that, until an analysis says something", () => {
    expect(secondOf(item("i", { url: "https://video.example/1", video_state: "reading" }))).toEqual({ is: "video" });
    expect(secondOf(item("i", { url: "https://video.example/1", video_state: "recognized" }))).toEqual({ is: "about_received" });
    expect(secondOf(item("i", { url: "https://video.example/1", video_state: "reading", analysis: analysis({ summary: "讲了三件事。" }) }))).toEqual({ is: "summary", text: "讲了三件事。" });
  });

  it("the address: no scheme, no slash after a bare host, everything else as it is", () => {
    expect(addressOf("https://example.org/")).toBe("example.org");
    expect(addressOf("http://example.org/a/")).toBe("example.org/a/");
    expect(addressOf("HTTPS://Example.org/A?b=1#c")).toBe("Example.org/A?b=1#c");
  });
});

describe("line 2: the site, or the days left when fewer than three are left", () => {
  const where = (more: Partial<Item>) => whereOf(item("i", { site: "blog.example", ...more }));

  it("the site as a rule; nothing when the item has none", () => {
    expect(where({ days_left: 30 })).toEqual({ is: "site", text: "blog.example" });
    expect(where({ days_left: 3 })).toEqual({ is: "site", text: "blog.example" });
    expect(where({ site: null, days_left: 30 })).toBeNull();
    expect(where({ site: "  ", days_left: null })).toBeNull();
  });

  it("two days, one day, the last day: the words about the time left stand in the site's place", () => {
    expect(where({ days_left: 2 })).toEqual({ is: "life", life: { key: "today.days_left", vars: { n: 2 } } });
    expect(where({ days_left: 1 })).toEqual({ is: "life", life: { key: "today.days_left", vars: { n: 1 } } });
    expect(where({ days_left: 0 })).toEqual({ is: "life", life: { key: "today.last_day" } });
    expect(where({ site: null, days_left: 0 })).toEqual({ is: "life", life: { key: "today.last_day" } });
  });

  it("in the deep-dive queue with no days left: not 'ends today', the queue holds it (web#82); the site as usual", () => {
    expect(where({ days_left: 0, in_queue: true })).toEqual({ is: "site", text: "blog.example" });
    expect(where({ days_left: 1, in_queue: true })).toEqual({ is: "life", life: { key: "today.days_left", vars: { n: 1 } } });
  });

  it("kept, and just saved with nothing decided yet (QA #32): no days to show", () => {
    expect(where({ days_left: 0, pinned: true })).toEqual({ is: "site", text: "blog.example" });
    expect(where({ days_left: 1, stage: "saved" })).toEqual({ is: "site", text: "blog.example" });
    expect(where({ days_left: null })).toEqual({ is: "site", text: "blog.example" });
  });
});

describe("line 3: when it was saved", () => {
  const SYDNEY = "Australia/Sydney";
  const when = (ms: number, zone = SYDNEY, locale = "zh-CN") => whenOf(ago(ms), NOW, zone, locale);

  it("under a minute: just now; under an hour: the minutes", () => {
    expect(when(0)).toEqual({ is: "just_now" });
    expect(when(59_999)).toEqual({ is: "just_now" });
    expect(when(MIN)).toEqual({ is: "minutes", n: 1 });
    expect(when(2 * MIN + 30_000)).toEqual({ is: "minutes", n: 2 });
    expect(when(HOUR - 1)).toEqual({ is: "minutes", n: 59 });
    // A device whose clock is behind the core's: not a negative number.
    expect(when(-5 * MIN)).toEqual({ is: "just_now" });
  });

  it("the same day and the day before, by the account's time zone, on a 24-hour clock", () => {
    // 21:00 in Sydney now. One hour and 18 minutes ago: 19:42 today.
    expect(when(78 * MIN)).toEqual({ is: "today", time: "19:42" });
    // 21 hours ago is 00:00 today in Sydney; one minute more is yesterday 23:59.
    expect(when(21 * HOUR)).toEqual({ is: "today", time: "00:00" });
    expect(when(21 * HOUR + MIN)).toEqual({ is: "yesterday", time: "23:59" });
    // The same moment is another day in another zone: 18:00 in Shanghai now, so 18 hours ago is 00:00 today there.
    expect(when(18 * HOUR + MIN, "Asia/Shanghai")).toEqual({ is: "yesterday", time: "23:59" });
    expect(when(18 * HOUR + MIN, SYDNEY)).toEqual({ is: "today", time: "02:59" });
    // The clock does not turn into "9:40 pm" in English.
    expect(when(78 * MIN, SYDNEY, "en-GB")).toEqual({ is: "today", time: "19:42" });
  });

  it("earlier: the date, as each language writes it short", () => {
    expect(when(2 * DAY)).toEqual({ is: "date", date: "12月6日" });
    expect(when(2 * DAY, SYDNEY, "en-GB")).toEqual({ is: "date", date: "6 Dec" });
  });

  it("not this year: with the year", () => {
    expect(whenOf("2025-12-06T01:00:00Z", NOW, SYDNEY, "zh-CN")).toEqual({ is: "date", date: "2025年12月6日" });
    expect(whenOf("2025-12-06T01:00:00Z", NOW, SYDNEY, "en-GB")).toEqual({ is: "date", date: "6 Dec 2025" });
    // The year is the account's too: 31 December 23:30 in Sydney is still 2026 there on the next morning's list.
    const newYear = Date.parse("2026-12-31T23:00:00Z"); // 1 January 2027, 10:00 in Sydney
    expect(whenOf("2026-12-29T12:30:00Z", newYear, SYDNEY, "zh-CN")).toEqual({ is: "date", date: "2026年12月29日" });
  });

  it("a time zone the browser does not know does not break the card", () => {
    expect(whenOf(ago(2 * MIN), NOW, "Not/AZone", "zh-CN")).toEqual({ is: "minutes", n: 2 });
    expect(whenOf(ago(3 * DAY), NOW, "Not/AZone", "zh-CN").is).toBe("date");
  });
});

describe("gate 4: a press not read back yet stays over the list", () => {
  const list = [item("a", { analysis: analysis() }), item("b", { analysis: analysis() })];

  it("a press on its way shows on its item, whatever read the list is from", () => {
    const shown = withPending(list, { a: { change: { signal: "seen", in_queue: false } } }, 7);
    expect(shown.find((i) => i.id === "a")?.signal).toBe("seen");
    expect(shown.find((i) => i.id === "b")).toBe(list[1]);
    expect(markOf(shown[0])).toBe("seen");
  });

  it("answered: it stays over a list read before the answer, and gives way to one read for the refresh after it", () => {
    const pending = { a: { change: { in_queue: true }, settled: 8 } };
    expect(withPending(list, pending, 7)[0].in_queue).toBe(true);
    expect(withPending(list, pending, -1)[0].in_queue).toBe(true);
    expect(withPending(list, pending, 8)).toBe(list);
    expect(withPending(list, pending, 9)).toBe(list);
  });

  it("the way back is a press too: the old mark is not put back for a moment", () => {
    const marked = [item("a", { analysis: analysis(), signal: "seen" })];
    expect(markOf(withPending(marked, { a: { change: { signal: null, in_queue: false } } }, 3)[0])).toBe("good_to_know");
  });

  it("nothing pressed: the very list that was read", () => {
    expect(withPending(list, {}, 0)).toBe(list);
    expect(withPending(list, { gone: { change: { signal: "seen" } } }, 0)).toBe(list);
  });

  it("the page puts every list it reads through it, and the actions record each press", () => {
    const today = read("src/pages/Today.tsx");
    expect(today).toContain("withPending(read, pending, readFor.current.get(read) ?? -1)");
    const cards = read("src/components/Cards.tsx");
    expect(cards).toContain("settled: refresh.get() + 1");
  });
});
