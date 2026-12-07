// What the browser says about notifications is looked at again when the page is back at the front (cto, 2026-12-07
// 17:48), and what the user said last counts (cto, 18:26).
//
// The sentences about a browser that does not allow notifications send the user to its settings and tell them to come
// back here. The page they come back to is this one, still open: a page that looked only when it was loaded could not
// keep that word until the next load. `settleAtFront` is what the app calls each time the page is at the front again,
// and when the browser says its permission changed. A look that finds what the last one found makes not one call.
// `e2e/notify-stopped.spec.ts` (40 to 48) has the same on a page, with a stand-in for the browser; the browser cases
// do not run in CI, these do. The browser, its push layer and the core are stand-ins here: nothing asks a real one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Device } from "../src/types";

type Push = typeof import("../src/push");

const KEY = btoa(String.fromCharCode(4, ...Array<number>(64).fill(7)))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");
/** A device the core holds a row for, and one it never held one for. */
const HAD = { id: "device-1", tier: "manage", notifications: true } as unknown as Device;
const NEVER = { id: "device-1", tier: "manage", notifications: false } as unknown as Device;
/** Everything that is waiting on a promise gets its turn. */
const turn = async () => {
  for (let n = 0; n < 60; n++) await Promise.resolve();
};

describe("a look at the front", () => {
  let push: Push;
  let permission: "default" | "granted" | "denied";
  /** What the page did to the browser's push layer and asked of the core, in order. */
  let calls: string[];
  /** What the core does with a hand-in. */
  let handIn: () => Promise<void>;
  /** The browser's question: how often it was put, and the way to answer the ones that wait. */
  let asks: number;
  let answer: (() => void) | null;
  let kept: Map<string, string>;
  const note = () => JSON.parse(kept.get("ke.notify.broken") ?? "null") as Record<string, unknown> | null;
  const since = () => calls.splice(0);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    kept = new Map();
    calls = [];
    permission = "denied";
    handIn = async () => undefined;
    asks = 0;
    answer = null;
    let held: { endpoint: string; options: { applicationServerKey: ArrayBuffer }; toJSON: () => unknown; unsubscribe: () => Promise<boolean> } | null = null;
    const waiting: (() => void)[] = [];
    const notification = {
      get permission() {
        return permission;
      },
      // Not answered until the test says so; then with what the browser allows at that moment.
      requestPermission: () => {
        asks++;
        return new Promise((done) => waiting.push(() => done(permission)));
      },
    };
    answer = () => waiting.splice(0).forEach((give) => give());
    // One lock, taken in turn, as `navigator.locks` gives it.
    let queue: Promise<unknown> = Promise.resolve();
    const locks = {
      request: (_name: string, work: () => Promise<unknown>) => {
        const run = queue.then(work);
        queue = run.catch(() => undefined);
        return run;
      },
    };
    const registration = {
      pushManager: {
        getSubscription: async () => {
          calls.push("read");
          return held;
        },
        subscribe: async (options: { applicationServerKey: ArrayBuffer }) => {
          calls.push("subscribe");
          held = { endpoint: "https://push.example/1", options, toJSON: () => ({ endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true };
          return held;
        },
      },
    };
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    vi.stubGlobal("document", { documentElement: { lang: "" }, visibilityState: "visible" });
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(registration) }, locks, language: "en" });
    vi.stubGlobal("window", { PushManager: class {}, Notification: notification });
    vi.resetModules();
    vi.doMock("../src/api", () => ({
      api: {
        pushKey: async () => {
          calls.push("key");
          return { public_key: KEY };
        },
        registerPush: async () => {
          calls.push("hand in");
          await handIn();
        },
        unregisterPush: async () => {
          calls.push("stop");
        },
      },
    }));
    push = await import("../src/push");
  });

  afterEach(() => {
    vi.doUnmock("../src/api");
    vi.useRealTimers();
  });

  it("finds what the last look found: not one call, and nothing that is drawn is written again", async () => {
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["stop"]);
    const drawn = push.broken.get();
    expect(drawn).toEqual({ permission: "denied", hushed: false });
    for (let n = 0; n < 5; n++) await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.broken.get()).toBe(drawn);
    expect(push.pressed.get()).toBeNull();
    expect(push.presses.get()).toBe(0);
  });

  it("had them on, not allowed at the load and allowed since: subscribed and handed in once each, back on said once, for a few seconds; the next look does nothing", async () => {
    await push.settleOnLoad(HAD);
    since();
    permission = "granted";
    await push.settleAtFront(HAD);
    // The core's row was removed by this opening: the subscription is handed in although the device read at the load said it had one.
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.broken.get()).toBeNull();
    expect(push.browserSays.get()).toBe("granted");
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
    expect(push.presses.get()).toBe(1);

    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.presses.get()).toBe(1);
    vi.advanceTimersByTime(push.BACK_MS);
    expect(push.pressed.get()).toBeNull();
  });

  it("the same, and the hand-in fails: notifications stopped, with what the browser says now, and nothing says back on", async () => {
    await push.settleOnLoad(HAD);
    since();
    permission = "granted";
    handIn = () => Promise.reject(new Error("the core answers 500"));
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
  });

  it("not allowed, Got it, and not asked since: the sentence that notifications stopped is back, and the core is not told again", async () => {
    await push.settleOnLoad(HAD);
    push.hush(HAD);
    expect(push.broken.get()).toEqual({ permission: "denied", hushed: true });
    since();
    permission = "default";
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.broken.get()).toEqual({ permission: "default", hushed: false });
    expect(note()).toMatchObject({ told: true });
    expect(note()).not.toHaveProperty("hushed");
  });

  it("never had them on: not one call whatever the browser says now, and what is drawn is told the new reading", async () => {
    await push.settleOnLoad(NEVER);
    expect(since()).toEqual([]);
    for (const now of ["granted", "default", "denied"] as const) {
      permission = now;
      await push.settleAtFront(NEVER);
      expect(since()).toEqual([]);
      expect(push.browserSays.get()).toBe(now);
      expect(push.broken.get()).toBeNull();
      expect(push.pressed.get()).toBeNull();
    }
    expect(note()).toBeNull();
  });

  it("said No thanks: not one call when the browser allows them afterwards, and the refusal stands", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    await push.decline(HAD);
    expect(since()).toEqual(["stop"]);
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.browserSays.get()).toBe("granted");
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
  });

  it("what a press left on the screen spoke of what the browser said then: it goes when the browser says something else", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    const pressing = push.askAndSubscribe(HAD, "settings");
    permission = "denied";
    answer!();
    await pressing;
    expect(push.pressed.get()).toEqual({ place: "settings", said: "stays_off" });
    since();
    permission = "default";
    await push.settleAtFront(HAD);
    expect(push.pressed.get()).toBeNull();
    expect(push.broken.get()).toEqual({ permission: "default", hushed: false });
    expect(since()).toEqual([]);
  });

  it("a question still without an answer, and the look finds the browser allowing them first: acted on as the answer, once; the question giving back afterwards does nothing more", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    since();
    const first = push.askAndSubscribe(HAD, "strip");
    const second = push.askAndSubscribe(HAD, "strip");
    expect(asks).toBe(2);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "not_yet" });

    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    answer!();
    await Promise.all([first, second]);
    await turn();
    expect(since()).toEqual([]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
  });

  it("the same with the question giving back first: the look that follows finds nothing new", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    since();
    const pressing = push.askAndSubscribe(HAD, "strip");
    permission = "granted";
    answer!();
    await pressing;
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
  });

  it("a question still without an answer, the browser found not allowing them, and that sentence closed: it does not come back when the question gives back", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    const pressing = push.askAndSubscribe(HAD, "strip");
    permission = "denied";
    await push.settleAtFront(HAD);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "stays_off" });
    push.pressed.set(null);
    answer!();
    await pressing;
    await turn();
    expect(push.pressed.get()).toBeNull();
  });

  it("one press and no answer: not on yet is said by itself after three seconds, not before, where the button was pressed; a second press meanwhile says it at once and the clock does not say it again", async () => {
    // The browser cases read these two numbers as literals.
    expect([push.NOT_YET_MS, push.BACK_MS]).toEqual([3000, 4000]);
    permission = "default";
    await push.settleOnLoad(HAD);
    void push.askAndSubscribe(HAD, "settings");
    expect(push.pressed.get()).toBeNull();
    vi.advanceTimersByTime(push.NOT_YET_MS - 1);
    expect(push.pressed.get()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "not_yet" });
    expect(push.settling.get()).toBe(false);

    // Closed, and nothing brings it back: the clock ran once.
    push.pressed.set(null);
    vi.advanceTimersByTime(push.NOT_YET_MS * 3);
    expect(push.pressed.get()).toBeNull();
    // The second press of the opening says it at once, as before, and starts no clock.
    void push.askAndSubscribe(HAD, "strip");
    const second = push.pressed.get();
    expect(second).toEqual({ place: "strip", said: "not_yet" });
    vi.advanceTimersByTime(push.NOT_YET_MS * 3);
    expect(push.pressed.get()).toBe(second);
    since();
    expect(asks).toBe(2);
  });

  for (const now of ["granted", "denied"] as const) {
    it(`the browser answers ${now} inside the three seconds: not on yet is not said, however long the rest takes`, async () => {
      permission = "default";
      await push.settleOnLoad(HAD);
      let through: () => void = () => undefined;
      handIn = () => new Promise<void>((done) => (through = done));
      const pressing = push.askAndSubscribe(HAD, "strip");
      vi.advanceTimersByTime(1000);
      permission = now;
      answer!();
      await turn();
      // Still handing in, for a device the browser allowed: the clock runs out and says nothing.
      expect(push.settling.get()).toBe(now === "granted");
      vi.advanceTimersByTime(push.NOT_YET_MS);
      expect(push.pressed.get()).toEqual(now === "granted" ? null : { place: "strip", said: "stays_off" });
      through();
      await pressing;
      expect(push.pressed.get()).toEqual({ place: "strip", said: now === "granted" ? "back" : "stays_off" });
    });
  }

  it("not on yet goes the moment the browser allows them, not when the subscription has been handed in", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    let through: () => void = () => undefined;
    handIn = () => new Promise<void>((done) => (through = done));
    const pressing = push.askAndSubscribe(HAD, "strip");
    vi.advanceTimersByTime(push.NOT_YET_MS);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "not_yet" });
    permission = "granted";
    answer!();
    await turn();
    expect(push.settling.get()).toBe(true);
    expect(push.pressed.get()).toBeNull();
    through();
    await pressing;
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
  });

  it("after No thanks the clock of an earlier press says nothing", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    void push.askAndSubscribe(HAD, "strip");
    await push.decline(HAD);
    vi.advanceTimersByTime(push.NOT_YET_MS);
    expect(push.pressed.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
  });

  it("No thanks while a press is still handing in is the user's last word: the row is removed again, nothing says back on, and the refusal is not wiped", async () => {
    permission = "granted";
    handIn = () => Promise.reject(new Error("the core answers 500"));
    await push.settleOnLoad(HAD);
    expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
    since();

    let through: () => void = () => undefined;
    handIn = () => new Promise<void>((done) => (through = done));
    const pressing = push.askAndSubscribe(HAD, "strip");
    await turn();
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(push.settling.get()).toBe(true);
    const refusing = push.decline(HAD);
    expect(push.broken.get()).toBeNull();
    through();
    await pressing;
    await refusing;
    await turn();
    // Removed once, by the work that handed it in; the refusal's own turn at the lock finds it done.
    expect(since()).toEqual(["stop"]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(push.settling.get()).toBe(false);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true, told: true });
  });

  it("the same at a look at the front: the refusal stands there too", async () => {
    await push.settleOnLoad(HAD);
    since();
    permission = "default";
    await push.settleAtFront(HAD);
    permission = "granted";
    let through: () => void = () => undefined;
    handIn = () => new Promise<void>((done) => (through = done));
    const looking = push.settleAtFront(HAD);
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    const refusing = push.decline(HAD);
    through();
    await looking;
    await refusing;
    await turn();
    expect(since()).toEqual(["stop"]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(note()).toMatchObject({ declined: true, told: true });
  });
});
