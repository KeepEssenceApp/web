// The way to install on a phone: one sentence and one large button at the top of Today, and a standing part of Account.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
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
  await page.locator("[data-testid='install-card'], [data-testid='install-moment'], [data-testid='install-section']").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const card = (page: Page) => page.getByTestId("install-card");
const todayShown = (page: Page) => expect(page.locator(".page.today section, .page.today [data-testid^='today-empty']").first()).toBeVisible();

const help = (page: Page) => page.getByTestId("install-help");
const PITCH = "把 KeepEssence 加到分享菜单，以后在哪儿都能一下存进来。";
/** The device list with a shortcut added, as the core would give it once the owner has installed one. */
const withShortcut = (page: Page, last: () => string | null, on: () => boolean = () => true) =>
  page.route("**/v1/devices", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    if (on()) body.devices.push({ id: "dev_sc", name: "iPhone", category: "client", client: "shortcut", tier: "save", created_at: new Date().toISOString(), last_used_at: last() });
    await route.fulfill({ response: res, json: body });
  });
const ICLOUD = "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef";
/** What the site published, with Apple's share link added (or whatever else is given in its place). */
const withIcloud = (page: Page, icloud: unknown = ICLOUD) =>
  page.route("**/ios/latest.json", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), icloud } });
  });
