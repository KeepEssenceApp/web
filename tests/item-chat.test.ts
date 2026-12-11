// project#8: the conversation about an item. What the page shows while a question is on its way, how it reads what the
// core returns, the sentences that go with an answer, the words user experience settled, and the technical gate: the
// app asks nothing of the old stateless question, and keeps no question and no answer in this browser.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n/fill";
import { zh } from "../src/i18n/zh";
import { entryWord, hasCaughtUp, holds, readAgain, readSentence, shownTurns, unknownOutcome, type InFlight } from "../src/thread-turns";
import type { ThreadTurn } from "../src/types";
import { read, walk } from "./helpers";

/** The interface's own words, as `t` gives them, without the page. */
const words = (dict: Record<string, string>) => (key: string, vars?: Record<string, string | number>) => fill(dict[key], vars);

const turn = (id: string, status: ThreadTurn["status"] = "answered", attempt = 1): ThreadTurn => ({
  id,
  question: `q-${id}`,
  attempt,
  status,
  answer: status === "answered" ? { answer: `a-${id}`, assistant: { id: "as_builtin", name: "内置助手" }, read: { analysis: true, deep_read: false, rules: false, preference: false, notes: [] }, left_today: 49 } : null,
  failure: status === "failed" ? "这次没答上来。" : null,
  note_id: null,
});
const flight = (turn_id: string, attempt = 1): InFlight => ({ turn_id, attempt, question: `q-${turn_id}`, after: null });

describe("the turns the page shows while a question is on its way", () => {
  it("are the core's when nothing is on its way", () => {
    const turns = [turn("a"), turn("b")];
    expect(shownTurns(turns, null)).toBe(turns);
  });

  it("have a new question at the end, waiting, until the core's turns have it", () => {
    const shown = shownTurns([turn("a")], flight("b"));
    expect(shown.map((t) => [t.id, t.status])).toEqual([["a", "answered"], ["b", "pending"]]);
    expect(shown[1].question).toBe("q-b");
    // The core has it: the core's turn is shown, whatever it says.
    expect(shownTurns([turn("a"), turn("b", "failed")], flight("b")).map((t) => t.status)).toEqual(["answered", "failed"]);
  });

  it("show a question asked again as waiting in its place, until the core's turn is that asking", () => {
    const before = [turn("a"), turn("b", "failed", 1)];
    expect(shownTurns(before, flight("b", 2)).map((t) => [t.id, t.status, t.attempt])).toEqual([["a", "answered", 1], ["b", "pending", 2]]);
    expect(shownTurns([turn("a"), turn("b", "answered", 2)], flight("b", 2)).map((t) => t.status)).toEqual(["answered", "answered"]);
  });
});

describe("what the core returned, against the question that was sent", () => {
  it("has caught up only when it knows of that asking of the question", () => {
    expect(hasCaughtUp([turn("a")], null)).toBe(true);
    expect(hasCaughtUp([turn("a")], flight("b"))).toBe(false);
    expect(hasCaughtUp([turn("a"), turn("b", "pending")], flight("b"))).toBe(true);
    expect(hasCaughtUp([turn("b", "failed", 1)], flight("b", 2))).toBe(false);
    expect(hasCaughtUp([turn("b", "pending", 2)], flight("b", 2))).toBe(true);
  });

  it("holds the question only when the turn is in it: a 200 with other turns, or none, does not say it was asked", () => {
    expect(holds([turn("a"), turn("b")], flight("b"))).toBe(true);
    expect(holds([turn("a")], flight("b"))).toBe(false);
    expect(holds([], flight("b"))).toBe(false);
    expect(holds([turn("b", "failed", 1)], flight("b", 2))).toBe(false);
  });
});

