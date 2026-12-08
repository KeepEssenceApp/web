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
  /** Answers the question that has waited longest, and leaves the others open. */
  let answerOne: () => void;
  let kept: Map<string, string>;
  /** The browser's subscription cannot be read (the service worker's push layer fails). */
  let unreadable: boolean;
  /** The browser cannot make a subscription. */
  let unsubscribable: boolean;
  /** Whether the core holds a row for the device: what it says when asked, and what a hand-in and a stop change. */
  let row: boolean;
  /** The core cannot be asked whether it holds a row. */
  let unreachable: boolean;
  /** The device the core answers for (another one, once this browser was signed in again). */
  let answersFor: string;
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
    unreadable = false;
    unsubscribable = false;
    row = true;
    unreachable = false;
    answersFor = HAD.id;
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
    answerOne = () => waiting.splice(0, 1).forEach((give) => give());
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
          if (unreadable) throw new Error("the subscription cannot be read");
          return held;
        },
        subscribe: async (options: { applicationServerKey: ArrayBuffer }) => {
          calls.push("subscribe");
          if (unsubscribable) throw new Error("the browser cannot subscribe");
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
        me: async () => {
          calls.push("row?");
          if (unreachable) throw new Error("the core cannot be reached");
          return { device: { ...HAD, id: answersFor, notifications: row } };
        },
        registerPush: async () => {
          calls.push("hand in");
          await handIn();
          row = true;
        },
        unregisterPush: async () => {
          calls.push("stop");
          row = false;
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
    expect(since()).toEqual(["row?", "stop"]);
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

  it("had them on and still holds the subscription it handed in; not allowed at the load, so the core's row is removed, and allowed since: that subscription is handed in again, once, with no new one made, and back on is said (web#195)", async () => {
    // An earlier load, allowed: subscribed, handed in, and written down as handed in for this device.
    permission = "granted";
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(JSON.parse(kept.get("ke.push")!)).toEqual({ endpoint: "https://push.example/1", key: KEY, device: "device-1" });
    // This load, in the same browser, which does not allow them now and still holds that subscription: the core is
    // told to stop, and that it was told is written down.
    vi.resetModules();
    push = await import("../src/push");
    permission = "denied";
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?", "stop"]);
    expect(note()).toMatchObject({ told: true, off: true });
    // Allowed in the browser's settings, and back at the front. The device is as the load read it (the core has a row)
    // and the subscription is the one written down as handed in: it is handed in all the same, the row being gone.
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.broken.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
    // Once: the next look finds what this one found.
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
  });

  // ---- Whether the core has a row is asked of the core, in this page's turn at the lock (web#227). Two pages opened
  // together are each sent to tell it to stop; the second was seen taking its turn without the `told` the first had
  // just written, and told it again. `e2e/notify-stopped.spec.ts` 8 has the two pages; here, the page that comes second.
  it("another page of this browser told the core to stop a moment before, and this page reads nothing of what that page wrote down: the core, asked, says it has no row and is not told again; that is written down here, nothing is asked a second time, and the subscription is handed in again when the browser allows them", async () => {
    // An earlier load, allowed: subscribed, handed in, and written down as handed in for this device.
    permission = "granted";
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    // This load reads the device while the core has the row, and the browser does not allow them now. Before its turn
    // at the lock another page had its own, and the core has no row any more; what that page wrote is not here.
    vi.resetModules();
    push = await import("../src/push");
    permission = "denied";
    row = false;
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?"]);
    expect(note()).toMatchObject({ told: true, off: true });
    expect(push.broken.get()).toEqual({ permission: "denied", hushed: false });
    // Written down, so it is not asked at the next look, which finds what the last one found.
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    // Allowed since: the device is as the load read it ("the core has a row") and the subscription is the one written
    // down as handed in; it is handed in all the same, as after a stop of this page's own.
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(note()).toBeNull();
  });

  it("the same, and No thanks is what sends this page to the core: asked once, not told, and the refusal stands", async () => {
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?", "stop"]);
    // What this page wrote down about having told the core is gone (another page put notifications back on and they
    // stopped again), and that page has told the core since.
    kept.set("ke.notify.broken", JSON.stringify({ device: "device-1" }));
    await push.decline(HAD);
    expect(since()).toEqual(["row?"]);
    expect(note()).toMatchObject({ declined: true, told: true });
    expect(push.broken.get()).toBeNull();
  });

  it("the core cannot be asked whether it has a row: it is not told to stop, nothing says it was, and the next load asks again and tells it", async () => {
    unreachable = true;
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?"]);
    expect(note()).toEqual({ device: "device-1", off: true });
    // It is still said: notifications do not reach this device, whatever the core holds.
    expect(push.broken.get()).toEqual({ permission: "denied", hushed: false });
    vi.resetModules();
    push = await import("../src/push");
    unreachable = false;
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?", "stop"]);
    expect(note()).toMatchObject({ told: true });
  });

  it("the core answers for another device (this browser was signed in again while the page was open): this page tells it nothing, and writes nothing down as told", async () => {
    answersFor = "device-2";
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["row?"]);
    expect(note()).toEqual({ device: "device-1", off: true });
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
    expect(since()).toEqual(["row?", "stop"]);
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

  // ---- "No thanks", and then a button pressed again while what the press before it started is still on its way
  // (web#219). A button stops waiting after `WAIT_MS`, so both can be said before that work is over. The later press
  // joins it and takes the refusal back: it is the user's last word. The refusal's own step, the one that tells the
  // core to stop, has been waiting at the lock behind that work. When its turn comes the refusal is gone, and it removes
  // nothing. Before, it went by `told` alone, which the work, connected, had just wiped with the rest of what was
  // written down: the row handed in a moment earlier was removed ("…, stop"), `{ told: true }` was left written down,
  // and the page said "back on" and "can receive notifications" over a device the core had no row for.
  for (const later of ["gets through", "fails"] as const) {
    it(`No thanks, and then Notify me in Notifications while the press before it is still handing in (its ten seconds were up), which ${later}: the later press is the user's last word; ${later === "fails" ? "it is told that it failed, the device reads notifications stopped again, and the core is told nothing, as after any press whose hand-in failed" : "back on is said once, there, the row handed in is not removed afterwards, and nothing is left written down"}`, async () => {
      permission = "granted";
      handIn = () => Promise.reject(new Error("the core answers 500"));
      await push.settleOnLoad(HAD);
      expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
      since();

      // "Turn notifications back on" on the strip, and the hand-in does not come back: when the ten seconds are up the
      // button can be pressed again, and the press is told that it did not connect.
      let hand = { through: () => undefined as void, fails: () => undefined as void };
      handIn = () => new Promise<void>((done, fail) => (hand = { through: done, fails: () => fail(new Error("the core answers 500")) }));
      const told: unknown[] = [];
      void push.askAndSubscribe(HAD, "strip").catch((err) => void told.push(err));
      await turn();
      expect(since()).toEqual(["key", "read", "hand in"]);
      vi.advanceTimersByTime(push.WAIT_MS);
      await turn();
      expect(push.settling.get()).toBe(false);
      expect(told).toHaveLength(1);
      expect(told[0]).toBeInstanceOf(push.StillOnItsWay);

      // "No thanks" on the strip: written down, and its step waits at the lock behind the hand-in.
      const refusing = push.decline(HAD);
      expect(push.broken.get()).toBeNull();
      expect(note()).toMatchObject({ declined: true });

      // "Notify me" in Notifications: nothing is handed in a second time, the button waits again, and the refusal is
      // taken back.
      const pressing = push.askAndSubscribe(HAD, "settings").catch((err) => void told.push(err));
      await turn();
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(true);
      expect(note()).toEqual({ device: "device-1" });

      if (later === "fails") hand.fails();
      else hand.through();
      await pressing;
      await refusing;
      await turn();
      // Not "stop": the core is not told to remove what this press asked for.
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(false);
      if (later === "fails") {
        expect(told).toHaveLength(2);
        expect(told[1]).not.toBeInstanceOf(push.StillOnItsWay);
        expect(push.pressed.get()).toBeNull();
        expect(push.turnedOn.get()).toBe(false);
        expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
        expect(note()).toEqual({ device: "device-1" });
      } else {
        expect(told).toHaveLength(1);
        expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
        expect(push.turnedOn.get()).toBe(true);
        expect(push.broken.get()).toBeNull();
        expect(note()).toBeNull();
      }
    });
  }

  // The other half: a refusal that still stands when its turn at the lock comes removes the row, as before.
  it("No thanks with nothing on its way, the core still holding this device's row: the core is told to stop once, there and then", async () => {
    permission = "granted";
    handIn = () => Promise.reject(new Error("the core answers 500"));
    await push.settleOnLoad(HAD);
    expect(note()).toEqual({ device: "device-1" });
    since();
    await push.decline(HAD);
    expect(since()).toEqual(["row?", "stop"]);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true, told: true });
  });

  it("No thanks while a press is still handing in (its ten seconds were up), not pressed again, and the hand-in fails: the refusal stands, and its own turn at the lock tells the core to stop, once", async () => {
    permission = "granted";
    handIn = () => Promise.reject(new Error("the core answers 500"));
    await push.settleOnLoad(HAD);
    since();
    let fails: () => void = () => undefined;
    handIn = () => new Promise<void>((_, fail) => (fails = () => fail(new Error("the core answers 500"))));
    const told: unknown[] = [];
    void push.askAndSubscribe(HAD, "strip").catch((err) => void told.push(err));
    await turn();
    vi.advanceTimersByTime(push.WAIT_MS);
    await turn();
    expect(since()).toEqual(["key", "read", "hand in"]);
    const refusing = push.decline(HAD);
    fails();
    await refusing;
    await turn();
    expect(since()).toEqual(["row?", "stop"]);
    // Told once that it did not connect, when the ten seconds were up; the failure that came later is not said.
    expect(told).toHaveLength(1);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true, told: true });
  });

  // ---- A refusal said BEFORE the browser's answer is taken back by that answer (cto, 2026-12-07 19:45, the fourth
  // guard of "the last word counts"): the box's "allow" is the user's own word and comes after "No thanks".
  it("the question still open, No thanks, and then allow in the browser's box: on, and back on said once; the refusal said before the answer does not undo it", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    since();
    const pressing = push.askAndSubscribe(HAD, "strip");
    await push.decline(HAD);
    expect(note()).toMatchObject({ declined: true });
    permission = "granted";
    answer!();
    await pressing;
    await turn();
    // Not "…, stop": what was handed in stays, and nothing of the refusal is left written down.
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
    expect(push.broken.get()).toBeNull();
    expect(note()).toBeNull();
  });

  it("two questions open; the first answer is being acted on, No thanks, and then the second answer comes: it is not a new word of the user's, and the refusal said while handing in stands", async () => {
    permission = "default";
    await push.settleOnLoad(HAD);
    const pressing = [push.askAndSubscribe(HAD, "strip"), push.askAndSubscribe(HAD, "strip")];
    since();
    let through: () => void = () => undefined;
    handIn = () => new Promise<void>((done) => (through = done));
    permission = "granted";
    answerOne();
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.settling.get()).toBe(true);
    const refusing = push.decline(HAD);
    // The second question gives back while the first answer is still being handed in.
    answerOne();
    await turn();
    expect(note()).toMatchObject({ declined: true });
    through();
    await Promise.all(pressing);
    await refusing;
    await turn();
    expect(since()).toEqual(["stop"]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(note()).toMatchObject({ declined: true, told: true });
  });

  // ---- The core's row was removed in this opening, and the button is pressed (cto, the same comment): the device is
  // still as the load read it, "the core has a row", and the subscription is the one handed in before.
  it("allowed, the subscription cannot be read at the load, so the core is told to stop; pressed with it readable again, the same one as before: it is handed in again, not taken for handed in", async () => {
    // An earlier opening: on, subscribed and handed in for this device.
    permission = "granted";
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    // This opening (the app is loaded anew; what the browser and this browser's storage hold stays).
    vi.resetModules();
    push = await import("../src/push");
    unreadable = true;
    await push.settleOnLoad(HAD);
    expect(since()).toEqual(["key", "read", "row?", "stop"]);
    expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
    expect(note()).toMatchObject({ told: true });

    unreadable = false;
    await push.askAndSubscribe(HAD, "strip");
    // Without "hand in" the page would say "back on" while the core holds no row for this device.
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
  });

  // ---- "Not on yet" was said, and the browser then has an answer (cto, 2026-12-07 20:00 and 20:14, on web#183).
  // The start of every case below: "not asked" at the load, a press, and "not on yet" on the screen, either because
  // the one question is still open after three seconds, or because the box was closed twice (both questions gave
  // back). A device that had notifications on presses on the strip, one that never had them on in Notifications.
  const WHO = [
    ["had them on", HAD, "strip"],
    ["never had them on", NEVER, "settings"],
  ] as const;
  const HOW = ["the question still open", "the box closed twice"] as const;
  async function notOnYet(device: Device, place: "strip" | "settings", how: (typeof HOW)[number]) {
    permission = "default";
    await push.settleOnLoad(device);
    const pressing = [push.askAndSubscribe(device, place)];
    if (how === "the question still open") vi.advanceTimersByTime(push.NOT_YET_MS);
    else {
      answer!();
      await pressing[0];
      pressing.push(push.askAndSubscribe(device, place));
      answer!();
      await pressing[1];
    }
    await turn();
    expect(push.pressed.get()).toEqual({ place, said: "not_yet" });
    since();
    return pressing;
  }

  for (const [who, device, place] of WHO) {
    for (const how of HOW) {
      it(`not on yet (${who}, ${how}), and the browser allows them when the page is back at the front: subscribed and handed in once each, and back on said once, where the button was; back at the front again, not one call and it is not said again`, async () => {
        const pressing = await notOnYet(device, place, how);
        permission = "granted";
        await push.settleAtFront(device);
        expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
        const said = push.pressed.get();
        expect(said).toEqual({ place, said: "back" });
        expect(push.turnedOn.get()).toBe(true);
        expect(push.broken.get()).toBeNull();
        expect(note()).toBeNull();
        // Within its few seconds: the same sentence, and its clock is not started again.
        vi.advanceTimersByTime(push.BACK_MS - 1000);
        await push.settleAtFront(device);
        expect(since()).toEqual([]);
        expect(push.pressed.get()).toBe(said);
        vi.advanceTimersByTime(1000);
        expect(push.pressed.get()).toBeNull();
        // A question that was still open gives back afterwards: its answer has been acted on.
        answer!();
        await Promise.all(pressing);
        await turn();
        await push.settleAtFront(device);
        expect(since()).toEqual([]);
        expect(push.pressed.get()).toBeNull();
      });

      it(`not on yet (${who}, ${how}), and the browser still says not asked when the page is back at the front: the sentence stays, and not one call is made`, async () => {
        await notOnYet(device, place, how);
        const said = push.pressed.get();
        const pressed = push.presses.get();
        for (let n = 0; n < 3; n++) await push.settleAtFront(device);
        expect(since()).toEqual([]);
        expect(push.pressed.get()).toBe(said);
        expect(push.presses.get()).toBe(pressed);
        expect(push.settling.get()).toBe(false);
        expect(push.browserSays.get()).toBe("default");
        expect(push.turnedOn.get()).toBe(false);
      });

      it(`not on yet (${who}, ${how}), and the browser does not allow them when the page is back at the front: the sentence for a user who said no themselves takes its place, where the button was${device === HAD ? "" : "; nothing is written down for a device that never had them on"}; not one call`, async () => {
        await notOnYet(device, place, how);
        permission = "denied";
        await push.settleAtFront(device);
        expect(since()).toEqual([]);
        expect(push.browserSays.get()).toBe("denied");
        expect(push.turnedOn.get()).toBe(false);
        // One sentence at a time: "not on yet" is gone, this one is there.
        expect(push.pressed.get()).toEqual({ place, said: "stays_off" });
        if (device === HAD) expect(note()).toMatchObject({ hushed: true, off: true });
        else {
          expect(push.broken.get()).toBeNull();
          expect(note()).toBeNull();
        }
      });
    }

    it(`not on yet (${who}, the question still open), the page staying at the front, and allow chosen in the browser's own box: back on is said once, where the button was`, async () => {
      const pressing = await notOnYet(device, place, "the question still open");
      permission = "granted";
      answer!();
      await Promise.all(pressing);
      expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
      expect(push.pressed.get()).toEqual({ place, said: "back" });
      expect(push.turnedOn.get()).toBe(true);
      vi.advanceTimersByTime(push.BACK_MS);
      expect(push.pressed.get()).toBeNull();
    });
  }

  // ---- A device that never had notifications on, "Notify me", and "do not allow" in the browser's box (cto's point
  // ten, 2026-12-07 18:21, posted on web#183 at 22:04): the soft sentence first, as for a device that had them on.
  it("never had them on, and not allowed in the browser's box: the sentence for a user who said no, where it pressed; nothing is written down, not one call, and it has no clock", async () => {
    permission = "default";
    await push.settleOnLoad(NEVER);
    const pressing = push.askAndSubscribe(NEVER, "settings");
    permission = "denied";
    answer!();
    await pressing;
    const said = push.pressed.get();
    expect(said).toEqual({ place: "settings", said: "stays_off" });
    expect(since()).toEqual([]);
    expect(note()).toBeNull();
    expect(kept.size).toBe(0);
    expect(push.broken.get()).toBeNull();
    vi.advanceTimersByTime(push.BACK_MS * 3);
    expect(push.pressed.get()).toBe(said);
  });

  it("never had them on, and the question gives back while the browser goes on saying not asked (the box was closed; a private window of Chrome gives not allowed and stays at not asked): not taken for a no, nothing is said", async () => {
    permission = "default";
    await push.settleOnLoad(NEVER);
    const pressing = push.askAndSubscribe(NEVER, "settings");
    answer!();
    await pressing;
    expect(push.pressed.get()).toBeNull();
    expect(since()).toEqual([]);
    expect(note()).toBeNull();
  });

  for (const [who, device, place] of [
    ["had them on", HAD, "strip"],
    ["never had them on", NEVER, "settings"],
  ] as const) {
    it(`${who}, one press, and the browser's box is closed (the question gives back, the browser still saying not asked): that is its answer, so not on yet is not said by itself, at three seconds or after; the second press says it at once (web#195)`, async () => {
      permission = "default";
      await push.settleOnLoad(device);
      since();
      const pressing = push.askAndSubscribe(device, place);
      vi.advanceTimersByTime(1000);
      answer!();
      await pressing;
      expect(push.pressed.get()).toBeNull();
      // The clock of that press runs out: the question has given back, so it says nothing.
      vi.advanceTimersByTime(push.NOT_YET_MS - 1000);
      await turn();
      expect(push.pressed.get()).toBeNull();
      vi.advanceTimersByTime(push.NOT_YET_MS * 3);
      await turn();
      expect(push.pressed.get()).toBeNull();
      expect(asks).toBe(1);
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(false);
      // The second press of the opening says it at once, as before.
      void push.askAndSubscribe(device, place);
      expect(push.pressed.get()).toEqual({ place, said: "not_yet" });
      expect(asks).toBe(2);
    });
  }

  it("never had them on, that sentence on the screen, and the browser no longer says not allowed when the page is back at the front: it goes, and does not come back in this opening, also when the browser says not allowed again", async () => {
    permission = "default";
    await push.settleOnLoad(NEVER);
    const pressing = push.askAndSubscribe(NEVER, "settings");
    permission = "denied";
    answer!();
    await pressing;
    expect(push.pressed.get()).toEqual({ place: "settings", said: "stays_off" });
    permission = "default";
    await push.settleAtFront(NEVER);
    expect(push.pressed.get()).toBeNull();
    expect(push.browserSays.get()).toBe("default");
    permission = "denied";
    await push.settleAtFront(NEVER);
    expect(push.pressed.get()).toBeNull();
    expect(push.browserSays.get()).toBe("denied");
    expect(since()).toEqual([]);
    expect(note()).toBeNull();
  });

  it("never had them on and never pressed, and the browser found not allowing them when the page is back at the front: nothing is said; the page is drawn by what the browser says", async () => {
    permission = "default";
    await push.settleOnLoad(NEVER);
    permission = "denied";
    await push.settleAtFront(NEVER);
    expect(push.pressed.get()).toBeNull();
    expect(push.browserSays.get()).toBe("denied");
    expect(push.broken.get()).toBeNull();
    expect(since()).toEqual([]);
    expect(note()).toBeNull();
  });

  it("never had them on, and allow chosen in the browser's box before not on yet was ever said: on, and nothing is said (the page shows it)", async () => {
    permission = "default";
    await push.settleOnLoad(NEVER);
    const pressing = push.askAndSubscribe(NEVER, "settings");
    vi.advanceTimersByTime(push.NOT_YET_MS - 1);
    permission = "granted";
    answer!();
    await pressing;
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(true);
    vi.advanceTimersByTime(push.NOT_YET_MS);
    expect(push.pressed.get()).toBeNull();
  });

  it("not on yet (had them on, the question still open), then No thanks, and the browser allows them when the page is back at the front: the page cannot tell the box from the browser's settings, and the answer comes after the refusal: on, and said once", async () => {
    const pressing = await notOnYet(HAD, "strip", "the question still open");
    await push.decline(HAD);
    expect(push.pressed.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
    since();
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
    answer!();
    await Promise.all(pressing);
    await turn();
    expect(since()).toEqual([]);
  });

  it("not on yet (had them on, the box closed twice), No thanks said meanwhile on another page of this browser, and the browser allows them when this page is back at the front: the refusal stands here too", async () => {
    await notOnYet(HAD, "strip", "the box closed twice");
    // The other page wrote the refusal down where both read it; this page still has its sentence on the screen.
    kept.set("ke.notify.broken", JSON.stringify({ ...note(), declined: true }));
    expect(push.pressed.get()).toEqual({ place: "strip", said: "not_yet" });
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
  });

  it("not on yet (had them on, the box closed twice), then No thanks, and the browser allows them when the page is back at the front: the refusal stands: not one call, and nothing is said", async () => {
    await notOnYet(HAD, "strip", "the box closed twice");
    await push.decline(HAD);
    since();
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(push.pressed.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
  });

  // ---- Told the browser no at a press, turned notifications on in its settings, and back at the front with that
  // sentence still on the screen (web#187): connected without another press and told once; when that does not work,
  // "one more step" with its button, and no error; the button waits `WAIT_MS` at most.
  // What a press's caller is told (the page says it: `sayFailedPress`), in order. A look at the front has no caller.
  let said: unknown[];
  const press = (device: Device, place: "strip" | "settings") => push.askAndSubscribe(device, place).catch((err) => void said.push(err));
  /** Every value `pressed` took from here on. */
  const watched = () => {
    const seen: ({ place: string; said: string } | null)[] = [];
    push.pressed.subscribe(() => seen.push(push.pressed.get()));
    return seen;
  };
  /** A hand-in that does not come back until the test says how. */
  const held = () => {
    const hand = { through: () => undefined as void, fails: () => undefined as void };
    handIn = () => new Promise<void>((done, fail) => ((hand.through = done), (hand.fails = () => fail(new Error("the core answers 500")))));
    return hand;
  };
  /** The start: "not asked" at the load, one press where this device can press, "do not allow" in the browser's box. */
  async function saidNo(device: Device, place: "strip" | "settings") {
    said = [];
    permission = "default";
    await push.settleOnLoad(device);
    const pressing = press(device, place);
    permission = "denied";
    answer!();
    await pressing;
    expect(push.pressed.get()).toEqual({ place, said: "stays_off" });
    since();
  }
  const ONE_MORE = { place: "settings", said: "one_more" };

  it("the ten seconds are one named number, and the browser cases read it as a literal", () => {
    expect(push.WAIT_MS).toBe(10000);
  });

  it("a. never had them on, told the browser no in Notifications, allowed in its settings and back at the front: one more step with its button waiting until the hand-in is through, then back on once, there, for a few seconds; back at the front again, not one call", async () => {
    await saidNo(NEVER, "settings");
    const seen = watched();
    const hand = held();
    permission = "granted";
    const looking = push.settleAtFront(NEVER);
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    // The moment the browser allows them: the cell, and its button waits (it reads "Connecting…" and cannot be pressed).
    expect(push.pressed.get()).toEqual(ONE_MORE);
    expect(push.settling.get()).toBe(true);
    expect(push.browserSays.get()).toBe("granted");
    expect(push.turnedOn.get()).toBe(false);
    hand.through();
    await looking;
    expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
    expect(push.settling.get()).toBe(false);
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
    // d. From coming back to the result there was not a moment without a sentence: never "not turned on yet" with "Notify me".
    expect(seen).toEqual([ONE_MORE, { place: "settings", said: "back" }]);
    expect(said).toEqual([]);

    await push.settleAtFront(NEVER);
    expect(since()).toEqual([]);
    vi.advanceTimersByTime(push.BACK_MS - 1);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
    vi.advanceTimersByTime(1);
    expect(push.pressed.get()).toBeNull();
    await push.settleAtFront(NEVER);
    expect(since()).toEqual([]);
  });

  for (const [letter, what, breakIt, mend, tried, retried] of [
    ["b", "the hand-in fails", () => (handIn = () => Promise.reject(new Error("the core answers 500"))), () => (handIn = async () => undefined), ["key", "read", "subscribe", "hand in"], ["key", "read", "hand in"]],
    ["c", "the browser cannot subscribe", () => (unsubscribable = true), () => (unsubscribable = false), ["key", "read", "subscribe"], ["key", "read", "subscribe"]],
  ] as const) {
    it(`${letter}. the same, and ${what}: no error is said; one more step stays, and its button can be pressed, not "not turned on yet" with "Notify me"; pressed while it still fails, the error is said once and the cell stays; pressed when it works, back on once`, async () => {
      await saidNo(NEVER, "settings");
      const seen = watched();
      breakIt();
      permission = "granted";
      await push.settleAtFront(NEVER);
      expect(since()).toEqual([...tried]);
      expect(said).toEqual([]);
      const cell = push.pressed.get();
      expect(cell).toEqual(ONE_MORE);
      expect(push.settling.get()).toBe(false);
      expect(push.turnedOn.get()).toBe(false);
      expect(push.broken.get()).toBeNull();
      expect(note()).toBeNull();

      // Still failing, and pressed: said the way every failed call is, once; nothing on the screen changes.
      await press(NEVER, "settings");
      expect(since()).toEqual([...retried]);
      expect(said).toHaveLength(1);
      expect(said[0]).not.toBeInstanceOf(push.StillOnItsWay);
      expect(push.pressed.get()).toBe(cell);
      expect(push.settling.get()).toBe(false);

      mend();
      await press(NEVER, "settings");
      expect(since()).toEqual(letter === "b" ? ["key", "read", "hand in"] : ["key", "read", "subscribe", "hand in"]);
      expect(said).toHaveLength(1);
      expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
      expect(push.turnedOn.get()).toBe(true);
      // d. Not a moment without a sentence from coming back to "back on".
      expect(seen).toEqual([ONE_MORE, { place: "settings", said: "back" }]);
    });
  }

  it("e. had them on, told the browser no on the strip, allowed in its settings and back at the front: connected, and back on once, on the strip; with the hand-in failing, one more step on the strip and no error; pressed there when it works, back on on the strip", async () => {
    await saidNo(HAD, "strip");
    expect(note()).toMatchObject({ hushed: true, off: true, told: true });
    const seen = watched();
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
    expect(push.broken.get()).toBeNull();
    expect(note()).toBeNull();
    expect(seen).toEqual([{ place: "strip", said: "one_more" }, { place: "strip", said: "back" }]);
    expect(said).toEqual([]);
  });

  it("e. the same, and the hand-in fails: one more step is on the strip, and no error is said; pressed there when it works, back on is said on the strip", async () => {
    await saidNo(HAD, "strip");
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(said).toEqual([]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "one_more" });
    expect(push.saidAt("strip", push.pressed.get())).toBe("one_more");
    // Under it, notifications that were on do not reach the device: that is what the strip says once the cell is over.
    expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
    expect(push.settling.get()).toBe(false);

    handIn = async () => undefined;
    await press(HAD, "strip");
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(said).toEqual([]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(push.broken.get()).toBeNull();
    expect(note()).toBeNull();
  });

  it("f. that sentence closed with Got it before coming back: this is not done. Never had them on: not one call, and nothing is said; had them on: the rules of a look, as before (connected, and back on once on the strip), and one more step is never on the screen", async () => {
    await saidNo(NEVER, "settings");
    push.pressed.set(null);
    let seen = watched();
    permission = "granted";
    await push.settleAtFront(NEVER);
    expect(since()).toEqual([]);
    expect(push.pressed.get()).toBeNull();
    expect(push.browserSays.get()).toBe("granted");
    expect(push.settling.get()).toBe(false);
    expect(seen.filter((v) => v !== null)).toEqual([]);

    vi.resetModules();
    push = await import("../src/push");
    kept.clear();
    await saidNo(HAD, "strip");
    push.pressed.set(null);
    seen = watched();
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "back" });
    expect(seen.filter((v) => v?.said === "one_more")).toEqual([]);
  });

  it("f. No thanks said on another page of this browser while that sentence is on the screen: this is not done; not one call, the sentence goes and nothing takes its place", async () => {
    await saidNo(HAD, "strip");
    kept.set("ke.notify.broken", JSON.stringify({ ...note(), declined: true }));
    const seen = watched();
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(since()).toEqual([]);
    expect(seen).toEqual([null]);
    expect(push.broken.get()).toBeNull();
    expect(push.turnedOn.get()).toBe(false);
    expect(note()).toMatchObject({ declined: true });
  });

  // ---- "Not on yet" on the screen, allowed in the browser's settings, back at the front, and the page cannot connect
  // (cto on web#187, 2026-12-08 02:21, from what the review saw on web#183): the same cell as after "stays off". Before,
  // the sentence went and the page read "not turned on yet" with "Notify me" again, and nothing was said.
  for (const [who, device, place] of WHO) {
    for (const how of HOW) {
      it(`not on yet (${who}, ${how}), the browser allows them when the page is back at the front, and the hand-in fails: one more step stands where not on yet stood, with no moment between them; nothing is said as an error; pressed there while it still fails, the error is said; pressed when it works, back on once`, async () => {
        const pressing = await notOnYet(device, place, how);
        said = [];
        const seen = watched();
        handIn = () => Promise.reject(new Error("the core answers 500"));
        permission = "granted";
        await push.settleAtFront(device);
        expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
        const cell = push.pressed.get();
        expect(cell).toEqual({ place, said: "one_more" });
        expect(seen).toEqual([{ place, said: "one_more" }]);
        expect(said).toEqual([]);
        expect(push.settling.get()).toBe(false);
        expect(push.turnedOn.get()).toBe(false);
        // A question that was still open gives back afterwards: its answer has been acted on, and the cell stays.
        answer!();
        await Promise.all(pressing);
        await turn();
        expect(since()).toEqual([]);
        expect(push.pressed.get()).toBe(cell);

        await press(device, place);
        expect(since()).toEqual(["key", "read", "hand in"]);
        expect(said).toHaveLength(1);
        expect(said[0]).not.toBeInstanceOf(push.StillOnItsWay);
        expect(push.pressed.get()).toBe(cell);

        handIn = async () => undefined;
        await press(device, place);
        expect(said).toHaveLength(1);
        expect(push.pressed.get()).toEqual({ place, said: "back" });
        expect(push.turnedOn.get()).toBe(true);
        expect(seen).toEqual([{ place, said: "one_more" }, { place, said: "back" }]);
        expect(note()).toBeNull();
      });
    }

    it(`not on yet (${who}, the question still open), and the browser allows them when the page is back at the front, the hand-in slow: while it is on its way the cell is there, its button waiting; then back on once, where the button was`, async () => {
      await notOnYet(device, place, "the question still open");
      const seen = watched();
      const hand = held();
      permission = "granted";
      const looking = push.settleAtFront(device);
      await turn();
      expect(push.pressed.get()).toEqual({ place, said: "one_more" });
      expect(push.settling.get()).toBe(true);
      hand.through();
      await looking;
      expect(seen).toEqual([{ place, said: "one_more" }, { place, said: "back" }]);
    });
  }

  it("not on yet, and the question itself is answered with allow in the browser's box (no look at the front): as before, the sentence goes at that moment and a failure is said, for it is the answer to the user's own press", async () => {
    const pressing = await notOnYet(NEVER, "settings", "the question still open");
    said = [];
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    answer!();
    await Promise.all(pressing.map((p) => p.catch((err) => void said.push(err))));
    expect(push.pressed.get()).toBeNull();
    expect(said).toHaveLength(1);
  });

  it("one more step is on the screen and the browser stops allowing them: it goes, as everything a press left does when the browser says something else", async () => {
    await saidNo(NEVER, "settings");
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    await push.settleAtFront(NEVER);
    expect(push.pressed.get()).toEqual(ONE_MORE);
    since();
    permission = "default";
    await push.settleAtFront(NEVER);
    expect(push.pressed.get()).toBeNull();
    expect(since()).toEqual([]);
  });

  for (const later of ["gets through", "fails"] as const) {
    it(`h. the limit, connecting by itself, and the hand-in does not come back: until ${"`WAIT_MS`"} is up the button waits; then it can be pressed, nothing is said and the cell is as it was; what was on its way ${later} afterwards: ${later === "fails" ? "still nothing is said, and the cell is as it was" : "back on once, where the button was"}`, async () => {
      await saidNo(NEVER, "settings");
      const hand = held();
      permission = "granted";
      void push.settleAtFront(NEVER);
      await turn();
      const cell = push.pressed.get();
      expect(cell).toEqual(ONE_MORE);
      expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
      vi.advanceTimersByTime(push.WAIT_MS - 1);
      await turn();
      expect(push.settling.get()).toBe(true);
      vi.advanceTimersByTime(1);
      await turn();
      expect(push.settling.get()).toBe(false);
      expect(said).toEqual([]);
      expect(push.pressed.get()).toBe(cell);

      if (later === "fails") hand.fails();
      else hand.through();
      await turn();
      expect(said).toEqual([]);
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(false);
      if (later === "fails") {
        expect(push.pressed.get()).toBe(cell);
        expect(push.turnedOn.get()).toBe(false);
      } else {
        expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
        expect(push.turnedOn.get()).toBe(true);
        vi.advanceTimersByTime(push.BACK_MS);
        expect(push.pressed.get()).toBeNull();
      }
    });

    it(`i. the limit, a press of the user's own in that cell, and the hand-in does not come back: when ${"`WAIT_MS`"} is up the button can be pressed and the press is told once that it did not connect; what was on its way ${later} afterwards: ${later === "fails" ? "nothing more is said" : "back on once"}`, async () => {
      await saidNo(NEVER, "settings");
      handIn = () => Promise.reject(new Error("the core answers 500"));
      permission = "granted";
      await push.settleAtFront(NEVER);
      const cell = push.pressed.get();
      expect(cell).toEqual(ONE_MORE);
      since();

      const hand = held();
      void press(NEVER, "settings");
      await turn();
      expect(push.settling.get()).toBe(true);
      vi.advanceTimersByTime(push.WAIT_MS - 1);
      await turn();
      expect(push.settling.get()).toBe(true);
      expect(said).toEqual([]);
      vi.advanceTimersByTime(1);
      await turn();
      expect(push.settling.get()).toBe(false);
      expect(said).toHaveLength(1);
      expect(said[0]).toBeInstanceOf(push.StillOnItsWay);
      expect(push.pressed.get()).toBe(cell);

      if (later === "fails") hand.fails();
      else hand.through();
      await turn();
      expect(said).toHaveLength(1);
      if (later === "fails") expect(push.pressed.get()).toBe(cell);
      else expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
      expect(push.turnedOn.get()).toBe(later !== "fails");
    });

    it(`j. joining: connecting by itself is still on its way after its limit, and the button is pressed: nothing is subscribed or handed in a second time, and the button waits again; it ${later}: ${later === "fails" ? "the error is said once, to this press" : "back on once"}`, async () => {
      await saidNo(NEVER, "settings");
      const hand = held();
      permission = "granted";
      void push.settleAtFront(NEVER);
      await turn();
      vi.advanceTimersByTime(push.WAIT_MS);
      await turn();
      expect(push.settling.get()).toBe(false);
      expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);

      const pressing = press(NEVER, "settings");
      await turn();
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(true);
      expect(push.pressed.get()).toEqual(ONE_MORE);
      if (later === "fails") hand.fails();
      else hand.through();
      await pressing;
      await turn();
      expect(since()).toEqual([]);
      expect(push.settling.get()).toBe(false);
      if (later === "fails") {
        expect(said).toHaveLength(1);
        expect(said[0]).not.toBeInstanceOf(push.StillOnItsWay);
        expect(push.pressed.get()).toEqual(ONE_MORE);
      } else {
        expect(said).toEqual([]);
        expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
        expect(push.turnedOn.get()).toBe(true);
      }
    });
  }

  it("j. joining waits ten seconds anew: still on its way when they are up, this press too is told that it did not connect", async () => {
    await saidNo(NEVER, "settings");
    held();
    permission = "granted";
    void push.settleAtFront(NEVER);
    await turn();
    vi.advanceTimersByTime(push.WAIT_MS);
    await turn();
    void press(NEVER, "settings");
    await turn();
    vi.advanceTimersByTime(push.WAIT_MS - 1);
    await turn();
    expect(push.settling.get()).toBe(true);
    expect(said).toEqual([]);
    vi.advanceTimersByTime(1);
    await turn();
    expect(push.settling.get()).toBe(false);
    expect(said).toHaveLength(1);
    expect(said[0]).toBeInstanceOf(push.StillOnItsWay);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
  });

  it("k. No thanks on the strip under one more step, its button not waiting: the strip is gone; the refusal is written down, and the core, told to stop once at the load, is not told again; the cell is the Notifications page's; pressed there, connected, back on once, there, and the refusal is taken back", async () => {
    await saidNo(HAD, "strip");
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    await push.settleAtFront(HAD);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "one_more" });
    since();

    await push.decline(HAD);
    await turn();
    // The strip draws neither the cell nor the sentence that notifications stopped.
    expect(push.saidAt("strip", push.pressed.get())).toBeNull();
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true, told: true });
    expect(since()).toEqual([]);
    // Notifications reads the line with its button.
    expect(push.pressed.get()).toEqual(ONE_MORE);
    expect(push.saidAt("settings", push.pressed.get())).toBe("one_more");
    expect(push.settling.get()).toBe(false);

    handIn = async () => undefined;
    await press(HAD, "settings");
    expect(since()).toEqual(["key", "read", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
    expect(note()).toBeNull();
    expect(said).toEqual([]);
  });

  it("k. the same, not pressed, and the Notifications page is left: the cell is over, and what is left is a device whose user said No thanks (not turned on yet, with Notify me); the same cell from a press on the strip, not refused, stays when that page is left", async () => {
    await saidNo(HAD, "strip");
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    await push.settleAtFront(HAD);
    // Not refused: it is the strip's, and leaving the Notifications page ends nothing.
    expect(push.endsWithSettings(push.pressed.get(), null)).toBe(false);
    await push.decline(HAD);
    expect(push.endsWithSettings(push.pressed.get(), null)).toBe(true);
    push.pressed.set(null);
    expect(push.broken.get()).toBeNull();
    expect(note()).toMatchObject({ declined: true });
    // From a press in Notifications it ends with that page as well.
    expect(push.endsWithSettings({ place: "settings", said: "one_more" }, null)).toBe(true);
  });

  it("l. No thanks on the strip while that button waits: what was handed in is removed again, back on is not said; the strip is gone, and the cell is the Notifications page's, its button not waiting", async () => {
    await saidNo(HAD, "strip");
    const seen = watched();
    const hand = held();
    permission = "granted";
    const looking = push.settleAtFront(HAD);
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.settling.get()).toBe(true);
    const refusing = push.decline(HAD);
    hand.through();
    await looking;
    await refusing;
    await turn();
    expect(since()).toEqual(["stop"]);
    expect(seen.filter((v) => v?.said === "back")).toEqual([]);
    expect(push.saidAt("strip", push.pressed.get())).toBeNull();
    expect(push.broken.get()).toBeNull();
    expect(push.pressed.get()).toEqual(ONE_MORE);
    expect(push.settling.get()).toBe(false);
    expect(push.turnedOn.get()).toBe(false);
    expect(note()).toMatchObject({ declined: true, told: true });
    expect(said).toEqual([]);
  });

  it("l. No thanks on the strip after that button stopped waiting (the ten seconds were up), and then Connect notifications in the cell on the Notifications page, joining what is still on its way, which gets through: back on once, there; the row handed in is not removed afterwards, and nothing is left written down (web#219)", async () => {
    await saidNo(HAD, "strip");
    const hand = held();
    permission = "granted";
    void push.settleAtFront(HAD);
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "one_more" });
    vi.advanceTimersByTime(push.WAIT_MS);
    await turn();
    expect(push.settling.get()).toBe(false);

    const refusing = push.decline(HAD);
    expect(push.pressed.get()).toEqual(ONE_MORE);
    expect(note()).toMatchObject({ declined: true });
    const pressing = press(HAD, "settings");
    await turn();
    expect(since()).toEqual([]);
    expect(push.settling.get()).toBe(true);
    expect(note()?.declined).toBeUndefined();
    hand.through();
    await pressing;
    await refusing;
    await turn();
    // Not "stop": the refusal was taken back by the press, so its turn at the lock removes nothing.
    expect(since()).toEqual([]);
    expect(said).toEqual([]);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
    expect(push.settling.get()).toBe(false);
    expect(push.turnedOn.get()).toBe(true);
    expect(push.broken.get()).toBeNull();
    expect(note()).toBeNull();
  });

  it("m. Notify me has the limit too: the browser's box answered with allow and the hand-in does not come back; when the ten seconds are up the button can be pressed again and the press is told once that it did not connect; getting through afterwards, back on is said once (it was told that it did not connect)", async () => {
    said = [];
    permission = "default";
    await push.settleOnLoad(NEVER);
    const hand = held();
    void press(NEVER, "settings");
    permission = "granted";
    answer!();
    await turn();
    expect(push.settling.get()).toBe(true);
    expect(push.pressed.get()).toBeNull();
    vi.advanceTimersByTime(push.WAIT_MS - 1);
    await turn();
    expect(push.settling.get()).toBe(true);
    vi.advanceTimersByTime(1);
    await turn();
    expect(push.settling.get()).toBe(false);
    expect(said).toHaveLength(1);
    expect(said[0]).toBeInstanceOf(push.StillOnItsWay);
    hand.through();
    await turn();
    expect(said).toHaveLength(1);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "back" });
    expect(push.turnedOn.get()).toBe(true);
  });

  // ---- n. The browser's box answered with allow on the spot, and the page, back at the front, reads that before the
  // question gives back (user experience on web#187, PR comment 7490287619, point 6). Nothing of the press is on the
  // screen yet (it was pressed less than three seconds ago), so there is no sentence for "one more step" to take the
  // place of. It is the answer to the user's own press, come by another way, and what it comes to is that press's, as
  // it is when the question gives back first. Before, a hand-in that failed left the page at "not turned on yet" with
  // "Notify me" again and not a word: the look says nothing, and the press was told that the look had taken its answer.
  /** The start: "not asked" at the load, one press where this device can press, and nothing on the screen yet. */
  async function justPressed(device: Device, place: "strip" | "settings") {
    said = [];
    permission = "default";
    await push.settleOnLoad(device);
    since();
    const pressing = { over: false };
    void press(device, place).then(() => (pressing.over = true));
    vi.advanceTimersByTime(push.NOT_YET_MS - 1);
    expect(push.pressed.get()).toBeNull();
    return pressing;
  }
  const CANNOT = [
    ["the hand-in fails", () => (handIn = () => Promise.reject(new Error("the core answers 500"))), ["key", "read", "subscribe", "hand in"]],
    ["the browser cannot subscribe", () => (unsubscribable = true), ["key", "read", "subscribe"]],
  ] as const;
  for (const [who, device, place] of WHO) {
    for (const [what, breakIt, tried] of CANNOT) {
      for (const question of ["gives back afterwards", "never gives back"] as const) {
        it(`n. ${who}, pressed and nothing on the screen yet; allow in the browser's box, read by the page back at the front before the question gives back, and ${what}; the question ${question}: the press is told once, as when the question gives back first, and is over; nothing is said a second time`, async () => {
          const pressing = await justPressed(device, place);
          const seen = watched();
          breakIt();
          permission = "granted";
          await push.settleAtFront(device);
          await turn();
          expect(since()).toEqual(tried);
          // The press is told, once, what went wrong: not that it is still on its way.
          expect(said).toHaveLength(1);
          expect(said[0]).toBeInstanceOf(Error);
          expect(said[0]).not.toBeInstanceOf(push.StillOnItsWay);
          expect(pressing.over).toBe(true);
          // No cell: there was no sentence for it to take the place of. A device that had them on reads "stopped".
          expect(seen).toEqual([]);
          expect(push.pressed.get()).toBeNull();
          expect(push.broken.get()).toEqual(device === HAD ? { permission: "granted", hushed: false } : null);
          expect(push.settling.get()).toBe(false);
          expect(push.turnedOn.get()).toBe(false);

          if (question === "gives back afterwards") answer!();
          await turn();
          // The clock of that press says nothing either: its question has its answer.
          vi.advanceTimersByTime(push.NOT_YET_MS);
          await turn();
          expect(said).toHaveLength(1);
          expect(seen).toEqual([]);
          expect(since()).toEqual([]);
        });
      }
    }
  }

  for (const later of ["gets through", "fails"] as const) {
    it(`n. the same (never had them on), and the hand-in does not come back: the button waits; when ${"`WAIT_MS`"} is up it can be pressed again and the press is told once that it did not connect; the question gives back, nothing more; what was on its way ${later} afterwards: ${later === "fails" ? "nothing more is said" : "back on once, where the button was"}`, async () => {
      const pressing = await justPressed(NEVER, "settings");
      const hand = held();
      permission = "granted";
      void push.settleAtFront(NEVER);
      await turn();
      expect(push.settling.get()).toBe(true);
      expect(push.pressed.get()).toBeNull();
      vi.advanceTimersByTime(push.WAIT_MS - 1);
      await turn();
      expect(push.settling.get()).toBe(true);
      expect(said).toEqual([]);
      expect(pressing.over).toBe(false);
      vi.advanceTimersByTime(1);
      await turn();
      expect(push.settling.get()).toBe(false);
      expect(said).toHaveLength(1);
      expect(said[0]).toBeInstanceOf(push.StillOnItsWay);
      expect(pressing.over).toBe(true);
      expect(push.pressed.get()).toBeNull();

      answer!();
      await turn();
      expect(said).toHaveLength(1);
      if (later === "fails") hand.fails();
      else hand.through();
      await turn();
      expect(said).toHaveLength(1);
      expect(push.pressed.get()).toEqual(later === "fails" ? null : { place: "settings", said: "back" });
      expect(push.turnedOn.get()).toBe(later !== "fails");
      expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    });
  }

  for (const [who, device, place] of WHO) {
    it(`n. the same (${who}), and it connects: no error is said, and the press is over when the hand-in is, not before; ${device === HAD ? "back on once, where the button was" : "nothing is said (the page shows that they are on)"}`, async () => {
      const pressing = await justPressed(device, place);
      const hand = held();
      permission = "granted";
      const looking = push.settleAtFront(device);
      await turn();
      expect(push.settling.get()).toBe(true);
      expect(pressing.over).toBe(false);
      answer!();
      await turn();
      expect(pressing.over).toBe(false);
      hand.through();
      await looking;
      await turn();
      expect(pressing.over).toBe(true);
      expect(said).toEqual([]);
      expect(push.turnedOn.get()).toBe(true);
      expect(push.pressed.get()).toEqual(device === HAD ? { place, said: "back" } : null);
      expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    });
  }

  it("n. the same (never had them on), the question gives back while the hand-in is still on its way, and then the hand-in fails: the press is not over when its question gives back; it is told once, when the hand-in fails", async () => {
    const pressing = await justPressed(NEVER, "settings");
    const hand = held();
    permission = "granted";
    void push.settleAtFront(NEVER);
    await turn();
    answer!();
    await turn();
    expect(pressing.over).toBe(false);
    expect(said).toEqual([]);
    expect(push.settling.get()).toBe(true);
    hand.fails();
    await turn();
    expect(pressing.over).toBe(true);
    expect(said).toHaveLength(1);
    expect(said[0]).not.toBeInstanceOf(push.StillOnItsWay);
    expect(push.pressed.get()).toBeNull();
    expect(push.settling.get()).toBe(false);
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
  });

  it("n. two questions open and nothing on the screen (had them on: pressed twice on the strip, then No thanks), allow, read by the page back at the front first, and the hand-in fails: told once, to the last press; the earlier press is over without a word when its question gives back", async () => {
    said = [];
    permission = "default";
    await push.settleOnLoad(HAD);
    const over = [false, false];
    void press(HAD, "strip").then(() => (over[0] = true));
    void press(HAD, "strip").then(() => (over[1] = true));
    expect(push.pressed.get()).toEqual({ place: "strip", said: "not_yet" });
    await push.decline(HAD);
    expect(push.pressed.get()).toBeNull();
    since();
    handIn = () => Promise.reject(new Error("the core answers 500"));
    permission = "granted";
    await push.settleAtFront(HAD);
    await turn();
    expect(since()).toEqual(["key", "read", "subscribe", "hand in"]);
    expect(said).toHaveLength(1);
    expect(over).toEqual([false, true]);
    // The answer came after the refusal and took it back: this is a device whose notifications stopped.
    expect(push.broken.get()).toEqual({ permission: "granted", hushed: false });
    answer!();
    await turn();
    expect(over).toEqual([true, true]);
    expect(said).toHaveLength(1);
    expect(since()).toEqual([]);
  });

  it("n. nothing on the screen yet, and the page back at the front reads not allowed before the question gives back: the sentence for a user who said no, where it pressed; the press is over, and no error is said", async () => {
    const pressing = await justPressed(NEVER, "settings");
    permission = "denied";
    await push.settleAtFront(NEVER);
    await turn();
    expect(push.pressed.get()).toEqual({ place: "settings", said: "stays_off" });
    expect(pressing.over).toBe(true);
    answer!();
    await turn();
    expect(said).toEqual([]);
    expect(since()).toEqual([]);
  });
});
