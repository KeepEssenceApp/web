// web#286: what a card of the deep-dive queue says and what it opens (`src/queue-card.ts`), without a browser, and the
// words user experience gave for it (web#286, c8102169417), letter for letter. `e2e/web-286.spec.ts` holds the same on
// the pages.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { queueAddedOf, queueCardOf, queueEntryHref, queueLabelKey, queueSaidKey, queueStateOf, queueToneOf } from "../src/queue-card";
import { read } from "./helpers";

const REPORT = { read: "r", found: "", questions: [] };

describe("how far an entry got", () => {
  it("is the core's word for an entry nobody failed on, and \"reading\" for one called ready that has no report yet", () => {
    for (const s of ["waiting", "reading", "none"] as const) expect(queueStateOf({ deep_read: s, report: null })).toBe(s);
    expect(queueStateOf({ deep_read: "ready", report: REPORT })).toBe("ready");
    expect(queueStateOf({ deep_read: "ready", report: null })).toBe("reading");
    expect(queueStateOf({ deep_read: "ready" })).toBe("reading");
  });
  it("is \"failed\" only for an item that could not be read and has no deep read; a deep read there is wins", () => {
    for (const s of ["waiting", "reading", "none", "ready"] as const) expect(queueStateOf({ deep_read: s, report: null, unreadable: true })).toBe("failed");
    expect(queueStateOf({ deep_read: "ready", report: REPORT, unreadable: true })).toBe("ready");
    // Only `true` marks it: a core older than the field does not send it.
    expect(queueStateOf({ deep_read: "waiting", unreadable: false })).toBe("waiting");
    expect(queueStateOf({ deep_read: "waiting", unreadable: undefined })).toBe("waiting");
  });
  it("has the colour Today's labels have for the same thing; \"nobody reads\" has the one of \"waiting\"", () => {
    expect((["waiting", "reading", "ready", "failed", "none"] as const).map(queueToneOf)).toEqual(["received", "working", "known", "failed", "received"]);
  });
});

describe("what a card opens", () => {
  it("is the entry's own page whatever its state: one address, under the queue's", () => {
    expect(queueEntryHref("it_1")).toBe("/notes/queue?read=it_1");
    expect(queueEntryHref("a b/c")).toBe("/notes/queue?read=a%20b%2Fc");
  });
  it("and the card has nothing to press: the page of the queue draws no button", () => {
    const page = read("src/pages/NotesPage.tsx");
    const card = page.slice(page.indexOf("function QueueCard("), page.indexOf("/** One note of the list"));
    expect(card).toContain("href={queueEntryHref(e.item_id)}");
    expect(card).not.toMatch(/<button|onClick/);
    expect(page).not.toContain("DeepDive");
  });
});

describe("the first two blocks of a card", () => {
  const A = { unavailable: false, summary: "讲了三件事。第二句。", key_fact: "截图 · 1 张", points: [], assistant: { id: "a", name: "阿读" } };
  it("the entry's title and the analysis's summary", () => {
    expect(queueCardOf({ title: "T" }, { title: "T", kind: "link", url: "https://e.example/x", site: "e.example", analysis: A }, "U")).toEqual({ title: "T", about: "讲了三件事。第二句。", picture: null });
  });
  it("without the item (on its way, or not read): the title alone, and the stand-in for no title", () => {
    expect(queueCardOf({ title: "T" }, undefined, "U")).toEqual({ title: "T", about: "", picture: null });
    expect(queueCardOf({ title: " " }, null, "U")).toEqual({ title: "U", about: "", picture: null });
  });
  it("a picture that is only called by its kind: the summary's first sentence is the title, the key fact is what it is about, and its file is the picture", () => {
    const item = { title: "图片", kind: "image" as const, analysis: A, asset_id: "as_1" };
    expect(queueCardOf({ title: "图片" }, item, "U")).toEqual({ title: "讲了三件事。", about: "截图 · 1 张", picture: "as_1" });
    expect(queueCardOf({ title: "Image" }, { ...item, title: "Image", analysis: { ...A, summary: "One thing. Another." } }, "U").title).toBe("One thing.");
    expect(queueCardOf({ title: "" }, { ...item, title: "", analysis: { ...A, summary: "No full stop" } }, "U").title).toBe("No full stop");
    // A decimal point is not the end of a sentence.
    expect(queueCardOf({ title: "" }, { ...item, title: "", analysis: { ...A, summary: "It grew 3.5 times. Then stopped." } }, "U").title).toBe("It grew 3.5 times.");
  });
  it("a picture with a name of its own keeps it, and still shows its file; one without an analysis is called as before", () => {
    const item = { title: "白板照片", kind: "image" as const, analysis: A, asset_id: "as_1" };
    expect(queueCardOf({ title: "白板照片" }, item, "U")).toEqual({ title: "白板照片", about: "讲了三件事。第二句。", picture: "as_1" });
    expect(queueCardOf({ title: "图片" }, { ...item, title: "图片", analysis: null }, "U")).toEqual({ title: "图片", about: "", picture: "as_1" });
    expect(queueCardOf({ title: "图片" }, { ...item, title: "图片", analysis: { ...A, unavailable: true } }, "U")).toEqual({ title: "图片", about: "", picture: "as_1" });
  });
});

