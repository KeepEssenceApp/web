// web#150: under "saved" (the approval page, Today's card, the card about the trial item) a link that has just come in is called by its site, and by
// the page's title once the core has read the page. The page reads that one item again for a while and puts the title
// in; nothing else on the page moves, and nothing says "loading". `tests/saved-title.test.ts` has the rule itself.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const URL_SAVED = "https://www.chaguan.example.org/posts/second-cup";
const SITE = "chaguan.example.org";
const TITLE = "为什么第二杯茶总比第一杯好喝：水温、时间和茶叶舒展开之后的事";

test.skip(!FAKE, "needs the fake's hooks");
test.use({ userAgent: IPHONE });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
test.beforeEach(({ request }) => reset(request));

const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
const code = async (request: APIRequestContext) =>
  (await (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone", client: "shortcut", requested_tier: "save" } })).json()).code as string;
/** What becomes of a link saved without a title from now on. */
const pageWill = async (request: APIRequestContext, data: Record<string, unknown>) => expect((await request.post("/__test/link-title", { data })).ok()).toBe(true);
const save = async (page: Page, request: APIRequestContext, data: Record<string, unknown> = {}) => {
  const res = await request.post("/v1/items", { data: { kind: "link", url: URL_SAVED, ...data }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` } });
  expect(res.ok()).toBe(true);
  return (await res.json()).item_id as string;
};
/** How many times the item was read by itself. */
const reads = async (request: APIRequestContext, id: string) => ((await state(request)).item_requests[id] ?? 0) as number;
const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);
/** Nothing on the page says that something is on its way. */
const nothingLoading = async (page: Page) => {
  await expect(page.locator("[aria-busy='true'], .spinner, [data-testid='loading']")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/加载中|Loading/);
};

test.describe("the approval page, after Allow", () => {
  /** Up to "saved" on the approval page, with the link that came in; the page's clock can be moved. */
  const savedPage = async (page: Page, request: APIRequestContext, data: Record<string, unknown> = {}) => {
    await page.clock.install();
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await page.getByRole("button", { name: "允许" }).click();
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
    const id = await save(page, request, data);
    await comeBack(page);
    await expect(page.getByTestId("approve-saved")).toBeVisible();
    return { id, name: page.getByTestId("approve-saved-item") };
  };

  test("the page's title comes: the site's name, a shade lighter, becomes the title where it stood; the mark, \"saved\" and the button stay where they were; then nothing more is read", async ({ page, request }) => {
    await pageWill(request, { ending: "title", after_ms: 4000, title: TITLE, site: "茶馆" });
    const { id, name } = await savedPage(page, request);
    await expect(name).toHaveText(SITE);
    await expect(name).toHaveClass(/by-site/);
    const usual = await page.locator("h1").evaluate((el) => getComputedStyle(el).color);
    expect(await name.evaluate((el) => getComputedStyle(el).color)).not.toBe(usual);
    const parts = [page.locator(".standalone-logo"), page.locator("h1"), name, page.getByTestId("approve-see")];
    const before = await Promise.all(parts.map(top));
    await nothingLoading(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-approve-1-site.png` });

    await expect(name).toHaveText(TITLE, { timeout: 12000 });
    await expect(name).not.toHaveClass(/by-site/);
    expect(await name.evaluate((el) => getComputedStyle(el).color)).toBe(usual);
    expect(await Promise.all(parts.map(top))).toEqual(before);
    expect(await name.evaluate((el) => el.getBoundingClientRect().height)).toBe(52);
    await nothingLoading(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-approve-2-title.png` });

    // Read, and done with: not in the rest of the minute, and not at a coming back.
    const n = await reads(request, id);
    expect(n).toBeGreaterThan(0);
    await page.clock.runFor(10000);
    await comeBack(page);
    await page.clock.runFor(3000);
    expect(await reads(request, id)).toBe(n);
  });

  test("the page cannot be read: the site's name stays and takes the usual colour, nothing is said, and once the core has said so nothing more is read, at a coming back either", async ({ page, request }) => {
    await pageWill(request, { ending: "unavailable", after_ms: 4000 });
    const { id, name } = await savedPage(page, request);
    await expect(name).toHaveText(SITE);
    await expect(name).toHaveClass(/by-site/);
    // Until the core says so, the item is read every few seconds.
    await expect.poll(() => reads(request, id), { timeout: 12000 }).toBeGreaterThan(0);
    // The reading that says so is the last one.
    await expect.poll(async () => (await (await request.get(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).json()).content_unavailable, { timeout: 12000 }).toBe(true);
    await page.clock.runFor(3000);
    await page.waitForLoadState("networkidle");
    // This test's own reading above is one of them.
    const n = await reads(request, id);
    await page.clock.runFor(10000);
    await comeBack(page);
    await page.clock.runFor(3000);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(n);
    await expect(name).toHaveText(SITE);
    // No title will come: the site's name is the item's name, not one that waits.
    await expect(name).not.toHaveClass(/by-site/);
    expect(await name.evaluate((el) => getComputedStyle(el).color)).toBe(await page.locator("h1").evaluate((el) => getComputedStyle(el).color));
    await expect(page.locator("[role='alert']")).toHaveCount(0);
    await nothingLoading(page);
  });

  test("nothing ever comes: read for a minute from when the page had the item, the name a shade lighter for that minute only; after that, one request at each coming back; none once the item is ten minutes old", async ({ page, request }) => {
    await pageWill(request, { ending: "stays" });
    const { id, name } = await savedPage(page, request);
    await expect.poll(() => reads(request, id), { timeout: 12000 }).toBeGreaterThan(1);
    await expect(name).toHaveClass(/by-site/);
    // The minute passes.
    await page.clock.runFor(61000);
    await page.waitForLoadState("networkidle");
    await expect(name).not.toHaveClass(/by-site/);
    const n = await reads(request, id);
    expect(n).toBeLessThanOrEqual(25);
    await page.clock.runFor(20000);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(n);
    // Each coming back: one request, not a round of them.
    for (const more of [1, 2]) {
      await comeBack(page);
      await expect.poll(() => reads(request, id)).toBe(n + more);
      await page.clock.runFor(20000);
      await page.waitForLoadState("networkidle");
      expect(await reads(request, id)).toBe(n + more);
    }
    // Ten minutes after it was saved: not even that.
    await page.clock.runFor(9 * 60000);
    await comeBack(page);
    await page.clock.runFor(5000);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(n + 2);
    await expect(name).toHaveText(SITE);
    await expect(name).not.toHaveClass(/by-site/);
    await nothingLoading(page);
  });

  test("a link that came with a title of its own is not read again: there is nothing to wait for", async ({ page, request }) => {
    await pageWill(request, { ending: "title", after_ms: 1000, title: "另一个标题" });
    const { id, name } = await savedPage(page, request, { title: "自己带来的标题" });
    await expect(name).toHaveText("自己带来的标题");
    await expect(name).not.toHaveClass(/by-site/);
    await page.clock.runFor(10000);
    await comeBack(page);
    await page.clock.runFor(3000);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(0);
  });
});

test.describe("Today's card", () => {
  test("the title comes: the card and the item's row in the list under it change in the same drawing; the list is not asked for again, its order and where the page is scrolled to stay", async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await pageWill(request, { ending: "title", after_ms: 5000, title: TITLE });
    await signIn(page);
    await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
    const id = await save(page, request);
    await comeBack(page);
    const name = page.getByTestId("install-moment").getByTestId("install-moment-item");
    const row = page.locator(`.page.today [data-item="${id}"] a.title-clip`);
    await expect(name).toHaveText(SITE);
    await expect(row).toHaveText(SITE);
    await expect(name).toHaveClass(/by-site/);
    // Called by its site, the row does not say the site a second time under the name.
    const small = page.locator(`.page.today [data-item="${id}"] p.quiet.small`);
    await expect(small).toHaveText("刚存入，等分派");
    // Scrolled a little, as someone reading the list is.
    await page.evaluate(() => window.scrollTo(0, 120));
    const at = await page.evaluate(() => window.scrollY);
    const order = () => page.locator(".page.today [data-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
    const before = { order: await order(), card: await top(page.getByTestId("install-moment")), see: await top(page.getByTestId("install-see")), height: await page.getByTestId("install-moment").evaluate((el) => el.getBoundingClientRect().height) };
    const lists = (await state(request)).item_list_requests.length as number;
    // What the row says at the moment the card's name changes.
    await page.evaluate((sel) => {
      const card = document.querySelector('[data-testid="install-moment-item"]')!;
      new MutationObserver(() => ((window as unknown as { rowThen: string }).rowThen = document.querySelector(sel)?.textContent ?? "")).observe(card, { childList: true, characterData: true, subtree: true });
    }, `.page.today [data-item="${id}"] a.title-clip`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-today-1-site.png` });

    await expect(name).toHaveText(TITLE, { timeout: 12000 });
    expect(await page.evaluate(() => (window as unknown as { rowThen: string }).rowThen)).toBe(TITLE);
    await expect(row).toHaveText(TITLE);
    await expect(small).toHaveText(`${SITE} · 刚存入，等分派`);
    await expect(name).not.toHaveClass(/by-site/);
    expect((await state(request)).item_list_requests.length).toBe(lists);
    expect(await page.evaluate(() => window.scrollY)).toBe(at);
    expect({ order: await order(), card: await top(page.getByTestId("install-moment")), see: await top(page.getByTestId("install-see")), height: await page.getByTestId("install-moment").evaluate((el) => el.getBoundingClientRect().height) }).toEqual(before);
    await nothingLoading(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-today-2-title.png` });
  });
});

test.describe("the card about the trial item", () => {
  const TRIAL = "https://www.keepessence.app/";
  const TRIAL_SITE = "keepessence.app";
  const TRIAL_TITLE = "KeepEssence：看到想留的，点一下就存进来，过后有人替你读";
  /** Up to the card that asks about the item "save your first one" put in. */
  const trialIn = async (page: Page, request: APIRequestContext) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await signIn(page);
    await Promise.all([page.waitForEvent("download"), page.getByTestId("install-card").getByTestId("install-main").click()]);
    await comeBack(page);
    await page.getByTestId("install-card").getByTestId("install-try").click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.tried"))).toMatch(/^\d{4}-/);
    const id = await save(page, request, { url: TRIAL });
    await comeBack(page);
    await expect(page.getByTestId("install-trial")).toBeVisible();
    return id;
  };

  test("the title comes: the site's name, a shade lighter, becomes the title where it stood, in the card and in the list's row at once; the card and its two buttons stay where they were; then nothing more is read", async ({ page, request }) => {
    await pageWill(request, { ending: "title", after_ms: 5000, title: TRIAL_TITLE });
    const id = await trialIn(page, request);
    const cardEl = page.getByTestId("install-trial");
    const name = cardEl.getByTestId("install-trial-item");
    const row = page.locator(`.page.today [data-item="${id}"] a.title-clip`);
    await expect(name).toHaveText(TRIAL_SITE);
    await expect(name).toHaveClass(/by-site/);
    await expect(name).toHaveAttribute("href", `/item/${id}`);
    await expect(row).toHaveText(TRIAL_SITE);
    const usual = await cardEl.locator(".install-saved").evaluate((el) => getComputedStyle(el).color);
    expect(await name.evaluate((el) => getComputedStyle(el).color)).not.toBe(usual);
    const parts = [cardEl, name, cardEl.getByTestId("install-trial-remove"), cardEl.getByTestId("install-trial-keep")];
    const before = { tops: await Promise.all(parts.map(top)), height: await cardEl.evaluate((el) => el.getBoundingClientRect().height) };
    expect(await name.evaluate((el) => el.getBoundingClientRect().height)).toBe(52);
    await nothingLoading(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-trial-1-site.png` });

    await expect(name).toHaveText(TRIAL_TITLE, { timeout: 12000 });
    await expect(row).toHaveText(TRIAL_TITLE);
    await expect(name).not.toHaveClass(/by-site/);
    expect(await name.evaluate((el) => getComputedStyle(el).color)).toBe(usual);
    expect({ tops: await Promise.all(parts.map(top)), height: await cardEl.evaluate((el) => el.getBoundingClientRect().height) }).toEqual(before);
    expect(await name.evaluate((el) => el.getBoundingClientRect().height)).toBe(52);
    await nothingLoading(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/150-trial-2-title.png` });

    const n = await reads(request, id);
    expect(n).toBeGreaterThan(0);
    await comeBack(page);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(n);
    // The card still asks, and "keep" still puts it away.
    await cardEl.getByTestId("install-trial-keep").click();
    await expect(cardEl).toHaveCount(0);
    await expect(row).toHaveText(TRIAL_TITLE);
  });

  test("the page cannot be read: the site's name stays, in the usual colour once the core has said so, and the card asks as before", async ({ page, request }) => {
    await pageWill(request, { ending: "unavailable", after_ms: 4000 });
    const id = await trialIn(page, request);
    const cardEl = page.getByTestId("install-trial");
    const name = cardEl.getByTestId("install-trial-item");
    await expect(name).toHaveText(TRIAL_SITE);
    await expect(name).toHaveClass(/by-site/);
    await expect(name).not.toHaveClass(/by-site/, { timeout: 12000 });
    await expect(name).toHaveText(TRIAL_SITE);
    await page.waitForLoadState("networkidle");
    const n = await reads(request, id);
    await comeBack(page);
    await page.waitForLoadState("networkidle");
    expect(await reads(request, id)).toBe(n);
    await expect(cardEl.getByTestId("install-trial-remove")).toBeVisible();
    await expect(page.locator("[role='alert']")).toHaveCount(0);
    await nothingLoading(page);
  });
});
