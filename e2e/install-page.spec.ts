// The "Install and upgrade" page (`/install`): one page that puts the way to save on a phone, the
// shortcut on an iPhone and the installed web app on Android, and upgrades it.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { FAKE, loginCode, reset, signIn } from "./helpers";

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const WECHAT_UA = `${ANDROID_UA} MicroMessenger/8.0.54.2760(0x28003637) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN`;
const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

const LATEST = {
  schema: 1,
  revision: "r9.9",
  seq: 909,
  released: "2026-12-05",
  release: { path: "/ios/存入 KeepEssence.shortcut", bytes: 76751, sha256: "0".repeat(64) },
  debug: { path: "/ios/存入 KeepEssence 调试.shortcut", bytes: 81799, sha256: "1".repeat(64) },
  notes: { zh: ["测试用的一行说明。"], en: ["A line of notes for the test."] },
};
// What a server with the single-page fallback answers for a file that is not there.
const SHELL = { status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>KeepEssence</title><div id=app></div>" };

type Answer = { status?: number; contentType?: string; body: string } | object;
const fulfil = (answer: Answer) => ("body" in answer ? answer : { status: 200, contentType: "application/json", body: JSON.stringify(answer) });

/** A phone of the given kind, 390 wide, with the two small files answered as told. */
async function phone(browser: Browser, userAgent: string, files: { latest?: Answer; version?: Answer } = {}, locale = "zh-CN") {
  const ctx = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale, timezoneId: "Asia/Shanghai" });
  const page = await ctx.newPage();
  await page.route("**/ios/latest.json", (route) => route.fulfill(fulfil(files.latest ?? SHELL)));
  await page.route("**/version.json", (route) => route.fulfill(fulfil(files.version ?? SHELL)));
  return page;
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.beforeEach(async ({ request }) => reset(request));

