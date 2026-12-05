// internal-qa#105 F06/U01a. A PROPOSAL (project open #86), not what is live: live is D40, where an account that has never
// saved anything is shown the whole Getting started guide in place of Today's list.
//
// Proposed: that account is met by a layer of its own over Today (centred on a wide screen, a sheet from the bottom on a
// phone). It lists only the ways to save that are usable on this device, shows the steps of the one that was picked and of
// no other until the core has the first item, and is not shown again once it was closed here or the first item is saved.
// Today's empty list behind it is one sentence. Getting started (the entry and /start) keeps the whole guide.
//
// On an Android phone the first way is not a page of steps: it is the install card's own heading, sentence, button and
// fold, in the list itself, and saving on this page is second (UX final of 2026-12-05: web#87 7432626537, cto
// 7432686837). While the layer is up the card is not on the page; it is back once the layer is closed or has made way.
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
/** The install card's part, as the first of the layer's list on an Android phone; and the card itself, on the page. */
const install = (page: Page) => layer(page).locator('.first-install[data-way="android_share"]');
const card = (page: Page) => page.getByTestId("install-card");
/**
 * The layer is on the way that is not this page. On a computer that is the extension, picked, with its four steps. On an
 * Android phone it is the install, which has no page: the list itself, as it came.
 */
async function onOtherWay(page: Page, isMobile: boolean) {
  if (!isMobile) await pick(page, "extension");
  await stillOnOtherWay(page, isMobile);
}
const stillOnOtherWay = (page: Page, isMobile: boolean) =>
  isMobile ? expect(install(page)).toBeVisible() : expect(layer(page)).toHaveAttribute("data-way", "extension");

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
  await expect(layer(page).locator(".first-way b")).toHaveText(isMobile ? ["在这个网页上存入"] : ["在这个网页上存入", "用浏览器扩展存入"]);
  // Two ways on both. On an Android phone the first is the install, in the list itself, and this page is the second.
  await expect(layer(page).locator(".first-ways > li")).toHaveCount(2);
  if (isMobile) await expect(layer(page).locator(".first-ways > li").first()).toHaveAttribute("data-way", "android_share");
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
  await fresh(page, request);
  await onOtherWay(page, isMobile);
  // Neither of the page's two presses is offered here.
  await expect(page.getByTestId("first-paste")).toHaveCount(0);
  await expect(page.getByTestId("first-type")).toHaveCount(0);
  if (!isMobile) {
    // Only this way: its steps, and what happens after them.
    await expect(layer(page).locator(".first-steps li")).toHaveCount(4);
    await expect(page.getByTestId("first-wait")).toHaveText("第一条存入后，它会出现在「今天」里。");
  }

  // Not closed and nothing saved: the same at the next visit. On a computer there is nothing to pick again.
  await page.reload();
  await stillOnOtherWay(page, isMobile);
  await expect(layer(page).locator(".first-way")).toHaveCount(isMobile ? 1 : 0);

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
  await fresh(page, request);
  await onOtherWay(page, isMobile);
  /** The page comes back to the front, asks the core quietly, and has drawn what the answer made of it. */
  const quietAsk = async () => {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/status");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await answered;
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
  };
  // The control: an account that has still never saved is still on its steps after the ask.
  await quietAsk();
  await stillOnOtherWay(page, isMobile);
  await expect(page.locator(".said")).toHaveCount(0);

  // The other device: saved, the core answered it, and deleted. Nothing is listed here, before or after.
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `qa-105-gone-${Date.now()}` }, data: { kind: "text", text: "另一端存了又删的一条。", entry: "box" } });
  expect(saved.status()).toBe(201);
  expect((await request.delete(`/v1/items/${(await saved.json()).item_id}`, { headers })).ok()).toBe(true);
  expect((await state(request)).counts.items).toBe(0);
  await stillOnOtherWay(page, isMobile);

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
  await fresh(page, request);
  // The way that is picked and gone back from: the extension on a computer; on an Android phone this page, the only one
  // of the two that is gone into.
  await pick(page, isMobile ? "web" : "extension");
  await page.getByTestId("first-other").click();
  await expect(layer(page)).toHaveAttribute("data-view", "choose");
  await expect(layer(page).locator(".first-ways > li")).toHaveCount(2);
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
    await expect(layer(page).locator(".first-ways > li")).toHaveCount(2);
    await setTier(page, request, "read");
    await expect(layer(page)).toBeVisible();
    await expect(page.locator('nav.nav [data-entry="assistants"]')).toHaveCount(0);
    if (isMobile) {
      await expect(layer(page)).toHaveAttribute("data-view", "choose");
      await expect(install(page).getByTestId("install-android")).toBeVisible();
      await expect(layer(page).locator(".first-way b")).toHaveText(["在这个网页上存入"]);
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
  // The last way of the list is one that is gone into on both: the extension on a computer, this page on an Android phone.
  await layer(page).locator(".first-way").last().click();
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
      // Everything that is pressed is a finger's size.
      const fingers = async (what: string) => {
        for (const b of await page.getByRole("dialog").locator("button.btn, button.first-way, .install-help > summary").all()) expect((await b.boundingBox())!.height, what).toBeGreaterThanOrEqual(44);
      };
      await expect(layer(page)).toHaveAttribute("data-view", "choose");
      await fits("choice");
      await fingers("choice");
      // The install, pressed where the browser has no prompt on offer: the fold opens in the list, with its two steps.
      await install(page).getByTestId("install-android").click();
      await expect(install(page).getByTestId("install-stuck")).toBeVisible();
      await fits("choice, the install's fold open");
      await fingers("choice, the install's fold open");
      await pick(page, "web");
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await fits("web");
      await fingers("web");
      await page.getByTestId("first-other").click();
      await expect(install(page)).toBeVisible();
      await ctx.close();
    });
  }
});