describe("when it was added", () => {
  const NOW = Date.parse("2026-12-16T04:00:00.000Z"); // 15:00 in Sydney
  const at = (iso: string, locale = "zh-CN") => queueAddedOf(iso, NOW, "Australia/Sydney", locale);
  it("today and yesterday by the day of the calendar where the user is, and the day itself before that", () => {
    expect(at("2026-12-16T03:59:30.000Z")).toEqual({ key: "queue.added_today" });
    expect(at("2026-12-15T13:00:00.000Z")).toEqual({ key: "queue.added_today" }); // 00:00 on the 16th in Sydney
    expect(at("2026-12-15T12:59:00.000Z")).toEqual({ key: "queue.added_yesterday" });
    expect(at("2026-12-14T12:59:00.000Z")).toEqual({ key: "queue.added", vars: { date: "12月14日" } });
    expect(at("2026-12-10T00:00:00.000Z", "en-GB")).toEqual({ key: "queue.added", vars: { date: "10 Dec" } });
    expect(at("2025-12-10T00:00:00.000Z", "en-GB")).toEqual({ key: "queue.added", vars: { date: "10 Dec 2025" } });
  });
  it("added just before midnight and looked at just after: yesterday, though less than an hour ago", () => {
    expect(queueAddedOf("2026-12-15T12:50:00.000Z", Date.parse("2026-12-15T13:10:00.000Z"), "Australia/Sydney", "zh-CN")).toEqual({ key: "queue.added_yesterday" });
  });
});

