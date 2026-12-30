// See internal-qa#228 c8022760320 and c8022840314. Every name is made up.
//
// It runs in Chromium, on both screens, and in WebKit on a phone (the project `webkit-phone`). Playwright's WebKit on
// Linux is not Safari on an iPhone: what is held here is held for that engine, not for that phone.
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { credentialOf, EMAIL, FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");
// The cases answer some requests in the core's place. In WebKit a request that the app's service worker stands
// before cannot be answered so (web#586): these pages are opened without it, in every browser alike.
test.use({ serviceWorkers: "block" });

const HOUR = 3600e3;
const SOMEONE = "usr_someone_else";
const SAID = {
  zh: { heard: "你在别处换了账户，这一页已经换成现在的账户。", step: "你在别处换了账户，这一页已经换成现在的账户。刚才那一步没有做。" },
  en: { heard: "You switched accounts somewhere else, so this page now shows the current account.", step: "You switched accounts somewhere else, so this page now shows the current account. Your last step wasn’t done." },
};
async function keys(request: APIRequestContext) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true }, keys: [{ name: "只管收集的", kind: "writer", made_ms: HOUR }, { name: "书房电脑上的助手", kind: "analyzer", made_ms: 2 * HOUR }] } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const row = (page: Page, id: string) => page.getByTestId("keys-list").locator(`.key-row[data-key="${id}"]`);
const said = (page: Page) => page.getByTestId("said");
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { same?: boolean }).same = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true).catch(() => null);
type Kept = Record<string, string>;

/** A second sign-in, made somewhere else, by the same account or (`another`) by someone else: what it left in the browser's storage. */
async function elsewhere(browser: Browser, baseURL: string | undefined, another = false) {
  const context = await browser.newContext({ baseURL });
  if (another)
    await context.route(/\/v1\/auth\/sessions$/, async (route) => {
      const answer = await route.fetch();
      const grant = await answer.json();
      return route.fulfill({ status: answer.status(), contentType: "application/json", body: JSON.stringify({ ...grant, user: { ...grant.user, id: SOMEONE } }) });
    });
  const page = await context.newPage();
  await signIn(page, "/assistants/devices");
  const kept = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k === "ke.credential" || k === "ke.account").map((k) => [k, localStorage.getItem(k)!])));
  await context.close();
  expect(kept["ke.credential"]).toBeTruthy();
  return kept as Kept;
}
/** What is asked under `credential` is answered as for someone else: who it is, a list of keys with none of these, a 404 of the core's for any of them. What was asked. */
async function asAnother(context: BrowserContext, credential: string) {
  const asked: string[] = [];
  await context.route(/\/v1\/(keys(\/.*)?|devices\/me)(\?.*)?$/, async (route) => {
    const r = route.request(), path = new URL(r.url()).pathname;
    // WebKit does not always say the header at once: then it is asked for.
    if ((r.headers().authorization ?? (await r.allHeaders()).authorization) !== `Bearer ${credential}`) return route.fallback();
    asked.push(`${r.method()} ${path}`);
    if (r.method() === "GET" && (path === "/v1/keys" || path === "/v1/devices/me")) {
      const answer = await route.fetch();
      const body = await answer.json();
      return route.fulfill({ status: answer.status(), contentType: "application/json", body: JSON.stringify(path === "/v1/keys" ? { ...body, keys: [] } : { ...body, user: { ...body.user, id: SOMEONE } }) });
    }
    if (r.method() === "GET") return route.fallback();
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "没有这个东西。" } }) });
  });
  return asked;
}
/** What `kept` holds is put into the storage of the page, as a sign-in puts it there. */
const arrive = (page: Page, kept: Kept) =>
  page.evaluate((kept) => {
    for (const k of ["ke.account", "ke.credential"]) if (kept[k]) localStorage.setItem(k, kept[k]);
  }, kept);
