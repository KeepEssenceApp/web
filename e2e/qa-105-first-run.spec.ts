// internal-qa#105 F06/U01a. A PROPOSAL (project open #86), not what is live: live is D40, where an account that has never
// saved anything is shown the whole Getting started guide in place of Today's list.
//
// Proposed: that account is met by a layer of its own over Today (centred on a wide screen, a sheet from the bottom on a
// phone). It lists only the ways to save that are usable on this device, shows the steps of the one that was picked and of
// no other until the core has the first item, and is not shown again once it was closed here or the first item is saved.
// Today's empty list behind it is one sentence. Getting started (the entry and /start) keeps the whole guide.
//
// The cases follow Project's acceptance: the layer on first entry, one way through to the first save, no layer after a
// reload, the guide found again under Getting started, and what the empty list looks like once the layer is closed.
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "relies on the fake's never-saved account and its state");

const CLIPBOARD = ["clipboard-read", "clipboard-write"];
const NEVER = "还没有存入过任何东西。";
const layer = (page: Page) => page.getByTestId("first-run");
const dialog = (page: Page) => page.getByRole("dialog", { name: "开始用" });
const pick = (page: Page, way: string) => layer(page).locator(`.first-way[data-way="${way}"]`).click();
/** The way that is not this page, on the device the project stands for: the extension on a computer, the Share menu on an Android phone. */
const elsewhere = (isMobile: boolean) => (isMobile ? { way: "android_share", steps: 3 } : { way: "extension", steps: 4 });

async function fresh(page: Page, request: APIRequestContext, body: Record<string, unknown> = {}) {
  await reset(request, { empty: true, ...body });
  await signIn(page, "/");
  await expect(layer(page)).toBeVisible();
  // The layer takes the focus in the same step in which it starts to listen for Escape: a key pressed in the instant
  // between its being drawn and that step would go nowhere, which no person is fast enough for and a test is.
  await expect(page.getByRole("dialog")).toBeFocused();
}

/** A save that does not come from this page: what the Share menu or the extension does, as the core sees it. */
async function saveElsewhere(page: Page, request: APIRequestContext) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `qa-105-${Date.now()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url: `https://example.com/first-from-elsewhere-${Date.now()}`, entry: "box" } });
  expect(saved.ok()).toBe(true);
}

/** The list has answered for a never-saved account: only from here on can "the layer is not up" be said. */
const listAnswered = (page: Page) => expect(page.getByTestId("today-empty")).toHaveText(NEVER);

test("first entry: the layer comes by itself, lists only the ways usable on this device, and the list behind it is one sentence", async ({ page, request, isMobile }) => {
  await fresh(page, request);
  await expect(layer(page)).toHaveAttribute("data-view", "choose");
  await expect(layer(page).locator(".first-way b")).toHaveText(isMobile ? ["在这个网页上存入", "从安卓的分享菜单存入"] : ["在这个网页上存入", "用浏览器扩展存入"]);
  // What is not usable yet is not named in it at all, and nothing of the other kind of device is.
  await expect(layer(page)).not.toContainText(/快捷指令|菜单栏|iPhone/);
  await expect(layer(page)).not.toContainText(isMobile ? /扩展/ : /安卓|分享菜单/);
  // No step of any way before one is picked.
  await expect(layer(page).locator(".first-steps")).toHaveCount(0);

  // A layer of its own: a sheet along the bottom of a phone, centred on a wide screen.
  const box = (await dialog(page).boundingBox())!;
  const view = page.viewportSize()!;
  if (isMobile) {
    expect(box.x).toBeLessThanOrEqual(1);
    expect(box.width).toBeGreaterThanOrEqual(view.width - 1);
    expect(box.y + box.height).toBeGreaterThanOrEqual(view.height - 1);
  } else {
    expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThanOrEqual(2);
    expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThanOrEqual(2);
  }
  // It came by itself, not from a press, so it holds no field and has not taken the keyboard (B5).
  await expect(dialog(page).locator("input, textarea, select, [contenteditable]")).toHaveCount(0);
  expect(await page.evaluate(() => ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName ?? ""))).toBe(false);

  // Behind it the list is clear: one sentence that says how things are, and no guide in the list.
  await listAnswered(page);
  await expect(page.getByTestId("start")).toHaveCount(0);
  await expect(page.locator(".page.today .start-steps, .page.today .start-ways")).toHaveCount(0);
});

