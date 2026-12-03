// web#85 (Project's ruling: project#1, comment 7372786826). Someone who picked a language on the site and came on to
// the app got the sign-in page in the browser's language, and its sign-up link led back to the site in that language.
// The app now takes `?lang=zh` / `?lang=en` from the address it is opened with:
// - this browser has kept no language and the value is one of the two: the app starts in it and keeps it;
// - a language kept earlier wins, and the parameter is ignored;
// - any other value is as good as no parameter: the browser's language, as before;
// - once signed in, the account's language takes over, as before.
// Every case starts from a fresh browser profile. The cases before "signed in" only open the sign-in page: no code is
// asked for, and nothing depends on the fake.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

type Lang = "zh" | "en";
const LANGS: Lang[] = ["zh", "en"];
const other = (lang: Lang): Lang => (lang === "zh" ? "en" : "zh");
/** The browser's own language, per interface language. */
const LOCALE = { zh: "zh-CN", en: "en-US" };
const SEND = { zh: "发验证码", en: "Send a code" };
/** Where the sign-up link leads: the site, in the same language. */
const JOIN = { zh: "https://www.keepessence.app/zh/#join", en: "https://www.keepessence.app/#join" };
const HTML = { zh: "zh-Hans", en: "en" };
const TODAY = { zh: "今天", en: "Today" };

/** A profile nobody has used: nothing kept, and the browser prefers `browser`. */
async function fresh(browser: Browser, baseURL: string | undefined, lang: Lang) {
  const ctx = await browser.newContext({ locale: LOCALE[lang], baseURL });
  return { ctx, page: await ctx.newPage() };
}

/** The sign-in page is in `lang`: its button, the page's language, and the sign-up link to the site in that language. */
async function signInPageIs(page: Page, lang: Lang) {
  await expect(page.locator('form button[type="submit"]')).toHaveText(SEND[lang]);
  await expect(page.locator(".front-foot a")).toHaveAttribute("href", JOIN[lang]);
  await expect(page.locator("html")).toHaveAttribute("lang", HTML[lang]);
}

/** The language this browser has kept, or null. */
const kept = (page: Page) => page.evaluate(() => localStorage.getItem("ke.lang"));

