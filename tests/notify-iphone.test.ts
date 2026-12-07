// An iPhone whose system is too old for notifications: when the one sentence about it is said.
import { describe, expect, it } from "vitest";
import { isIpad, platformOf } from "../src/install-entry";
import { OLD_ONLY_FROM_MAIN_SCREEN, iphoneSystem, iphoneTooOld } from "../src/notify-iphone";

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
  ])("opened from the main screen with iPhone OS %s: %s", (system, old) => {
    expect(iphoneTooOld(iphone(system), true)).toBe(old);
  });

  it("is not said for an iPad, whatever its system and whichever name it gives", () => {
    expect(iphoneTooOld(IPAD, true)).toBe(false);
    expect(iphoneTooOld(IPAD_AS_MAC, true)).toBe(false);
  });

  it("is not said when the name carries no version", () => {
    expect(iphoneTooOld("Mozilla/5.0 (iPhone; like Mac OS X) Safari/604.1", true)).toBe(false);
  });

  it("is said only for the app opened from the main screen; one constant decides that", () => {
    expect(OLD_ONLY_FROM_MAIN_SCREEN).toBe(true);
    expect(iphoneTooOld(iphone("16_3"), false)).toBe(false);
    expect(iphoneTooOld(iphone("15_8"), false)).toBe(false);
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
