// The press of "Notify me" and of "Turn notifications back on" (work order of 2026-12-07, the guards cto set at 16:46).
//
// Firefox and Safari bring their permission box up only within the press itself: a page that waits for anything first
// gets no box, and has then made its own "the box never came up". So the browser's question is the first thing a press
// does, and it is put by the time `askAndSubscribe` gives back. And the button does not wait for the answer: a box that
// was put away is answered much later or never, and "pressed again" is told at the press, not by the answer.
// `e2e/notify-stopped.spec.ts` (12 to 12f) has the same on a page, with a stand-in for the browser; the browser cases
// do not run in CI, these do.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import type { Device } from "../src/types";
import { read } from "./helpers";

const DEVICE = { id: "device-1", tier: "manage", notifications: false } as unknown as Device;

describe("the browser's question at a press", () => {
  let asks = 0;
  let push: typeof import("../src/push");

  // A first press starts a clock (`NOT_YET_MS`, see `tests/push-front.test.ts`): it is not left running past a case.
  afterEach(() => vi.useRealTimers());

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const kept = new Map<string, string>();
    asks = 0;
    // A browser that says "not asked" and never answers its question.
    const notification = {
      permission: "default",
      requestPermission: () => {
        asks++;
        return new Promise(() => undefined);
      },
    };
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("navigator", { serviceWorker: {}, language: "en" });
    vi.stubGlobal("window", { PushManager: class {}, Notification: notification });
    vi.resetModules();
    push = await import("../src/push");
  });

  it("is put before the press gives back: nothing is waited for first", () => {
    expect(push.pushSupport()).toBe("default");
    void push.askAndSubscribe(DEVICE, "settings");
    expect(asks).toBe(1);
  });

  it("is put again at every press, and the button waits for no answer: the second press in an opening says not on yet at once", () => {
    void push.askAndSubscribe(DEVICE, "strip");
    expect(push.pressed.get()).toBeNull();
    expect(push.settling.get()).toBe(false);

    void push.askAndSubscribe(DEVICE, "strip");
    expect(asks).toBe(2);
    expect(push.pressed.get()).toEqual({ place: "strip", said: "not_yet" });
    expect(push.settling.get()).toBe(false);

    // Said where the button is that was pressed.
    void push.askAndSubscribe(DEVICE, "settings");
    expect(asks).toBe(3);
    expect(push.pressed.get()).toEqual({ place: "settings", said: "not_yet" });
  });

  it("the button's own handler waits for nothing before it either, and is not held by the answer", () => {
    const hook = read("src/components/NotifyStrip.tsx").match(/export function useTurnOn\([\s\S]*?\n}\n/)?.[0] ?? "";
    expect(hook).toContain("askAndSubscribe(device, place)");
    expect(hook).not.toMatch(/\bawait\b|\.then\(|setBusy|useState/);
    // The buttons wait only while a press is subscribing and handing in.
    expect(hook).toContain("useStore(settling)");
  });

  it("what an earlier version wrote after its one question is not in the code any more", () => {
    expect(read("src/push.ts").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")).not.toContain("ke.notify.asked");
  });
});

