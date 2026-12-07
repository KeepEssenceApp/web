// What public/sw.js does with a push, and with a press on the notification it showed.
//
// The worker's side, without a browser: the file is loaded as it is served, into a stand-in for the worker's
// `self`. Its listeners are kept; what it shows, and what it does to the windows, is written down. A push is the
// text the push service delivers, read the way a browser's PushMessageData reads it. (The stand-in of
// e2e/push-resubscribe.spec.ts is the page's side: it never enters the worker.) What a real browser draws, and what
// a phone does with a long title, is not shown by this file.
//
// The stand-in is a browser too: it has a name for itself (`navigator.userAgent`) and holds a subscription. Left
// unsaid, it is Chrome on Android with a subscription at Google's push service. It keeps what was shown, as the
// system's notification tray does (`tray`), until it is pressed, swiped away or closed by the worker; like Chrome,
// it puts a new notification in the place of a kept one with the same `tag`, unless told that it does not go by
// `tag` (Safari).
import { describe, expect, it, vi } from "vitest";
import { read } from "./helpers";

interface Shown {
  title: unknown;
  options: { body: string; icon: string; tag: string; renotify: boolean; data: { url: string; kind?: string } };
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
  /**
   * What fails when the worker comes to it. Without `pushManager` there is nothing to ask for the subscription, and
   * without `notifications` nothing to ask for what is kept (`getNotifications` is not there); `close`: a kept
   * notification that will not close.
   */
  fails?: ("pushManager" | "getSubscription" | "matchAll" | "showNotification" | "notifications" | "getNotifications" | "close")[];
  /** What the browser never answers. */
  hangs?: ("getSubscription" | "getNotifications")[];
  /** The list of what is kept is handed over only so many milliseconds after the worker asked for it. */
  late?: number;
  /** False: a kept notification with the same `tag` is not replaced by a new one (Safari). */
  byTag?: boolean;
}

const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const AT_GOOGLE = "https://fcm.googleapis.com/fcm/send/an-id";

function worker(windows: Win[] = [], { ua = CHROME_ANDROID, endpoint = AT_GOOGLE, fails = [], hangs = [], late = 0, byTag = true }: Browser = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: Shown[] = [];
  /** What is kept where the system keeps notifications, oldest first. */
  const tray: Shown[] = [];
  const leave = (n: Shown) => void (tray.includes(n) && tray.splice(tray.indexOf(n), 1));
  const never = new Promise<never>(() => undefined);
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
      if (hangs.includes("getSubscription")) return never;
      return endpoint === null ? null : { endpoint };
    },
  };
  const getNotifications = async () => {
    step("read kept", "getNotifications");
    if (hangs.includes("getNotifications")) return never;
    // What is kept at the moment the worker asks.
    const kept = tray.map((n) => ({
      // A browser that does not go by `tag` is not relied on to hand it back either.
      tag: byTag ? n.options.tag : "",
      data: n.options.data,
      close: () => {
        // The one that will not close is the oldest that is kept; the others close.
        if (fails.includes("close") && n === tray[0]) throw new Error("close failed");
        act(`put away ${shown.indexOf(n)}`);
        leave(n);
      },
    }));
    if (late) await new Promise((handed) => setTimeout(handed, late));
    return kept;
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
        const n = { title, options };
        shown.push(n);
        if (byTag) for (const kept of tray.filter((k) => k.options.tag === options.tag)) leave(kept);
        tray.push(n);
      },
      ...(fails.includes("pushManager") ? {} : { pushManager }),
      ...(fails.includes("notifications") ? {} : { getNotifications }),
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
    tray,
    did,
    order,
    /** A push with this payload: an object goes as JSON (what the core sends), a string as it is, `null` is a push that carries nothing. */
    push: (payload: object | string | null) => {
      if (payload === null) return hand("push", { data: null });
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      return hand("push", { data: { json: () => JSON.parse(text) as unknown, text: () => text } });
    },
    /** A press on a notification the worker showed. */
    press: (n: Shown) => hand("notificationclick", { notification: { data: n.options.data, close: () => void (act("close"), leave(n)) } }),
    /** The user swipes a notification away: the worker is not told. */
    swipe: leave,
  };
}