/** Another page of the same browser, which shares its storage. */
async function tabOf(context: BrowserContext) {
  const tab = await context.newPage();
  await tab.goto("/assistants/devices");
  await expect(tab.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  return tab;
}
/** What the page sends that changes a key. */
function changesOf(page: Page) {
  const changes: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && /\/v1\/keys/.test(r.url()) && changes.push(`${r.method()} ${new URL(r.url()).pathname}`)));
  return changes;
}
async function openIn(page: Page, request: APIRequestContext, lang: "zh" | "en") {
  if (lang === "en") {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  }
  const ids = await keys(request);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  return ids;
}
/** The card that asks before the key is revoked, open; the page marked. */
async function card(page: Page, id: string) {
  await row(page, id).locator(".key-row-head").click();
  await row(page, id).getByTestId("key-revoke-open").click();
  await expect(page.getByTestId("key-revoke")).toBeVisible();
  await mark(page);
}
/** The notice is a plain one: not red, nothing to press. */
async function plain(page: Page, words: string) {
  await expect(said(page)).toHaveText(words);
  await expect(said(page)).not.toHaveClass(/\bbad\b/);
  expect(await said(page).locator("button").count()).toBe(0);
}

test.beforeEach(async ({ request }) => reset(request));

test("internal-qa#228 c8022760320, case 1", async ({ page, context, browser, request, baseURL }) => {
  const ids = await openIn(page, request, "zh");
  const before = await credentialOf(page);
  await row(page, ids[1]).locator(".key-row-head").click();
  await row(page, ids[1]).getByTestId("key-rename-open").click();
  const field = row(page, ids[1]).locator(".key-rename input");
  await field.fill("打了一半的名字");
  await mark(page);
  const changes = changesOf(page);
  const again = await elsewhere(browser, baseURL);
  expect(again["ke.credential"]).not.toBe(before);
  const tab = await tabOf(context);
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname === "/v1/devices/me" && r.headers().authorization === `Bearer ${again["ke.credential"]}`);
  await arrive(tab, again);
  await asked;
  expect(await marked(page)).toBe(true);
  await expect(field).toHaveValue("打了一半的名字");
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  // What it asks from then on is asked under the credential that is there now, and is done.
  const sent = page.waitForRequest((r) => r.method() === "PATCH");
  await row(page, ids[1]).getByTestId("key-rename-save").click();
  expect((await sent).headers().authorization).toBe(`Bearer ${again["ke.credential"]}`);
  await expect(row(page, ids[1]).locator(".key-row-name > b")).toHaveText("打了一半的名字");
  expect(await marked(page)).toBe(true);
  expect(changes).toEqual([`PATCH /v1/keys/${ids[1]}`]);
});

for (const lang of ["zh", "en"] as const) {
  test(`internal-qa#228 c8022760320, case 2, in ${lang}`, async ({ page, context, browser, request, baseURL }) => {
    const ids = await openIn(page, request, lang);
    await card(page, ids[1]);
    const changes = changesOf(page);
    const other = await elsewhere(browser, baseURL, true);
    const asked = await asAnother(context, other["ke.credential"]);
    const tab = await tabOf(context);
    await arrive(tab, other);
    await expect.poll(() => marked(page)).toBe(false);
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    await plain(page, SAID[lang].heard);
    await expect(page.getByTestId("key-revoke")).toHaveCount(0);
    await expect(row(page, ids[1])).toHaveCount(0);
    expect(changes).toEqual([]);
    expect(asked.filter((a) => !a.startsWith("GET"))).toEqual([]);
    expect(asked).toContain("GET /v1/keys");
    expect((await state(request)).keys_revoked).toBe(0);
  });

  test(`internal-qa#228 c8022760320, case 3, in ${lang}`, async ({ page, context, browser, request, baseURL }) => {
    const ids = await openIn(page, request, lang);
    await card(page, ids[1]);
    const changes = changesOf(page);
    const other = await elsewhere(browser, baseURL, true);
    const asked = await asAnother(context, other["ke.credential"]);
    await arrive(page, other);
    expect(await marked(page)).toBe(true);
    await page.getByTestId("key-revoke-do").click();
    await expect.poll(() => marked(page)).toBe(false);
    await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
    await plain(page, SAID[lang].step);
    await expect(row(page, ids[1])).toHaveCount(0);
    expect(changes).toEqual([]);
    expect(asked.filter((a) => !a.startsWith("GET"))).toEqual([]);
    expect((await state(request)).keys_revoked).toBe(0);
  });
}