test("this page, from the clipboard: only its steps are shown, one press saves, and the layer is not there after a reload", async ({ page, request, context }) => {
  await context.grantPermissions(CLIPBOARD);
  await fresh(page, request);
  await pick(page, "web");
  await expect(layer(page)).toHaveAttribute("data-way", "web");
  await expect(layer(page).locator(".first-steps li")).toHaveCount(2);
  await expect(layer(page)).not.toContainText(/扩展|分享菜单|安卓/);

  const url = `https://example.com/first-from-clipboard-${Date.now()}`;
  await page.evaluate((v) => navigator.clipboard.writeText(v), url);
  await page.getByTestId("first-paste").click();
  // The page's own control did the save, and says so in the page's own way.
  await expect(page.locator(".said")).toHaveText("已存入。");
  expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".waiting")).toHaveCount(1);
  await expect(page.getByTestId("today-empty")).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".waiting")).toHaveCount(1);
  await expect(layer(page)).toHaveCount(0);
});

test("this page, by typing: the layer makes way for the page's own box, which has the keyboard only after that press", async ({ page, request }) => {
  await fresh(page, request);
  await pick(page, "web");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await page.getByTestId("first-type").click();
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".inbox-box")).toBeFocused();
  await page.locator(".inbox-box").fill("第一条");
  await page.getByTestId("inbox-save").click();
  await expect(page.locator(".said")).toHaveText("已存入。");
  await expect(page.locator(".waiting")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".waiting")).toHaveCount(1);
  await expect(layer(page)).toHaveCount(0);
});

test("this page, begun and not finished: the layer stays away for this visit, and is back on the same way at the next one", async ({ page, request }) => {
  await fresh(page, request);
  await pick(page, "web");
  await page.getByTestId("first-type").click();
  await page.getByTestId("inbox-sheet").getByRole("button", { name: "关闭" }).click();
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  // Nothing was saved and the layer was not closed: it is out of the way of the page, not gone for good.
  await listAnswered(page);
  await expect(layer(page)).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(0);
  await page.reload();
  await expect(layer(page)).toHaveAttribute("data-way", "web");
});

test("another way: only its steps, kept over a reload, and the layer goes by itself once the core has the first item", async ({ page, request, isMobile }) => {
  const other = elsewhere(isMobile);
  await fresh(page, request);
  await pick(page, other.way);
  await expect(layer(page)).toHaveAttribute("data-way", other.way);
  await expect(layer(page).locator(".first-steps li")).toHaveCount(other.steps);
  // Only this way: neither the page's two presses nor a word of the other way.
  await expect(page.getByTestId("first-paste")).toHaveCount(0);
  await expect(page.getByTestId("first-type")).toHaveCount(0);
  await expect(page.getByTestId("first-wait")).toHaveText("第一条存入后，它会出现在「今天」里。");

  // Not closed and nothing saved: the same steps at the next visit, with nothing to pick again.
  await page.reload();
  await expect(layer(page)).toHaveAttribute("data-way", other.way);
  await expect(layer(page).locator(".first-way")).toHaveCount(0);

  await saveElsewhere(page, request);
  // The page learns of it without a reload, as it does when the user comes back to it.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(layer(page)).toHaveCount(0);
  await expect(page.locator(".said")).toHaveText("第一条已存入。");
  await expect(page.locator(".waiting")).toHaveCount(1);

  await page.reload();
  await expect(page.locator(".waiting")).toHaveCount(1);
  await expect(layer(page)).toHaveCount(0);
});

