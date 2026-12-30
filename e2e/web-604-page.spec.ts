// web#604. A page of the app, with the app's service worker standing before its requests as it does for everyone,
// when another account signs in to its browser: the page is loaded again and says so, once. No request is answered
// in the core's place here and none is changed on its way: the other account is the fake core's second one
// (`SECOND_EMAIL`), signed in somewhere else as anyone signs in.
//
// The two files beside this one (web-574-page, web-586-page) open their pages without the service worker, because
// they answer requests in the core's place and WebKit does not let a case do that behind a service worker. This
// file is the same road with nothing in the way.
//
// It runs in Chromium, on both screens, and in WebKit on a phone (the project `webkit-phone`). Playwright's WebKit on
// Linux is not Safari on an iPhone: what is held here is held for that engine, not for that phone.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { credentialOf, FAKE, reset, SECOND_EMAIL, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's second account");

const SAID = { zh: zh["session.switched"], en: en["session.switched"] };
const said = (page: Page) => page.getByTestId("said");
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { same?: boolean }).same = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true).catch(() => null);
/** The app's service worker stands before this page's requests. */
const behindWorker = (page: Page) => page.evaluate(() => navigator.serviceWorker.controller !== null);
const ready = (page: Page) => expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
type Kept = Record<string, string>;

/** The second account signs in somewhere else: what that sign-in left in its browser's storage. */
async function secondElsewhere(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signIn(page, "/assistants/devices", SECOND_EMAIL);
  await ready(page);
  const kept = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k === "ke.credential" || k === "ke.account").map((k) => [k, localStorage.getItem(k)!])));
  await context.close();
  return kept as Kept;
}

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const)
  test(`a page behind the app's service worker, when another account signs in to its browser, in ${lang}: it is loaded again, under that account, and says once that the account was switched; no request is answered in the core's place (web#604)`, async ({ page, context, browser, request, baseURL }) => {
    if (lang === "en") {
      await reset(request, { account_lang: "en" });
      await context.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    }
    await signIn(page, "/assistants/devices");
    await ready(page);
    await expect.poll(() => behindWorker(page)).toBe(true);
    const first = await credentialOf(page);
    const whose = await page.evaluate(() => localStorage.getItem("ke.account"));
    expect(whose).toMatch(/ u_reader$/);
    await mark(page);
    const asked: string[] = [];
    page.on("request", (r) => void (r.method() !== "GET" && /\/v1\//.test(r.url()) && asked.push(`${r.method()} ${new URL(r.url()).pathname}`)));

    // Someone else signs in, and what that leaves comes into this browser's storage from another of its pages.
    const second = await secondElsewhere(browser, baseURL);
    expect(second["ke.credential"]).toBeTruthy();
    expect(second["ke.credential"]).not.toBe(first);
    expect(second["ke.account"]).toMatch(/ u_second$/);
    const tab = await context.newPage();
    await tab.goto("/assistants/devices");
    await ready(tab);
    await tab.evaluate((kept) => {
      for (const k of ["ke.account", "ke.credential"]) localStorage.setItem(k, kept[k]);
    }, second);

    // The page is loaded again: it is another document, under the other account, still behind the service worker.
    await expect.poll(() => marked(page)).toBe(false);
    await ready(page);
    expect(await credentialOf(page)).toBe(second["ke.credential"]);
    expect(await page.evaluate(() => localStorage.getItem("ke.account"))).toMatch(/ u_second$/);
    expect(await behindWorker(page)).toBe(true);
    // And says so: the sentence the app has for it, plain, with nothing to press.
    await expect(said(page)).toHaveText(SAID[lang]);
    await expect(said(page)).not.toHaveClass(/\bbad\b/);
    expect(await said(page).locator("button").count()).toBe(0);
    // Nothing that changes anything was sent from it on the way.
    expect(asked).toEqual([]);
    // Once: loaded again by hand, the page has nothing to say of it.
    await page.reload();
    await ready(page);
    await expect(page.getByTestId("keys-block")).toBeVisible();
    expect(await said(page).count()).toBe(0);
  });