/** The page comes back to the front, as it does when the owner returns from another app. */
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test("Today has the card on top: one sentence and one large button that downloads the file, one line saying what to do with it, and the rest folded away", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-platform", "iphone");
    // On top: above the first list.
    const top = (await card(page).boundingBox())!.y;
    await todayShown(page);
    expect(top).toBeLessThan((await page.locator(".page.today section:not(.install-card)").first().boundingBox())!.y);

    // What is in view: the sentence, the button, its one line, "can't install it?" and the close. Nothing else.
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveText("加到分享菜单");
    await expect(main).toHaveAttribute("data-way", "download");
    await expect(main).toHaveAttribute("href", FILE);
    await expect(main).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(card(page).getByTestId("install-hint")).toHaveText("下载后点开它，再点「添加快捷指令」。");
    // The button is the large thing: as wide as the card's inside, and a finger's height.
    const box = (await main.boundingBox())!;
    const inside = (await card(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(inside.width * 0.8);
    expect(box.height).toBeGreaterThanOrEqual(48);
    await expect(card(page).locator("a, button")).toHaveCount(2); // the button and the close
    await expect(card(page).locator("h1, h2, h3, ul, table, [role='tab']")).toHaveCount(0);
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(
      `${PITCH}加到分享菜单下载后点开它，再点「添加快捷指令」。关闭装不上？`.replace(/\s+/g, ""),
    );
    // No address that hands over to another app is on the page.
    expect(await page.locator("a[href^='shortcuts:']").count()).toBe(0);

    // The fold is closed, and what is in it is not in view.
    await expect(help(page)).not.toHaveAttribute("open", "");
    await expect(card(page).locator(".install-steps")).toBeHidden();
    // Nothing runs off the side of the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone");

    // The button really downloads the file, under its name, and the page stays.
    const [download] = await Promise.all([page.waitForEvent("download"), main.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(page).toHaveURL(/\/$/);

    // Opened by hand: the steps, in plain words; the download is already the button, so it is not there again.
    await help(page).locator("summary").click();
    await expect(card(page).locator(".install-steps li")).toHaveCount(3);
    await expect(card(page)).toContainText("点上面的按钮下载，在浏览器的下载列表里点开它，再点「添加快捷指令」；问要不要替换，就选「替换」。");
    await expect(card(page)).toContainText("以前装过旧版的，装好后把旧的那条删掉。");
    await expect(card(page).getByTestId("install-alt")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-help-open");
  });

  test("the site published Apple's share link: the large button is a plain link to it, and the download is inside the fold", async ({ page }) => {
    await withIcloud(page);
    await signIn(page);
    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveText("加到分享菜单");
    await expect(main).toHaveAttribute("data-way", "icloud");
    await expect(main).toHaveAttribute("href", ICLOUD);
    expect(await main.getAttribute("download")).toBeNull();
    // No line about a downloaded file under a button that downloads nothing.
    await expect(card(page).getByTestId("install-hint")).toBeHidden();
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`${PITCH}加到分享菜单关闭装不上？`.replace(/\s+/g, ""));
    await shot(page, "today-iphone-icloud");
    await help(page).locator("summary").click();
    const alt = card(page).getByTestId("install-alt");
    await expect(alt).toHaveText("下载安装");
    await expect(alt).toHaveAttribute("href", FILE);
    await expect(alt).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(card(page).getByTestId("install-hint")).toHaveText("下载后点开它，再点「添加快捷指令」。");
    await expect(card(page)).toContainText("点上面的按钮，在打开的页面里点「添加快捷指令」；问要不要替换，就选「替换」。");
    const [download] = await Promise.all([page.waitForEvent("download"), alt.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await shot(page, "today-iphone-icloud-help-open");
    // Account has the same button.
    await page.goto("/account");
    await expect(page.getByTestId("install-section").getByTestId("install-main")).toHaveAttribute("href", ICLOUD);
  });

  for (const [what, set] of [
    ["cannot be read", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 404, body: "no" }))],
    ["is not what it should be", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>the page" }))],
    ["names a link that is not Apple's", (page: Page) => withIcloud(page, "https://www.icloud.com.example.org/shortcuts/abc")],
  ] as const) {
    test(`what the site published ${what}: the button downloads the file`, async ({ page }) => {
      await set(page);
      await signIn(page);
      const main = card(page).getByTestId("install-main");
      await expect(main).toHaveAttribute("data-way", "download");
      await expect(main).toHaveAttribute("href", FILE);
      await expect(card(page).getByTestId("install-hint")).toBeVisible();
    });
  }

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
    await expect(part.locator(".install-pitch")).toHaveText(PITCH);
    await expect(part.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(part.getByTestId("install-hint")).toBeVisible();
    await shot(page, "account-iphone-manage");
  });

  test("an account that already has a shortcut: Today still has the card (another phone's shortcut says nothing about this one); Account says it is installed and when it last saved, with the way to install again and no list of devices", async ({ page }) => {
    // Used three minutes ago. The sentence names the day by the account's calendar (the fake's account is in
    // Asia/Shanghai, as the browser is) and the time by its clock; just after midnight there, that is yesterday.
    const used = new Date(Date.now() - 180000);
    const last = used.toISOString();
    const shanghai = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hourCycle: "h23", ...o }).format(d);
    const sameDay = shanghai(used, { dateStyle: "short" }) === shanghai(new Date(), { dateStyle: "short" });
    const said = `已经装好，最近一次存入是${sameDay ? "今天" : "昨天"} ${shanghai(used, { hour: "2-digit", minute: "2-digit" })}。`;
    await withShortcut(page, () => last);
    await signIn(page);
    await todayShown(page);
    await expect(card(page).getByTestId("install-main")).toHaveText("加到分享菜单");
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(page.locator(".page.today")).not.toContainText("已经装好");

    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-ready")).toHaveText(said);
    await expect(part.getByTestId("install-main")).toHaveText("重新安装／更新");
    await expect(part.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(part.locator(".install-pitch")).toHaveCount(0);
    await expect(part.locator("table, ul")).toHaveCount(0);
    await expect(part).not.toContainText("iPhone");
    await shot(page, "account-iphone-installed");
  });

  test("a shortcut that has never saved: Account says how to save, with no time", async ({ page }) => {
    await withShortcut(page, () => null);
    await signIn(page, "/account");
    await expect(page.getByTestId("install-section").getByTestId("install-ready")).toHaveText("已经装好。在任何 App 里点分享，选「存入 KeepEssence」就能存。");
  });

  /** Presses the card's button, which keeps on the device when it was pressed. */
  const press = async (page: Page) => {
    await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
  };
  /** The owner saves a first item from another app: an item on the account, and the shortcut used just now. */
  const saveOne = async (page: Page, request: APIRequestContext) => {
    const saved = await request.post("/v1/items", { data: { kind: "link", url: "https://example.org/first-from-the-share-menu" }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-${Date.now()}` } });
    expect(saved.ok()).toBe(true);
    return (await saved.json()).item_id as string;
  };

  for (const how of ["comes back to the front", "is loaded anew"] as const) {
    test(`the moment it worked: the button was pressed, an item came in through the shortcut, and the page ${how}: it says so with that item, once`, async ({ page, request }) => {
      let installed = false;
      await withShortcut(page, () => new Date().toISOString(), () => installed);
      await signIn(page);
      await expect(card(page)).toBeVisible();
      await press(page);
      // Coming back with nothing changed says nothing.
      const again = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices");
      await comeBack(page);
      await again;
      await expect(page.getByTestId("install-moment")).toHaveCount(0);
      await expect(card(page)).toBeVisible();

      const id = await saveOne(page, request);
      installed = true;
      if (how === "is loaded anew") await page.reload();
      else await comeBack(page);
      const moment = page.getByTestId("install-moment");
      await expect(moment).toHaveAttribute("data-kind", "saved");
      await expect(moment).toContainText("存好了");
      await expect(moment.getByTestId("install-moment-item")).toHaveAttribute("href", `/item/${id}`);
      await expect(moment.getByTestId("install-moment-item")).not.toHaveText("");
      await expect(card(page)).toHaveCount(0);
      // The list under it has the item too, without a reload.
      await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
      if (how === "comes back to the front") await shot(page, "today-iphone-saved");
      // Taken note of: nothing stays in its place, now or on a later visit.
      await moment.getByTestId("install-ok").click();
      await expect(moment).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
      await page.reload();
      await todayShown(page);
      await expect(card(page)).toHaveCount(0);
      await expect(page.getByTestId("install-moment")).toHaveCount(0);
    });
  }

  test("the shortcut is there since the button was pressed but nothing was saved yet: the page says it is installed and what to do next, also after a reload", async ({ page }) => {
    let installed = false;
    await withShortcut(page, () => null, () => installed);
    await signIn(page);
    await press(page);
    installed = true;
    await comeBack(page);
    const moment = page.getByTestId("install-moment");
    await expect(moment).toHaveAttribute("data-kind", "fresh");
    await expect(moment).toContainText("装好了。现在去任何 App 里点分享，选「存入 KeepEssence」，存第一条试试。");
    await shot(page, "today-iphone-fresh");
    await page.reload();
    await expect(page.getByTestId("install-moment")).toHaveAttribute("data-kind", "fresh");
    await page.getByTestId("install-moment").getByTestId("install-close").click();
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
  });

  test("the button was never pressed on this device: an item coming in and a shortcut appearing say nothing here", async ({ page, request }) => {
    let installed = false;
    await withShortcut(page, () => new Date().toISOString(), () => installed);
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await saveOne(page, request);
    installed = true;
    const again = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices");
    await comeBack(page);
    await again;
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(card(page)).toBeVisible();
  });

  test("a device with the read tier is not shown the device list: it has the card, and the entry on its own Account page", async ({ page, request }) => {
    await signIn(page);
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/v1/devices" && asked++));
    await page.reload();
    await expect(card(page)).toBeVisible();
    await page.goto("/account");
    await expect(page.getByTestId("device-account").getByTestId("install-section").getByTestId("install-main")).toHaveText("加到分享菜单");
    expect(asked).toBe(0);
    await shot(page, "account-iphone-read");
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await expect(card(page).locator(".install-pitch")).toHaveText("Add KeepEssence to your Share menu, and save from anywhere in one tap.");
    await expect(card(page).getByTestId("install-main")).toHaveText("Add to Share menu");
    await expect(help(page).locator("summary")).toHaveText("Can't install it?");
    await shot(page, "today-iphone-en");
  });
});

test.describe("on an Android phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "the phone project is an Android phone"));

  test("one sentence and one button; with the browser's prompt on offer the button shows it, and the card says it is installed afterwards", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toHaveAttribute("data-platform", "android");
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    const button = card(page).getByTestId("install-android");
    await expect(button).toHaveText("加到分享菜单");
    await expect(card(page).locator(".install-steps")).toBeHidden();
    await shot(page, "today-android");
    await page.evaluate(() => {
      const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => { (window as unknown as { prompted: number }).prompted = 1; return Promise.resolve(); },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(ev);
    });
    await button.click();
    expect(await page.evaluate(() => (window as unknown as { prompted?: number }).prompted)).toBe(1);
    await expect(card(page).getByTestId("install-stuck")).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(card(page).getByTestId("install-done")).toHaveText("装好了。现在在任何 App 里点分享，就能选 KeepEssence。");
    await page.goto("/account");
    await expect(page.getByTestId("install-section")).toHaveAttribute("data-platform", "android");
  });

  test("the browser has no prompt to show: the button opens the fold at once, with where the install is in the browser's menu", async ({ page }) => {
    await signIn(page);
    await expect(help(page)).not.toHaveAttribute("open", "");
    await card(page).getByTestId("install-android").click();
    await expect(help(page)).toHaveAttribute("open", "");
    await expect(card(page).getByTestId("install-stuck")).toHaveText("这个浏览器没有弹出安装，不是你哪里做错了。照下面两步也能装：");
    await expect(card(page).locator(".install-steps li")).toHaveCount(2);
    await expect(card(page)).toContainText("点浏览器右上角的菜单，选「安装应用」。");
    await shot(page, "today-android-stuck");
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