// QA on web#87 (7375687884): the layer is up on one device; on another the first item is saved and deleted again. The list
// here stays empty, so only the core's word can end the first run on this page.
test("the first item is saved and deleted on another device while the layer is up: the layer goes without a reload, and nothing speaks of an item that is not listed", async ({ page, request, isMobile }) => {
  const other = elsewhere(isMobile);
  await fresh(page, request);
  await pick(page, other.way);
  /** The page comes back to the front, asks the core quietly, and has drawn what the answer made of it. */
  const quietAsk = async () => {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/status");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await answered;
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
  };
  // The control: an account that has still never saved is still on its steps after the ask.
  await quietAsk();
  await expect(layer(page)).toHaveAttribute("data-way", other.way);
  await expect(page.locator(".said")).toHaveCount(0);

  // The other device: saved, the core answered it, and deleted. Nothing is listed here, before or after.
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `qa-105-gone-${Date.now()}` }, data: { kind: "text", text: "另一端存了又删的一条。", entry: "box" } });
  expect(saved.status()).toBe(201);
  expect((await request.delete(`/v1/items/${(await saved.json()).item_id}`, { headers })).ok()).toBe(true);
  expect((await state(request)).counts.items).toBe(0);
  await expect(layer(page)).toHaveAttribute("data-way", other.way);

  await quietAsk();
  await expect(layer(page)).toHaveCount(0);
  // The list says what it says of any account whose saves of today are gone, and no sentence claims an arrival.
  await expect(page.getByTestId("today-empty")).toHaveText("现在这里没有等着处理的条目。");
  await expect(page.locator(".waiting")).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
  // And it stays that way at the next visit.
  await page.reload();
  await expect(page.getByTestId("today-empty")).toHaveText("现在这里没有等着处理的条目。");
  await expect(layer(page)).toHaveCount(0);
});

test("the extension's steps say what the install list says, and lead to where it is allowed", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "the extension is offered on a computer only");
  await fresh(page, request);
  await expect(layer(page).locator('.first-way[data-way="extension"]')).toContainText("给电脑上 Chromium 内核的浏览器。在 Google Chrome 上存入尚未验证。");
  await pick(page, "extension");
  await expect(layer(page).getByRole("link", { name: "下载和步骤" })).toHaveAttribute("href", "https://github.com/KeepEssenceApp/extension/releases/latest");
  await layer(page).getByRole("link", { name: "助手设置 › 设备" }).click();
  await expect(page).toHaveURL(/\/assistants\/devices$/);
  // Back on Today the same steps are there: going to allow the extension did not close the layer.
  await page.goBack();
  await expect(layer(page)).toHaveAttribute("data-way", "extension");
});

test("picking again: back to the choice, then the other way's steps and none of the first one's", async ({ page, request, isMobile }) => {
  const other = elsewhere(isMobile);
  await fresh(page, request);
  await pick(page, other.way);
  await page.getByTestId("first-other").click();
  await expect(layer(page)).toHaveAttribute("data-view", "choose");
  await expect(layer(page).locator(".first-way")).toHaveCount(2);
  await pick(page, "web");
  await expect(layer(page).locator(".first-steps li")).toHaveCount(2);
  await expect(page.getByTestId("first-wait")).toHaveCount(0);
  await expect(page.getByTestId("first-paste")).toBeVisible();
});

