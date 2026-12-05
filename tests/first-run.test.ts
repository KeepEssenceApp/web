// internal-qa#105 F06/U01a (a proposal, project open #86): an account that has never saved anything is led to its first
// save by a layer of its own. Which ways it offers on which device, and when it is up, are decided apart from the page.
import { describe, expect, it } from "vitest";
import { deviceOf, firstRunUp, firstRunView, hasSteps, isChromium, readFirstRun, waysFor, writeFirstRun, type FirstRun, type StepWay, type Way } from "../src/first-run";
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

  // UX final of 2026-12-05 (web#87): on an Android phone the Share menu's install is the first way and this page the second.
  it("an Android phone: the Share menu first, and this page second; never the extension", () => {
    expect(offered(UA.chromeAndroid)).toEqual(["android_share", "web"]);
    expect(offered(UA.firefoxAndroid)).toEqual(["android_share", "web"]);
  });

  it("only the Android way has no page of steps: it is done in the list itself", () => {
    expect((["web", "android_share", "extension"] as Way[]).filter(hasSteps)).toEqual(["web", "extension"]);
  });

  it("an iPhone or iPad: this page only, while the Shortcuts are planned and the app has no public download", () => {
    expect(offered(UA.safariIphone)).toEqual(["web"]);
    expect(offered(UA.chromeIphone)).toEqual(["web"]);
    expect(offered(UA.safariMac, true, 5)).toEqual(["web"]);
  });

  // The table of spec `design/first-run.md`: tier limits the extension only. Saving needs no more than the save tier, and
  // the Share menu is this very page installed as an app, so an Android device with the read tier is offered what one with
  // the manage tier is. (A save-only device has no Today, so the layer is never asked about it.)
  it("by device and tier: Android shows the page and the Share menu with the manage tier and with the read tier alike", () => {
    const table: [string, string, boolean, Way[]][] = [
      ["Android", UA.chromeAndroid, true, ["android_share", "web"]],
      ["Android", UA.chromeAndroid, false, ["android_share", "web"]],
      ["iPhone", UA.safariIphone, true, ["web"]],
      ["iPhone", UA.safariIphone, false, ["web"]],
      ["computer, Chromium-based", UA.chromeMac, true, ["web", "extension"]],
      ["computer, Chromium-based", UA.chromeMac, false, ["web"]],
      ["computer, another browser", UA.firefoxMac, true, ["web"]],
      ["computer, another browser", UA.firefoxMac, false, ["web"]],
    ];
    for (const [name, ua, manage, ways] of table) expect(offered(ua, manage), `${name}, ${manage ? "manage" : "read"}`).toEqual(ways);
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
    for (const state of [nothing, { closed: false, way: "web" as StepWay }, { closed: true, way: null }]) {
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
    expect(firstRunView({ fresh: true, state: { closed: false, way: "extension" }, offered: ["android_share", "web"] })).toEqual({ view: "choose" });
    expect(firstRunView({ fresh: true, state: { closed: false, way: "extension" }, offered: ["web"] })).toEqual({ view: "way", way: "web" });
  });

  // The Android way is the install card's button in the list, so the list is what an Android phone is shown: there is
  // no page of that way to open, picked or not, and saving on this page is still picked from the list and gone back from.
  it("an Android phone is shown the choice, with the install in it, and never a page of the Android way", () => {
    const android: Way[] = ["android_share", "web"];
    expect(firstRunView({ fresh: true, state: nothing, offered: android })).toEqual({ view: "choose" });
    expect(firstRunView({ fresh: true, state: { closed: false, way: "web" }, offered: android })).toEqual({ view: "way", way: "web" });
    expect(firstRunView({ fresh: true, state: { closed: true, way: null }, offered: android })).toEqual({ view: "none" });
    // Even offered alone it is the list, not a page.
    expect(firstRunView({ fresh: true, state: nothing, offered: ["android_share"] })).toEqual({ view: "choose" });
  });
});

