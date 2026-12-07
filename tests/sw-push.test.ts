// What public/sw.js does with a push, and with a press on the notification it showed.
//
// The worker's side, without a browser: the file is loaded as it is served, into a stand-in for the worker's
// `self`. Its listeners are kept; what it shows, and what it does to the windows, is written down. A push is the
// text the push service delivers, read the way a browser's PushMessageData reads it. (The stand-in of
// e2e/push-resubscribe.spec.ts is the page's side: it never enters the worker.) What a real browser draws, and what
// a phone does with a long title, is not shown by this file.
//
// The stand-in is a browser too: it has a name for itself (`navigator.userAgent`) and holds a subscription. Left
// unsaid, it is Chrome on Android with a subscription at Google's push service.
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
/** The browser the worker runs in. */
interface Browser {
  /** What it calls itself; `null` when the worker has nothing to read a name from. */
  ua?: string | null;
  /** The address of the subscription it holds; `null` when it holds none. */
  endpoint?: string | null;
  /** What fails when the worker comes to it. Without `pushManager` there is nothing to ask for the subscription. */
  fails?: ("pushManager" | "getSubscription" | "matchAll" | "showNotification")[];
}

const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const AT_GOOGLE = "https://fcm.googleapis.com/fcm/send/an-id";

function worker(windows: Win[] = [], { ua = CHROME_ANDROID, endpoint = AT_GOOGLE, fails = [] }: Browser = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: Shown[] = [];
  /** What the worker did besides showing, in order. Windows go by their place in `windows`. */
  const did: string[] = [];
  /** The same, with what it read and when it showed in between: `read subscription`, `read windows`, `show`. */
  const order: string[] = [];
  const act = (line: string) => void (did.push(line), order.push(line));
  const step = (name: string, fail: NonNullable<Browser["fails"]>[number]) => {
    order.push(name);
    if (fails.includes(fail)) throw new Error(`${fail} failed`);
  };
  const clients = windows.map((w, n) => ({
    ...w,
    postMessage: (m: { type: string; url?: string }) => act(["post", n, m.type, m.url].filter((x) => x !== undefined).join(" ")),
    focus: async () => act(`focus ${n}`),
  }));
  const pushManager = {
    getSubscription: async () => {
      step("read subscription", "getSubscription");
      return endpoint === null ? null : { endpoint };
    },
  };
  const self = {
    location: { origin: "https://app.example" },
    ...(ua === null ? {} : { navigator: { userAgent: ua } }),
    addEventListener: (type: string, listener: (event: unknown) => void) => void listeners.set(type, listener),
    skipWaiting: () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => {
        step("read windows", "matchAll");
        return clients;
      },
      openWindow: async (url: string) => act(`open ${url}`),
    },
    registration: {
      showNotification: async (title: unknown, options: Shown["options"]) => {
        step("show", "showNotification");
        shown.push({ title, options });
      },
      ...(fails.includes("pushManager") ? {} : { pushManager }),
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
    order,
    /** A push with this payload: an object goes as JSON (what the core sends), a string as it is, `null` is a push that carries nothing. */
    push: (payload: object | string | null) => {
      if (payload === null) return hand("push", { data: null });
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      return hand("push", { data: { json: () => JSON.parse(text) as unknown, text: () => text } });
    },
    /** A press on a notification the worker showed. */
    press: (n: Shown) => hand("notificationclick", { notification: { data: n.options.data, close: () => act("close") } }),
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

// Which browsers may let a push pass without a notification, and which show one for every push (2026-12-07).
// Apple's push service takes a subscription back when a push shows nothing. The names are what these browsers send;
// none of this was run on an iPhone or in Safari.
const AT_MOZILLA = "https://updates.push.services.mozilla.com/wpush/v2/an-id";
const AT_APPLE = "https://web.push.apple.com/an-id";
const IPHONE_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

/** Chrome's family and Firefox: [who, what it calls itself, where its subscription is]. */
const QUIET: [string, string, string][] = [
  ["Chrome on Android", CHROME_ANDROID, AT_GOOGLE],
  ["Chrome on a computer", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", AT_GOOGLE],
  ["Samsung Internet", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36", AT_GOOGLE],
  ["Edge", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "https://wns2-sg2p.notify.windows.com/w/?token=an-id"],
  ["a name with Chromium/ and no Chrome/", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/131.0.0.0 Safari/537.36", AT_GOOGLE],
  ["Firefox on a computer", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0", AT_MOZILLA],
  ["Firefox on Android", "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0", AT_MOZILLA],
];
/** Everyone else: [who, what it calls itself]. Chrome and Firefox on an iPhone are Apple's engine under another name. */
const ALWAYS: [string, string | null][] = [
  ["the copy on an iPhone's main screen", IPHONE_APP],
  ["Safari on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"],
  ["Safari on a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"],
  ["Chrome on an iPhone (CriOS/)", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"],
  ["Firefox on an iPhone (FxiOS/)", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15"],
  ["a name with Firefox/ and no Gecko/", "Mozilla/5.0 (Mobile; rv:133.0) Firefox/133.0"],
  ["a name with Gecko/ and no Firefox/", "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 SomethingElse/1.0"],
  ["a name nobody knows", "SomeBrowser/1.0"],
  ["an empty name", ""],
  ["no name to read", null],
];
/** A notification of the title alone. A press on it opens Today. */
const BARE = { ...REST, body: "", data: { url: "/" } };

describe("Chrome's family and Firefox: as before", () => {
  it.each(QUIET)("%s, the page in front: nothing is shown, the page is told to refresh", async (_, ua, endpoint) => {
    const w = worker([BEHIND, IN_FRONT], { ua, endpoint });
    await w.push(ONE);
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 1 refresh"]);
  });

  it.each(QUIET)("%s, the page behind or none open: the sentence is shown", async (_, ua, endpoint) => {
    for (const windows of [[BEHIND], []]) {
      const w = worker(windows, { ua, endpoint });
      await w.push(ONE);
      expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
      expect(w.did).toEqual([]);
    }
  });

  it.each(QUIET)("%s, a push without a sentence: nothing is shown", async (_, ua, endpoint) => {
    for (const payload of [{ count: 1, item_id: "itm_1", kind: "analysis" }, { title: TITLE }, "", null]) {
      const w = worker([], { ua, endpoint });
      await w.push(payload);
      expect(w.shown).toEqual([]);
    }
  });

  it("one read is new, of the subscription, at the start; the windows are still read before anything is shown", async () => {
    const w = worker([BEHIND]);
    await w.push(ONE);
    expect(w.order).toEqual(["read subscription", "read windows", "show"]);
  });
});

describe("every other browser shows a notification for each push", () => {
  it.each(ALWAYS)("%s, the page in front: the sentence is shown, and the page is told to refresh", async (_, ua) => {
    // The subscription is at Google's: here the name alone must say "show". At Apple's the host would say it for any name.
    const w = worker([BEHIND, IN_FRONT], { ua, endpoint: AT_GOOGLE });
    await w.push(ONE);
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
    expect(w.did).toEqual(["post 1 refresh"]);
  });

  it.each(ALWAYS)("%s, the page behind or none open: the sentence is shown, as everywhere", async (_, ua) => {
    for (const windows of [[BEHIND], []]) {
      const w = worker(windows, { ua, endpoint: AT_APPLE });
      await w.push(ONE);
      expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
      expect(w.did).toEqual([]);
    }
  });

  it("shows first: the windows are read after it, and the subscription is not asked for", async () => {
    const w = worker([IN_FRONT], { ua: IPHONE_APP, endpoint: AT_APPLE });
    await w.push(ONE);
    expect(w.order).toEqual(["show", "read windows", "post 0 refresh"]);
  });

  it("still shows when the windows cannot be read", async () => {
    const w = worker([IN_FRONT], { ua: IPHONE_APP, endpoint: AT_APPLE, fails: ["matchAll"] });
    await w.push(ONE);
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
    expect(w.did).toEqual([]);
  });

  it.each([
    ["the core's fields without a sentence", { count: 1, item_id: "itm_1", kind: "analysis" }, "KeepEssence"],
    ["a title without a sentence", { title: TITLE, item_id: "itm_1" }, TITLE],
    ["an empty text", "", "KeepEssence"],
    ["nothing at all", null, "KeepEssence"],
    ["JSON that is no object", "null", "KeepEssence"],
  ])("a push without a sentence shows the title alone, and a press opens Today: %s", async (_, payload, title) => {
    const w = worker([], { ua: IPHONE_APP, endpoint: AT_APPLE });
    await w.push(payload);
    expect(w.shown).toEqual([{ title, options: BARE }]);
    await w.press(w.shown[0]);
    expect(w.did).toEqual(["close", "open /"]);
  });

  it("the title line and the press are as everywhere", async () => {
    const w = worker([BEHIND], { ua: IPHONE_APP, endpoint: AT_APPLE });
    await w.push({ ...ONE, title: TITLE });
    expect(w.shown).toEqual([{ title: TITLE, options: REST }]);
    await w.press(w.shown[0]);
    expect(w.did).toEqual(["close", "focus 0", "post 0 open /item/itm_1"]);
  });

  it("a notification the browser will not show does not keep the page in front from being told", async () => {
    const w = worker([IN_FRONT], { ua: IPHONE_APP, endpoint: AT_APPLE, fails: ["showNotification"] });
    await expect(w.push(ONE)).rejects.toThrow("showNotification failed");
    expect(w.did).toEqual(["post 0 refresh"]);
  });
});

describe("a subscription with Apple shows for each push, whatever the browser calls itself", () => {
  it.each(["https://web.push.apple.com/an-id", "https://api.sandbox.push.apple.com/an-id", "https://push.apple.com/an-id"])(
    "Chrome's name, the page in front, the subscription at %s: shown, and the page is told to refresh",
    async (endpoint) => {
      const w = worker([IN_FRONT], { endpoint });
      await w.push(ONE);
      expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
      expect(w.order).toEqual(["read subscription", "show", "read windows", "post 0 refresh"]);
    },
  );

  it("Firefox's name too, and without a sentence it is the title alone", async () => {
    const w = worker([IN_FRONT], { ua: QUIET[5][1], endpoint: AT_APPLE });
    await w.push({ count: 1, item_id: "itm_1", kind: "analysis" });
    expect(w.shown).toEqual([{ title: "KeepEssence", options: BARE }]);
    expect(w.did).toEqual(["post 0 refresh"]);
  });

  it.each([
    ["Apple's name is not the end of the host", "https://push.apple.com.example.net/an-id"],
    ["Apple's name is in the path", "https://example.net/web.push.apple.com/an-id"],
    ["it is no address", "web.push.apple.com"],
    ["there is no subscription", null],
  ])("Chrome's name goes by the name alone when %s", async (_, endpoint) => {
    const w = worker([IN_FRONT], { endpoint });
    await w.push(ONE);
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 0 refresh"]);
  });

  it.each(["pushManager", "getSubscription"] as const)("Chrome's name goes by the name alone when the subscription cannot be read: %s", async (fail) => {
    const w = worker([IN_FRONT], { endpoint: AT_APPLE, fails: [fail] });
    await w.push(ONE);
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 0 refresh"]);
  });
});