describe("what the assistant was given, in one sentence", () => {
  const none = { analysis: false, deep_read: false, rules: false, preference: false, notes: [] };
  it("is the item alone when the owner has nothing on record", () => {
    expect(readSentence(none, words(zh))).toBe("它读了这一条。");
    expect(readSentence(none, words(en))).toBe("It read this item.");
  });

  it("names each thing of the owner's that was given, and the notes by their titles", () => {
    const all = { analysis: true, deep_read: true, rules: true, preference: true, notes: [{ id: "n1", title: "茶" }, { id: "n2", title: "水壶" }] };
    expect(readSentence(all, words(zh))).toBe("它读了这一条、它的解读、它的精读、你的规则、你的偏好说明、你的 2 份笔记（茶、水壶）。");
    expect(readSentence(all, words(en))).toBe("It read this item, its analysis, its deep read, your rules, your preference note, 2 of your notes (茶, 水壶).");
  });
});

describe("the line on what a question takes to the model service", () => {
  // What the core may give the assistant besides the item's own text is the contract's ThreadAnswer.read. Each of
  // those has its word in the line; a kind this table does not know fails here, so the line is looked at again.
  const named: Record<string, { zh: string; en: string }> = {
    analysis: { zh: "解读", en: "analysis" },
    deep_read: { zh: "精读", en: "deep read" },
    rules: { zh: "你的规则", en: "your rules" },
    preference: { zh: "偏好说明", en: "preference note" },
    notes: { zh: "笔记的摘录", en: "excerpts from your related notes" },
  };
  const contract = read("contract/openapi.yaml");
  const answer = contract.slice(contract.indexOf("\n    ThreadAnswer:"));
  const kinds = answer.match(/\n {8}read:[\s\S]*?\n {10}required: \[([^\]]+)\]/)?.[1].split(",").map((k) => k.trim());

  it("names the item, the earlier turns, and each thing the contract lets an answer be given", () => {
    expect(kinds).toEqual(Object.keys(named));
    for (const kind of kinds!) {
      expect(zh["ask.sent"], kind).toContain(named[kind].zh);
      expect(en["ask.sent"], kind).toContain(named[kind].en);
    }
    expect(zh["ask.sent"]).toContain("这一条");
    expect(zh["ask.sent"]).toContain("这段对话的前几轮");
    // One word for it in Chinese: "对话", not "问答" (web#260 c7562173968).
    for (const [key, text] of Object.entries(zh)) if (/^(ask|thread|chat)\./.test(key)) expect(text, key).not.toContain("问答");
    expect(en["ask.sent"]).toContain("this item");
    expect(en["ask.sent"]).toContain("the earlier turns of this conversation");
  });
});

describe("the words user experience settled (project#8 c7560043180)", () => {
  it("are in the dictionaries as given", () => {
    expect(zh["chat.kept"]).toBe("对话存在 KeepEssence 里，下次打开这一条可以接着聊。");
    expect(en["chat.kept"]).toBe("This conversation is kept in KeepEssence. Open this item again to pick it up where you left off.");
    expect(zh["ask.new_confirm"]).toBe("清掉关于这一条的对话？已经存成笔记的不受影响。");
    expect(en["ask.new_confirm"]).toBe("Clear the conversation about this item? Notes you saved are not affected.");
    expect(zh["account.data_out"]).toBe("里面没有：已经删除的条目、文件本身的内容，和你在条目里跟助手的对话。文件只列出名称、类型和大小，要到它所在的条目里单独下载。对话里想留的回答，先存成笔记，笔记在下载里。");
    expect(en["account.data_out"]).toBe(
      "It does not hold items that were already deleted, the contents of files, or your conversations with the assistant on an item. Files are listed by name, type and size; each one is downloaded separately from its own item. To keep an answer from a conversation, save it as a note first; notes are in the download.",
    );
    expect(zh["account.delete_what"]).toBe("这会删除你的账户和里面的一切：条目、解读、每日摘要、笔记、和助手的对话、文件、设备和助手。删除后不能恢复。");
    expect(en["account.delete_what"]).toBe("This deletes your account and everything in it: items, analyses, daily digests, notes, conversations with the assistant, files, devices and assistants. It cannot be undone.");
  });

  it("say that the old conversation is being deleted, and that it was not, as given (web#260 c7570253856)", () => {
    expect(zh["ask.clearing"]).toBe("正在清掉旧对话…");
    expect(en["ask.clearing"]).toBe("Clearing the old conversation…");
    expect(zh["ask.not_cleared"]).toBe("没清掉，旧对话还在。");
    expect(en["ask.not_cleared"]).toBe("Couldn't clear it. Your old conversation is still here.");
  });

  it("keep an answer with the same words as a pasted text is kept with", () => {
    expect(zh["ask.keep"]).toBe(zh["paste.save"]);
    expect(en["ask.keep"]).toBe(en["paste.save"]);
    expect(en["ask.keep"]).toBe("Save as a note");
  });

  it("have no sentence of the page's own for a question that got no answer, and none about a conversation kept in this browser", () => {
    const keys = Object.keys(zh);
    for (const key of ["ask.no_answer", "ask.kept.device", "ask.kept.core"]) expect(keys, key).not.toContain(key);
    // The old sentence ("…可以再问一次" / "…Ask again.") is in no dictionary, in no source file, in no case and not in the fake.
    const files = [...walk("src", [".ts", ".tsx"]), ...walk("e2e", [".ts"]), ...walk("dev", [".mjs"])].filter((f) => f !== "e2e/item-chat.spec.ts");
    for (const f of files) expect(read(f), f).not.toMatch(/可以再问一次|再问一次试试|Ask again\./);
    expect(read("e2e/item-chat.spec.ts").match(/可以再问一次/g)).toHaveLength(1);
  });
});

