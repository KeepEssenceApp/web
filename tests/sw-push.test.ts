// What public/sw.js does with a push, and with a press on the notification it showed.
//
// The worker's side, without a browser: the file is loaded as it is served, into a stand-in for the worker's
// `self`. Its listeners are kept; what it shows, and what it does to the windows, is written down. A push is the
// text the push service delivers, read the way a browser's PushMessageData reads it. (The stand-in of
// e2e/push-resubscribe.spec.ts is the page's side: it never enters the worker.) What a real browser draws, and what
// a phone does with a long title, is not shown by this file.
import { describe, expect, it } from "vitest";
import { read } from "./helpers";

interface Shown {
  title: unknown;
  options: { body: string; icon: string; tag: string; data: { url: string } };
}
interface Win {
  visibilityState: "visible" | "hidden";
  focused: boolean;
}

function worker(windows: Win[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: Shown[] = [];
  /** What the worker did besides showing, in order. Windows go by their place in `windows`. */
  const did: string[] = [];
  const clients = windows.map((w, n) => ({
    ...w,
    postMessage: (m: { type: string; url?: string }) => void did.push(["post", n, m.type, m.url].filter((x) => x !== undefined).join(" ")),
    focus: async () => void did.push(`focus ${n}`),
  }));
  const self = {
    location: { origin: "https://app.example" },
    addEventListener: (type: string, listener: (event: unknown) => void) => void listeners.set(type, listener),
    skipWaiting: () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => clients,
      openWindow: async (url: string) => void did.push(`open ${url}`),
    },
    registration: {
      showNotification: async (title: unknown, options: Shown["options"]) => void shown.push({ title, options }),
    },
  };
  new Function("self", read("public/sw.js"))(self);

  /** Hands the worker an event, and waits for all it told the browser to wait for. */
  const hand = async (type: string, event: object) => {
    const waited: Promise<unknown>[] = [];
    listeners.get(type)!({ ...event, waitUntil: (p: Promise<unknown>) => void waited.push(p) });
    await Promise.all(waited);
  };
  return {
    shown,
    did,
    /** A push with this payload: an object goes as JSON (what the core sends), a string as it is. */
    push: (payload: object | string) => {
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      return hand("push", { data: { json: () => JSON.parse(text) as unknown, text: () => text } });
    },
    /** A press on a notification the worker showed. */
    press: (n: Shown) => hand("notificationclick", { notification: { data: n.options.data, close: () => void did.push("close") } }),
  };
}

const SENTENCE = "解读好了，可以去看。";
/** What the core sends for one item, and for several. */
const ONE = { body: SENTENCE, count: 1, item_id: "itm_1", kind: "analysis" };
const SEVERAL = { body: "2 条的解读好了，可以去看。", count: 2, item_id: null, kind: "analysis" };
const TITLE = "一篇很长的文章：它的标题";
/** Everything but the title line, for the one item. */
const REST = { body: SENTENCE, icon: "/icons/icon-512.png", tag: "ke-ready", data: { url: "/item/itm_1" } };
const IN_FRONT: Win = { visibilityState: "visible", focused: true };
const BEHIND: Win = { visibilityState: "hidden", focused: false };

describe("the notification's title line", () => {
  it("is the payload's `title` when there is one", async () => {
    const w = worker();
    await w.push({ ...ONE, title: TITLE });
    expect(w.shown).toEqual([{ title: TITLE, options: REST }]);
  });

  it("is KeepEssence when the payload has none: a core from before this, or several items", async () => {
    const w = worker();
    await w.push(ONE);
    await w.push(SEVERAL);
    expect(w.shown).toEqual([
      { title: "KeepEssence", options: REST },
      { title: "KeepEssence", options: { ...REST, body: SEVERAL.body, data: { url: "/" } } },
    ]);
  });

  it.each([
    ["an empty string", ""],
    ["spaces only", " 　\n"],
  ])("is KeepEssence when `title` is %s", async (_, title) => {
    const w = worker();
    await w.push({ ...ONE, title });
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
  });

  it.each([
    ["null", null],
    ["a number", 7],
    ["zero", 0],
    ["true", true],
    ["a list", [TITLE]],
    ["an object", { zh: TITLE }],
  ])("is KeepEssence when `title` is not a string: %s", async (_, title) => {
    const w = worker();
    await w.push({ ...ONE, title });
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
  });

  it("is KeepEssence over a payload that is not JSON, whose text is the sentence", async () => {
    const w = worker();
    await w.push(SENTENCE);
    expect(w.shown).toEqual([{ title: "KeepEssence", options: { ...REST, data: { url: "/" } } }]);
  });
});

describe("a title changes nothing else", () => {
  it("shows nothing for a title that comes without a sentence", async () => {
    const w = worker();
    await w.push({ title: TITLE, count: 1, item_id: "itm_1", kind: "analysis" });
    expect(w.shown).toEqual([]);
  });

  it("shows nothing while the page is in front: the page is told to refresh", async () => {
    const w = worker([BEHIND, IN_FRONT]);
    await w.push({ ...ONE, title: TITLE });
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 1 refresh"]);
  });

  it("shows it when the only page is behind", async () => {
    const w = worker([BEHIND]);
    await w.push({ ...ONE, title: TITLE });
    expect(w.shown).toEqual([{ title: TITLE, options: REST }]);
    expect(w.did).toEqual([]);
  });

  it("a press closes it and, with a page open, brings that page forward and tells it where to go", async () => {
    const w = worker([BEHIND]);
    await w.push({ ...ONE, title: TITLE });
    await w.press(w.shown[0]);
    expect(w.did).toEqual(["close", "focus 0", "post 0 open /item/itm_1"]);
  });

  it("a press closes it and, with no page open, opens one there", async () => {
    const w = worker();
    await w.push({ ...ONE, title: TITLE });
    await w.press(w.shown[0]);
    expect(w.did).toEqual(["close", "open /item/itm_1"]);
  });
});
