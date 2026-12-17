import { expect, test } from "@playwright/test";
import { FAKE, credentialOf, reset, saveControl, signIn, openInbox, wide } from "./helpers";

test.beforeEach(async ({ request }) => reset(request));

test("W1: four entries in a fixed order, one floating row at the foot at every width, and no rail", async ({ page, isMobile }) => {
  await signIn(page);
  const entries = page.locator("nav.nav .nav-entry");
  // On a phone's row the digest's entry goes by its short name (web#283); a wider screen's row has the whole one.
  await expect(entries).toHaveText(["今天", isMobile ? "摘要" : "每日摘要", "笔记", "设置"]);
  const nav = (await page.locator("nav.nav").boundingBox())!;
  const view = page.viewportSize()!;
  // web#283 on a phone, every width since web#285: the row floats over the foot of the page. A capsule 56 high, 12
  // above the foot of the screen, and not as wide as the screen: it ends before the round button that saves, which
  // stands beside it.
  expect(await page.locator("nav.nav").evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  expect(Math.round(nav.height)).toBe(56);
  expect(Math.round(view.height - (nav.y + nav.height))).toBe(12);
  expect(nav.x).toBeGreaterThan(0);
  expect(nav.width).toBeLessThan(view.width - 2);
  const plus = (await saveControl(page).boundingBox())!;
  expect(nav.x + nav.width).toBeLessThanOrEqual(plus.x);
  // There is no rail and no logo. Beside a list the row and the "+" stand at the foot of the list's column, which
  // starts at the screen's left edge.
  await expect(page.locator(".nav-logo")).toHaveCount(0);
  await expect(page.getByTestId("rail-account")).toHaveCount(0);
  await expect(page.getByTestId("rail-help")).toHaveCount(0);
  if (wide(page)) {
    const list = (await page.getByTestId("split-list").boundingBox())!;
    expect(list.x).toBe(0);
    expect(plus.x + plus.width).toBeLessThanOrEqual(list.width);
  }
  const text = await page.locator("nav.nav").innerText();
  for (const word of ["首页", "搜索", "Home", "Search"]) expect(text).not.toContain(word);

  // Each entry opens its page and is marked as the current one.
  for (const [i, path] of [[1, "/digest"], [2, "/notes"], [3, "/assistants"], [0, "/"]] as const) {
    await entries.nth(i).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(entries.nth(i)).toHaveAttribute("aria-current", "page");
  }
});

test("W1/W5: a device with the read tier has no Assistants entry at all", async ({ page, request, isMobile }) => {
  test.skip(!FAKE, "needs the fake's set-tier hook");
  await signIn(page);
  const cred = await credentialOf(page);
  await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${cred}` } });
  await page.goto("/");
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(["今天", isMobile ? "摘要" : "每日摘要", "笔记"]);
  await expect(page.locator('[data-entry="assistants"]')).toHaveCount(0);
  // No width has a status bar (a phone since web#282, the rest since web#285). This tier keeps the way to its
  // account and to help at Today's foot.
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.locator("a.status-press")).toHaveCount(0);
  await expect(page.getByTestId("today-account")).toBeVisible();
  await expect(page.getByTestId("today-help")).toBeVisible();
  // Typing the address does not get there either.
  await page.goto("/assistants/devices");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".tabs")).toHaveCount(0);
});

test("a save-only device has no reading interface, only the inbox", async ({ page, request }) => {
  test.skip(!FAKE, "needs the fake's set-tier hook");
  await signIn(page);
  const cred = await credentialOf(page);
  await request.post("/__test/set-tier", { data: { tier: "save" }, headers: { Authorization: `Bearer ${cred}` } });
  await page.goto("/notes");
  await expect(page.locator("nav.nav")).toHaveCount(0);
  await openInbox(page);
  await expect(page.locator(".inbox-box")).toBeVisible();
  await page.locator(".inbox-box").fill("https://example.com/from-a-save-only-device");
  await page.getByTestId("inbox-save").click();
  await expect(page.locator(".said")).toHaveText("已存入。");
});

test("two languages: follows the browser, changeable in Account", async ({ browser, baseURL, isMobile }) => {
  const ctx = await browser.newContext({ locale: "en-US", baseURL });
  const page = await ctx.newPage();
  await signIn(page);
  // The digest's entry has a short name on a phone's row, in both languages (web#283).
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(["Today", isMobile ? "Digest" : "Daily digest", "Notes", "Settings"]);
  await page.goto("/assistants/account");
  await page.getByTestId("language").selectOption("zh");
  await expect(page.locator("nav.nav .nav-entry")).toHaveText(["今天", isMobile ? "摘要" : "每日摘要", "笔记", "设置"]);
  await page.reload();
  await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("今天");
  await ctx.close();
});

test("light and dark follow the system", async ({ browser, baseURL }) => {
  const bg = async (scheme: "light" | "dark") => {
    const ctx = await browser.newContext({ colorScheme: scheme, baseURL, locale: "zh-CN" });
    const page = await ctx.newPage();
    await signIn(page);
    const colour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await ctx.close();
    return colour;
  };
  expect(await bg("light")).toBe("rgb(244, 241, 238)");
  expect(await bg("dark")).toBe("rgb(25, 24, 23)");
});

test("sign-in: after 'use another email' the email field holds the address and takes typing", async ({ page }) => {
  await page.goto("/");
  const email = page.locator('input[type="email"]');
  await email.fill("first@example.com");
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator("button.link").click();
  await expect(email).toHaveValue("first@example.com");
  await expect(email).not.toHaveAttribute("pattern", /.+/);
  await expect(email).not.toHaveAttribute("maxlength", /.+/);
  await email.fill("");
  await email.pressSequentially("someone.else@example.com");
  await expect(email).toHaveValue("someone.else@example.com");
  expect(await email.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(true);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
});
