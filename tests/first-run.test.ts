// internal-qa#105 F06/U01a (a proposal, project open #86): an account that has never saved anything is led to its first
// save by a layer of its own. Which ways it offers on which device, and when it is up, are decided apart from the page.
import { describe, expect, it } from "vitest";
import { deviceOf, firstRunView, isChromium, readFirstRun, waysFor, writeFirstRun, type FirstRun, type Way } from "../src/first-run";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";

const UA = {
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edgeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefoxMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  firefoxAndroid: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
  safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
};
const offered = (ua: string, manage = true, touchPoints = 0) => waysFor({ device: deviceOf(ua, touchPoints), chromium: isChromium(ua), manage });

describe("the device the first-run layer is on", () => {
  it("tells a phone from a computer, and an iPad that says Macintosh by its touch points", () => {
    expect(deviceOf(UA.chromeMac)).toBe("desktop");
    expect(deviceOf(UA.edgeWin)).toBe("desktop");
    expect(deviceOf(UA.firefoxMac)).toBe("desktop");
    expect(deviceOf(UA.chromeAndroid)).toBe("android");
    expect(deviceOf(UA.firefoxAndroid)).toBe("android");
    expect(deviceOf(UA.safariIphone)).toBe("iphone");
    expect(deviceOf(UA.chromeIphone)).toBe("iphone");
    expect(deviceOf(UA.safariMac, 0)).toBe("desktop");
    expect(deviceOf(UA.safariMac, 5)).toBe("iphone");
  });

  it("counts Chrome and Edge as Chromium-based, and Firefox and Safari not", () => {
    expect(isChromium(UA.chromeMac)).toBe(true);
    expect(isChromium(UA.edgeWin)).toBe(true);
    expect(isChromium(UA.firefoxMac)).toBe(false);
    expect(isChromium(UA.safariMac)).toBe(false);
  });
});

describe("the ways the first-run layer offers: only what the install list marks usable, for this device", () => {
  it("a computer with a Chromium-based browser: this page, and the extension", () => {
    expect(offered(UA.chromeMac)).toEqual(["web", "extension"]);
    expect(offered(UA.edgeWin)).toEqual(["web", "extension"]);
  });

  it("a computer with another browser: this page only (the extension is for Chromium-based browsers)", () => {
    expect(offered(UA.firefoxMac)).toEqual(["web"]);
    expect(offered(UA.safariMac)).toEqual(["web"]);
  });

  it("a device without the manage tier is not offered the extension: it could not allow it under Assistants › Devices", () => {
    expect(offered(UA.chromeMac, false)).toEqual(["web"]);
  });

  it("an Android phone: this page, and the Share menu; never the extension", () => {
    expect(offered(UA.chromeAndroid)).toEqual(["web", "android_share"]);
    expect(offered(UA.firefoxAndroid)).toEqual(["web", "android_share"]);
  });

  it("an iPhone or iPad: this page only, while the Shortcuts are planned and the app has no public download", () => {
    expect(offered(UA.safariIphone)).toEqual(["web"]);
    expect(offered(UA.chromeIphone)).toEqual(["web"]);
    expect(offered(UA.safariMac, true, 5)).toEqual(["web"]);
  });

  it("never offers a way that is not usable yet, on any device: no Shortcut, no Mac menu bar app", () => {
    const all = new Set<string>();
    for (const ua of Object.values(UA)) for (const manage of [true, false]) for (const touch of [0, 5]) offered(ua, manage, touch).forEach((w) => all.add(w));
    expect([...all].sort()).toEqual(["android_share", "extension", "web"]);
  });
});