describe("what this browser keeps about the first-run layer", () => {
  const nothing: FirstRun = { closed: false, way: null };

  it("reads back what it wrote, for the same account", () => {
    for (const state of [{ closed: true, way: null }, { closed: false, way: "extension" as StepWay }, { closed: true, way: "web" as StepWay }]) {
      expect(readFirstRun("u_1", writeFirstRun("u_1", state, null))).toEqual(state);
    }
  });

  // Kept while the Android way still had a page of three steps: that page is gone, so the record picks nothing, and
  // whether the layer was closed is kept as it was.
  it("a record that names the Android way is read as no way picked, closed or not as it was", () => {
    const old = (closed: boolean) => JSON.stringify({ u_1: { closed, way: "android_share" } });
    expect(readFirstRun("u_1", old(false))).toEqual({ closed: false, way: null });
    expect(readFirstRun("u_1", old(true))).toEqual({ closed: true, way: null });
    expect(firstRunView({ fresh: true, state: readFirstRun("u_1", old(false)), offered: ["android_share", "web"] })).toEqual({ view: "choose" });
  });

  it("another account on the same browser starts from nothing: it has neither closed the layer nor picked a way", () => {
    expect(readFirstRun("u_2", writeFirstRun("u_1", { closed: true, way: "web" }, null))).toEqual(nothing);
  });

  // QA's replay on web#87 (7374641533): A closes, B closes, back to A. One record for the browser lost A's.
  it("A closes, B is shown the layer and closes too, and back at A it is still closed", () => {
    let stored: string | null = null;
    const two: Way[] = ["web", "extension"];
    const view = (user: string) => firstRunView({ fresh: true, state: readFirstRun(user, stored), offered: two });
    stored = writeFirstRun("a", { closed: true, way: null }, stored);
    expect(view("a")).toEqual({ view: "none" });
    // B is not held to what A did.
    expect(view("b")).toEqual({ view: "choose" });
    stored = writeFirstRun("b", { closed: true, way: null }, stored);
    expect(view("b")).toEqual({ view: "none" });
    expect(view("a")).toEqual({ view: "none" });
  });

  it("A picks a way, B picks another and closes, and back at A the way A picked is the one shown", () => {
    let stored: string | null = null;
    const two: Way[] = ["web", "extension"];
    const view = (user: string) => firstRunView({ fresh: true, state: readFirstRun(user, stored), offered: two });
    stored = writeFirstRun("a", { closed: false, way: "extension" }, stored);
    stored = writeFirstRun("b", { closed: false, way: "web" }, stored);
    expect(view("a")).toEqual({ view: "way", way: "extension" });
    expect(view("b")).toEqual({ view: "way", way: "web" });
    stored = writeFirstRun("b", { closed: true, way: "web" }, stored);
    expect(view("b")).toEqual({ view: "none" });
    expect(view("a")).toEqual({ view: "way", way: "extension" });
    // A goes back to the choice: B's record is still B's.
    stored = writeFirstRun("a", { closed: false, way: null }, stored);
    expect(view("a")).toEqual({ view: "choose" });
    expect(readFirstRun("b", stored)).toEqual({ closed: true, way: "web" });
  });

  it("writing one account's record keeps every other account's, however many there are", () => {
    let stored: string | null = null;
    for (let i = 0; i < 5; i++) stored = writeFirstRun(`u_${i}`, { closed: i % 2 === 0, way: i % 2 ? "web" : null }, stored);
    stored = writeFirstRun("u_2", { closed: false, way: "extension" }, stored);
    expect([0, 1, 2, 3, 4].map((i) => readFirstRun(`u_${i}`, stored))).toEqual([
      { closed: true, way: null },
      { closed: false, way: "web" },
      { closed: false, way: "extension" },
      { closed: false, way: "web" },
      { closed: true, way: null },
    ]);
  });

  it("nothing kept, or something that cannot be read, counts as nothing, and a write on top of it starts clean", () => {
    const junk = [null, "", "{", "null", "7", '"closed"', "[]", JSON.stringify({ u_1: "closed" }), JSON.stringify({ u_1: { closed: "yes", way: "telepathy" } }), JSON.stringify({ user: "u_1", closed: true, way: "web" })];
    for (const raw of junk) {
      expect(readFirstRun("u_1", raw), String(raw)).toEqual(nothing);
      expect(readFirstRun("u_1", writeFirstRun("u_1", { closed: true, way: null }, raw)), String(raw)).toEqual({ closed: true, way: null });
    }
  });
});

