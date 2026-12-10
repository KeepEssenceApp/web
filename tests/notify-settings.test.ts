// The three sentences that send the user to "the settings" to turn notifications on, as the installed copy on a phone
// or a tablet says them (web#188): it does not say whose settings they are. Everything else reads the sentences it
// read before, letter for letter. `e2e/notify-stopped.spec.ts` (70 to 74) has the same on a page; the browser cases do
// not run in CI, these do.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { isIpad, platformOf } from "../src/install-entry";
import { settingsKey, type SettingsSentence } from "../src/notify-settings";
import { read } from "./helpers";

const KEYS: SettingsSentence[] = ["notify.off_here", "notify.off_here_never", "notify.stays_off"];
/** Names browsers give, by the shape they have; none was read off a real device here. */
const DEVICES = {
  android: ["Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", 5],
  iphone: ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", 5],
  "an iPad that says so": ["Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", 5],
  "an iPad that says it is a Mac and has touch points": ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15", 5],
} as const;
const COMPUTERS = {
  "a Mac": ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15", 0],
  "a Windows computer": ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", 0],
  "a Windows computer with a touch screen": ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", 10],
} as const;

describe("whose settings the three sentences name", () => {
  for (const [name, [agent, touch]] of Object.entries(DEVICES)) {
    it(`the installed copy on ${name}: the three read the wording that names nobody's; in a browser tab there, the wording from before`, () => {
      const platform = platformOf(agent, touch);
      expect(platform).not.toBe("desktop");
      for (const key of KEYS) {
        expect(settingsKey(key, true, platform)).toBe(`${key}_installed`);
        expect(settingsKey(key, false, platform)).toBe(key);
      }
    });
  }
  it("the two iPads are iPads, and take the iPhone's side: there is one wording for all, and no branch of their own", () => {
    for (const name of ["an iPad that says so", "an iPad that says it is a Mac and has touch points"] as const) {
      const [agent, touch] = DEVICES[name];
      expect(isIpad(agent, touch)).toBe(true);
      expect(platformOf(agent, touch)).toBe("iphone");
    }
    expect(read("src/notify-settings.ts")).not.toMatch(/isIpad|iPad\b.*\?/);
  });
  for (const [name, [agent, touch]] of Object.entries(COMPUTERS)) {
    it(`${name}, in a tab and as the installed window alike: the wording from before`, () => {
      const platform = platformOf(agent, touch);
      expect(platform).toBe("desktop");
      for (const key of KEYS) for (const installed of [true, false]) expect(settingsKey(key, installed, platform)).toBe(key);
    });
  }
});

