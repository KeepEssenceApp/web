// An iPhone whose system is too old for notifications: when the one sentence about it is said.
import { describe, expect, it } from "vitest";
import { isIpad, platformOf } from "../src/install-entry";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { iphoneSystem, iphoneTooOld } from "../src/notify-iphone";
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