describe("the words that go with it", () => {
  it("not on yet is one sentence pair, with nothing about closing the page", () => {
    expect(zh["notify.not_on_yet"]).toBe("还没开成。浏览器要是问你，点允许才算开。");
    expect(en["notify.not_on_yet"]).toBe("Not on yet. If your browser asks, choose Allow to finish.");
    // "Back on" is said to a device that never had them on too: the English does not say "back" (user experience,
    // 2026-12-07); the Chinese is the one sentence it was.
    expect(en["notify.back_on"]).toBe("Notifications are on.");
    expect(zh["notify.back_on"]).toBe("通知接上了。");
    expect(Object.values(en).filter((words) => /\bback on\b/i.test(words))).toEqual([en["notify.reopen"]]);
    // A device that never had them on is not told they were "turned off" when the browser does not allow them.
    expect(zh["notify.off_here_never"]).toBe("这台设备没开通知。想开，要去浏览器的设置里打开，这里替你开不了。");
    expect(en["notify.off_here_never"]).toBe("Notifications aren't on for this device. To turn them on, you'll need to do it in your browser settings — we can't do it from here.");
    expect(zh["notify.off_here"]).toBe("这台设备的通知被关掉了。要在浏览器的设置里打开，这里替你开不了。");
    const page = read("src/pages/AssistantsPage.tsx");
    expect(page).toContain('? settingsSentence(stopped ? "notify.off_here" : "notify.off_here_never")');
    // The strip is only for a device that had them on: its first sentence is the one from before.
    expect(read("src/components/NotifyStrip.tsx")).toContain('return [settingsSentence("notify.off_here"), ');
    expect(read("src/components/NotifyStrip.tsx")).not.toContain("off_here_never");
    // On a computer the strip's sentence is as wide as its words, so that the button follows it; at phone width it
    // keeps the first line, as it did.
    const css = read("src/styles/app.css");
    expect(css).toContain(".notify-strip-text { flex: 1 1 260px; min-width: 0; margin: 0; }");
    expect(css).toMatch(/@media \(min-width: 761px\) \{\n  \.notify-strip-text \{ flex: 0 1 auto; \}\n\}/);
    expect(css).toMatch(/@media \(max-width: 760px\) \{[\s\S]*?\.notify-strip \{ padding: 10px 16px; \}/);
    expect(Object.keys(zh)).not.toContain("notify.not_on_yet_reopen");
    expect(Object.keys(en)).not.toContain("notify.not_on_yet_reopen");
  });

  it("one more step: the line, its button and what the button reads while it waits are user experience's words (web#187); the waiting button changes its words, and a press that got no result in ten seconds is told the sentence for no connection", () => {
    expect([zh["notify.one_more"], zh["notify.connect"], zh["notify.connecting"]]).toEqual(["设置里已经打开了，还差最后一下。", "接上通知", "正在接上…"]);
    expect([en["notify.one_more"], en["notify.connect"], en["notify.connecting"]]).toEqual(["It's on in settings — one more step.", "Connect notifications", "Connecting…"]);
    // The two buttons that were there before read as they did, waiting or not.
    expect([zh["notify.me"], zh["notify.reopen"], en["notify.me"], en["notify.reopen"]]).toEqual(["通知我", "重新打开通知", "Notify me", "Turn notifications back on"]);
    const strip = read("src/components/NotifyStrip.tsx");
    // One button for both places: it does not only turn grey while it waits.
    const button = strip.match(/export function ConnectButton\([\s\S]*?\n}\n/)?.[0] ?? "";
    expect(button).toContain('{t(busy ? "notify.connecting" : "notify.connect")}');
    expect(button).toContain("disabled={busy}");
    expect(button).toContain("waits-in-words");
    expect(strip.match(/<ConnectButton /g)).toHaveLength(1);
    expect(read("src/pages/AssistantsPage.tsx").match(/<ConnectButton /g)).toHaveLength(1);
    // "Connecting…" has its own "…": the style sheet gives it no second one.
    expect(read("src/styles/app.css")).toContain('button.waits-in-words[aria-busy="true"]::after { content: none; }');
    // The press that waited its whole time: the sentence that is there already, no new words; everything else as every failed call.
    expect(strip).toContain('export const sayFailedPress = (err: unknown) => (err instanceof StillOnItsWay ? say(t("common.offline"), undefined, true) : sayError(err));');
    expect(strip.match(/export function useTurnOn\([\s\S]*?\n}\n/)?.[0]).toContain("askAndSubscribe(device, place).catch(sayFailedPress)");
    expect([zh["common.offline"], en["common.offline"]]).toEqual(["连不上，请稍后再试。", "No connection. Try again later."]);
    // The cell takes the place of the sentence and of the button, on the strip and in Notifications: nothing is written
    // down for it and the core is told nothing more.
    expect(read("src/push.ts").match(/localStorage\.(setItem|getItem|removeItem)\((\w+)/g)?.map((x) => x.split("(")[1]).sort()).toEqual(["BROKEN", "BROKEN", "BROKEN", "KEPT", "KEPT"]);
  });

  it("the sentence for a device nothing connects by itself names the button by the name the button has", () => {
    expect(zh["notify.off_then_press"]).toBe(`打开之后回到这里，点「${zh["notify.me"]}」。`);
    expect(en["notify.off_then_press"]).toBe(`Once it's on, come back here and choose ${en["notify.me"]}.`);
  });
});