// ---------------------------------------------------------------- an Android phone: the install is the first way
// UX final of 2026-12-05 (web#87 7432626537, project@bb1a2e4; where it is built, cto 7432686837). The Android way used to
// be a page of three steps done by hand, while the install card behind the layer did the same with one button. Now the
// first of the layer's list is the card's own part, and the card is not on the page while the layer is up.
test.describe("on an Android phone: the first way is the install card's own button", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "the phone project is an Android phone"));

  const TITLE = "在任何 App 里，点一下就存进来";
  const PITCH = "装到分享菜单里，以后看到想留的，点一下就好。";
  const DONE = "装好了。现在在任何 App 里点分享，就能选 KeepEssence。";
  const STUCK = "这个浏览器没有弹出安装，不是你哪里做错了。照下面两步也能装：";
  const STEPS = ["点浏览器右上角的菜单，选「安装应用」。", "装好后，在任何 App 里点分享，选 KeepEssence。"];
  const closeLayer = (page: Page) => dialog(page).getByRole("button", { name: "关闭" }).click();

  /** Chrome offers its install prompt: the event it sends, with a prompt that only counts how often it was shown. */
  const offerPrompt = (page: Page) =>
    page.evaluate(() => {
      const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => {
          const w = window as unknown as { prompted?: number };
          w.prompted = (w.prompted ?? 0) + 1;
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(ev);
    });
  const prompted = (page: Page) => page.evaluate(() => (window as unknown as { prompted?: number }).prompted ?? 0);
  const installed = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));

  /** From before anything is drawn, at every load: how often the install card was found on the page. */
  const countCards = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { cards: number };
      w.cards = 0;
      new MutationObserver(() => void (document.querySelector('[data-testid="install-card"]') && w.cards++)).observe(document, { childList: true, subtree: true });
    });
  const cardsSeen = (page: Page) => page.evaluate(() => (window as unknown as { cards: number }).cards);

  test("first entry: the first of the list is the card's heading, sentence and button, this page is second, and the card was not on the page before the layer nor is behind it", async ({ page, request }) => {
    await countCards(page);
    await fresh(page, request);
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(layer(page).locator(".first-ways > li")).toHaveCount(2);
    await expect(layer(page).locator(".first-ways > li").first()).toHaveAttribute("data-way", "android_share");
    const part = install(page);
    await expect(part.locator(".install-title")).toHaveText(TITLE);
    await expect(part.locator(".install-pitch")).toHaveText(PITCH);
    await expect(part.getByTestId("install-android")).toHaveText("安装到这部手机");
    // The fold is the card's, shut until it is asked for or needed.
    await expect(part.getByTestId("install-help").locator("> summary")).toHaveText("装不上？");
    await expect(part.getByTestId("install-help")).not.toHaveAttribute("open", "");
    await expect(part.locator(".install-steps")).toBeHidden();
    // Nothing to put it off by: the layer has its own Close.
    await expect(layer(page).getByTestId("install-close")).toHaveCount(0);
    await expect(layer(page)).not.toContainText("以后再说");
    // The second way, and none of the words the Android way used to have.
    await expect(layer(page).locator(".first-ways > li").nth(1).locator(".first-way")).toHaveAttribute("data-way", "web");
    await expect(layer(page)).not.toContainText(/从安卓的分享菜单存入|装成应用|用 Chrome 打开/);
    await expect(layer(page).locator(".first-steps")).toHaveCount(0);

    // The card itself: not on the page while the layer is up, and it was never drawn on the way to it.
    await listAnswered(page);
    await expect(card(page)).toHaveCount(0);
    expect(await cardsSeen(page)).toBe(0);
  });

  test("the browser offers its prompt: one press in the list shows it and nothing is gone into; once installed the list says so in place and the layer stays; the first item is then said once", async ({ page, request }) => {
    await fresh(page, request);
    const button = install(page).getByTestId("install-android");
    await expect(button).toHaveAttribute("data-prompt", "none");
    await offerPrompt(page);
    await expect(button).toHaveAttribute("data-prompt", "offered");
    await button.click();
    expect(await prompted(page)).toBe(1);
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(install(page).getByTestId("install-stuck")).toHaveCount(0);
    await expect(install(page).getByTestId("install-help")).not.toHaveAttribute("open", "");

    await installed(page);
    // In place of the heading, the sentence, the button and the fold: that it is installed, and what to do now.
    await expect(install(page).getByTestId("install-done")).toHaveText(DONE);
    await expect(install(page).locator(".install-title, .install-pitch, .install-button, .install-help")).toHaveCount(0);
    // The layer is still up, with this page as its other way, and the card is still not on the page.
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(layer(page).locator('.first-way[data-way="web"]')).toBeVisible();
    await expect(card(page)).toHaveCount(0);

    // The first item, shared to the installed app from another one: one sentence, and nothing else speaks of a save.
    await saveElsewhere(page, request);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(layer(page)).toHaveCount(0);
    await expect(page.locator(".said")).toHaveText("第一条已存入。");
    await expect(page.locator(".waiting")).toHaveCount(1);
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(page.getByText("存好了")).toHaveCount(0);
  });

  test("the browser has no prompt to show: one press opens the fold in the list with the card's own notice and two steps, and this page is still the second way", async ({ page, request }) => {
    await fresh(page, request);
    const part = install(page);
    await expect(part.getByTestId("install-android")).toHaveAttribute("data-prompt", "none");
    await part.getByTestId("install-android").click();
    await expect(part.getByTestId("install-help")).toHaveAttribute("open", "");
    await expect(part.getByTestId("install-stuck")).toHaveText(STUCK);
    await expect(part.locator(".install-steps li")).toHaveText(STEPS);
    // Still the list: nothing was gone into, and the button is where it was.
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(part.getByTestId("install-android")).toBeVisible();
    expect((await state(request)).counts.items).toBe(0);

    // The second way is gone into and come back from as before; its page says nothing of the install.
    await pick(page, "web");
    await expect(layer(page)).toHaveAttribute("data-way", "web");
    await expect(layer(page).locator(".first-steps li")).toHaveCount(2);
    await expect(install(page)).toHaveCount(0);
    await expect(layer(page)).not.toContainText(/安装|分享菜单/);
    await page.getByTestId("first-other").click();
    await expect(install(page).getByTestId("install-android")).toBeVisible();
  });

  // KE QA's return on web#121 (7433432310): a press that gets no prompt must show the other way at that press, every time.
  /** Chrome's event with a prompt that the browser will not show after all (it throws), or one that is shown and declined. */
  const offerOther = (page: Page, how: "withdrawn" | "declined") =>
    page.evaluate((how) => {
      const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => {
          const w = window as unknown as { prompted?: number };
          w.prompted = (w.prompted ?? 0) + 1;
          if (how === "withdrawn") throw new DOMException("the prompt is no longer on offer", "InvalidStateError");
          return Promise.resolve({ outcome: "dismissed" });
        },
        userChoice: how === "withdrawn" ? new Promise(() => {}) : Promise.resolve({ outcome: "dismissed" }),
      });
      window.dispatchEvent(ev);
    }, how);

  test("no prompt to show, and the fold was shut again by its heading: every further press opens it again in the list", async ({ page, request }) => {
    await fresh(page, request);
    const part = install(page);
    const fold = part.getByTestId("install-help");
    await part.getByTestId("install-android").click();
    await expect(fold).toHaveAttribute("open", "");
    for (const press of [2, 3]) {
      await fold.locator("> summary").click();
      await expect(fold, `shut before press ${press}`).not.toHaveAttribute("open", "");
      await expect(part.locator(".install-steps")).toBeHidden();
      await part.getByTestId("install-android").click();
      await expect(fold, `press ${press}`).toHaveAttribute("open", "");
      await expect(part.getByTestId("install-stuck")).toHaveText(STUCK);
      await expect(part.locator(".install-steps li")).toHaveText(STEPS);
      await expect(part.locator(".install-steps li").first()).toBeVisible();
    }
    // Still the list, with this page as the other way.
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(layer(page).locator('.first-way[data-way="web"]')).toBeVisible();
  });

  test("the browser offered its prompt and then will not show it: that same press opens the fold in the list, with the notice and the two steps", async ({ page, request }) => {
    await fresh(page, request);
    const part = install(page);
    const button = part.getByTestId("install-android");
    await offerOther(page, "withdrawn");
    await expect(button).toHaveAttribute("data-prompt", "offered");
    await button.click();
    await expect(part.getByTestId("install-help")).toHaveAttribute("open", "");
    await expect(part.getByTestId("install-stuck")).toHaveText(STUCK);
    await expect(part.locator(".install-steps li")).toHaveText(STEPS);
    await expect(part.locator(".install-steps li").first()).toBeVisible();
    expect(await prompted(page)).toBe(1);
    await expect(button).toHaveAttribute("data-prompt", "none");
    // Nothing was gone into and nothing says it is installed.
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(part.getByTestId("install-done")).toHaveCount(0);
  });

  test("the prompt is shown and the owner says no in it: the list adds nothing to that", async ({ page, request }) => {
    await fresh(page, request);
    const part = install(page);
    const button = part.getByTestId("install-android");
    await offerOther(page, "declined");
    await expect(button).toHaveAttribute("data-prompt", "offered");
    await button.click();
    await expect(button).toHaveAttribute("data-prompt", "none");
    expect(await prompted(page)).toBe(1);
    await expect(part.getByTestId("install-stuck")).toHaveCount(0);
    await expect(part.getByTestId("install-help")).not.toHaveAttribute("open", "");
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
  });

  test("the layer is closed: the card is on the page and can be used, its own 'not now' was not pressed for it, and it is there at the next visit with no layer", async ({ page, request }) => {
    await fresh(page, request);
    await listAnswered(page);
    await expect(card(page)).toHaveCount(0);
    await closeLayer(page);
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    // Closing the layer closed the layer only: the card's own record is not written, and it still offers "not now".
    expect(await page.evaluate(() => localStorage.getItem("ke.install.closed"))).toBeNull();
    await expect(card(page).getByTestId("install-close")).toHaveText("以后再说");
    // It is in reach and does its job: no prompt on offer here, so its button opens its fold.
    expect(await page.evaluate(() => !!document.querySelector('[data-testid="install-card"]')!.closest("[inert]"))).toBe(false);
    await card(page).getByTestId("install-android").click();
    await expect(card(page).getByTestId("install-stuck")).toHaveText(STUCK);

    await page.reload();
    await listAnswered(page);
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible();
    // And its own "not now" still puts it away, as on any day.
    await card(page).getByTestId("install-close").click();
    await expect(card(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.closed"))).toBe("1");
  });

  test("the layer has made way for the page's own box: the card is on the page from then on, with the layer away", async ({ page, request }) => {
    await fresh(page, request);
    await pick(page, "web");
    await expect(card(page)).toHaveCount(0);
    await page.getByTestId("first-type").click();
    await expect(page.getByTestId("inbox-sheet")).toBeVisible();
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(1);
    await page.getByTestId("inbox-sheet").getByRole("button", { name: "关闭" }).click();
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByTestId("install-android")).toBeVisible();
  });

  // The layer does not come over the box the user has open (Project 7390041935 ②). While it waits it is not on the page,
  // so the card is; the card goes by the layer being up, not by there being a layer to show (cto 7432686837).
  test("the user has the page's box open when the layer is due: the layer waits and the card is on the page; with the box shut and nothing saved the layer comes and the card is not behind it", async ({ page, request }) => {
    await fresh(page, request);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route("**/v1/status", async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
    await page.getByTestId("inbox-open").click();
    await expect(page.locator(".inbox-box")).toBeFocused();
    // Whether a layer is due is not known yet: the card waits for that, so that it is not drawn and then taken away.
    await expect(card(page)).toHaveCount(0);
    answer();
    await listAnswered(page);
    await page.unroute("**/v1/status");
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(1);
    await page.getByTestId("inbox-sheet").getByRole("button", { name: "关闭" }).click();
    await expect(layer(page)).toBeVisible();
    await expect(install(page).getByTestId("install-android")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });

  test("opened as the installed app: the first of the list only says that it is installed, with no button, and this page is second", async ({ page, request }) => {
    // The page runs in the app's own window (`display-mode: standalone`), as it does when opened from the home screen.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => (query === "(display-mode: standalone)" ? ({ matches: true, media: query } as MediaQueryList) : real(query));
    });
    await fresh(page, request);
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(install(page).getByTestId("install-done")).toHaveText(DONE);
    await expect(install(page).locator(".install-title, .install-pitch, .install-button, .install-help")).toHaveCount(0);
    await expect(layer(page).locator('.first-way[data-way="web"]')).toBeVisible();
    // Closed: in the app's own window there is no card, as before.
    await closeLayer(page);
    await listAnswered(page);
    await expect(card(page)).toHaveCount(0);
  });

  test("a record kept while the Android way still had a page of its own: the list is shown, with nothing picked", async ({ page, request }) => {
    await reset(request, { empty: true });
    await page.addInitScript(() => {
      if (!localStorage.getItem("ke.first_run")) localStorage.setItem("ke.first_run", JSON.stringify({ u_reader: { closed: false, way: "android_share" } }));
    });
    await signIn(page, "/");
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(install(page).getByTestId("install-android")).toBeVisible();
    await expect(layer(page).locator('.first-way[data-way="web"]')).toBeVisible();
  });

  test("in English: the list says the card's English words, for the button, the fold and the installed state", async ({ page, request }) => {
    await reset(request, { empty: true, account_lang: "en" });
    await signIn(page, "/");
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    const part = install(page);
    await expect(part.locator(".install-title")).toHaveText("Save from any app, in one tap");
    await expect(part.locator(".install-pitch")).toHaveText("Add it to your Share menu. When you see something worth keeping, one tap saves it.");
    await expect(part.getByTestId("install-android")).toHaveText("Install on this phone");
    await expect(layer(page).locator(".first-way b")).toHaveText(["Save on this page"]);
    await expect(layer(page)).not.toContainText("Not now");
    await part.getByTestId("install-android").click();
    await expect(part.getByTestId("install-stuck")).toHaveText("This browser did not offer to install, and it’s nothing you did. These two steps work too:");
    await expect(part.locator(".install-steps li")).toHaveText(["Open the browser’s menu at the top right and choose Install app.", "Once installed, tap Share in any app and choose KeepEssence."]);
    await installed(page);
    await expect(part.getByTestId("install-done")).toHaveText("Installed. Tap Share in any app, and KeepEssence is there.");
    await expect(part.locator(".install-button")).toHaveCount(0);
  });
});