describe("the words", () => {
  // The name under the icon and in the system's list of apps comes from these three places; a real phone has not been
  // read yet (the two real-phone runs copy both down). The sentences are built from it here, so a change in any of the
  // three, or in the name inside a sentence, fails this case: the sentence is then user experience's to change.
  const manifest = JSON.parse(read("public/manifest.webmanifest")) as { name: string; short_name: string };
  const iconTitle = read("index.html").match(/<meta name="apple-mobile-web-app-title" content="([^"]*)"/)?.[1];
  const name = manifest.name;

  it("the name in the three places is one name", () => {
    expect(name).toBe("KeepEssence");
    expect(manifest.short_name).toBe(name);
    expect(iconTitle).toBe(name);
  });

  it("the installed copy's three sentences, in both languages, carry that name letter for letter, and say neither phone nor browser", () => {
    expect(zh["notify.off_here_installed"]).toBe(`这台设备的通知被关掉了。要去这台设备的设置里，把 ${name} 的通知打开，这里替你开不了。`);
    expect(zh["notify.off_here_never_installed"]).toBe(`这台设备没开通知。想开，要去这台设备的设置里，把 ${name} 的通知打开，这里替你开不了。`);
    expect(zh["notify.stays_off_installed"]).toBe(`好，这台设备先不开通知。以后想开，去这台设备的设置里，把 ${name} 的通知打开。`);
    expect(en["notify.off_here_installed"]).toBe(`Notifications are turned off on this device. You'll need to go to this device's settings and turn on notifications for ${name} — we can't do it from here.`);
    expect(en["notify.off_here_never_installed"]).toBe(`Notifications aren't on for this device. To turn them on, you'll need to go to this device's settings and turn on notifications for ${name} — we can't do it from here.`);
    expect(en["notify.stays_off_installed"]).toBe(`OK, notifications stay off on this device. To turn them on later, go to this device's settings and turn on notifications for ${name}.`);
    for (const key of KEYS) {
      const [inZh, inEn] = [zh[`${key}_installed`], en[`${key}_installed`]];
      // The name stands in each exactly once, and no other run of Latin letters is in the Chinese.
      expect(inZh.match(/[A-Za-z]+/g)).toEqual([name]);
      expect(inEn.split(name)).toHaveLength(2);
      expect(inZh).toContain("这台设备的设置");
      expect(inEn).toContain("this device's settings");
      expect(inZh).not.toMatch(/手机|浏览器|平板/);
      expect(inEn).not.toMatch(/phone|browser|tablet|iPad/i);
    }
  });

  it("the sentences from before are as they were, letter for letter", () => {
    expect(zh["notify.off_here"]).toBe("这台设备的通知被关掉了。要在浏览器的设置里打开，这里替你开不了。");
    expect(zh["notify.off_here_never"]).toBe("这台设备没开通知。想开，要去浏览器的设置里打开，这里替你开不了。");
    expect(zh["notify.stays_off"]).toBe("好，这台设备先不开通知。以后想开，要去浏览器的设置里打开。");
    expect(en["notify.off_here"]).toBe("Notifications are turned off on this device. You'll need to turn them on in your browser settings — we can't do it from here.");
    expect(en["notify.off_here_never"]).toBe("Notifications aren't on for this device. To turn them on, you'll need to do it in your browser settings — we can't do it from here.");
    expect(en["notify.stays_off"]).toBe("OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.");
    // What follows the first two is not changed either.
    expect([zh["notify.off_after"], zh["notify.off_then_press"]]).toEqual(["打开之后回到这里，通知会自己接上。", "打开之后回到这里，点「通知我」。"]);
  });

  it("which wording it is, is chosen in one place, and the four places that say one of the three ask there", () => {
    const strip = read("src/components/NotifyStrip.tsx");
    const page = read("src/pages/AssistantsPage.tsx");
    expect(strip.match(/settingsSentence\("notify\.(off_here|stays_off)"\)/g)).toEqual(['settingsSentence("notify.off_here")', 'settingsSentence("notify.stays_off")']);
    expect(page.match(/settingsSentence\([^)]*\)/g)).toEqual(['settingsSentence("notify.stays_off")', 'settingsSentence(stopped ? "notify.off_here" : "notify.off_here_never")']);
    // Nowhere is one of the three, or its installed wording, asked of the dictionary directly.
    for (const source of [strip, page]) {
      expect(source).not.toMatch(/\bt\(\s*"notify\.(off_here|off_here_never|stays_off)"/);
      expect(source).not.toMatch(/t\([^)]*\? "notify\.(off_here|off_here_never|stays_off)"/);
      expect(source).not.toContain("_installed");
    }
    // The one way to a sentence is the chooser's key.
    expect(strip).toContain("export const settingsSentence = (key: SettingsSentence): string => t(settingsKeyHere(key));");
    // The choice keeps nothing and asks nobody: no storage, no call, and the press's own module is not touched by it.
    const chooser = read("src/notify-settings.ts");
    expect(chooser).toContain("settingsKey(key, runsInstalled(), platformOf(navigator.userAgent, navigator.maxTouchPoints))");
    expect(chooser).not.toMatch(/localStorage|sessionStorage|\bapi\b|fetch\(/);
    expect(read("src/push.ts")).not.toMatch(/notify-settings|_installed|runsInstalled/);
  });
});