const SENTENCE = "解读好了，可以去看。";
/** What the core sends for one item, and for several. */
const ONE = { body: SENTENCE, count: 1, item_id: "itm_1", kind: "analysis" };
const SEVERAL = { body: "2 条的解读好了，可以去看。", count: 2, item_id: null, kind: "analysis" };
const TITLE = "一篇很长的文章：它的标题";
/** Everything but the title line: the sentence, where a press leads, and the kind the push named (one of the core's three). */
const rest = (body: string, url: string, kind?: string) => ({ body, icon: "/icons/icon-512.png", tag: kind ? `ke-${kind}` : "ke-ready", renotify: true, data: { url, kind } });
/** The same for the one item. */
const REST = rest(SENTENCE, "/item/itm_1", "analysis");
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
      { title: "KeepEssence", options: rest(SEVERAL.body, "/", "analysis") },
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
    expect(w.shown).toEqual([{ title: "KeepEssence", options: rest(SENTENCE, "/") }]);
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
  ["a name with Firefox/ whose only Gecko is `like Gecko`", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Firefox/133.0"],
  ["a name with Gecko/ and no Firefox/", "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 SomethingElse/1.0"],
  ["a name nobody knows", "SomeBrowser/1.0"],
  ["an empty name", ""],
  ["no name to read", null],
];
/** A notification of the title alone. A press on it opens Today. `kind`: the kind the push named, when it named one of the three. */
const bare = (kind?: string) => rest("", "/", kind);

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
    expect(w.order).toEqual(["read subscription", "read windows", "read kept", "show"]);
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
    expect(w.order).toEqual(["read kept", "show", "read windows", "post 0 refresh"]);
  });

  it("still shows when the windows cannot be read", async () => {
    const w = worker([IN_FRONT], { ua: IPHONE_APP, endpoint: AT_APPLE, fails: ["matchAll"] });
    await w.push(ONE);
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
    expect(w.did).toEqual([]);
  });

  it.each([
    ["the core's fields without a sentence", { count: 1, item_id: "itm_1", kind: "analysis" }, "KeepEssence", "analysis"],
    ["a title without a sentence", { title: TITLE, item_id: "itm_1" }, TITLE, undefined],
    ["an empty text", "", "KeepEssence", undefined],
    ["nothing at all", null, "KeepEssence", undefined],
    ["JSON that is no object", "null", "KeepEssence", undefined],
  ])("a push without a sentence shows the title alone, and a press opens Today: %s", async (_, payload, title, kind) => {
    const w = worker([], { ua: IPHONE_APP, endpoint: AT_APPLE });
    await w.push(payload);
    expect(w.shown).toEqual([{ title, options: bare(kind) }]);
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
      expect(w.order).toEqual(["read subscription", "read kept", "show", "read windows", "post 0 refresh"]);
    },
  );

  it("Firefox's name too, and without a sentence it is the title alone", async () => {
    const w = worker([IN_FRONT], { ua: QUIET[5][1], endpoint: AT_APPLE });
    await w.push({ count: 1, item_id: "itm_1", kind: "analysis" });
    expect(w.shown).toEqual([{ title: "KeepEssence", options: bare("analysis") }]);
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

// A read the browser never answers (2026-12-07). The worker waits two seconds for it, then goes on as if it had failed.
describe("a subscription the browser never hands over is one that cannot be read, after two seconds", () => {
  /** A push, and how it stood a moment before the two seconds were over. */
  const late = async (windows: Win[]) => {
    vi.useFakeTimers();
    try {
      const w = worker(windows, { hangs: ["getSubscription"] });
      const done = w.push(ONE);
      await vi.advanceTimersByTimeAsync(1999);
      const before = { shown: [...w.shown], did: [...w.did] };
      await vi.advanceTimersByTimeAsync(1);
      await done;
      return { w, before };
    } finally {
      vi.useRealTimers();
    }
  };

  it("Chrome's name, the page behind: the sentence is shown once the two seconds are over, not before", async () => {
    const { w, before } = await late([BEHIND]);
    expect(before).toEqual({ shown: [], did: [] });
    expect(w.shown).toEqual([{ title: "KeepEssence", options: REST }]);
    expect(w.order).toEqual(["read subscription", "read windows", "read kept", "show"]);
  });

  it("Chrome's name, the page in front: nothing is shown, the page is told to refresh once", async () => {
    const { w, before } = await late([IN_FRONT]);
    expect(before).toEqual({ shown: [], did: [] });
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 0 refresh"]);
  });

  it("a subscription that is handed over leaves no clock running", async () => {
    vi.useFakeTimers();
    try {
      const w = worker([BEHIND]);
      await w.push(ONE);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// One notification of a kind (2026-12-07). The core sends three kinds. A push for one item comes in that item's own
// shape; when more of its kind are unread on Today it also carries the sentence for all of them (`all`, with the
// number Today shows). The worker shows that sentence in place of the item's own only when a notification of the same
// kind is still kept, and puts the kept one away: one stays, and it says how many.
const ALL = { body: "3 条解读好了。", count: 3 };
/** One item, just analysed, while two more of its group are unread: its own shape, and the sentence for the three. */
const ONE_OF_THREE = { title: "解读好了", body: "第三篇文章的标题", count: 1, item_id: "itm_3", kind: "analysis", all: ALL };
/** The same item's own shape, as it is shown. */
const ITS_OWN = { title: "解读好了", options: rest("第三篇文章的标题", "/item/itm_3", "analysis") };
/** The sentence for all of them, as it is shown: under no heading line, and a press opens Today. */
const FOR_ALL = { title: "KeepEssence", options: rest(ALL.body, "/", "analysis") };
const UNREADABLE = { title: "没读出来，存下的还在", body: "打不开的那一页", count: 1, item_id: "itm_8", kind: "unreadable" };
const UNREADABLE_ALL = { body: "2 条没读出来，存下的还在。", count: 2 };
const DEEP_READ = { title: "精读好了", body: "一份很长的报告", count: 1, item_id: "itm_5", kind: "deep_read" };
const SAFARI: Browser = { ua: IPHONE_APP, endpoint: AT_APPLE, byTag: false };

describe("one notification of a kind stays, and it says how many", () => {
  it.each([
    ["Chrome", {}],
    ["a browser that does not go by `tag` (Safari)", SAFARI],
  ])("one of the kind is kept and the push carries `all`: one is left, with the sentence for all; a press opens Today (%s)", async (_, browser) => {
    const w = worker([], browser);
    await w.push({ ...ONE, title: "解读好了" });
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([FOR_ALL]);
    expect(w.did).toEqual(["put away 0"]);
    await w.press(w.tray[0]);
    expect(w.did).toEqual(["put away 0", "close", "open /"]);
    expect(w.tray).toEqual([]);
  });

  it("the kept one is put away before the new one is shown", async () => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.push(ONE_OF_THREE);
    expect(w.order).toEqual(["read kept", "show", "read windows", "read kept", "put away 0", "show", "read windows"]);
  });

  it.each([
    ["Chrome", {}],
    ["Safari", SAFARI],
  ])("what is kept is of another kind: both stay, and the new one is in its own shape (%s)", async (_, browser) => {
    const w = worker([], browser);
    await w.push(DEEP_READ);
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([{ title: "精读好了", options: rest("一份很长的报告", "/item/itm_5", "deep_read") }, ITS_OWN]);
    expect(w.did).toEqual([]);
    await w.press(w.tray[1]);
    expect(w.did).toEqual(["close", "open /item/itm_3"]);
  });

  it("nothing is kept: the item's own shape, whatever `all` says", async () => {
    const w = worker();
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([ITS_OWN]);
  });

  it("the kept one was swiped away: the next is in its own shape again", async () => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    w.swipe(w.tray[0]);
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([ITS_OWN]);
    expect(w.did).toEqual([]);
  });

  it("the kept one was pressed: the next is in its own shape again", async () => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.press(w.tray[0]);
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([ITS_OWN]);
  });

  it.each([
    ["Chrome", {}],
    ["Safari", SAFARI],
  ])("one is kept and the push carries no `all` (several at once, or a core from before): one is left, with the push's own sentence (%s)", async (_, browser) => {
    const w = worker([], browser);
    await w.push(ONE);
    await w.push(SEVERAL);
    expect(w.tray).toEqual([{ title: "KeepEssence", options: rest(SEVERAL.body, "/", "analysis") }]);
  });

  it.each([
    ["no `body`", { count: 3 }],
    ["an empty `body`", { body: "", count: 3 }],
    ["a `body` of spaces", { body: " 　\n", count: 3 }],
    ["a `body` that is not a string", { body: 3, count: 3 }],
    ["a string", ALL.body],
    ["null", null],
    ["a number", 3],
    ["a list", [ALL.body]],
  ])("an `all` without a sentence is no `all`: the item's own shape, and still one is left (`all` is %s)", async (_, all) => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.push({ ...ONE_OF_THREE, all });
    expect(w.tray).toEqual([ITS_OWN]);
    expect(w.did).toEqual(["put away 0"]);
  });

  it("several are kept (a worker from before left them, or one would not close): all are put away, one is left", async () => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.push(DEEP_READ);
    w.tray.push({ title: "KeepEssence", options: rest("更早的一条", "/item/itm_0", "analysis") });
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([{ title: "精读好了", options: rest("一份很长的报告", "/item/itm_5", "deep_read") }, FOR_ALL]);
  });

  it("each of the three kinds has a place of its own: three stay side by side", async () => {
    for (const browser of [{}, SAFARI]) {
      const w = worker([], browser);
      await w.push(ONE);
      await w.push(UNREADABLE);
      await w.push(DEEP_READ);
      expect(w.tray.map((n) => n.options.tag)).toEqual(["ke-analysis", "ke-unreadable", "ke-deep_read"]);
      expect(w.did).toEqual([]);
    }
  });

  it("every notification asks to be announced again when it takes another's place", async () => {
    // A browser that shows something for every push, so that the push that carries nothing is among them.
    const w = worker([], SAFARI);
    for (const payload of [ONE, UNREADABLE, DEEP_READ, SENTENCE, null, { body: SENTENCE, kind: "mixed" }]) await w.push(payload);
    expect(w.shown.map((n) => n.options.renotify)).toEqual([true, true, true, true, true, true]);
    // Without a tag `renotify` is refused by the browser: there is always one.
    for (const n of w.shown) expect(n.options.tag).toMatch(/^ke-/);
  });
});

describe("what could not be read: a press that does not open one item opens Today at that part", () => {
  it("one item: its own shape, and a press opens it", async () => {
    const w = worker();
    await w.push(UNREADABLE);
    expect(w.tray).toEqual([{ title: UNREADABLE.title, options: rest(UNREADABLE.body, "/item/itm_8", "unreadable") }]);
  });

  it("several at once (no item is named): a press opens Today at that part", async () => {
    const w = worker([BEHIND]);
    await w.push({ body: UNREADABLE_ALL.body, count: 2, item_id: null, kind: "unreadable" });
    expect(w.tray).toEqual([{ title: "KeepEssence", options: rest(UNREADABLE_ALL.body, "/?part=unreadable", "unreadable") }]);
    await w.press(w.tray[0]);
    expect(w.did).toEqual(["close", "focus 0", "post 0 open /?part=unreadable"]);
  });

  it("one is kept and the push carries `all`: one is left, with the sentence for all; a press opens Today at that part", async () => {
    const w = worker([], SAFARI);
    await w.push(UNREADABLE);
    await w.push({ ...UNREADABLE, item_id: "itm_9", all: UNREADABLE_ALL });
    expect(w.tray).toEqual([{ title: "KeepEssence", options: rest(UNREADABLE_ALL.body, "/?part=unreadable", "unreadable") }]);
    await w.press(w.tray[0]);
    expect(w.did).toEqual(["put away 0", "close", "open /?part=unreadable"]);
  });

  it("a kept analysis is not of its kind: both stay", async () => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.push({ ...UNREADABLE, all: UNREADABLE_ALL });
    expect(w.tray.map((n) => n.title)).toEqual(["KeepEssence", UNREADABLE.title]);
    expect(w.did).toEqual([]);
  });

  it("the other kinds open plain Today when no item is named", async () => {
    const w = worker();
    await w.push({ body: "2 条精读好了。", count: 2, item_id: null, kind: "deep_read" });
    expect(w.tray[0].options.data).toEqual({ url: "/", kind: "deep_read" });
  });
});

describe("a notification is never left out because of what is kept", () => {
  it.each<[string, Browser]>([
    ["the browser has no list of what is kept", { fails: ["notifications"] }],
    ["the list cannot be read", { fails: ["getNotifications"] }],
  ])("%s: the push is shown in its own shape; a browser that goes by `tag` still keeps one", async (_, fails) => {
    for (const [browser, left] of [[{}, 1], [SAFARI, 2]] as const) {
      const w = worker([], { ...browser, ...fails });
      await w.push(ONE);
      await w.push(ONE_OF_THREE);
      expect(w.shown[1]).toEqual(ITS_OWN);
      expect(w.tray).toHaveLength(left);
      expect(w.did).toEqual([]);
    }
  });

  it.each([
    ["Chrome, the page behind", [BEHIND], {}],
    ["Safari", [], SAFARI],
  ] as [string, Win[], Browser][])("the list is never handed over: the push is shown in its own shape once two seconds are over (%s)", async (_, windows, browser) => {
    vi.useFakeTimers();
    try {
      const w = worker(windows, { ...browser, hangs: ["getNotifications"] });
      const done = w.push(ONE_OF_THREE);
      await vi.advanceTimersByTimeAsync(1999);
      expect(w.shown).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      await done;
      expect(w.shown).toEqual([ITS_OWN]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // cto, 2026-12-07: once the two seconds are over the push goes on as if the list could not be read, and a list that
  // is handed over after that is not gone through any more: nothing is closed by it. Otherwise the one just shown,
  // or one the user is looking at, would be taken away a moment later.
  it.each([
    ["Chrome", {}, 1],
    ["Safari", SAFARI, 2],
  ] as [string, Browser, number][])("the list is handed over after the two seconds: nothing of it is closed any more (%s)", async (_, browser, left) => {
    vi.useFakeTimers();
    try {
      const w = worker([], { ...browser, late: 3000 });
      // One of the kind is kept, shown by this worker before.
      const kept = { title: "解读好了", options: rest("更早的一篇", "/item/itm_0", "analysis") };
      w.tray.push(kept);
      const done = w.push(ONE_OF_THREE);
      await vi.advanceTimersByTimeAsync(2000);
      await done;
      // As if nothing were kept: the push's own shape. A browser that goes by `tag` has put it in the kept one's place.
      expect(w.shown).toEqual([ITS_OWN]);
      expect(w.did).toEqual([]);
      const then = [...w.tray];
      expect(then).toHaveLength(left);
      // A second later the browser hands the list over, with the kept one in it.
      await vi.advanceTimersByTimeAsync(1000);
      expect(w.did).toEqual([]);
      expect(w.tray).toEqual(then);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a kept one that will not close: the push is shown, with the sentence for all (one of its kind is there)", async () => {
    const w = worker([], { ...SAFARI, fails: ["close"] });
    await w.push(ONE);
    await w.push(ONE_OF_THREE);
    expect(w.shown[1]).toEqual(FOR_ALL);
    expect(w.tray).toHaveLength(2);
  });

  it("one of several kept ones will not close: the others are put away all the same", async () => {
    const w = worker([], { ...SAFARI, fails: ["close"] });
    await w.push(ONE);
    w.tray.push({ title: "KeepEssence", options: rest("更早的一条", "/item/itm_0", "analysis") });
    await w.push(ONE_OF_THREE);
    // The oldest stays, the other is gone, and the new one stands for all of them.
    expect(w.tray.map((n) => n.options.body)).toEqual([SENTENCE, ALL.body]);
  });

  it("the browser will not show it: what was kept is put away all the same, and the page in front is told", async () => {
    const fails: Browser["fails"] = [];
    const w = worker([IN_FRONT], { ...SAFARI, fails });
    await w.push(ONE);
    fails.push("showNotification");
    await expect(w.push(ONE_OF_THREE)).rejects.toThrow("showNotification failed");
    expect(w.did).toEqual(["post 0 refresh", "put away 0", "post 0 refresh"]);
    expect(w.tray).toEqual([]);
  });
});

describe("what is not of the three kinds, and what is not this worker's, is left as it was", () => {
  it.each([
    ["a kind from before (`mixed`)", { body: SENTENCE, count: 2, item_id: null, kind: "mixed" }],
    ["no kind", { body: SENTENCE }],
    ["a kind that is no string", { body: SENTENCE, kind: 3 }],
    ["a kind nobody knows", { body: SENTENCE, kind: "digest" }],
    ["a push that is not JSON", SENTENCE],
  ])("%s: the one tag from before, no kind written into it, and what is kept is not read", async (_, payload) => {
    const w = worker([], SAFARI);
    await w.push(ONE);
    await w.push(payload);
    expect(w.shown[1]).toEqual({ title: "KeepEssence", options: rest(SENTENCE, "/") });
    expect(w.tray).toHaveLength(2);
    expect(w.order).toEqual(["read kept", "show", "read windows", "show", "read windows"]);
  });

  it("a notification a worker from before left (no kind in it) is not counted and not closed", async () => {
    for (const browser of [{}, SAFARI]) {
      const w = worker([], browser);
      w.tray.push({ title: "KeepEssence", options: { body: SENTENCE, icon: "/icons/icon-512.png", tag: "ke-ready", renotify: false, data: { url: "/item/itm_0" } } });
      await w.push(ONE_OF_THREE);
      expect(w.tray).toHaveLength(2);
      expect(w.tray[1]).toEqual(ITS_OWN);
      expect(w.did).toEqual([]);
    }
  });

  // cto, 2026-12-07: no code for the notifications a worker from before left. Once, at the change of version, an old
  // one and a new one may stand side by side; a press on the old one must still lead where it led.
  it.each<[string, Win[], string, string[]]>([
    ["its item, no page open", [], "/item/itm_0", ["close", "open /item/itm_0"]],
    ["its item, a page open", [BEHIND], "/item/itm_0", ["close", "focus 0", "post 0 open /item/itm_0"]],
    ["Today, for one that named no item", [], "/", ["close", "open /"]],
  ])("a press on a notification a worker from before left leads where it led: %s", async (_, windows, url, led) => {
    for (const browser of [{}, SAFARI]) {
      const w = worker(windows, browser);
      // As the worker before this one wrote it: one tag, no `renotify`, no kind.
      const old = { title: "KeepEssence", options: { body: SENTENCE, icon: "/icons/icon-512.png", tag: "ke-ready", data: { url } } } as Shown;
      w.tray.push(old);
      // This worker's first push of the kind: the two stand side by side.
      await w.push(ONE_OF_THREE);
      expect(w.tray).toEqual([old, ITS_OWN]);
      const before = w.did.length;
      await w.press(old);
      expect(w.did.slice(before)).toEqual(led);
      expect(w.tray).toEqual([ITS_OWN]);
    }
  });

  it("a notification without data (not this worker's) is passed over", async () => {
    const w = worker([], SAFARI);
    w.tray.push({ title: "Other", options: { body: "", icon: "", tag: "", renotify: false, data: undefined as never } });
    await w.push(ONE_OF_THREE);
    expect(w.tray).toHaveLength(2);
    expect(w.tray[1]).toEqual(ITS_OWN);
  });
});

// This worker goes live BEFORE the core that sends `all` and the three kinds (cto, 2026-12-07). Until that core is
// there, the pushes are the ones of the core from before: analyses and deep reads of one batch come in one push of
// the kind `mixed`; an item that could not be read comes as `analysis`; no push carries `all`. Each of them comes
// out as the worker before this one let it out: one notification for the push, the same heading line and sentence,
// and a press leads where it led.
//
// The rows name nothing that only this worker knows (`tag`, `renotify`, the kind written into the notification), so
// the same cases pass against the worker of before: that is how "as before" was checked. What this worker does
// change is what is LEFT of the notifications that came before the push: of a kind one stays (the cases above).
const FROM_BEFORE: [string, object, string, string, string][] = [
  // [what the core from before sent, the push, the heading line, the sentence, where a press leads]
  ["`mixed`: analyses and deep reads of one batch", { body: "3 条好了，可以去看。", count: 3, item_id: null, kind: "mixed" }, "KeepEssence", "3 条好了，可以去看。", "/"],
  ["one item that could not be read, as `analysis`", { title: "没取到内容", body: "打不开的那一页", count: 1, item_id: "itm_8", kind: "analysis" }, "没取到内容", "打不开的那一页", "/item/itm_8"],
  ["several that could not be read, as `analysis`: plain Today, not the part", { body: "2 条没取到内容。", count: 2, item_id: null, kind: "analysis" }, "KeepEssence", "2 条没取到内容。", "/"],
  ["one analysis while more of its group are unread: no `all`", { title: "解读好了", body: "第三篇文章的标题", count: 1, item_id: "itm_3", kind: "analysis" }, "解读好了", "第三篇文章的标题", "/item/itm_3"],
  ["several analyses at once: no `all`", SEVERAL, "KeepEssence", SEVERAL.body, "/"],
  ["one deep read: no `all`", DEEP_READ, DEEP_READ.title, DEEP_READ.body, "/item/itm_5"],
];

describe("a push of the core from before comes out as it did: one notification, the same words, the same place", () => {
  /** What the user has of a notification: its two lines, and where a press on it leads. */
  const seen = (n: Shown) => [n.title, n.options.body, n.options.data.url];
  /** A press with a page open brings that page forward and tells it where to go; with none, one is opened there. */
  const led = (windows: Win[], url: string) => (windows.length ? ["close", "focus 0", `post 0 open ${url}`] : ["close", `open ${url}`]);

  describe.each<[string, Win[], Browser]>([
    ["Chrome, no page open", [], {}],
    ["Chrome, the page behind", [BEHIND], {}],
    ["Safari, no page open", [], SAFARI],
    ["Safari, the page in front", [IN_FRONT], SAFARI],
  ])("%s", (_, windows, browser) => {
    it.each(FROM_BEFORE)("%s, nothing kept", async (_what, payload, title, body, url) => {
      const w = worker(windows, browser);
      await w.push(payload);
      expect(w.shown.map(seen)).toEqual([[title, body, url]]);
      const before = w.did.length;
      await w.press(w.shown[0]);
      expect(w.did.slice(before)).toEqual(led(windows, url));
    });

    it.each(FROM_BEFORE)("%s, with a notification of before still kept", async (_what, payload, title, body, url) => {
      const w = worker(windows, browser);
      // What the core from before sent for an analysis: shown, and not touched since.
      await w.push({ title: "解读好了", body: "更早的一篇", count: 1, item_id: "itm_0", kind: "analysis" });
      await w.push(payload);
      // One notification for the push, in the push's own words: never a sentence for all, the core from before has none.
      expect(w.shown).toHaveLength(2);
      expect(seen(w.shown[1])).toEqual([title, body, url]);
      const before = w.did.length;
      await w.press(w.shown[1]);
      expect(w.did.slice(before)).toEqual(led(windows, url));
    });
  });

  it.each(FROM_BEFORE)("Chrome, the page in front: nothing is shown and the page is told to refresh (%s)", async (_what, payload) => {
    const w = worker([IN_FRONT]);
    await w.push(payload);
    expect(w.shown).toEqual([]);
    expect(w.did).toEqual(["post 0 refresh"]);
  });
});

describe("the page in front, as before", () => {
  it("Chrome: nothing is shown, the page is told to refresh, and what is kept is neither read nor put away", async () => {
    const w = worker([IN_FRONT]);
    w.tray.push(FOR_ALL);
    await w.push(ONE_OF_THREE);
    expect(w.shown).toEqual([]);
    expect(w.tray).toEqual([FOR_ALL]);
    expect(w.order).toEqual(["read subscription", "read windows", "post 0 refresh"]);
  });

  it("every other browser: shown, as one of its kind, and the page is told to refresh", async () => {
    const w = worker([IN_FRONT], SAFARI);
    await w.push(ONE);
    await w.push(ONE_OF_THREE);
    expect(w.tray).toEqual([FOR_ALL]);
    expect(w.did).toEqual(["post 0 refresh", "put away 0", "post 0 refresh"]);
  });
});

// W10 (cto, 2026-12-07): the worker stays small. Counted is its code: a line that is only a comment does not count,
// so what the worker does can be said beside it. Comments are not to be deleted to get under, nor is the number to be raised.
describe("the worker stays small", () => {
  it("its code, without the lines that are only a comment, is under 6,000 characters", () => {
    const code = read("public/sw.js")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    expect(code.length).toBeLessThan(6000);
    // The count is of what is there: the file is not empty, and its comments are not what is counted.
    expect(code.length).toBeGreaterThan(3000);
    expect(code).not.toMatch(/^\s*\/\//m);
  });
});
