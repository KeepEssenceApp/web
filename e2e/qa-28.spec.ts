// QA #28: Account has a way in for every tier, its addresses lead to it, and an unknown
// address says where it led.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { EMAIL, FAKE, credentialOf, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and its set-tier hook");
test.beforeEach(async ({ request }) => reset(request));

/** The four entries of the row at the foot. A phone has a shorter word for the digest (web#283); wider screens have the long one. */
const entries = (phone: boolean) => ["今天", phone ? "摘要" : "每日摘要", "笔记", "设置"];
const UNKNOWN = "没有这个页面。这里是今天。";
const said = (page: Page) => page.locator(".said");

/** Signs in, then lowers this device to the read tier. Returns the device's name. */
async function asReadDevice(page: Page, request: APIRequestContext): Promise<string> {
  await signIn(page);
  const cred = await credentialOf(page);
  const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${cred}` } });
  expect(res.ok()).toBe(true);
  return (await res.json()).name;
}

test("QA #28: with the manage tier, /account, /settings, /devices and /rules lead to their section of Assistants", async ({ page, isMobile }) => {
  await signIn(page);
  for (const [from, to, section] of [
    ["/account", "/assistants/account", "账户"],
    ["/settings", "/assistants/account", "账户"],
    ["/devices", "/assistants/devices", "设备"],
    ["/rules", "/assistants/rules", "规则"],
  ]) {
    await page.goto(from);
    await expect(page).toHaveURL(new RegExp(`${to}$`));
    // Beside a column (web#285) the sections are rows of a card, and Account's row is the account's email.
    await expect(page.locator('.tabs a[aria-current="page"], .set-list a[aria-current="page"]')).toHaveText(!isMobile && section === "账户" ? EMAIL : section);
    await expect(page.locator('[data-entry="assistants"]')).toHaveAttribute("aria-current", "page");
    // These are real places: nothing says the page does not exist.
    expect(await said(page).count()).toBe(0);
  }
  await page.goto("/account");
  await expect(page.getByTestId("account")).toBeVisible();
  await expect(page.getByTestId("delete-account")).toBeVisible();
  // The four entries are what they were.
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(entries(isMobile));
});

test("QA #28: with the read tier, /account is a small account page in the shell; /settings leads to it", async ({ page, request, isMobile }) => {
  const name = await asReadDevice(page, request);
  for (const from of ["/account", "/settings", "/assistants/account"]) {
    await page.goto(from);
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId("device-account")).toBeVisible();
    expect(await said(page).count()).toBe(0);
  }
  const account = page.getByTestId("device-account");
  await expect(account.locator("h1")).toHaveText("账户");
  await expect(account.getByTestId("device-name")).toHaveText(name);
  await expect(account.getByTestId("device-tier")).toContainText("读");
  // The language is shown, not changeable: changing settings needs the manage tier.
  await expect(account.getByTestId("language")).toHaveText("中文");
  await expect(account.locator("select")).toHaveCount(0);
  // No export and no deletion, and one sentence saying where they are.
  await expect(page.getByTestId("delete-account")).toHaveCount(0);
  await expect(page.locator('[data-part="data"]')).toHaveCount(0);
  await expect(account).not.toContainText("下载我的");
  await expect(account.getByTestId("needs-manage")).toHaveText("下载数据和删除账户，要用管理档的设备。");
  // Inside the normal shell, with three entries and none of them marked as this page.
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(entries(isMobile).slice(0, 3));
  await expect(page.locator('nav.nav .nav-entry[aria-current="page"]')).toHaveCount(0);
  // The sections of Assistants stay closed to this tier.
  for (const from of ["/devices", "/rules", "/assistants"]) {
    await page.goto(from);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(".tabs")).toHaveCount(0);
  }
});

test("QA #28: an unknown address leads to Today and says so, once", async ({ page }) => {
  await signIn(page);
  await page.goto("/no-such-page");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-entry="today"]')).toHaveAttribute("aria-current", "page");
  await expect(said(page)).toHaveText(UNKNOWN);
  await expect(said(page)).toHaveCount(1);
  // Once: Today itself does not repeat it.
  await page.reload();
  await expect(page.locator(".page.today")).toBeVisible();
  expect(await said(page).count()).toBe(0);
  // A known address says nothing.
  await page.goto("/notes");
  await expect(page.locator('[data-entry="notes"]')).toHaveAttribute("aria-current", "page");
  expect(await said(page).count()).toBe(0);
});

test("QA #28: an unknown address says its sentence in English on an English account", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ locale: "en-US", baseURL });
  const page = await ctx.newPage();
  await signIn(page);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/$/);
  await expect(said(page)).toHaveText("That page does not exist. This is Today.");
  await ctx.close();
});

test.describe("wide screen", () => {
  test.skip(({ isMobile }) => isMobile, "the settings' list beside a column is for wide screens");

  test("QA #28: the settings' list has a row with the account's email that opens Account (web#285: no rail)", async ({ page }) => {
    await signIn(page);
    // No rail and no line of it; the row at the foot keeps its four entries, and the way in to Account is not one of them.
    await expect(page.getByTestId("rail-account")).toHaveCount(0);
    await expect(page.locator("nav.nav .nav-entry")).toHaveText(entries(false));
    await expect(page.locator(".today .today-list li.today-row").first()).toBeVisible();
    // The line on Today is for a device that has no settings.
    await expect(page.getByTestId("today-account")).toHaveCount(0);

    await page.locator('nav.nav .nav-entry[data-entry="assistants"]').click();
    await expect(page).toHaveURL(/\/assistants$/);
    // The account's rows: its email, then how to start and where to say what is wrong. They are rows of the list,
    // below the sections, and the three rows a narrower screen has at the foot of the settings are not drawn.
    const rows = page.getByTestId("split-list").getByTestId("set-account-rows").locator("a");
    await expect(rows).toHaveText([EMAIL, "开始用", "反馈"]);
    const link = rows.first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/assistants/account");
    await expect(link).not.toHaveClass(/nav-entry/);
    await expect(page.getByTestId("settings-foot")).toBeHidden();
    const sections = (await page.locator(".set-list").first().boundingBox())!;
    const box = (await link.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(sections.y + sections.height);
    // Clear of the row at the foot.
    const bar = (await page.locator("nav.nav").boundingBox())!;
    const last = (await rows.last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);

    await link.click();
    await expect(page).toHaveURL(/\/assistants\/account$/);
    await expect(page.getByTestId("account")).toBeVisible();
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.locator('[data-entry="assistants"]')).toHaveAttribute("aria-current", "page");
    // Another section: the row is still there, and is not the current one.
    await page.goto("/assistants/rules");
    await expect(link).toHaveText(EMAIL);
    await expect(link).not.toHaveAttribute("aria-current", "page");
  });
});

test.describe("below 1024 px", () => {
  // A phone is the phone project; the other project is made as narrow as a tablet, where the settings are one column too.
  test.beforeEach(async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 900, height: 900 });
  });

  test("QA #28: with the manage tier the way in to Account is at the foot of the settings, below everything else (web#283)", async ({ page, isMobile }) => {
    await signIn(page);
    // The row at the foot keeps its four entries; the way in to Account is not one of them.
    await expect(page.locator("nav.nav .nav-entry")).toHaveText(entries(isMobile));
    await expect(page.getByTestId("rail-account")).toHaveCount(0);
    // The list is drawn: Today's one list of cards (web#245: no groups any more).
    await expect(page.locator(".today .today-list li.today-row").first()).toBeVisible();
    // It was a quiet line at the end of Today. A device with the manage tier has the settings, and has it there
    // since web#283, on a row of its own: Today has no such line any more.
    await expect(page.getByTestId("today-account")).toHaveCount(0);
    await page.locator('nav.nav .nav-entry[data-entry="assistants"]').click();
    await expect(page).toHaveURL(/\/assistants$/);
    const foot = page.getByTestId("settings-foot");
    const link = foot.getByTestId("settings-account");
    await expect(link).toHaveText(EMAIL);
    // Below everything else on the page, and clear of the row at the foot once scrolled to.
    const lowest = await page.locator(".page.assistants > *").last().evaluate((el) => el.contains(document.querySelector('[data-testid="settings-account"]')));
    expect(lowest).toBe(true);
    await foot.scrollIntoViewIfNeeded();
    const box = (await foot.boundingBox())!;
    const bar = (await page.locator("nav.nav").boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    await link.click();
    await expect(page).toHaveURL(/\/assistants\/account$/);
    await expect(page.getByTestId("account")).toBeVisible();
    // Account is still a section of Assistants.
    await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText("账户");
  });
});

// A device without the manage tier has no settings: at every width it keeps one quiet line at the foot of Today (web#285).
test("QA #28: with the read tier, Today's line at its foot shows the device's name and opens its account page", async ({ page, request }) => {
  const name = await asReadDevice(page, request);
  await page.goto("/");
  const link = page.getByTestId("today-account");
  await expect(link).toHaveText(name);
  await expect(page.getByTestId("rail-account")).toHaveCount(0);
  // The account's email is told to the manage tier only: nothing on the page says it.
  await expect(page.locator("body")).not.toContainText(EMAIL);
  await link.click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId("device-account")).toBeVisible();
});

test("QA #28: a device with the read tier can sign out", async ({ page, request }) => {
  await asReadDevice(page, request);
  const before: number = (await state(request)).counts.devices;
  await page.goto("/account");
  await page.getByTestId("sign-out").click();
  // Signed out: the sign-in page, no credential in the browser, and the core has revoked the device.
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator("nav.nav")).toHaveCount(0);
  expect(await credentialOf(page)).toBe("");
  expect((await state(request)).counts.devices).toBe(before - 1);
  await page.reload();
  await expect(page.locator('input[type="email"]')).toBeVisible();
});
