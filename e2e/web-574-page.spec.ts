// See internal-qa#228 c8014458021. Every name is made up.
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { credentialOf, EMAIL, FAKE, loginCode, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");
// The cases answer some requests in the core's place. In WebKit a request that the app's service worker stands
// before cannot be answered so (web#586): these pages are opened without it, in every browser alike.
test.use({ serviceWorkers: "block" });

const HOUR = 3600e3;
async function keys(request: APIRequestContext) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true }, keys: [{ name: "只管收集的", kind: "writer", made_ms: HOUR }, { name: "书房电脑上的助手", kind: "analyzer", made_ms: 2 * HOUR }] } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
const row = (page: Page, id: string) => page.getByTestId("keys-list").locator(`.key-row[data-key="${id}"]`);
const said = (page: Page) => page.getByTestId("said");
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { same?: boolean }).same = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true).catch(() => null);

/** A second sign-in, made somewhere else: its credential. */
async function elsewhere(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signIn(page, "/assistants/devices");
  const credential = await credentialOf(page);
  await context.close();
  expect(credential).not.toBe("");
  return credential;
}
/** What is asked about keys under `credential` is answered as for someone else: a list with none of these, and a 404 of the core's for any of them. What was asked. */
async function asAnother(context: BrowserContext, credential: string) {
  const asked: string[] = [];
  await context.route(/\/v1\/keys(\/.*)?(\?.*)?$/, async (route) => {
    const r = route.request(), path = new URL(r.url()).pathname;
    // WebKit does not always say the header at once: then it is asked for.
    if ((r.headers().authorization ?? (await r.allHeaders()).authorization) !== `Bearer ${credential}`) return route.fallback();
    asked.push(`${r.method()} ${path}`);
    if (r.method() === "GET" && path === "/v1/keys") {
      const answer = await route.fetch();
      return route.fulfill({ status: answer.status(), contentType: "application/json", body: JSON.stringify({ ...(await answer.json()), keys: [] }) });
    }
    if (r.method() === "GET") return route.fallback();
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "没有这个东西。" } }) });
  });
  return asked;
}
/** The page with the card open for the key, marked, and what it sends that changes a key. */
async function ready(page: Page, id: string) {
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await row(page, id).locator(".key-row-head").click();
  await row(page, id).getByTestId("key-revoke-open").click();
  await expect(page.getByTestId("key-revoke")).toBeVisible();
  await mark(page);
  const changes: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && /\/v1\/keys/.test(r.url()) && changes.push(`${r.method()} ${new URL(r.url()).pathname}`)));
  return changes;
}

test.beforeEach(async ({ request }) => reset(request));
// A case ends when its last sentence holds, and the page may be asking for its keys once more just then: the answer
// the case gives in the core's place (`asAnother`) is then on its way to the core, and a context closed under it
// fails the case with "route.fetch: Test ended" (web#667). Before a case ends, the answers on their way are waited
// for and nothing more is answered in the core's place. Nothing is passed over: an answer that fails still fails.
test.afterEach(async ({ context }) => context.unrouteAll({ behavior: "wait" }));

test("internal-qa#228 c8014458021, case 1", async ({ page, context, browser, request, baseURL }) => {
  const ids = await keys(request);
  const changes = await ready(page, ids[1]);
  const other = await elsewhere(browser, baseURL);
  const asked = await asAnother(context, other);
  const tab = await context.newPage();
  await tab.goto("/assistants/devices");
  await tab.evaluate((c) => localStorage.setItem("ke.credential", c), other);
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(row(page, ids[1])).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  expect(asked.filter((a) => !a.startsWith("GET"))).toEqual([]);
  expect(asked).toContain("GET /v1/keys");
  expect((await state(request)).keys_revoked).toBe(0);
});

test("internal-qa#228 c8014458021, case 2", async ({ page, context, browser, request, baseURL }) => {
  const ids = await keys(request);
  const changes = await ready(page, ids[1]);
  const other = await elsewhere(browser, baseURL);
  const asked = await asAnother(context, other);
  await page.evaluate((c) => localStorage.setItem("ke.credential", c), other);
  expect(await marked(page)).toBe(true);
  await page.getByTestId("key-revoke-do").click();
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await expect(page.getByTestId("key-revoke")).toHaveCount(0);
  await expect(row(page, ids[1])).toHaveCount(0);
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  expect(asked.filter((a) => !a.startsWith("GET"))).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("internal-qa#228 c8014458021, case 3", async ({ page, context, request }) => {
  const ids = await keys(request);
  const changes = await ready(page, ids[1]);
  const tab = await context.newPage();
  await tab.goto("/assistants/devices");
  await tab.evaluate(() => localStorage.removeItem("ke.credential"));
  await expect.poll(() => marked(page)).toBe(false);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  expect(await said(page).count()).toBe(0);
  expect(changes).toEqual([]);
  expect((await state(request)).keys_revoked).toBe(0);
});

test("internal-qa#228 c8014458021, case 4", async ({ page, request }) => {
  const ids = await keys(request);
  await signIn(page, "/assistants/account");
  await mark(page);
  await page.locator('[data-part="session"] button').click();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toHaveCount(0);
  expect(await credentialOf(page)).not.toBe("");
  expect(await marked(page)).toBe(true);
  // And what it asks of the core from then on is asked.
  await page.goto("/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await row(page, ids[1]).locator(".key-row-head").click();
  await row(page, ids[1]).getByTestId("key-revoke-open").click();
  await mark(page);
  await page.getByTestId("key-revoke-do").click();
  await expect(said(page)).toContainText("已撤掉「书房电脑上的助手」");
  expect(await marked(page)).toBe(true);
  expect((await state(request)).keys_revoked).toBe(1);
});

// web#604. A page that signs in keeps the credential it was given as its own. Case 4 looks at the page the moment
// the code is taken, which holds that on a phone, where the page asks the core something at once. On a wide screen
// the page first learns who it is from the sign-in's answer, and since web#586 a page that knows who it is takes a
// credential of its own account over without being loaded again: there nothing is seen but one needless question to
// the core, who this device is. Here both are held, once the page has asked for its keys under the new credential:
// it is the same page, and it has not asked who it is, for the sign-in's answer said so.
test("internal-qa#228 c8014458021, case 5", async ({ page }) => {
  await page.goto("/assistants/devices");
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await mark(page);
  const whoAmI: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname === "/v1/devices/me" && whoAmI.push(r.method())));
  const answered = page.waitForResponse(async (r) => /\/v1\/keys$/.test(new URL(r.url()).pathname) && r.request().method() === "GET" && ((await r.request().allHeaders()).authorization ?? "").startsWith("Bearer "));
  await page.locator('button[type="submit"]').click();
  await answered;
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  expect(await credentialOf(page)).not.toBe("");
  expect(await marked(page)).toBe(true);
  // What the page had to send by now has been sent: a request of the case's own went out after it and came back.
  expect(await page.evaluate(() => fetch("/v1/meta").then((r) => r.status))).toBe(200);
  expect(whoAmI).toEqual([]);
});