test("someone not signed in signs in first and lands on the page", async ({ page }) => {
  await page.goto("/install");
  await expect(page.getByTestId("install")).toHaveCount(0);
  await expect(page.locator(".front-tagline")).toHaveText("先登录，再回到刚才那一页。");
  await page.locator('input[type="email"]').fill("reader@example.com");
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await page.locator('button[type="submit"]').click();
  await expect(page.getByTestId("install")).toBeVisible();
  await expect(page).toHaveURL(/\/install$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("安装与升级");
});

test("the page is reached from beside Account and from the start page's two phone paragraphs", async ({ page }) => {
  await signIn(page);
  const wide = (page.viewportSize()?.width ?? 0) > 760;
  await page.getByTestId(wide ? "rail-help" : "today-help").getByRole("link", { name: "安装与升级" }).click();
  await expect(page).toHaveURL(/\/install$/);
  await expect(page.getByTestId("install")).toBeVisible();

  await page.goto("/start");
  const ways = page.locator(".start-ways > div");
  for (const name of ["安卓", "iPhone"]) {
    const way = ways.filter({ has: page.locator("dt", { hasText: new RegExp(`^${name}$`) }) });
    await expect(way.getByRole("link", { name: "安装与升级" })).toHaveAttribute("href", "/install");
    // In place, not in a new tab.
    await expect(way.getByRole("link", { name: "安装与升级" })).not.toHaveAttribute("target", /.+/);
  }
  // The start page no longer has a set of steps of its own for either phone.
  await expect(page.getByTestId("start")).not.toContainText("添加到主屏幕");
  await expect(page.getByTestId("start")).not.toContainText("还不能下载");
  await ways.filter({ has: page.locator("dt", { hasText: /^iPhone$/ }) }).getByRole("link", { name: "安装与升级" }).click();
  await expect(page).toHaveURL(/\/install$/);
});

test("an iPhone gets the shortcut: a download link that works without latest.json, the steps, upgrading, and the debug build last", async ({ browser }) => {
  const page = await phone(browser, IPHONE_UA);
  await signIn(page, "/install");
  await expect(page.getByTestId("install")).toHaveAttribute("data-platform", "iphone");
  await expect(page.getByRole("tab", { name: "iPhone" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("install-iphone")).toBeVisible();
  await expect(page.getByTestId("install-android")).toHaveCount(0);
  await expect(page.getByTestId("install-desktop")).toHaveCount(0);
  await expect(page.getByTestId("install-inapp")).toHaveCount(0);

  // The file that is not there (the app's page, 200, text/html): no version card, and the button is as ever.
  await expect(page.getByTestId("install-latest")).toHaveCount(0);
  const main = page.getByTestId("install-ios-file");
  await expect(main).toHaveText("安装到这部 iPhone");
  await expect(main).toHaveAttribute("download", "存入 KeepEssence.shortcut");
  expect(decodeURI((await main.getAttribute("href"))!)).toBe("/ios/存入 KeepEssence.shortcut");

  const steps = page.getByTestId("install-iphone").locator(".install-steps > li");
  await expect(steps).toHaveCount(5);
  await expect(steps.nth(0)).toContainText("添加快捷指令");
  await expect(steps.nth(1)).toContainText("存入 KeepEssence");
  await expect(steps.nth(2)).toContainText("允许");
  await expect(steps.nth(3)).toContainText("轻点背面");
  await expect(steps.nth(4).getByRole("link", { name: "今天" })).toHaveAttribute("href", "/");

  const upgrade = page.getByTestId("install-upgrade");
  await expect(upgrade).toContainText("导入时选「替换」");
  await expect(upgrade).toContainText("授权会保留");
  await expect(upgrade).toContainText("名字带 r2");

  // The debug build is not in the main flow: shut away at the foot of the page.
  const trouble = page.getByTestId("install-trouble");
  const debug = page.getByTestId("install-ios-debug");
  await expect(debug).toBeHidden();
  await trouble.locator("summary").click();
  await expect(debug).toBeVisible();
  await expect(debug).toHaveAttribute("download", "存入 KeepEssence 调试.shortcut");
  expect(decodeURI((await debug.getAttribute("href"))!)).toBe("/ios/存入 KeepEssence 调试.shortcut");
  expect(await main.evaluate((a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), await debug.elementHandle())).toBe(true);

  await noOverflow(page);
  await page.context().close();
});

test("the install link really is a download: the link is not taken as a page of the app", async ({ browser }) => {
  test.skip(!FAKE, "the file's bytes are checked against this build");
  const page = await phone(browser, IPHONE_UA);
  await signIn(page, "/install");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("install-ios-file").click()]);
  expect(download.suggestedFilename()).toBe("存入 KeepEssence.shortcut");
  await expect(page).toHaveURL(/\/install$/);
  await expect(page.getByTestId("install")).toBeVisible();
  await page.context().close();
});

test("the version card shows what latest.json says, in the reader's language, and nothing when the file is wrong", async ({ browser }) => {
  const page = await phone(browser, IPHONE_UA, { latest: LATEST });
  await signIn(page, "/install");
  const card = page.getByTestId("install-latest");
  await expect(card).toContainText("最新版 r9.9");
  await expect(card).toContainText("2026年12月5日");
  await expect(card).toContainText("测试用的一行说明。");
  await expect(card).not.toContainText("A line of notes");
  await noOverflow(page);
  await page.context().close();

  for (const latest of [
    { ...LATEST, schema: 2 },
    { ...LATEST, seq: undefined },
    { status: 200, contentType: "application/json", body: "<!doctype html>" },
    { status: 200, contentType: "text/html", body: JSON.stringify(LATEST) },
    { status: 404, contentType: "application/json", body: JSON.stringify(LATEST) },
  ]) {
    const other = await phone(browser, IPHONE_UA, { latest });
    await signIn(other, "/install");
    await expect(other.getByTestId("install-ios-file")).toBeVisible();
    await expect(other.getByTestId("install-status")).not.toHaveText("");
    await expect(other.getByTestId("install-latest")).toHaveCount(0);
    await other.context().close();
  }
});

test("the two small files are asked for past every cache, and without the device's credential", async ({ browser }) => {
  const page = await phone(browser, ANDROID_UA, { latest: LATEST });
  // What the page hands to fetch for each of them.
  await page.addInitScript(() => {
    const w = window as unknown as { asked: Record<string, RequestInit | undefined> };
    w.asked = {};
    const real = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === "string" && /\.json$/.test(input)) w.asked[input] = init;
      return real(input, init);
    };
  });
  const latest = page.waitForRequest("**/ios/latest.json");
  await signIn(page, "/install");
  await page.getByRole("tab", { name: "iPhone" }).click();
  expect((await latest).headers()["authorization"]).toBeUndefined();
  await expect(page.getByTestId("install-latest")).toBeVisible();
  const asked = await page.evaluate(() => (window as unknown as { asked: Record<string, RequestInit | undefined> }).asked);
  expect(Object.keys(asked).sort()).toEqual(["/ios/latest.json", "/version.json"]);
  for (const init of Object.values(asked)) expect(init).toMatchObject({ cache: "no-store", credentials: "omit" });
  await page.context().close();
});