describe("the words, as user experience gave them (web#286, c8102169417)", () => {
  const pairs: [string, string, string][] = [
    ["today.queued", "已加入深挖队列。", "Added to the deep-dive queue."],
    ["saved.undo", "撤销", "Undo"],
    ["queue.removed", "已移出队列。", "Removed from the queue."],
    ["action.in_queue", "已在深挖队列", "In the deep-dive queue"],
    ["queue.state.waiting", "等着读", "Waiting"],
    ["queue.state.reading", "正在读", "Being read"],
    ["queue.state.ready", "读好了", "Ready"],
    ["queue.state.failed", "没读成", "Couldn’t be read"],
    ["queue.state.none", "还没人读", "Not read yet"],
    ["queue.added", "{date}加入", "Added {date}"],
    ["queue.added_today", "今天加入", "Added today"],
    ["queue.added_yesterday", "昨天加入", "Added yesterday"],
    ["queue.said.waiting", "助手还没读到这一条。它下次来时会先读，读好了这里就有一份报告。不想等，现在就可以聊。", "Your assistant hasn’t got to this one yet. It reads it on its next visit, and the report shows up here. You don’t have to wait: you can chat about it now."],
    ["queue.said.reading", "助手正在读这一条，读好了这里就有一份报告。不想等，现在就可以聊。", "Your assistant is reading this one now. The report shows up here when it’s done. You don’t have to wait: you can chat about it now."],
    ["queue.said.failed", "这一条的内容没能读出来，所以没法替你先读。打开这一条，看看存下了什么。", "We couldn’t read what’s in this item, so it can’t be read ahead for you. Open the item to see what was saved."],
    ["queue.said.none", "还没有助手会替你先读这一条。现在就可以自己聊。", "No assistant is set to read this one ahead for you. You can chat about it yourself now."],
    ["thread.open", "聊聊这一条", "Chat about this item"],
    ["thread.continue", "继续聊", "Continue chatting"],
    ["queue.open_item", "打开这一条", "Open this item"],
    ["dive.elsewhere", "复制开场白，去别的助手那边聊", "Copy an opening line for another assistant"],
    ["dive.opening", "开场白", "Opening line"],
    ["assistant.connect", "接入一个助手", "Connect an assistant"],
    ["queue.paste", "把结果贴回来", "Paste the result back"],
    ["queue.remove", "移出队列", "Remove from the queue"],
    ["queue.report_gone", "这一条已经不在深挖队列里了。", "This item is no longer in the deep-dive queue."],
    ["queue.report_read", "读出来的", "What it says"],
    ["queue.report_found", "另外查到的", "What else was found"],
    ["queue.report_questions", "可以接着问的", "Questions to go on with"],
    ["queue.said.waiting_plain", "助手还没读到这一条。它下次来时会先读，读好了这里就有一份报告。", "Your assistant hasn’t got to this one yet. It reads it on its next visit, and the report shows up here."],
    ["queue.said.reading_plain", "助手正在读这一条，读好了这里就有一份报告。", "Your assistant is reading this one now. The report shows up here when it’s done."],
    ["queue.said.none_plain", "还没有助手会替你先读这一条。打开这一条，自己看。", "No assistant is set to read this one ahead for you. Open the item to read it yourself."],
    ["queue.idle", "放在这里的条目，普通的到期清理会先放过。{days} 天没有动静，会自动移出队列。", "Items here are kept out of the usual clean-up. After {days} day{s:days} with no activity, an item leaves the queue by itself."],
    ["notes.pick", "打开一篇笔记，或深挖队列里的一条，在这里看。", "Open a note, or an item in the deep-dive queue, and it shows here."],
    ["panel.note", "打开的笔记或队列条目", "The opened note or queued item"],
    ["queue.lead", "这几条还没人替你先读。点开一条，就能自己深挖。", "Nothing here has been read ahead for you yet. Open one to dig into it yourself."],
  ];
  it("every one is in both dictionaries, letter for letter", () => {
    for (const [key, z, e] of pairs) {
      expect((zh as Record<string, string>)[key], key).toBe(z);
      expect((en as Record<string, string>)[key], key).toBe(e);
    }
  });
  it("each state has its word and, but for \"ready\", its sentence", () => {
    for (const s of ["waiting", "reading", "ready", "failed", "none"] as const) expect(Object.keys(zh)).toContain(queueLabelKey(s));
    for (const s of ["waiting", "reading", "failed", "none"] as const) for (const chats of [true, false]) expect(Object.keys(zh), `${s} ${chats}`).toContain(queueSaidKey(s, chats));
    // An item with no conversation: the three that end by saying "you can chat" have a sentence without it; "could not be read" is one sentence.
    expect((["waiting", "reading", "failed", "none"] as const).map((s) => queueSaidKey(s, false))).toEqual(["queue.said.waiting_plain", "queue.said.reading_plain", "queue.said.failed", "queue.said.none_plain"]);
    for (const s of ["waiting", "reading", "none"] as const) {
      expect(zh[queueSaidKey(s, false)], s).not.toContain("聊");
      expect(en[queueSaidKey(s, false)], s).not.toMatch(/chat/i);
    }
    expect(queueSaidKey("failed", true)).toBe("queue.said.failed");
  });
  it("nothing about the queue says 精读 or 开场话 any more, and the old rows' words are gone", () => {
    for (const [key, text] of Object.entries(zh)) if (/^(queue|dive|action|thread)\./.test(key)) expect(text, key).not.toMatch(/精读|开场话/);
    for (const [key, text] of Object.entries(en)) if (/^(queue|dive)\./.test(key)) expect(text, key).not.toMatch(/deep read/i);
    for (const key of ["queue.waiting", "queue.reading", "queue.ready", "queue.none", "queue.report", "queue.start", "dive.title", "dive.ask_hint", "dive.queue", "dive.now", "dive.now_hint", "dive.no_assistant"]) {
      expect(Object.keys(zh), key).not.toContain(key);
      expect(Object.keys(en), key).not.toContain(key);
    }
  });
  it("the word \"标签\" is on no page of the queue", () => {
    for (const [key, text] of Object.entries(zh)) if (/^(queue|dive)\./.test(key)) expect(text, key).not.toContain("标签");
  });
});