test.describe("web#85: coming in with ?lang=", () => {
  for (const browserLang of LANGS) {
    for (const asked of LANGS) {
      test(`browser ${LOCALE[browserLang]}, /?lang=${asked}: the sign-in page and its sign-up link are in ${asked}, and stay so after a reload`, async ({ browser, baseURL }) => {
        const { ctx, page } = await fresh(browser, baseURL, browserLang);
        await page.goto(`/?lang=${asked}`);
        await signInPageIs(page, asked);
        expect(await kept(page)).toBe(asked);
        // Reload, with the parameter still in the address.
        await page.reload();
        await signInPageIs(page, asked);
        // And opened again without it: the language was kept.
        await page.goto("/");
        await signInPageIs(page, asked);
        await page.reload();
        await signInPageIs(page, asked);
        expect(await kept(page)).toBe(asked);
        await ctx.close();
      });
    }

    test(`browser ${LOCALE[browserLang]}, no parameter: the browser's language, and nothing is kept`, async ({ browser, baseURL }) => {
      const { ctx, page } = await fresh(browser, baseURL, browserLang);
      await page.goto("/");
      await signInPageIs(page, browserLang);
      expect(await kept(page)).toBeNull();
      await page.reload();
      await signInPageIs(page, browserLang);
      expect(await kept(page)).toBeNull();
      await ctx.close();
    });

    test(`browser ${LOCALE[browserLang]}, any other value: the browser's language, and nothing is kept`, async ({ browser, baseURL }) => {
      const { ctx, page } = await fresh(browser, baseURL, browserLang);
      const others = ["?lang=fr", "?lang=", "?lang", "?lang=ZH", "?lang=EN", "?lang=zh-CN", "?lang=en-US", "?lang=zh%20", "?LANG=zh", "?LANG=en",
        `?lang=fr&lang=${other(browserLang)}`, `?language=${other(browserLang)}`];
      for (const search of others) {
        await page.goto(`/${search}`);
        await signInPageIs(page, browserLang);
        expect(await kept(page), search).toBeNull();
      }
      // Nothing was kept on the way, so a value that counts still does.
      await page.goto(`/?lang=${other(browserLang)}`);
      await signInPageIs(page, other(browserLang));
      await ctx.close();
    });

    test(`browser ${LOCALE[browserLang]}: a language kept earlier beats the parameter`, async ({ browser, baseURL }) => {
      for (const earlier of LANGS) {
        const { ctx, page } = await fresh(browser, baseURL, browserLang);
        await page.goto("/");
        await page.evaluate((lang) => localStorage.setItem("ke.lang", lang), earlier);
        await page.goto(`/?lang=${other(earlier)}`);
        await signInPageIs(page, earlier);
        expect(await kept(page)).toBe(earlier);
        await page.reload();
        await signInPageIs(page, earlier);
        await ctx.close();
      }
    });

    test(`browser ${LOCALE[browserLang]}: the first language that came in is the kept one, a later parameter does not change it`, async ({ browser, baseURL }) => {
      const first = other(browserLang);
      const { ctx, page } = await fresh(browser, baseURL, browserLang);
      await page.goto(`/?lang=${first}`);
      await signInPageIs(page, first);
      await page.goto(`/?lang=${other(first)}`);
      await signInPageIs(page, first);
      expect(await kept(page)).toBe(first);
      await ctx.close();
    });
  }

  test("the parameter counts on any address the app is opened with, and the other parameters stay", async ({ browser, baseURL }) => {
    const { ctx, page } = await fresh(browser, baseURL, "en");
    await page.goto("/approve?code=ABCD&lang=zh");
    await signInPageIs(page, "zh");
    expect(await kept(page)).toBe("zh");
    expect(new URL(page.url()).search).toBe("?code=ABCD&lang=zh");
    await ctx.close();
  });

  test.describe("signed in", () => {
    test.skip(!FAKE, "relies on the fake's hooks");

    test("signing in: the account's language takes over from the one the address gave, and a reload with the parameter stays in it", async ({ browser, baseURL, request }) => {
      // The account exists and is in Chinese; the browser prefers English and the address says English.
      await reset(request, { account_lang: "zh" });
      const { ctx, page } = await fresh(browser, baseURL, "en");
      await page.goto("/?lang=en");
      await signInPageIs(page, "en");
      await signIn(page, "/?lang=en");
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.zh);
      expect(await kept(page)).toBe("zh");
      await page.goto("/?lang=en");
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.zh);
      await page.reload();
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.zh);
      expect((await state(request)).user.lang).toBe("zh");
      await ctx.close();
    });

    test("a signed-in device that has kept nothing: the address's language does not outlast the account's", async ({ browser, baseURL, request }) => {
      // Browser and account both English: signing in keeps nothing, the two agree already.
      await reset(request, { account_lang: "en" });
      const { ctx, page } = await fresh(browser, baseURL, "en");
      await signIn(page);
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.en);
      expect(await kept(page)).toBeNull();
      await page.goto("/?lang=zh");
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.en);
      await expect.poll(() => kept(page)).toBe("en");
      await page.reload();
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.en);
      expect((await state(request)).user.lang).toBe("en");
      await ctx.close();
    });

    test("a new account starts in the language the address gave: the code is asked for in it", async ({ browser, baseURL, request }) => {
      await reset(request);
      const { ctx, page } = await fresh(browser, baseURL, "zh");
      await page.goto("/?lang=en");
      await signInPageIs(page, "en");
      const [asked] = await Promise.all([
        page.waitForRequest((r) => new URL(r.url()).pathname === "/v1/auth/email-codes"),
        (async () => {
          await page.locator('input[type="email"]').fill("reader@example.com");
          await page.locator('button[type="submit"]').click();
        })(),
      ]);
      expect(asked.postDataJSON()).toEqual({ email: "reader@example.com", lang: "en" });
      await page.locator('input[name="code"]').fill("246810");
      await page.locator('button[type="submit"]').click();
      await expect(page.locator("nav.nav .nav-entry").first()).toHaveText(TODAY.en);
      expect((await state(request)).user.lang).toBe("en");
      expect(await kept(page)).toBe("en");
      await ctx.close();
    });
  });
});