test("the status line turns to connected when the page comes back to the front", async ({ browser }) => {
  const page = await phone(browser, IPHONE_UA);
  let devices: object[] | null = null;
  await page.route("**/v1/devices", async (route) => {
    if (!devices) return route.continue();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ devices }) });
  });
  await signIn(page, "/install");
  const status = page.getByTestId("install-status");
  await expect(status).toHaveText("还没连接");

  // The shortcut is allowed while the page is in the background; nothing asks until it is shown again.
  devices = [{ id: "dev_sc", name: "iPhone", category: "client", client: "shortcut", tier: "save", created_at: new Date().toISOString(), last_used_at: null }];
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await hide(true);
  await expect(status).toHaveText("还没连接");
  await hide(false);
  await expect(status).toHaveText("已连接 · 还没用过");

  devices = [{ ...devices[0], last_used_at: new Date(Date.now() - 2 * 3600e3).toISOString() }];
  await hide(true);
  await hide(false);
  await expect(status).toHaveText(/^已连接 · 最近使用 2\s?小时前$/);
  await page.context().close();
});

test("a device without the manage tier is told why it cannot see the status, and can still install", async ({ browser }) => {
  test.skip(!FAKE, "the tier is set through the fake");
  const page = await phone(browser, IPHONE_UA);
  await signIn(page, "/install");
  const cred = await page.evaluate(() => localStorage.getItem("ke.credential"));
  expect((await page.request.post("/__test/set-tier", { headers: { Authorization: `Bearer ${cred}` }, data: { tier: "read" } })).ok()).toBe(true);
  let asked = 0;
  await page.route("**/v1/devices", (route) => (asked++, route.continue()));
  await page.reload();
  await expect(page.getByTestId("install-status")).toContainText("看不到设备列表");
  await expect(page.getByTestId("install-ios-file")).toBeVisible();
  expect(asked).toBe(0);
  await page.context().close();
});

test("Android gets the web app: the menu when the browser offers nothing, the limits, and the version when there is one", async ({ browser }) => {
  const page = await phone(browser, ANDROID_UA, { version: { name: "keepessence-web", version: "9.8.7", commit: "5".repeat(40) } });
  await signIn(page, "/install");
  await expect(page.getByTestId("install")).toHaveAttribute("data-platform", "android");
  await expect(page.getByRole("tab", { name: "安卓" })).toHaveAttribute("aria-selected", "true");
  const android = page.getByTestId("install-android");
  await expect(android).toBeVisible();
  await expect(page.getByTestId("install-iphone")).toHaveCount(0);
  await expect(page.getByTestId("install-ios-file")).toHaveCount(0);

  const steps = android.locator(".install-steps > li");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText(`用 Chrome 打开 ${new URL(page.url()).host} 并登录`);
  await expect(page.getByTestId("install-android-menu")).toContainText("安装应用");
  await expect(page.getByTestId("install-android-button")).toHaveCount(0);
  await expect(steps.nth(2)).toContainText("已存入");
  await expect(page.getByTestId("install-upgrade")).toContainText("自动升级");
  await expect(page.getByTestId("install-web-version")).toHaveText("现在的网页版本：9.8.7");
  await expect(android).toContainText("要用 Chrome");
  await expect(android).toContainText("没有 Google 服务的手机");
  await noOverflow(page);

  // The other guide is one press away, and back.
  await page.getByRole("tab", { name: "iPhone" }).click();
  await expect(page.getByTestId("install-ios-file")).toBeVisible();
  await page.getByRole("tab", { name: "安卓" }).click();
  await expect(android).toBeVisible();
  await page.context().close();

  // No version file: the line is not drawn.
  const bare = await phone(browser, ANDROID_UA);
  await signIn(bare, "/install");
  await expect(bare.getByTestId("install-upgrade")).toContainText("自动升级");
  await expect(bare.getByTestId("install-web-version")).toHaveCount(0);
  await bare.context().close();
});

