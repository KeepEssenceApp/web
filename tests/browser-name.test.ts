// web#631: who came with a key is shown as a sign-in names its device, when it is a browser.
import { describe, expect, it } from "vitest";
import { CALLER_MAX, browserOf, callerSaid, deviceNameOf } from "../src/browser-name";
import { lastUseOf, lineWhoOf, revokeAskOf } from "../src/keys";

const CHROME_LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EDGE_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const FIREFOX_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const SAFARI_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const SAFARI_IPAD = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const LONG = "some-agent-nobody-here-has-heard-of/1.0 (+https://example.com/agent; made up)";

describe("who came with a key, as it is shown (web#631)", () => {
  it("names a browser as a sign-in names its device: Chrome, Edge, Firefox and Safari, each with its system", () => {
    expect(callerSaid(CHROME_LINUX)).toBe("Chrome · Linux");
    expect(callerSaid(EDGE_WINDOWS)).toBe("Edge · Windows");
    expect(callerSaid(FIREFOX_MAC)).toBe("Firefox · Mac");
    expect(callerSaid(SAFARI_IPHONE)).toBe("Safari · iPhone");
    expect(callerSaid(SAFARI_MAC)).toBe("Safari · Mac");
    expect(callerSaid(CHROME_ANDROID)).toBe("Chrome · Android");
    expect(callerSaid(SAFARI_IPAD)).toBe("Safari · iPad");
    expect(callerSaid(`  ${CHROME_LINUX}\n`)).toBe("Chrome · Linux");
  });

  it("is the one way a sign-in names its device: the same words for the same text", () => {
    for (const ua of [CHROME_LINUX, EDGE_WINDOWS, FIREFOX_MAC, SAFARI_IPHONE, SAFARI_MAC, CHROME_ANDROID, SAFARI_IPAD]) expect(callerSaid(ua), ua).toBe(deviceNameOf(ua));
    // What a sign-in called its device before the two were one (`SignIn.tsx`), unchanged.
    expect(deviceNameOf("Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 SomethingElse/1.0")).toBe("Web · Linux");
    expect(deviceNameOf("something")).toBe("Web");
    expect(browserOf("something")).toEqual({ browser: null, os: "" });
    expect(deviceNameOf("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")).toBe("Chrome");
  });

  it("leaves what is not a browser as it is: an assistant's name, node, curl, a name with a browser's word in it", () => {
    for (const name of ["Claude Code", "node", "curl/8.5", "快捷指令", "浏览器扩展", "Chrome 扩展 · Mac", "my-script Chrome/1.0 (Linux)", "undici"]) expect(callerSaid(name), name).toBe(name);
    expect(callerSaid("  node ")).toBe("node");
  });

  it("shows nothing for nothing", () => {
    for (const none of [null, undefined, "", "   "]) expect(callerSaid(none)).toBeNull();
  });

  it(`cuts what it does not know to ${CALLER_MAX} characters, the … one of them, and a browser's line with no browser it knows too`, () => {
    expect(CALLER_MAX).toBe(40);
    expect(callerSaid(LONG)).toBe("some-agent-nobody-here-has-heard-of/1.0…");
    expect(Array.from(callerSaid(LONG)!)).toHaveLength(40);
    expect(callerSaid("x".repeat(40))).toBe("x".repeat(40));
    expect(callerSaid("x".repeat(41))).toBe(`${"x".repeat(39)}…`);
    // Counted in characters, not in halves of one.
    expect(callerSaid("😀".repeat(41))).toBe(`${"😀".repeat(39)}…`);
    expect(callerSaid("阿".repeat(50))).toBe(`${"阿".repeat(39)}…`);
    // No blank before the "…".
    expect(callerSaid(`${"y".repeat(38)} ${"z".repeat(10)}`)).toBe(`${"y".repeat(38)}…`);
    const bot = "Mozilla/5.0 (compatible; SomeFetcher/2.1; +https://example.com/fetcher.html)";
    expect(callerSaid(bot)).toBe("Mozilla/5.0 (compatible; SomeFetcher/2.…");
    expect(Array.from(callerSaid(bot)!)).toHaveLength(40);
  });

  it("is what the line Last used, the question before revoking and a line of the record each say", () => {
    const at = "2026-12-25T03:00:00Z";
    expect(lastUseOf({ last_used_at: at, last_used_by: CHROME_LINUX, last_action: "save" })).toEqual({ by: "Chrome · Linux", did: "save", at });
    expect(lastUseOf({ last_used_at: at, last_used_by: LONG, last_action: "save" })?.by).toBe("some-agent-nobody-here-has-heard-of/1.0…");
    expect(revokeAskOf({ last_used_at: at, last_used_by: EDGE_WINDOWS })).toEqual({ is: "used_by", who: "Edge · Windows", at });
    expect(revokeAskOf({ last_used_at: at, last_used_by: " " })).toEqual({ is: "used" });
    expect(lineWhoOf({ action: "save", client: FIREFOX_MAC })).toBe("Firefox · Mac");
    expect(lineWhoOf({ action: "read", client: "node" })).toBe("node");
    expect(lineWhoOf({ action: "read", client: null })).toBeNull();
    // A copy names the user's own device, by the name the user gave it: whole, 60 characters at most.
    expect(lineWhoOf({ action: "copy", client: ` ${"书".repeat(60)} ` })).toBe("书".repeat(60));
    expect(lineWhoOf({ action: "copy", client: " " })).toBeNull();
  });
});