describe("the words user experience settled on the pictures (web#260 c7562173968)", () => {
  it("are in the dictionaries as given", () => {
    expect(zh["thread.open"]).toBe("聊聊这一条");
    expect(en["thread.open"]).toBe("Chat about this item");
    expect(zh["thread.continue"]).toBe("继续聊");
    expect(en["thread.continue"]).toBe("Continue chatting");
    expect(zh["thread.gone"]).toBe("这一条已经不在了。");
    expect(en["thread.gone"]).toBe("This item is no longer here.");
    expect(zh["thread.gone_back"]).toBe("‹ 回到今天");
    expect(en["thread.gone_back"]).toBe("‹ Back to Today");
    expect(zh["ask.sent"]).toBe("提问时，这一条（连同它的解读和精读）、这段对话的前几轮、你的规则和偏好说明（有的话）、有关笔记的摘录会发送给模型服务。");
  });

  it("the way in says 'continue' only when the core has said there is a turn; not known, it is the word for a first time", () => {
    expect(entryWord(undefined)).toBe("thread.open");
    expect(entryWord(null)).toBe("thread.open");
    expect(entryWord({ turns: [] })).toBe("thread.open");
    expect(entryWord({ turns: [turn("t1")] })).toBe("thread.continue");
    expect(entryWord({ turns: [turn("t1", "failed")] })).toBe("thread.continue");
  });
});

describe("the technical gate (project#8 c7557616380)", () => {
  const src = walk("src", [".ts", ".tsx"]);

  it("no request goes to the stateless question: nothing in src names an address ending in /ask, `api.ask` or `can_ask`", () => {
    for (const f of src) {
      const text = read(f);
      expect(text, f).not.toMatch(/\/ask\b(?!-)/);
      expect(text, f).not.toMatch(/\bapi\.ask\b|\bcan_ask\b/);
    }
  });

  it("the conversation's files write to no store of the browser: no localStorage, sessionStorage or indexedDB in them", () => {
    for (const f of ["src/pages/ItemThreadPage.tsx", "src/thread-turns.ts"]) expect(read(f), f).not.toMatch(/localStorage|sessionStorage|indexedDB/i);
    // And nowhere in src is a key of a kept conversation (the old `ke.chat.` keys), or the functions that cleared them.
    for (const f of src) expect(read(f), f).not.toMatch(/ke\.chat\.|deviceStore|storeFor|forgetKept|wipeKept/);
  });
});

