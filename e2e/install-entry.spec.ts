// The way to install on a phone, one press away: a card at the top of Today and a standing part of Account.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and its set-tier hook");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const FILE = `/ios/${NAME}.shortcut`;
// Pictures for the delivery note, when a directory is named.
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  // What the screen shows, with the entry in view.
  await page.locator("[data-testid='install-card'], [data-testid='install-section']").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const card = (page: Page) => page.getByTestId("install-card");
const todayShown = (page: Page) => expect(page.locator(".page.today section, .page.today [data-testid^='today-empty']").first()).toBeVisible();

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test("Today has the card on top: the main button opens Shortcuts' add screen for the file on this origin, the small link downloads it", async ({ page, baseURL }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-platform", "iphone");
    // On top: above the first list.
    const top = (await card(page).boundingBox())!.y;
    await todayShown(page);
    expect(top).toBeLessThan((await page.locator(".page.today section:not(.install-card)").first().boundingBox())!.y);

    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveText("安装到 iPhone");
    const file = `${new URL(baseURL!).origin}${encodeURI(FILE)}`;
    await expect(main).toHaveAttribute("href", `shortcuts://import-shortcut?url=${encodeURIComponent(file)}&name=${encodeURIComponent(NAME)}`);
    // The address the button hands over is a file this site really serves.
    expect((await page.request.get(file)).ok()).toBe(true);

    const alt = card(page).getByTestId("install-alt");
    await expect(alt).toHaveText("没有反应？改用下载安装");
    await expect(alt).toHaveAttribute("href", FILE);
    await expect(alt).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(card(page)).toContainText("下载后点开文件，选「添加快捷指令」。");
    await expect(card(page)).toContainText("已经装过的，添加时选「替换」。");
    await expect(card(page)).toContainText("第一次用会打开网页，请你点一次「允许」。");
    // Nothing runs off the side of the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone");
  });

  test("the small link really downloads the shortcut file, under its name", async ({ page }) => {
    await signIn(page);
    const [download] = await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-alt").click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(page).toHaveURL(/\/$/);
  });

  test("closed once, the card stays away on this device; Account still has the entry", async ({ page }) => {
    await signIn(page);
    await card(page).getByTestId("install-close").click();
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part).toBeVisible();
    await expect(part.getByTestId("install-main")).toHaveAttribute("href", /^shortcuts:\/\/import-shortcut\?url=/);
    await expect(part.getByTestId("install-alt")).toHaveAttribute("download", `${NAME}.shortcut`);
    await shot(page, "account-iphone-manage");
  });

  test("an account that already has a shortcut among its devices has no card; Account still has the entry", async ({ page }) => {
    await page.route("**/v1/devices", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      body.devices.push({ id: "dev_sc", name: "iPhone 快捷指令", category: "client", client: "shortcut", tier: "save", created_at: new Date().toISOString(), last_used_at: null });
      await route.fulfill({ response: res, json: body });
    });
    const asked = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices");
    await signIn(page);
    await asked;
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/account");
    await expect(page.getByTestId("install-section").getByTestId("install-main")).toBeVisible();
  });

  test("a device with the read tier is not shown the device list: it has the card, and the entry on its own Account page", async ({ page, request }) => {
    await signIn(page);
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/v1/devices" && asked++));
    await page.reload();
    await expect(card(page)).toBeVisible();
    expect(asked).toBe(0);
    await page.goto("/account");
    await expect(page.getByTestId("device-account").getByTestId("install-section").getByTestId("install-main")).toHaveText("安装到 iPhone");
    await shot(page, "account-iphone-read");
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await expect(card(page).getByTestId("install-main")).toHaveText("Install on iPhone");
    await expect(card(page).getByTestId("install-alt")).toHaveText("Nothing happened? Download it instead");
    await expect(card(page)).toContainText("Already installed? Choose Replace when adding.");
    await shot(page, "today-iphone-en");
  });
});

test.describe("on an Android phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "the phone project is an Android phone"));

  test("the card says where Chrome's own install is; the button is there once the browser offers its prompt, and shows it", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toHaveAttribute("data-platform", "android");
    await expect(card(page)).toContainText("用 Chrome 菜单里的「安装应用」，装好后系统分享菜单里就有 KeepEssence。");
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    await expect(card(page).getByTestId("install-android")).toHaveCount(0);
    await shot(page, "today-android");
    await page.evaluate(() => {
      const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => { (window as unknown as { prompted: number }).prompted = 1; return Promise.resolve(); },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(ev);
    });
    const button = card(page).getByTestId("install-android");
    await expect(button).toHaveText("安装");
    await shot(page, "today-android-button");
    await button.click();
    expect(await page.evaluate(() => (window as unknown as { prompted?: number }).prompted)).toBe(1);
    // The prompt can be shown once: the button goes with it.
    await expect(button).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(card(page).getByTestId("install-done")).toBeVisible();
    await page.goto("/account");
    await expect(page.getByTestId("install-section")).toHaveAttribute("data-platform", "android");
  });
});

test.describe("on a computer", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a computer's screen"));

  test("Today has no card; Account says to open this site on the phone, by the host the page is on", async ({ page, baseURL }) => {
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-desktop")).toHaveText(`用手机打开 ${new URL(baseURL!).host} 安装。`);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await shot(page, "account-desktop");
  });
});