describe("when the first-run layer is up, and what it shows", () => {
  const nothing: FirstRun = { closed: false, way: null };
  const two: Way[] = ["web", "extension"];

  it("an account that has saved something is never shown it, whatever this browser kept", () => {
    for (const state of [nothing, { closed: false, way: "web" as Way }, { closed: true, way: null }]) {
      expect(firstRunView({ fresh: false, state, offered: two })).toEqual({ view: "none" });
    }
  });

  it("a never-saved account, nothing kept: the choice where several ways are offered, the one way's steps where one is", () => {
    expect(firstRunView({ fresh: true, state: nothing, offered: two })).toEqual({ view: "choose" });
    expect(firstRunView({ fresh: true, state: nothing, offered: ["web"] })).toEqual({ view: "way", way: "web" });
  });

  it("a picked way: its steps, and only its", () => {
    expect(firstRunView({ fresh: true, state: { closed: false, way: "extension" }, offered: two })).toEqual({ view: "way", way: "extension" });
    expect(firstRunView({ fresh: true, state: { closed: false, way: "web" }, offered: two })).toEqual({ view: "way", way: "web" });
  });

  it("closed: not shown again, whether or not a way had been picked, while the account has still saved nothing", () => {
    expect(firstRunView({ fresh: true, state: { closed: true, way: null }, offered: two })).toEqual({ view: "none" });
    expect(firstRunView({ fresh: true, state: { closed: true, way: "extension" }, offered: two })).toEqual({ view: "none" });
  });

  it("a way picked on another kind of device is not shown where it is not offered: the choice again", () => {
    expect(firstRunView({ fresh: true, state: { closed: false, way: "extension" }, offered: ["web", "android_share"] })).toEqual({ view: "choose" });
    expect(firstRunView({ fresh: true, state: { closed: false, way: "extension" }, offered: ["web"] })).toEqual({ view: "way", way: "web" });
  });
});

describe("what this browser keeps about the first-run layer", () => {
  it("reads back what it wrote, for the same account", () => {
    for (const state of [{ closed: true, way: null }, { closed: false, way: "android_share" as Way }, { closed: true, way: "web" as Way }]) {
      expect(readFirstRun("u_1", writeFirstRun("u_1", state))).toEqual(state);
    }
  });

  it("another account on the same browser starts from nothing: it has neither closed the layer nor picked a way", () => {
    expect(readFirstRun("u_2", writeFirstRun("u_1", { closed: true, way: "web" }))).toEqual({ closed: false, way: null });
  });

  it("nothing kept, or something that cannot be read, counts as nothing", () => {
    for (const raw of [null, "", "{", "null", "7", '"closed"', JSON.stringify({ user: "u_1" }), JSON.stringify({ user: "u_1", closed: "yes", way: "telepathy" })]) {
      expect(readFirstRun("u_1", raw), String(raw)).toEqual({ closed: false, way: null });
    }
  });
});

describe("the first-run layer's words", () => {
  const WAYS: Way[] = ["web", "android_share", "extension"];

  it("has a name and one line for every way it can offer, in both languages", () => {
    for (const dict of [zh, en] as Record<string, string>[]) {
      for (const w of WAYS) {
        expect(dict[`first.way.${w}`], w).toBeTruthy();
        expect(dict[`first.way.${w}.about`], w).toBeTruthy();
      }
    }
  });

  it("says of the extension what the install list says: Chromium-based browsers, and saving from Google Chrome not verified yet", () => {
    expect(zh["first.way.extension.about"]).toBe("给电脑上 Chromium 内核的浏览器。在 Google Chrome 上存入尚未验证。");
    expect(en["first.way.extension.about"]).toBe("For Chromium-based browsers on a computer. Saving from Google Chrome has not been verified yet.");
    // Not named as supported anywhere in the layer: Chrome (beyond that one sentence), Edge, Brave.
    for (const dict of [zh, en] as Record<string, string>[]) {
      const layer = Object.entries(dict).filter(([k]) => k.startsWith("first.") && k !== "first.way.extension.about" && k !== "first.android_share.1");
      for (const [k, v] of layer) expect(v, k).not.toMatch(/Chrome|Edge|Brave/);
    }
  });

  it("an empty list on a never-saved account says only that, with no steps in it", () => {
    expect(zh["today.never"]).toBe("还没有存入过任何东西。");
    expect(en["today.never"]).toBe("Nothing has been saved yet.");
  });
});