test("when the browser offers its install prompt, Android gets a button that shows it, once", async ({ browser }) => {
  const page = await phone(browser, ANDROID_UA);
  await signIn(page, "/install");
  await expect(page.getByTestId("install-android-menu")).toBeVisible();
  // What Chrome does when the app can be installed.
  await page.evaluate(() => {
    const ev = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    const w = window as unknown as { shown: number; prevented: boolean };
    w.shown = 0;
    ev.prompt = async () => void w.shown++;
    ev.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(ev);
    w.prevented = ev.defaultPrevented;
  });
  expect(await page.evaluate(() => (window as unknown as { prevented: boolean }).prevented)).toBe(true);
  const button = page.getByTestId("install-android-button");
  await expect(button).toHaveText("安装");
  await expect(page.getByTestId("install-android-menu")).toHaveCount(0);
  await button.click();
  expect(await page.evaluate(() => (window as unknown as { shown: number }).shown)).toBe(1);
  // The prompt can be shown once: after it the menu's way is told again.
  await expect(button).toHaveCount(0);
  await expect(page.getByTestId("install-android-menu")).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(page.getByTestId("install-android-done")).toHaveText("已经装好了。");
  await page.context().close();
});

test("a browser inside another app is told to open Safari or Chrome, and can copy the address", async ({ browser }) => {
  const page = await phone(browser, WECHAT_UA);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "/install");
  const notice = page.getByTestId("install-inapp");
  await expect(notice).toContainText("请用 Safari（iPhone）或 Chrome（安卓）打开这一页");
  // At the top: before the guide.
  expect(await notice.evaluate((n) => !!(n.compareDocumentPosition(document.querySelector('[data-testid="install-android"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await notice.getByRole("button", { name: "复制地址" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}/install`);
  await noOverflow(page);
  await page.context().close();
});

test("a computer is shown the address to open on a phone, and can still read either guide", async ({ browser }) => {
  const ctx = await browser.newContext({ userAgent: MAC_UA, viewport: { width: 1280, height: 860 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await signIn(page, "/install");
  await expect(page.getByTestId("install")).toHaveAttribute("data-platform", "desktop");
  const notice = page.getByTestId("install-desktop");
  await expect(notice).toContainText("用手机打开这个地址");
  await expect(page.getByTestId("install-address")).toHaveText(`${new URL(page.url()).origin}/install`);
  await expect(notice.getByRole("button", { name: "复制地址" })).toBeVisible();
  await expect(page.getByTestId("install-inapp")).toHaveCount(0);
  await expect(page.getByTestId("install-iphone")).toBeVisible();
  await page.getByRole("tab", { name: "安卓" }).click();
  await expect(page.getByTestId("install-android")).toBeVisible();
  await ctx.close();
});

test("the page is in English for an account that reads English", async ({ browser, request }) => {
  test.skip(!FAKE, "the account's language is set through the fake");
  await reset(request, { account_lang: "en" });
  const page = await phone(browser, IPHONE_UA, { latest: LATEST }, "en-GB");
  await signIn(page, "/install");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Install and upgrade");
  await expect(page.getByTestId("install-ios-file")).toHaveText("Install on this iPhone");
  await expect(page.getByTestId("install-latest")).toContainText("A line of notes for the test.");
  await expect(page.getByTestId("install-latest")).toContainText("5 December 2026");
  await expect(page.getByTestId("install-upgrade")).toContainText("choose Replace");
  await noOverflow(page);
  await page.context().close();
});
