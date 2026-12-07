// "How to get there": which browser on which platform is known for sure (a cell), and when the middle sentence of
// "notifications are turned off on this device" can be said whole. The product's own tables are still empty: the
// sentences and menu names of these tests are made up, to run the rule.
import { describe, expect, it } from "vitest";
import { MENUS, SENTENCES, cellOf, howTo, type Menus, type Sentences } from "../src/notify-how";

const CHROME = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const GOOGLE = [{ brand: "Chromium" }, { brand: "Google Chrome" }, { brand: "Not_A Brand" }];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const tab = { maxTouchPoints: 5, installed: false };

describe("which browser this is, for sure", () => {
  it("Chrome on Android, in a tab, that says Google Chrome among its brands", () => {
    expect(cellOf({ userAgent: CHROME, brands: GOOGLE, ...tab })).toBe("android-chrome");
  });

  it.each([
    ["Samsung Internet", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", [{ brand: "Chromium" }, { brand: "Samsung Internet" }]],
    ["Edge", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36 EdgA/142.0.0.0", [{ brand: "Chromium" }, { brand: "Microsoft Edge" }]],
    ["Opera", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36 OPR/90.0.0.0", [{ brand: "Chromium" }, { brand: "Opera" }]],
    ["Firefox", "Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0", undefined],
    ["a browser built on the same engine whose name looks like Chrome's and whose brand is its own", CHROME, [{ brand: "Chromium" }, { brand: "Brave" }]],
    ["a browser whose name looks like Chrome's and that has no brands", CHROME, undefined],
    ["a page inside another app (a web view)", "Mozilla/5.0 (Linux; Android 15; SM-S911B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36", GOOGLE],
    ["a name that carries another browser's mark, even with Chrome's brand", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", GOOGLE],
  ])("not %s", (_, userAgent, brands) => {
    expect(cellOf({ userAgent, brands, ...tab })).toBeNull();
  });

  it("not Chrome on Android opened as the installed app: there is no browser menu to point at", () => {
    expect(cellOf({ userAgent: CHROME, brands: GOOGLE, maxTouchPoints: 5, installed: true })).toBeNull();
  });

  it("an iPhone or iPad, opened from the main screen; not in a browser tab", () => {
    expect(cellOf({ userAgent: IPHONE, maxTouchPoints: 5, installed: true })).toBe("ios-main-screen");
    expect(cellOf({ userAgent: IPAD, maxTouchPoints: 5, installed: true })).toBe("ios-main-screen");
    expect(cellOf({ userAgent: IPHONE, maxTouchPoints: 5, installed: false })).toBeNull();
  });

  it("not a computer, whatever its browser", () => {
    expect(cellOf({ userAgent: IPAD, maxTouchPoints: 0, installed: true })).toBeNull();
    expect(cellOf({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36", brands: GOOGLE, maxTouchPoints: 0, installed: false })).toBeNull();
  });
});

describe("the middle sentence", () => {
  const sentences: Sentences = { "android-chrome": { zh: "在 Chrome 里依次点 {menu}、{site}，把通知打开。", en: "In Chrome, go to {menu}, then {site}, and turn notifications on." } };
  const menus: Menus = { "android-chrome": { zh: { menu: "设置", site: "网站设置" }, en: { menu: "Settings", site: "Site settings" } } };

  it("follows the page's language, and names the menus in the browser's language", () => {
    expect(howTo("android-chrome", "zh", "zh-CN", sentences, menus)).toBe("在 Chrome 里依次点 设置、网站设置，把通知打开。");
    expect(howTo("android-chrome", "en", "en-AU", sentences, menus)).toBe("In Chrome, go to Settings, then Site settings, and turn notifications on.");
    // A Chinese page in a browser set to English: the sentence is Chinese, the menu names are the ones on its screen.
    expect(howTo("android-chrome", "zh", "en", sentences, menus)).toBe("在 Chrome 里依次点 Settings、Site settings，把通知打开。");
    expect(howTo("android-chrome", "en", "zh", sentences, menus)).toBe("In Chrome, go to 设置, then 网站设置, and turn notifications on.");
  });

  it("is not said for a browser whose language is neither Chinese nor English", () => {
    for (const browser of ["ja", "ja-JP", "fr-FR", "zhx", "enx", ""]) expect(howTo("android-chrome", "zh", browser, sentences, menus), browser).toBeNull();
  });

  it("is not said for a browser that is not known for sure, a cell without its sentence, or a slot without its name", () => {
    expect(howTo(null, "zh", "zh-CN", sentences, menus)).toBeNull();
    expect(howTo("ios-main-screen", "zh", "zh-CN", sentences, menus)).toBeNull();
    expect(howTo("android-chrome", "zh", "zh-CN", { "android-chrome": { en: sentences["android-chrome"]!.en! } }, menus)).toBeNull();
    expect(howTo("android-chrome", "zh", "zh-CN", sentences, { "android-chrome": { zh: { menu: "设置" } } })).toBeNull();
    expect(howTo("android-chrome", "zh", "en-GB", sentences, { "android-chrome": { zh: menus["android-chrome"]!.zh! } })).toBeNull();
  });

  it("needs no menu names when the sentence has no slot", () => {
    expect(howTo("ios-main-screen", "zh", "zh-Hans-CN", { "ios-main-screen": { zh: "到手机的通知里把它打开。" } }, {})).toBe("到手机的通知里把它打开。");
  });

  it("has no words of its own yet: every browser gets the first and the last sentence only", () => {
    expect(SENTENCES).toEqual({});
    expect(MENUS).toEqual({});
    expect(howTo("android-chrome", "zh", "zh-CN")).toBeNull();
    expect(howTo("ios-main-screen", "en", "en-US")).toBeNull();
  });
});
