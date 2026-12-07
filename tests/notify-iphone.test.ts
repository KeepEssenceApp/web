// An iPhone whose system is too old for notifications: when the one sentence about it is said.
import { describe, expect, it } from "vitest";
import { isIpad, platformOf } from "../src/install-entry";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { iphoneSystem, iphoneTooOld, tabBrowserOf } from "../src/notify-iphone";
import { read } from "./helpers";

const iphone = (system: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${system} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1`;
const IPAD = "Mozilla/5.0 (iPad; CPU OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1";
const IPAD_AS_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15";

describe("an iPhone too old for notifications", () => {
  it("reads the system version from the browser's name, and guesses nothing", () => {
    expect(iphoneSystem(iphone("16_3"))).toEqual([16, 3]);
    expect(iphoneSystem(iphone("16_3_1"))).toEqual([16, 3]);
    expect(iphoneSystem(iphone("9_3"))).toEqual([9, 3]);
    expect(iphoneSystem("Mozilla/5.0 (iPhone; like Mac OS X) Safari/604.1")).toBeNull();
    expect(iphoneSystem(IPAD)).toBeNull();
  });

  it.each([
    ["16_3", true],
    ["15_8", true],
    ["16_0", true],
    ["9_3", true],
    ["16_4", false],
    ["16_4_1", false],
    ["16_10", false],
    ["17_0", false],
    ["18_6", false],
  ])("iPhone OS %s: %s", (system, old) => {
    expect(iphoneTooOld(iphone(system))).toBe(old);
  });

  it("is not said for an iPad, whatever its system and whichever name it gives", () => {
    expect(iphoneTooOld(IPAD)).toBe(false);
    expect(iphoneTooOld(IPAD_AS_MAC)).toBe(false);
  });

  it("is not said when the name carries no version", () => {
    expect(iphoneTooOld("Mozilla/5.0 (iPhone; like Mac OS X) Safari/604.1")).toBe(false);
  });

  it("does not look at where the app was opened: a browser tab and the main screen are told the same", () => {
    // The browser's name is all it is given, and nothing in the file asks whether the app runs from the main screen.
    expect(iphoneTooOld.length).toBe(1);
    expect(read("src/notify-iphone.ts")).not.toMatch(/standalone|runsInstalled|OLD_ONLY_FROM_MAIN_SCREEN/);
    // Notifications asks it before it asks whether to say "add it to the main screen first".
    const page = read("src/pages/AssistantsPage.tsx");
    expect(page).toContain("iphoneTooOld(navigator.userAgent)");
    expect(page).toContain("apple && !tooOld && !runsInstalled()");
  });

  it("the words are the ones user experience gave, and the sentence from before about adding the web page is gone", () => {
    expect(zh["notify.too_old"]).toBe("这部 iPhone 的系统太旧，收不到通知。把系统更新到 16.4 或更新的版本，再回到这里。");
    expect(en["notify.too_old"]).toBe("This iPhone's software is too old for notifications. Update to iOS 16.4 or later, then come back here.");
    expect(zh["notify.too_old_today"]).toBe("解读好了的都在「今天」里。");
    expect(en["notify.too_old_today"]).toBe("Your finished analyses are in Today.");
    // It names Today and the analyses as the product does everywhere else.
    expect(en["notify.too_old_today"]).toContain(en["nav.today"]);
    expect(en["today.analyses"]).toMatch(/^Analyses/);
    expect(Object.keys(zh)).not.toContain("notify.ios");
    expect(Object.keys(en)).not.toContain("notify.ios");
  });
});

describe("which device a sentence names", () => {
  it("an iPad says so, or says it is a Mac and has touch points; a Mac has none and is not an iPad", () => {
    expect(isIpad(IPAD, 5)).toBe(true);
    expect(isIpad(IPAD_AS_MAC, 5)).toBe(true);
    expect(isIpad(IPAD_AS_MAC, 2)).toBe(true);
    expect(isIpad(IPAD_AS_MAC, 0)).toBe(false);
    expect(isIpad(IPAD_AS_MAC, 1)).toBe(false);
    expect(isIpad(iphone("18_6"), 5)).toBe(false);
    // The two go together: what `isIpad` calls an iPad, `platformOf` takes the iPhone's way; a Mac is a computer.
    expect(platformOf(IPAD_AS_MAC, 5)).toBe("iphone");
    expect(platformOf(IPAD_AS_MAC, 0)).toBe("desktop");
  });
});

// A tab on an iPhone or iPad, the app not on the main screen: which browser it is decides what is said (cto,
// 2026-12-07). The names below have the shape these browsers give; none was read off a real phone here.
const system = "(iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const NAMES = {
  safari: `Mozilla/5.0 ${system} Version/17.5 Mobile/15E148 Safari/604.1`,
  safariOnIpad: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chrome: `Mozilla/5.0 ${system} CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1`,
  edge: `Mozilla/5.0 ${system} Version/17.0 EdgiOS/126.2592.86 Mobile/15E148 Safari/605.1.15`,
  firefox: `Mozilla/5.0 ${system} FxiOS/127.0 Mobile/15E148 Safari/605.1.15`,
  // A browser this file knows nothing of, which puts its own mark into Safari's name.
  marked: `Mozilla/5.0 ${system} Version/17.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`,
  markedAtTheEnd: `Mozilla/5.0 ${system} Version/17.5 Mobile/15E148 Safari/604.1 SomeApp/3.2`,
  wechat: `Mozilla/5.0 ${system} Mobile/15E148 MicroMessenger/8.0.50(0x1800323a) NetType/WIFI Language/zh_CN`,
  wechatWithSafari: `Mozilla/5.0 ${system} Version/17.5 Mobile/15E148 Safari/604.1 MicroMessenger/8.0.50(0x1800323a)`,
  webView: `Mozilla/5.0 ${system} Mobile/15E148`,
  webViewOfAnApp: `Mozilla/5.0 ${system} Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.31.107]`,
};

describe("which browser a tab on an iPhone or iPad is", () => {
  it.each([
    ["safari", "safari"],
    ["safariOnIpad", "safari"],
    ["chrome", "other"],
    ["edge", "other"],
    ["firefox", "other"],
    ["marked", "other"],
    ["markedAtTheEnd", "other"],
    ["wechat", "in-app"],
    ["wechatWithSafari", "in-app"],
    ["webView", "in-app"],
    ["webViewOfAnApp", "in-app"],
  ] as const)("%s: %s", (name, kind) => {
    expect(tabBrowserOf(NAMES[name])).toBe(kind);
  });

  it("an iPad that gives a Mac's name gives Safari's, without Mobile/; with a mark of another browser it is not Safari", () => {
    expect(tabBrowserOf(IPAD_AS_MAC)).toBe("safari");
    expect(tabBrowserOf(IPAD_AS_MAC.replace("Version/15.6", "Version/15.6 EdgiOS/126.0"))).toBe("other");
    expect(tabBrowserOf(iphone("18_6"))).toBe("safari");
  });

  it("goes by the name alone, and is asked only for a tab on an iPhone or iPad without notifications", () => {
    expect(tabBrowserOf.length).toBe(1);
    const page = read("src/pages/AssistantsPage.tsx");
    expect(page).toContain("const tab = addFirst ? tabBrowserOf(navigator.userAgent) : null;");
    // Too old comes first, then a page inside another app, then Safari, then the sentence from before.
    const order = ["tooOld\n    ? t(\"notify.too_old\")", 'tab === "in-app"', 'tab === "safari"', "addFirst\n"].map((part) => page.indexOf(part));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The steps are Safari's alone; the last line goes with Safari's steps, with a page inside another app and with too old.
    expect(page).toContain('const steps = tab === "safari" ? [t("notify.add_step1"), t("notify.add_step2"), t("notify.add_step3")] : [];');
    expect(page).toContain('tooOld || tab === "safari" || tab === "in-app" ? [t("notify.too_old_today")]');
  });

  it("the words are the ones user experience gave; the sentence from before stays for the other browsers", () => {
    expect(zh["notify.from_icon"]).toBe("在 iPhone 上，通知要从主屏幕上的 KeepEssence 图标打开才收得到。");
    expect(zh["notify.from_icon_ipad"]).toBe("在 iPad 上，通知要从主屏幕上的 KeepEssence 图标打开才收得到。");
    expect([zh["notify.add_step1"], zh["notify.add_step2"], zh["notify.add_step3"]]).toEqual(["点浏览器的「分享」，选「添加到主屏幕」。", "回到主屏幕，点 KeepEssence 图标打开。", "再来这一页，点「通知我」，然后点「允许」。"]);
    expect(zh["notify.in_app"]).toBe("这里开不了通知。请先用 Safari 打开 KeepEssence，再来这一页。");
    expect(en["notify.from_icon"]).toBe("On iPhone, notifications only arrive when you open KeepEssence from its Home Screen icon.");
    expect(en["notify.from_icon_ipad"]).toBe("On iPad, notifications only arrive when you open KeepEssence from its Home Screen icon.");
    expect([en["notify.add_step1"], en["notify.add_step2"], en["notify.add_step3"]]).toEqual(['Tap Share in your browser, then "Add to Home Screen".', "Go to your Home Screen and open KeepEssence from its icon.", 'Come back to this page, tap "Notify me", then "Allow".']);
    expect(en["notify.in_app"]).toBe("Notifications can't be turned on here. Open KeepEssence in Safari first, then come back to this page.");
    // The iPad's sentence differs from the iPhone's in the device's name alone.
    expect(zh["notify.from_icon_ipad"]).toBe(zh["notify.from_icon"].replace("iPhone", "iPad"));
    expect(en["notify.from_icon_ipad"]).toBe(en["notify.from_icon"].replace("iPhone", "iPad"));
    // Step three names the button by the name the button has, and the words carry no number: the list numbers them.
    expect(zh["notify.add_step3"]).toContain(`「${zh["notify.me"]}」`);
    expect(en["notify.add_step3"]).toContain(`"${en["notify.me"]}"`);
    for (const key of ["notify.add_step1", "notify.add_step2", "notify.add_step3"] as const) for (const words of [zh, en]) expect(words[key]).not.toMatch(/^\s*\d/);
    expect(zh["notify.add_first"]).toBe("在 iPhone 上，要先把 KeepEssence 加到主屏幕才能收到通知。");
    expect(en["notify.add_first"]).toBe("On iPhone, add KeepEssence to your Home Screen first to get notifications.");
  });
});

describe("the account's switch and the line under it", () => {
  it("the row says nothing about the account, on or off: one line under the switch says it, in one place (user experience, 2026-12-07)", () => {
    // Off, the row never said it twice (the key for that is gone); the two sentences are the ones they were.
    expect(Object.keys(zh)).not.toContain("notify.all_off");
    expect(Object.keys(en)).not.toContain("notify.all_off");
    expect(zh["notify.all"]).toBe("账户里开着，对你所有设备生效。");
    expect(zh["notify.off"]).toBe("通知关着，所有设备都不发。");
    expect(en["notify.all"]).toBe("On for your account (all your devices).");
    // English: the sentence for "off" is the one for "on" with one word changed, so the two take the same number of
    // lines at nearly every width (user experience, 2026-12-07 night; it was "Notifications are off; nothing is sent
    // to any device.", which took two lines at 320 px where the other took one). Chinese is as it was.
    expect(en["notify.off"]).toBe("Off for your account (all your devices).");
    expect(en["notify.off"]).toBe(en["notify.all"].replace(/^On /, "Off "));
    const page = read("src/pages/AssistantsPage.tsx");
    // The row: the switch's name and the switch. In English on a phone the sentence that followed the name took a
    // second line while the switch was on, and turning it off moved the switch up under the finger.
    expect(page).toMatch(/<div class="row spread">\s*<span>\{t\("notify\.switch"\)\}<\/span>\s*<Switch\b/);
    // The line: one element in one place, which shows the one sentence or the other (the name the cases know the
    // sentence for "on" by goes with that sentence) and carries the one it does not show, for its height.
    expect(page).toMatch(
      /<p class="quiet small notify-account" data-other=\{t\(s\.notify \? "notify\.off" : "notify\.all"\)\}>\s*\{s\.notify \? <span data-testid="notify-scope">\{t\("notify\.all"\)\}<\/span> : <span>\{t\("notify\.off"\)\}<\/span>\}\s*<\/p>/,
    );
    // Each of the two sentences is named in the page twice and no more: once to be shown, once to lend its height.
    expect(page.split('"notify.all"')).toHaveLength(3);
    expect(page.split('"notify.off"')).toHaveLength(3);
    expect(page).not.toContain("notify.all_off");
  });

  it("the line is as high as the taller of its two sentences: the one that is not shown lies under the other, unseen, and no height is written down", () => {
    const css = read("src/styles/app.css");
    // Both sentences in one cell; the one that is not shown takes its room and is neither seen nor read out.
    expect(css).toContain(".notify-account { display: grid; }");
    expect(css).toContain(".notify-account > span, .notify-account::after { grid-area: 1 / 1; min-width: 0; }");
    expect(css).toContain(".notify-account::after { content: attr(data-other); visibility: hidden; }");
    // The room is the sentence's own: no rule gives the line a height in pixels (cto, 2026-12-07).
    const rules = css.split("\n").filter((line) => line.includes(".notify-account"));
    expect(rules).toHaveLength(3);
    for (const rule of rules) expect(rule).not.toMatch(/height|px/);
  });
});