test("internal-qa#228 c8022760320, case 4", async ({ page, context, browser, request, baseURL }) => {
  const ids = await openIn(page, request, "zh");
  await mark(page);
  const changes = changesOf(page);
  const other = await elsewhere(browser, baseURL, true);
  await asAnother(context, other["ke.credential"]);
  await arrive(page, other);
  // Only something read is held back.
  await row(page, ids[1]).locator(".key-row-head").click();
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await plain(page, SAID.zh.heard);
  expect(changes).toEqual([]);
});

test("internal-qa#228 c8022760320, case 5", async ({ page, context, request }) => {
  const ids = await openIn(page, request, "zh");
  await card(page, ids[1]);
  const changes = changesOf(page);
  const tab = await tabOf(context);
  await tab.evaluate(() => localStorage.clear());
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("internal-qa#228 c8022760320, case 6", async ({ page, context, request }) => {
  await openIn(page, request, "zh");
  const tab = await context.newPage();
  await tab.goto("/assistants/account");
  await page.goto("/assistants/account");
  await page.locator('[data-part="session"] button').click();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await page.locator('input[type="email"]').fill(EMAIL.slice(0, 6));
  await mark(page);
  await expect(tab.locator('input[type="email"]')).toBeVisible();
  await tab.evaluate(() => {
    localStorage.setItem("ke.elsewhere", "1");
    localStorage.clear();
  });
  // The other page has been heard here by the time a second thing it wrote is here.
  await tab.evaluate(() => localStorage.setItem("ke.elsewhere", "2"));
  await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.elsewhere")).catch(() => null)).toBe("2");
  await page.waitForTimeout(300);
  expect(await marked(page)).toBe(true);
  await expect(page.locator('input[type="email"]')).toHaveValue(EMAIL.slice(0, 6));
});

test("internal-qa#228 c8022760320, case 7", async ({ page, context, browser, request, baseURL }) => {
  const ids = await openIn(page, request, "zh");
  const mine = await page.evaluate(() => Object.fromEntries(["ke.account", "ke.credential"].map((k) => [k, localStorage.getItem(k)!])));
  await card(page, ids[1]);
  const changes = changesOf(page);
  const other = await elsewhere(browser, baseURL, true);
  await asAnother(context, other["ke.credential"]);
  const tab = await tabOf(context);
  // The page's own address is not answered until the case lets it: the page that is to be loaded again stays meanwhile.
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  let loads = 0;
  await page.route(/\/assistants\/devices$/, async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback();
    loads++;
    await held;
    await route.fallback();
  });
  const at = (await page.getByTestId("key-revoke-do").boundingBox())!;
  await arrive(tab, other);
  await expect.poll(() => loads).toBe(1);
  await arrive(tab, mine);
  // Time for the page to hear of it: nothing can be asked of a page that is being loaded again.
  await tab.waitForTimeout(500);
  // Pressed where the button stands: a press by its name would wait for the page to be loaded.
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await tab.waitForTimeout(500);
  expect(changes).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
  go();
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  // It is the same account's page again: nothing is said, and the key is as it was.
  await expect(row(page, ids[1])).toHaveCount(1);
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("internal-qa#228 c8022760320, case 8", async ({ page, context, browser, request, baseURL }) => {
  const ids = await openIn(page, request, "zh");
  await card(page, ids[1]);
  const changes = changesOf(page);
  // What was left beside the credential names this account; the core says it is someone else's.
  const again = await elsewhere(browser, baseURL);
  const asked = await asAnother(context, again["ke.credential"]);
  const tab = await tabOf(context);
  await arrive(tab, again);
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await plain(page, SAID.zh.heard);
  await expect(row(page, ids[1])).toHaveCount(0);
  expect(changes).toEqual([]);
  expect(asked.filter((a) => !a.startsWith("GET"))).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
});
