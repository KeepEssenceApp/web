// internal-qa#196: which browsers the install page sends to Safari before its first step, and the address it sends them to.
import { describe, expect, it } from "vitest";
import { otherIosBrowser, safariAddress } from "../src/install-entry";

const ios = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;

describe("an iPhone's browser other than Safari", () => {
  it("Chrome, Firefox, Edge, Opera, DuckDuckGo and the Google app say so by a word of their own", () => {
    for (const tail of ["CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1", "FxiOS/133.0 Mobile/15E148 Safari/605.1.15", "Version/18.0 EdgiOS/131.0.2903.68 Mobile/15E148 Safari/605.1.15", "OPiOS/16.0.15 Mobile/15E148 Safari/9537.53", "Version/18.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15", "GSA/345.0 Mobile/15E148 Safari/604.1"]) {
      expect(otherIosBrowser(ios(tail)), tail).toBe(true);
    }
  });

  it("Safari is not one, on an iPhone, on an iPad that says it is a Mac, or as the installed app; and nothing off an iPhone is", () => {
    expect(otherIosBrowser(ios("Version/18.5 Mobile/15E148 Safari/604.1"))).toBe(false);
    expect(otherIosBrowser(ios("Mobile/15E148"))).toBe(false);
    expect(otherIosBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15", 5)).toBe(false);
    // Chrome on an iPad that says it is a Mac.
    expect(otherIosBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1", 5)).toBe(true);
    expect(otherIosBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", 5)).toBe(false);
    expect(otherIosBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe(false);
  });

  it("the address for Safari is this page's host and path, and nothing of its query or fragment", () => {
    const at = new URL("https://app.example.test/assistants/account?install-entry=on&x=kd_secret#u=1");
    expect(safariAddress(at)).toEqual({ open: "x-safari-https://app.example.test/assistants/account", plain: "https://app.example.test/assistants/account" });
    expect(safariAddress(new URL("http://127.0.0.1:8803/account"))).toEqual({ open: "x-safari-http://127.0.0.1:8803/account", plain: "http://127.0.0.1:8803/account" });
  });
});