describe("an answer's links", () => {
  it("are shown as their words and cannot be pressed; a note's links still can", async () => {
    const { Markdown } = await import("../src/markdown");
    const text = "See [the docs](https://example.com/docs) or https://example.com/more today.";
    const anchors = (node: any): any[] => (Array.isArray(node) ? node.flatMap(anchors) : node && typeof node === "object" ? [...(node.type === "a" ? [node] : []), ...anchors(node.props?.children)] : []);
    expect(anchors(Markdown({ text, links: false }))).toHaveLength(0);
    expect(JSON.stringify(Markdown({ text, links: false }))).toContain("the docs");
    expect(anchors(Markdown({ text })).map((a) => a.props.href)).toEqual(["https://example.com/docs", "https://example.com/more"]);
  });
});

// project#8 c7567717741 (2): a question whose request was cut or answered 502 is not "no answer". The conversation is
// read again, and again while it cannot be read, before the page says the request failed.
describe("a question's request failed: what is known of the question, and the conversation read again", () => {
  it("a request with no answer and a 5xx leave open what the core did; a 4xx is the core saying it did not take the question", () => {
    for (const status of [undefined, 0, 500, 502, 503, 504]) expect(unknownOutcome(status), String(status)).toBe(true);
    for (const status of [400, 401, 403, 404, 409, 413, 429]) expect(unknownOutcome(status), String(status)).toBe(false);
  });

  /** A clock that moves only when the reading pauses, and reads that answer as listed (an Error is a failed read). */
  const setup = (answers: (string | Error)[], more: { enough?: () => boolean; forMs?: number } = {}) => {
    let clock = 0;
    const log: string[] = [];
    const opts = {
      read: async () => {
        log.push(`read@${clock}`);
        const next = answers.shift() ?? new Error("502");
        if (next instanceof Error) throw next;
        return next;
      },
      gone: (err: unknown) => err instanceof Error && err.message === "404",
      enough: more.enough ?? (() => false),
      everyMs: 1000,
      forMs: more.forMs ?? 20_000,
      now: () => clock,
      pause: async (ms: number) => {
        clock += ms;
      },
    };
    return { opts, log, clock: () => clock };
  };

  it("the first read answers: that is what is returned, after one read", async () => {
    const { opts, log } = setup(["the conversation"]);
    expect(await readAgain(opts)).toBe("the conversation");
    expect(log).toEqual(["read@0"]);
  });

  it("reads that fail are made again a second apart, and the first that answers is returned", async () => {
    const { opts, log } = setup([new Error("502"), new Error("offline"), new Error("502"), "the conversation"]);
    expect(await readAgain(opts)).toBe("the conversation");
    expect(log).toEqual(["read@0", "read@1000", "read@2000", "read@3000"]);
  });

  it("nothing can be read: the last read starts twenty seconds after the first, and null is returned", async () => {
    const { opts, log, clock } = setup([]);
    expect(await readAgain(opts)).toBeNull();
    expect(log).toHaveLength(21);
    expect(log.at(-1)).toBe("read@20000");
    expect(clock()).toBe(20_000);
  });

  it("a read that says the item is gone ends it at once, the first read or a later one", async () => {
    const first = setup([new Error("404"), "the conversation"]);
    expect(await readAgain(first.opts)).toBe("gone");
    expect(first.log).toEqual(["read@0"]);
    const later = setup([new Error("502"), new Error("404"), "the conversation"]);
    expect(await readAgain(later.opts)).toBe("gone");
    expect(later.log).toEqual(["read@0", "read@1000"]);
  });

  it("no time given (a request the core refused): one read, and a failed one is not made again", async () => {
    const { opts, log } = setup([new Error("502"), "the conversation"], { forMs: 0 });
    expect(await readAgain(opts)).toBeNull();
    expect(log).toEqual(["read@0"]);
  });

  it("no use reading on (the page has the question, left, or is offline): no further read, asked after a failed read and after the pause", async () => {
    const atOnce = setup([new Error("502"), "the conversation"], { enough: () => true });
    expect(await readAgain(atOnce.opts)).toBeNull();
    expect(atOnce.log).toEqual(["read@0"]);
    // It becomes so during the pause after the second failed read.
    let asked = 0;
    const during = setup([new Error("502"), new Error("502"), "the conversation"], { enough: () => ++asked >= 4 });
    expect(await readAgain(during.opts)).toBeNull();
    expect(during.log).toEqual(["read@0", "read@1000"]);
  });
});