for (const how of ["the Close button", "the Escape key", "a press beside it"] as const) {
  test(`closed with ${how}: not shown again after a reload, the empty list is one sentence, and the guide is under Getting started`, async ({ page, request, isMobile }) => {
    await fresh(page, request);
    if (how === "the Close button") await dialog(page).getByRole("button", { name: "关闭" }).click();
    else if (how === "the Escape key") await page.keyboard.press("Escape");
    else await page.mouse.click(8, 8);
    await expect(layer(page)).toHaveCount(0);

    // The empty list as it is from then on: one sentence, the two controls at the foot, nothing of the guide.
    await listAnswered(page);
    await expect(page.getByTestId("start")).toHaveCount(0);
    await expect(page.getByTestId("inbox-paste")).toBeVisible();
    await expect(page.getByTestId("inbox-open")).toBeVisible();
    expect((await state(request)).counts.items).toBe(0);

    await page.reload();
    await listAnswered(page);
    await expect(layer(page)).toHaveCount(0);

    // Found again later: the entry beside Account, and the whole guide on its page.
    await page.getByTestId(isMobile ? "today-help" : "rail-help").getByRole("link", { name: "开始用" }).click();
    await expect(page).toHaveURL(/\/start$/);
    await expect(page.getByRole("heading", { level: 1, name: "开始用" })).toBeVisible();
    await expect(page.getByTestId("start").locator(".start-steps li")).toHaveCount(5);
    await expect(page.getByTestId("start").locator(".start-ways dt")).toHaveCount(4);
    // And coming back to Today does not bring the layer back.
    await page.goBack();
    await listAnswered(page);
    await expect(layer(page)).toHaveCount(0);
  });
}

test("closed, then the first item is saved with the page's own control: nothing of the first run comes back", async ({ page, request }) => {
  await fresh(page, request);
  await dialog(page).getByRole("button", { name: "关闭" }).click();
  await page.getByTestId("inbox-open").click();
  await page.locator(".inbox-box").fill("第一条");
  await page.getByTestId("inbox-save").click();
  await expect(page.locator(".said")).toHaveText("已存入。");
  await expect(page.locator(".waiting")).toHaveCount(1);
  await expect(layer(page)).toHaveCount(0);
});