describe("the first-run layer's words", () => {
  const WAYS: StepWay[] = ["web", "extension"];

  it("has a name and one line for every way that is picked from the list, in both languages", () => {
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
      const layer = Object.entries(dict).filter(([k]) => k.startsWith("first.") && k !== "first.way.extension.about");
      for (const [k, v] of layer) expect(v, k).not.toMatch(/Chrome|Edge|Brave/);
    }
  });

  // UX final of 2026-12-05 (web#87): the Android way says the install card's words and has none of its own.
  it("the Android way has no words of its own left: no name, no line, no three steps, in either language", () => {
    for (const dict of [zh, en] as Record<string, string>[]) {
      expect(Object.keys(dict).filter((k) => k.startsWith("first.android_share") || k.startsWith("first.way.android_share"))).toEqual([]);
    }
  });

  it("what the Android way says is there in both languages: the card's heading, sentence, button, fold and done line", () => {
    const said = ["install.card_title", "install.pitch", "install.button_android", "install.help", "install.android_stuck", "install.android_step1", "install.android_step2", "install.android_done"];
    for (const dict of [zh, en] as Record<string, string>[]) for (const k of said) expect(dict[k], k).toBeTruthy();
  });

  it("an empty list on a never-saved account says only that, with no steps in it", () => {
    expect(zh["today.never"]).toBe("还没有存入过任何东西。");
    expect(en["today.never"]).toBe("Nothing has been saved yet.");
  });
});

// Project 7390041935 ②: the layer does not come over the box the user has open on the page. It waits for the box.
describe("the first-run layer and the box the user has open", () => {
  it("there is no layer to show: it is not up, whatever the box does", () => {
    for (const boxOpen of [false, true]) for (const up of [false, true]) expect(firstRunUp({ due: false, boxOpen, up })).toBe(false);
  });

  it("the layer is due and the box is shut: it comes", () => {
    expect(firstRunUp({ due: true, boxOpen: false, up: false })).toBe(true);
  });

  it("the layer is due and the box is open: it waits, with a draft in the box or without (the rule does not ask)", () => {
    expect(firstRunUp({ due: true, boxOpen: true, up: false })).toBe(false);
  });

  it("the layer is up: it stays up, and what the page has to put in its box meanwhile waits for it", () => {
    expect(firstRunUp({ due: true, boxOpen: true, up: true })).toBe(true);
    expect(firstRunUp({ due: true, boxOpen: false, up: true })).toBe(true);
  });

  it("the box only holds the layer back for as long as it is open: shut with nothing saved, the layer comes at the next drawing", () => {
    // Every order in which the box is opened and shut while the layer is due ends with the layer up once the box is shut.
    for (const boxes of [[true, false], [true, true, false], [true, false, true, false], [false], [false, true]]) {
      let up = false;
      const seen: boolean[] = [];
      for (const boxOpen of boxes) seen.push((up = firstRunUp({ due: true, boxOpen, up })));
      const firstShut = boxes.indexOf(false);
      // Not before the box is shut for the first time, and from then on always.
      expect(seen.slice(0, firstShut)).toEqual(boxes.slice(0, firstShut).map(() => false));
      expect(seen.slice(firstShut)).toEqual(boxes.slice(firstShut).map(() => true));
    }
  });

  it("a save from the box ends the first run: once the layer is no longer due it is not up, and does not come back by the box being shut", () => {
    let up = firstRunUp({ due: true, boxOpen: true, up: false });
    expect(up).toBe(false);
    // The save goes through: the account has saved, so there is no layer to show any more; then the box shuts.
    up = firstRunUp({ due: false, boxOpen: true, up });
    expect(up).toBe(false);
    up = firstRunUp({ due: false, boxOpen: false, up });
    expect(up).toBe(false);
  });
});
