// web#85: someone who picked a language on the site got the sign-in page in the browser's language instead. The app
// now takes `?lang=zh` / `?lang=en` from the address it is opened with, when this browser has kept no language.
import { describe, expect, it } from "vitest";
import { startLang } from "../src/i18n/start";

const BROWSERS = ["en-US", "zh-CN", "zh-TW", "fr-FR", "", undefined];
/** What the browser's language alone gives, as before this change. */
const byBrowser = (browser: string | undefined) => ((browser || "en").toLowerCase().startsWith("zh") ? "zh" : "en");

describe("the language the app starts in", () => {
  it("is the one this browser has kept, whatever the address and the browser say", () => {
    for (const kept of ["zh", "en"]) {
      for (const search of ["", "?lang=zh", "?lang=en", "?lang=fr", "?code=ABCD&lang=zh"]) {
        for (const browser of BROWSERS) {
          expect(startLang(kept, search, browser), `${kept} ${search} ${browser}`).toEqual({ lang: kept, keep: false });
        }
      }
    }
  });

  it("is the address's `lang` when nothing is kept, and is then to be kept", () => {
    for (const asked of ["zh", "en"]) {
      for (const browser of BROWSERS) {
        expect(startLang(null, `?lang=${asked}`, browser), `${asked} ${browser}`).toEqual({ lang: asked, keep: true });
      }
    }
  });

  it("reads `lang` among other parameters, and leaves them alone", () => {
    expect(startLang(null, "?code=ABCD&lang=zh", "en-US")).toEqual({ lang: "zh", keep: true });
    expect(startLang(null, "?lang=en&request=r_1", "zh-CN")).toEqual({ lang: "en", keep: true });
  });

  it("follows the browser when there is no parameter, and keeps nothing", () => {
    for (const search of ["", "?", "?code=ABCD", "?language=zh", "?langs=zh"]) {
      for (const browser of BROWSERS) {
        expect(startLang(null, search, browser), `${search} ${browser}`).toEqual({ lang: byBrowser(browser), keep: false });
      }
    }
    expect(startLang(null, "", "zh-CN").lang).toBe("zh");
    expect(startLang(null, "", "zh-TW").lang).toBe("zh");
    expect(startLang(null, "", "en-US").lang).toBe("en");
    expect(startLang(null, "", "fr-FR").lang).toBe("en");
    expect(startLang(null, "", undefined).lang).toBe("en");
  });

  it("takes any other value as no parameter: only `zh` and `en`, written exactly so", () => {
    const others = ["?lang=", "?lang", "?lang=fr", "?lang=ZH", "?lang=EN", "?lang=Zh", "?lang=zh-CN", "?lang=zh-Hans", "?lang=en-US",
      "?lang=zh%20", "?lang=%20en", "?lang=zh,en", "?lang=zhen", "?lang=1", "?lang=null", "?LANG=zh", "?Lang=en"];
    for (const search of others) {
      for (const browser of BROWSERS) {
        expect(startLang(null, search, browser), `${search} ${browser}`).toEqual({ lang: byBrowser(browser), keep: false });
      }
    }
  });

  it("goes by the first `lang` when the address has it twice", () => {
    expect(startLang(null, "?lang=zh&lang=en", "en-US")).toEqual({ lang: "zh", keep: true });
    expect(startLang(null, "?lang=fr&lang=zh", "en-US")).toEqual({ lang: "en", keep: false });
  });

  it("takes a kept value that is not a language as nothing kept", () => {
    for (const kept of ["", "fr", "ZH", "zh-CN", "null"]) {
      expect(startLang(kept, "?lang=zh", "en-US"), kept).toEqual({ lang: "zh", keep: true });
      expect(startLang(kept, "", "zh-CN"), kept).toEqual({ lang: "zh", keep: false });
      expect(startLang(kept, "?lang=fr", "en-US"), kept).toEqual({ lang: "en", keep: false });
    }
  });
});