test("an account that has saved before is never shown the layer", async ({ page, request }) => {
  await reset(request);
  await signIn(page, "/");
  await expect(page.locator(".card.analysis").first()).toBeVisible();
  await expect(layer(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// ---------------------------------------------------------------- who is a never-saved account
// Project's scope (internal-qa#105, 7374730112): the account has never saved one item. Not the month it was made in, not
// this month's count, not what is listed now. The page reads the core's own word for it, `ever_saved` of the status.
const NOTHING_TODAY = "今天还没有存入。点底部的「从剪贴板存入」，或点旁边的圆形按钮输入。";
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
/** What the calendar and the status say of the signed-in account: the two things the old test went by, and the new one. */
async function says(page: Page, request: APIRequestContext) {
  const headers = await auth(page);
  const cal = await (await request.get("/v1/calendar", { headers })).json();
  const status = await (await request.get("/v1/status", { headers })).json();
  return { previous_month: cal.previous_month !== null, saved_this_month: cal.counts.saved, ever_saved: status.ever_saved };
}

test.describe("never saved is the core's word, not the month's", () => {
  test("A: made last month, opens Today for the first time now, has saved nothing: the layer is shown", async ({ page, request }) => {
    await reset(request, { empty: true, joined_earlier: true });
    await signIn(page, "/");
    await expect(layer(page)).toBeVisible();
    await listAnswered(page);
    // The calendar has an earlier month for this account, which the test this replaces took for "has saved before".
    expect(await says(page, request)).toEqual({ previous_month: true, saved_this_month: 0, ever_saved: false });
  });

  test("B: saved last month, nothing this month, nothing listed: no layer, and the list says what it says on any such day", async ({ page, request }) => {
    await reset(request, { empty: true, saved_earlier: true });
    await signIn(page, "/");
    await expect(page.getByTestId("today-empty")).toHaveText(NOTHING_TODAY);
    await expect(layer(page)).toHaveCount(0);
    // The calendar says of B exactly what it says of A. Only the core's word tells them apart.
    expect(await says(page, request)).toEqual({ previous_month: true, saved_this_month: 0, ever_saved: true });
  });

  test("C: saved one item and deleted it: the first save was made, so no layer although nothing is left", async ({ page, request }) => {
    await fresh(page, request);
    const headers = await auth(page);
    const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `qa-105-c-${Date.now()}` }, data: { kind: "text", text: "存了又删的一条。", entry: "box" } });
    expect(saved.ok()).toBe(true);
    expect((await request.delete(`/v1/items/${(await saved.json()).item_id}`, { headers })).ok()).toBe(true);
    expect((await state(request)).counts.items).toBe(0);
    await page.reload();
    await expect(page.getByTestId("today-empty")).toHaveText("现在这里没有等着处理的条目。");
    await expect(layer(page)).toHaveCount(0);
    expect((await says(page, request)).ever_saved).toBe(true);
  });

  test("a core that does not say whether the account has saved: that is not taken for never, and no layer is shown", async ({ page, request }) => {
    await reset(request, { empty: true });
    await page.route("**/v1/status", async (route) => {
      const response = await route.fetch();
      const { ever_saved: _, ...rest } = await response.json();
      await route.fulfill({ response, json: rest });
    });
    await signIn(page, "/");
    await expect(page.getByTestId("today-empty")).toHaveText(NOTHING_TODAY);
    await expect(layer(page)).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- tiers
// spec `design/first-run.md`: tier limits the extension only. The same account and browser, the device's tier lowered.
test.describe("by tier", () => {
  const setTier = async (page: Page, request: APIRequestContext, tier: "read" | "save") => {
    expect((await request.post("/__test/set-tier", { headers: await auth(page), data: { tier } })).ok()).toBe(true);
    await page.reload();
  };

  test("the read tier: an Android phone is offered the page and the Share menu, as with the manage tier; a computer the page only", async ({ page, request, isMobile }) => {
    await fresh(page, request);
    // With the manage tier, as signed in: two ways on both.
    await expect(layer(page).locator(".first-way")).toHaveCount(2);
    await setTier(page, request, "read");
    await expect(layer(page)).toBeVisible();
    await expect(page.locator('nav.nav [data-entry="assistants"]')).toHaveCount(0);
    if (isMobile) {
      await expect(layer(page)).toHaveAttribute("data-view", "choose");
      await expect(layer(page).locator(".first-way b")).toHaveText(["在这个网页上存入", "从安卓的分享菜单存入"]);
    } else {
      // The extension is allowed under Assistants › Devices, which this device does not have: one way, so nothing to choose.
      await expect(layer(page)).toHaveAttribute("data-view", "way");
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(layer(page)).not.toContainText(/扩展/);
      await expect(page.getByTestId("first-other")).toHaveCount(0);
    }
    // Saving needs no more than this tier: the first save goes through from the layer.
    if (isMobile) await pick(page, "web");
    await page.getByTestId("first-type").click();
    await page.locator(".inbox-box").fill("读档的第一条");
    await page.getByTestId("inbox-save").click();
    await expect(page.locator(".said")).toHaveText("已存入。");
    await expect(page.locator(".waiting")).toHaveCount(1);
  });

  test("the save-only tier has no Today, and is not shown the layer", async ({ page, request }) => {
    await fresh(page, request);
    await setTier(page, request, "save");
    await expect(page.getByTestId("inbox-paste")).toBeVisible();
    await expect(page.locator(".page.today")).toHaveCount(0);
    await expect(layer(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- one browser, several accounts
test("what another account kept on this browser is neither taken for this account's nor lost when this account picks and closes", async ({ page, request }) => {
  await reset(request, { empty: true });
  const other = { closed: true, way: "web" };
  await page.addInitScript((kept) => {
    if (!localStorage.getItem("ke.first_run")) localStorage.setItem("ke.first_run", JSON.stringify({ u_other: kept }));
  }, other);
  await signIn(page, "/");
  // The other account closed it; this one has not.
  await expect(layer(page)).toHaveAttribute("data-view", "choose");
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("ke.first_run") ?? "{}"));
  await layer(page).locator(".first-way").nth(1).click();
  const way = await layer(page).getAttribute("data-way");
  expect(await kept()).toEqual({ u_other: other, u_reader: { closed: false, way } });
  await dialog(page).getByRole("button", { name: "关闭" }).click();
  expect(await kept()).toEqual({ u_other: other, u_reader: { closed: true, way } });
  await page.reload();
  await listAnswered(page);
  await expect(layer(page)).toHaveCount(0);
});

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0";

/** A browser that says it is another device: what the layer goes by is the browser's own word for itself. */
async function as(browser: Browser, baseURL: string | undefined, userAgent: string, viewport: { width: number; height: number }, phone: boolean) {
  const ctx = await browser.newContext({ baseURL, locale: "zh-CN", timezoneId: "Asia/Shanghai", userAgent, viewport, isMobile: phone, hasTouch: phone });
  return { ctx, page: await ctx.newPage() };
}

test.describe("on other devices", () => {
  // Each case brings its own browser profile, so one project is enough.
  test.beforeEach(({ isMobile }) => test.skip(isMobile, "the device is set by the case itself"));

  test("an iPhone is offered this page only: no choice, its steps at once, and no word of a Shortcut or an app", async ({ browser, request, baseURL }) => {
    await reset(request, { empty: true });
    const { ctx, page } = await as(browser, baseURL, IPHONE, { width: 390, height: 844 }, true);
    await signIn(page, "/");
    await expect(layer(page)).toHaveAttribute("data-view", "way");
    await expect(layer(page)).toHaveAttribute("data-way", "web");
    await expect(layer(page).locator(".first-way")).toHaveCount(0);
    await expect(page.getByTestId("first-other")).toHaveCount(0);
    // With nothing to choose, what it is for is said above the steps.
    await expect(layer(page)).toContainText("先存入第一条。");
    await expect(layer(page)).not.toContainText(/快捷指令|扩展|分享菜单|安卓/);
    await ctx.close();
  });

  test("a computer whose browser is not Chromium-based is not offered the extension", async ({ browser, request, baseURL }) => {
    await reset(request, { empty: true });
    const { ctx, page } = await as(browser, baseURL, FIREFOX, { width: 1280, height: 860 }, false);
    await signIn(page, "/");
    await expect(layer(page)).toHaveAttribute("data-way", "web");
    await expect(layer(page)).not.toContainText(/扩展/);
    await ctx.close();
  });

  for (const lang of ["zh", "en"] as const) {
    test(`W14: at 320 px the layer is no wider than the screen, in the choice and in each way's steps (${lang})`, async ({ browser, request, baseURL }) => {
      await reset(request, { empty: true, account_lang: lang });
      const { ctx, page } = await as(browser, baseURL, PIXEL, { width: 320, height: 640 }, true);
      await signIn(page, "/");
      const fits = async (what: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), what).toBe(true);
        const box = (await page.getByRole("dialog").boundingBox())!;
        expect(box.x, what).toBeGreaterThanOrEqual(-0.5);
        expect(box.x + box.width, what).toBeLessThanOrEqual(320.5);
        expect(await page.getByRole("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), what).toBe(true);
      };
      await expect(layer(page)).toHaveAttribute("data-view", "choose");
      await fits("choice");
      for (const way of ["web", "android_share"]) {
        await pick(page, way);
        await expect(layer(page)).toHaveAttribute("data-way", way);
        await fits(way);
        // Everything that is pressed is a finger's size.
        for (const b of await page.getByRole("dialog").locator("button.btn, button.first-way").all()) expect((await b.boundingBox())!.height, way).toBeGreaterThanOrEqual(44);
        await page.getByTestId("first-other").click();
      }
      await ctx.close();
    });
  }
});
