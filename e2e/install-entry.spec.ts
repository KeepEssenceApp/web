// The way to install on a phone: one sentence and one large button at the top of Today, and a standing part of Account.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, openInbox, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and its set-tier hook");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const FILE = `/ios/${NAME}.shortcut`;
// Pictures for the delivery note, when a directory is named.
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  // What the screen shows, with the entry in view.
  await page.locator("[data-testid='install-card'], [data-testid='install-moment'], [data-testid='install-trial'], [data-testid='install-trial-ended'], [data-testid='install-section']").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const card = (page: Page) => page.getByTestId("install-card");
const todayShown = (page: Page) => expect(page.locator(".page.today section, .page.today [data-testid^='today-empty']").first()).toBeVisible();

const help = (page: Page) => page.getByTestId("install-help");
const TITLE = "在任何 App 里，点一下就存进来";
const PITCH = "装到分享菜单里，以后看到想留的，点一下就好。";
/** After the button was pressed: what to do next. */
const NEXT = "在任何 App 里点分享，选「存入 KeepEssence」。存好了这里会告诉你。";
/** Inside "can't install it?": the button did nothing (said two ways: with another way to install under it, and without), an empty Shortcuts list, and a way to tell us. */
const TAP_TITLE = "点了「安装到 iPhone」没反应";
const TAP = "再点一次。还是不行，就点下面的「下载安装文件」，下载完点地址栏旁的下载箭头，再点刚下载的那一个。";
const TAP_ONLY = "再点一次。下载完点地址栏旁的下载箭头，再点刚下载的那一个。";
const EMPTY_TITLE = "打开后只看到空的「快捷指令」列表";
const EMPTY = "没装上，不是你点错了。回到这一页，点上面的「安装到 iPhone」就好。";
const MORE = "还是装不上？告诉我们";
const tapPart = (page: Page) => page.getByTestId("install-card").getByTestId("install-help-tap");
/** This device was told that the iPhone's entry is out (it is not, by default). */
const entryOut = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.iphone", "1"));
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
  // Everything here is with the iPhone's entry out on this device; what a device sees before that is further down.
  test.beforeEach(({ page }) => entryOut(page));

  test("Today has the card on top: a heading, one sentence and one large button that downloads the file; under it only \"can't install it?\", which opens by itself once the button was pressed", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-platform", "iphone");
    // On top: above the first list.
    const top = (await card(page).boundingBox())!.y;
    await todayShown(page);
    expect(top).toBeLessThan((await page.locator(".page.today section:not(.install-card)").first().boundingBox())!.y);

    // What is in view: the heading, the sentence, the button, "not now" and "can't install it?". Nothing else.
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await expect(card(page).locator(".install-title")).toBeVisible();
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveText("安装到 iPhone");
    await expect(main).toHaveAttribute("data-way", "download");
    await expect(main).toHaveAttribute("href", FILE);
    await expect(main).toHaveAttribute("download", `${NAME}.shortcut`);
    // The button is the large thing: as wide as the card's inside, and a finger's height.
    const box = (await main.boundingBox())!;
    const inside = (await card(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(inside.width * 0.8);
    expect(box.height).toBeGreaterThanOrEqual(48);
    await expect(card(page).locator("a:visible, button:visible")).toHaveCount(2); // the button and "not now"; the way to tell us is inside the closed fold
    await expect(card(page).locator("ol, ul, table, [role='tab']")).toHaveCount(0);
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`${TITLE}${PITCH}安装到 iPhone以后再说装不上？`.replace(/\s+/g, ""));
    // No address that hands over to another app is on the page.
    expect(await page.locator("a[href^='shortcuts:']").count()).toBe(0);

    // The fold is closed, and what is in it is not in view: nothing about the file, nothing about "Allow".
    await expect(help(page)).not.toHaveAttribute("open", "");
    await expect(tapPart(page)).toBeHidden();
    await expect(card(page).getByTestId("install-help-more")).toBeHidden();
    // Nothing runs off the side of the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone");

    // The button really downloads the file, under its name, and the page stays.
    const [download] = await Promise.all([page.waitForEvent("download"), main.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(page).toHaveURL(/\/$/);

    // Pressed: the fold has opened by itself. Two parts, each a small heading and a sentence or two, and the way to tell us; the
    // part about the Share menu is not out. The button is itself the download, so no second download is named or drawn.
    await expect(help(page)).toHaveAttribute("open", "");
    await expect(tapPart(page).locator("h3")).toHaveText(TAP_TITLE);
    await expect(tapPart(page).locator("p")).toHaveText(TAP_ONLY);
    await expect(card(page).getByTestId("install-help-empty").locator("h3")).toHaveText(EMPTY_TITLE);
    await expect(card(page).getByTestId("install-help-empty").locator("p")).toHaveText(EMPTY);
    await expect(card(page).getByTestId("install-help-share")).toHaveCount(0);
    expect(await help(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装不上？${TAP_TITLE}${TAP_ONLY}${EMPTY_TITLE}${EMPTY}${MORE}`.replace(/\s+/g, ""));
    await expect(card(page).getByTestId("install-alt")).toHaveCount(0);
    await expect(card(page).getByTestId("install-help-more")).toHaveAttribute("href", "/feedback");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // The sentence is now what comes next, and the heading says when: once it is installed. The button is as it was.
    await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
    await expect(card(page)).not.toContainText(PITCH);
    await expect(card(page).locator(".install-title")).toHaveText("装好后，去存第一条");
    await expect(card(page)).not.toContainText(TITLE);
    await expect(card(page).getByTestId("install-close")).toHaveText("以后再说");
    await expect(main).toHaveText("安装到 iPhone");
    await expect(card(page)).not.toContainText("替换");
    await expect(card(page)).not.toContainText("旧");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-help-open");
  });

  test("the fold opened by hand, before anything was pressed, has the same two lines", async ({ page }) => {
    await signIn(page);
    await help(page).locator("summary").click();
    await expect(tapPart(page)).toBeVisible();
    await expect(card(page).getByTestId("install-help-empty")).toBeVisible();
    // The one link in the fold is the way to tell us, and it leads to the feedback page.
    await expect(card(page).locator(".install-help a, .install-help button")).toHaveCount(1);
    await card(page).getByTestId("install-help-more").click();
    await expect(page).toHaveURL(/\/feedback$/);
    await expect(page.locator("h1")).toHaveText("反馈");
  });

  test("the site published Apple's share link: the large button is a plain link to it, and the download is inside the fold", async ({ page }) => {
    await withIcloud(page);
    await signIn(page);
    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveText("安装到 iPhone");
    await expect(main).toHaveAttribute("data-way", "icloud");
    await expect(main).toHaveAttribute("href", ICLOUD);
    expect(await main.getAttribute("download")).toBeNull();
    // What is in view is the same card.
    await expect(tapPart(page)).toBeHidden();
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`${TITLE}${PITCH}安装到 iPhone以后再说装不上？`.replace(/\s+/g, ""));
    await shot(page, "today-iphone-icloud");
    await help(page).locator("summary").click();
    const alt = card(page).getByTestId("install-alt");
    await expect(alt).toHaveText("下载安装文件");
    await expect(alt).toHaveAttribute("href", FILE);
    await expect(alt).toHaveAttribute("download", `${NAME}.shortcut`);
    // The first part names the download by the words on it, and the download is right under that part.
    await expect(tapPart(page).locator("p")).toHaveText(TAP);
    expect(await help(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装不上？${TAP_TITLE}${TAP}下载安装文件${EMPTY_TITLE}${EMPTY}${MORE}`.replace(/\s+/g, ""));
    await expect(card(page).locator(".install-help ol")).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent("download"), alt.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    // The download belongs to the part above it: it is further from the next part's heading than from its own sentence.
    const gaps = await card(page).evaluate((el) => {
      const y = (q: string) => el.querySelector(q)!.getBoundingClientRect();
      return { above: y('[data-testid="install-alt"]').top - y('[data-testid="install-help-tap"]').bottom, below: y('[data-testid="install-help-empty"]').top - y('[data-testid="install-alt"]').bottom };
    });
    expect(gaps.below).toBeGreaterThanOrEqual(gaps.above + 10);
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
      await expect(card(page).getByTestId("install-alt")).toHaveCount(0);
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
    await expect(part.getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(part.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(part.getByTestId("install-help-tap")).toBeHidden();
    await shot(page, "account-iphone-manage");
  });

  test("an account that already has a shortcut (on some phone): Today has the whole card all the same, drawn without asking for the device list, and Account has the button; neither says it is installed", async ({ page }) => {
    // The card does not wait for the device list: Today does not ask for it at all.
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/v1/devices" && asked++));
    await withShortcut(page, () => new Date(Date.now() - 180000).toISOString());
    await signIn(page);
    await todayShown(page);
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(asked).toBe(0);
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(page.locator(".page.today")).not.toContainText("已经装好");

    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(part.locator(".install-pitch")).toHaveText(PITCH);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    await expect(part).not.toContainText("已经装好");
  });

  test("this phone has seen an item come in through the Share menu: Today has no card, and Account says this phone has it, when the shortcut last saved, and the way to install again; no list of devices", async ({ page }) => {
    // Used three minutes ago. The sentence names the day by the account's calendar (the fake's account is in
    // Asia/Shanghai, as the browser is) and the time by its clock; just after midnight there, that is yesterday.
    const used = new Date(Date.now() - 180000);
    const last = used.toISOString();
    const shanghai = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hourCycle: "h23", ...o }).format(d);
    const sameDay = shanghai(used, { dateStyle: "short" }) === shanghai(new Date(), { dateStyle: "short" });
    const said = `这部手机已经装好，最近一次存入是${sameDay ? "今天" : "昨天"} ${shanghai(used, { hour: "2-digit", minute: "2-digit" })}。`;
    await withShortcut(page, () => last);
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);

    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-ready")).toHaveText(said);
    await expect(part.getByTestId("install-main")).toHaveText("重新安装");
    await expect(part.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(part.locator(".install-pitch")).toHaveCount(0);
    await expect(part.locator("table, ul")).toHaveCount(0);
    await expect(part).not.toContainText("iPhone");
    await shot(page, "account-iphone-installed");
  });

  test("this phone has seen it work, on a device that is not shown the device list: Account says this phone has it, with no time", async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page);
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    await page.goto("/account");
    await expect(page.getByTestId("install-section").getByTestId("install-ready")).toHaveText("这部手机已经装好。");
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

  const moment = (page: Page) => page.getByTestId("install-moment");
  /** The device is made one of the read tier: it is not shown the account's devices. */
  const readTier = async (page: Page, request: APIRequestContext) => {
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    await page.reload();
    await expect(card(page)).toBeVisible();
  };

  for (const tier of ["manage", "read"] as const) {
    for (const how of ["comes back to the front", "is loaded anew"] as const) {
      test(`saved: the button was pressed, an item came in, and the page ${how} (${tier} tier): it says so with that item and the way to it, once`, async ({ page, request }) => {
        await signIn(page);
        if (tier === "read") await readTier(page, request);
        await expect(card(page)).toBeVisible();
        await press(page);
        // Coming back with nothing changed says nothing.
        const again = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items" && r.request().method() === "GET");
        await comeBack(page);
        await again;
        await expect(moment(page)).toHaveCount(0);
        await expect(card(page)).toBeVisible();

        const id = await saveOne(page, request);
        if (how === "is loaded anew") await page.reload();
        else await comeBack(page);
        await expect(moment(page)).toHaveAttribute("data-kind", "saved");
        await expect(moment(page)).toContainText("存好了");
        await expect(moment(page).getByTestId("install-moment-item")).not.toHaveText("");
        await expect(moment(page).getByTestId("install-see")).toHaveText("去看看");
        await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
        await expect(card(page)).toHaveCount(0);
        expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
        // The list under it has the item too, without a reload.
        await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
        if (how === "comes back to the front" && tier === "manage") await shot(page, "today-iphone-saved");
        // Taken note of: nothing stays in its place, now or on a later visit.
        await moment(page).getByTestId("install-ok").click();
        await expect(moment(page)).toHaveCount(0);
        await expect(card(page)).toHaveCount(0);
        await page.reload();
        await todayShown(page);
        await expect(card(page)).toHaveCount(0);
        await expect(moment(page)).toHaveCount(0);
      });
    }
  }

  test("saved, seen while the page stays in front: it looks every few seconds after the press, with no coming back", async ({ page, request }) => {
    await signIn(page);
    await press(page);
    const id = await saveOne(page, request);
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
  });

  test("\"take a look\" leads to the item", async ({ page, request }) => {
    await signIn(page);
    await press(page);
    const id = await saveOne(page, request);
    await comeBack(page);
    await moment(page).getByTestId("install-see").click();
    await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
  });

  test("what the shortcut saved was already there: nothing new comes in, the account's shortcut ran since the press, and the page says it is saved and was here before", async ({ page }) => {
    let ran = false;
    await withShortcut(page, () => (ran ? new Date().toISOString() : new Date(Date.now() - 3600000).toISOString()));
    await signIn(page);
    await press(page);
    await comeBack(page);
    await expect(moment(page)).toHaveCount(0);
    ran = true;
    await comeBack(page);
    await expect(moment(page)).toHaveAttribute("data-kind", "known");
    await expect(moment(page)).toContainText("存好了，这条之前就在。");
    await expect(moment(page).getByTestId("install-see")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
  });

  test("an item the page saved itself after the press is not taken for the first save", async ({ page }) => {
    await signIn(page);
    await press(page);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.own"))).toBe("");
    // Saved from the page's own box.
    await openInbox(page);
    await page.locator(".inbox-box").fill(`https://example.com/saved-by-the-page-itself-${Date.now()}`);
    await page.getByTestId("inbox-save").click();
    await expect(page.locator(".said")).toHaveText("已存入。");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.own"))).toMatch(/\S/);
    await comeBack(page);
    await page.goto("/");
    await todayShown(page);
    await expect(card(page)).toBeVisible();
    await expect(moment(page)).toHaveCount(0);
  });

  test("came back, a minute passed, nothing came in: the card is the next step (go and save the first one), with no large button; installing again is one small line, and pressing it starts over", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page);
    await press(page);
    const late = card(page).getByTestId("install-late");
    // Still reading the card after pressing: a minute goes by and it stays as it was.
    await page.clock.runFor(70000);
    await expect(late).toHaveCount(0);
    await comeBack(page);
    // Back on the page: the second step. Its button is not pressed; a minute in front and the card is the next one by itself.
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await page.clock.runFor(30000);
    await expect(late).toHaveCount(0);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await page.clock.runFor(40000);
    await expect(late).toHaveText(NEXT);
    await expect(card(page)).toHaveAttribute("data-step", "install");
    await expect(card(page).getByTestId("install-try")).toHaveCount(0);
    await expect(card(page).locator(".install-title")).toHaveText("装好了吗？现在去存第一条");
    // No large button, no fold: the heading, the sentence, the small line and "got it" (nothing is being put off).
    await expect(card(page).getByTestId("install-close")).toHaveText("知道了");
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    await expect(card(page).locator(".btn")).toHaveCount(0);
    await expect(help(page)).toHaveCount(0);
    const again = card(page).getByTestId("install-again");
    await expect(again).toHaveText("还没装上？再装一次");
    await expect(again).toHaveAttribute("href", FILE);
    expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect(parseFloat(await again.evaluate((el) => getComputedStyle(el).fontSize))).toBeLessThan(parseFloat(await late.evaluate((el) => getComputedStyle(el).fontSize)));
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装好了吗？现在去存第一条${NEXT}还没装上？再装一次知道了`.replace(/\s+/g, ""));
    // Nobody here is told that nothing was seen, that nothing is lost, or to press again.
    for (const gone of ["还没看到", "不会丢", "做错", "再点一次", "安装到 iPhone"]) await expect(card(page)).not.toContainText(gone);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-late");
    // Coming back once more leaves the card as it is: the large button does not return under them.
    await comeBack(page);
    await page.clock.runFor(5000);
    await expect(late).toHaveText(NEXT);
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    // Installing again downloads the file and starts over: the first card's button, with the fold open on what to do with the file.
    const [download] = await Promise.all([page.waitForEvent("download"), again.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(late).toHaveCount(0);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(card(page).getByTestId("install-close")).toHaveText("以后再说");
    await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
    await expect(help(page)).toHaveAttribute("open", "");
    await expect(tapPart(page).locator("p")).toHaveText(TAP_ONLY);
    // It still finds what comes in afterwards.
    const id = await saveOne(page, request);
    await comeBack(page);
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
  });

  // ------------------------------------------------------------ the second step, and the item it puts in
  const TRY = "存第一条试试";
  const TRIAL = "https://www.keepessence.app/";
  const trialCard = (page: Page) => page.getByTestId("install-trial");
  /** The second step's button is pressed: the time is kept on the device. */
  const tryIt = async (page: Page) => {
    await card(page).getByTestId("install-try").click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.tried"))).toMatch(/^\d{4}-\d\d-\d\dT/);
  };
  /** What the shortcut does when it is run with an address: an item with that address on the account. */
  const saveUrl = async (page: Page, request: APIRequestContext, url: string) => {
    const saved = await request.post("/v1/items", { data: { kind: "link", url }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` } });
    expect(saved.ok()).toBe(true);
    return (await saved.json()).item_id as string;
  };
  /** Up to the trial item being in Today and the card asking about it. */
  const trialIn = async (page: Page, request: APIRequestContext) => {
    await press(page);
    await comeBack(page);
    await tryIt(page);
    const id = await saveUrl(page, request, TRIAL);
    await comeBack(page);
    await expect(trialCard(page)).toBeVisible();
    return id;
  };

  for (const how of ["comes back to the front", "is loaded anew"] as const) {
    test(`the install button was pressed and the page ${how}: the card is the second step, one sentence and one large button that runs the shortcut with an address to save; "not installed yet?" leads back to the first step`, async ({ page }) => {
      await signIn(page);
      await press(page);
      // Still on the page after pressing: the first step stays, with its fold open.
      await expect(card(page)).toHaveAttribute("data-step", "install");
      if (how === "is loaded anew") await page.reload();
      else await comeBack(page);
      await expect(card(page)).toHaveAttribute("data-step", "try");
      await expect(card(page).locator(".install-title")).toHaveText(TITLE);
      await expect(card(page).locator(".install-pitch")).toHaveText("装好了吗？现在存第一条试试。");
      const button = card(page).getByTestId("install-try");
      await expect(button).toHaveText(TRY);
      // The shortcut's name and the address, each escaped once.
      await expect(button).toHaveAttribute("href", "shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence&input=text&text=https%3A%2F%2Fwww.keepessence.app%2F");
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      await expect(card(page).getByTestId("install-main")).toHaveCount(0);
      await expect(help(page)).toHaveCount(0);
      await expect(card(page).getByTestId("install-try-back")).toHaveText("还没装上？");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (how === "comes back to the front") await shot(page, "today-iphone-try");

      await card(page).getByTestId("install-try-back").click();
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
      await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
      // Coming back without pressing it again leaves the first step; pressed again and back, it is the second.
      await comeBack(page);
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]);
      await comeBack(page);
      await expect(card(page)).toHaveAttribute("data-step", "try");
    });
  }

  // ------------------------------------------------------------ pressed, and nothing came in: the other way
  const RUN = "shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence&input=text&text=https%3A%2F%2Fwww.keepessence.app%2F";
  const otherPart = (page: Page) => card(page).getByTestId("install-try-other-part");
  const other = (page: Page) => card(page).getByTestId("install-try-other");
  /** The system's Share sheet, stood in for: what it was opened with is kept, and it stays open until `closeSheet`. */
  const sheet = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { shared: unknown[]; closeSheet: () => void };
      w.shared = [];
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: (d: unknown) => {
          w.shared.push(d);
          return new Promise<void>((done) => (w.closeSheet = done));
        },
      });
    });
  const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  /** Up to the second step, with the clock in the test's hands. */
  const secondStep = async (page: Page) => {
    await page.clock.install();
    await signIn(page);
    await press(page);
    await comeBack(page);
    await expect(card(page)).toHaveAttribute("data-step", "try");
  };

  test("the button runs the shortcut, was pressed and nothing came in: after a few seconds in front the card has one sentence and a second button that opens the Share sheet with the same address; not before, and not without a press", async ({ page }) => {
    await sheet(page);
    await secondStep(page);
    // Not pressed: however long, no second button.
    await page.clock.runFor(20000);
    await expect(otherPart(page)).toHaveCount(0);
    await tryIt(page);
    await page.clock.runFor(4000);
    await expect(otherPart(page)).toHaveCount(0);
    await page.clock.runFor(3000);
    await expect(card(page).getByTestId("install-try-other-note")).toHaveText("没存进来？换个办法：点下面，在弹出的菜单里往下找「存入 KeepEssence」。");
    await expect(other(page)).toHaveText("打开分享菜单");
    await expect(other(page)).toHaveAttribute("data-way", "share");
    // The first button is still there and still the large one.
    await expect(card(page).getByTestId("install-try")).toHaveAttribute("href", RUN);
    await expect(card(page).getByTestId("install-try")).toHaveAttribute("data-way", "run");
    expect((await other(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(card(page).getByTestId("install-try-hint")).toHaveCount(0);
    await shot(page, "today-iphone-try-other-share");
    expect(await shared(page)).toEqual([]);
    await other(page).click();
    expect(await shared(page)).toEqual([{ url: TRIAL }]);
    await expect(card(page).getByTestId("install-try-hint")).toHaveText("在菜单里点「存入 KeepEssence」。");
    await expect(otherPart(page)).toBeVisible();
  });

  test("pressed, and the item comes in before those seconds are up: the card is the trial item's, and the other way is never offered", async ({ page, request }) => {
    await secondStep(page);
    await tryIt(page);
    await saveUrl(page, request, TRIAL);
    await page.clock.runFor(3000);
    await expect(trialCard(page)).toBeVisible();
    await page.clock.runFor(10000);
    await expect(otherPart(page)).toHaveCount(0);
  });

  test("pressed, the other way offered and taken, and the item comes in by it: it is the trial item all the same", async ({ page, request }) => {
    await sheet(page);
    await secondStep(page);
    await tryIt(page);
    await page.clock.runFor(7000);
    await other(page).click();
    await saveUrl(page, request, TRIAL);
    await page.clock.runFor(3000);
    await expect(trialCard(page)).toContainText("存好了。这是试存的一条，不想留可以删掉。");
  });

  test("a device told to save by the Share sheet (the address says so, and it is kept): the large button opens the sheet; while the sheet is open nothing more is said; once it is closed and nothing came in, the second button runs the shortcut; the address turns it back", async ({ page }) => {
    await sheet(page);
    await page.clock.install();
    await signIn(page);
    await page.goto("/?first-save=share");
    await todayShown(page);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.way"))).toBe("share");
    await press(page);
    await comeBack(page);
    const button = card(page).getByTestId("install-try");
    await expect(button).toHaveText(TRY);
    await expect(button).toHaveAttribute("data-way", "share");
    expect(await button.evaluate((el) => el.tagName)).toBe("BUTTON");
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await tryIt(page);
    expect(await shared(page)).toEqual([{ url: TRIAL }]);
    await expect(card(page).getByTestId("install-try-hint")).toHaveText("在菜单里点「存入 KeepEssence」。");
    // The sheet is still open: the owner is choosing in it.
    await page.clock.runFor(15000);
    await expect(otherPart(page)).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { closeSheet: () => void }).closeSheet());
    await page.clock.runFor(4000);
    await expect(otherPart(page)).toHaveCount(0);
    await page.clock.runFor(3000);
    await expect(card(page).getByTestId("install-try-other-note")).toHaveText("没存进来？换个办法：点下面直接存。");
    await expect(other(page)).toHaveText("直接存");
    await expect(other(page)).toHaveAttribute("data-way", "run");
    await expect(other(page)).toHaveAttribute("href", RUN);
    await expect(button).toHaveAttribute("data-way", "share");
    // The line about the menu is gone: the second button is there because it was not found in it.
    await expect(card(page).getByTestId("install-try-hint")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-try-other-run");
    // Kept on the device: a page loaded anew, without the parameter, is the same; the parameter turns it back.
    await page.goto("/");
    await expect(card(page).getByTestId("install-try")).toHaveAttribute("data-way", "share");
    await expect(page.locator("body")).not.toContainText("first-save");
    await page.goto("/?first-save=run");
    await expect(card(page).getByTestId("install-try")).toHaveAttribute("data-way", "run");
    await expect(card(page).getByTestId("install-try")).toHaveAttribute("href", RUN);
  });

  test("the Share sheet is closed with an error (the owner put it away): the same wait, the same second button; a browser without a Share sheet starts the wait at the press", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.way", "share");
      if (sessionStorage.getItem("no-sheet")) Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      else Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(new DOMException("put away", "AbortError")) });
    });
    await secondStep(page);
    await tryIt(page);
    await page.clock.runFor(7000);
    await expect(other(page)).toHaveAttribute("data-way", "run");
    await page.evaluate(() => sessionStorage.setItem("no-sheet", "1"));
    await page.reload();
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await tryIt(page);
    await page.clock.runFor(7000);
    await expect(other(page)).toHaveAttribute("data-way", "run");
  });

  test("in English: the other way, both directions", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await sheet(page);
    await secondStep(page);
    await tryIt(page);
    await page.clock.runFor(7000);
    await expect(card(page).getByTestId("install-try-other-note")).toHaveText("Not saved? Try another way: tap below, then find “存入 KeepEssence” further down the menu.");
    await expect(other(page)).toHaveText("Open the Share menu");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-try-other-share-en");
    await page.goto("/?first-save=share");
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await tryIt(page);
    await page.evaluate(() => (window as unknown as { closeSheet: () => void }).closeSheet());
    await page.clock.runFor(7000);
    await expect(card(page).getByTestId("install-try-other-note")).toHaveText("Not saved? Try another way: tap below to save directly.");
    await expect(other(page)).toHaveText("Save directly");
    await shot(page, "today-iphone-try-other-run-en");
  });

  test("the trial item: \"save your first one\" was pressed and its address came in: the card says it is a trial, with the item, \"delete\" and \"keep\"; \"delete\" deletes it in one press, with no second question, and says so", async ({ page, request }) => {
    await signIn(page);
    const deletes: string[] = [];
    page.on("request", (r) => void (r.method() === "DELETE" && deletes.push(new URL(r.url()).pathname)));
    const id = await trialIn(page, request);
    await expect(trialCard(page)).toContainText("存好了。这是试存的一条，不想留可以删掉。");
    await expect(trialCard(page).getByTestId("install-trial-item")).not.toHaveText("");
    await expect(trialCard(page).getByTestId("install-trial-item")).toHaveAttribute("href", `/item/${id}`);
    await expect(trialCard(page).getByTestId("install-trial-remove")).toHaveText("删掉");
    await expect(trialCard(page).getByTestId("install-trial-keep")).toHaveText("留着");
    await expect(moment(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
    expect(await page.evaluate(() => [localStorage.getItem("ke.install.saved"), localStorage.getItem("ke.install.trial")])).toEqual(["1", id]);
    await shot(page, "today-iphone-trial");

    await trialCard(page).getByTestId("install-trial-remove").click();
    const ended = page.getByTestId("install-trial-ended");
    await expect(ended).toHaveText(/^删掉了。以后在哪儿看到想留的，点分享就行。\s*好$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(deletes).toEqual([`/v1/items/${id}`]);
    // Today's list follows.
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.trial"))).toBe("");
    await shot(page, "today-iphone-trial-deleted");
    await ended.getByTestId("install-ok").click();
    await expect(ended).toHaveCount(0);
    await page.reload();
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await expect(moment(page)).toHaveCount(0);
    expect(deletes).toHaveLength(1);
  });

  test("the trial card is there after a reload, on another page's way back, and with the card closed, until it is answered; \"keep\" puts it away for good and the item stays", async ({ page, request }) => {
    await signIn(page);
    const id = await trialIn(page, request);
    await page.evaluate(() => localStorage.setItem("ke.install.closed", "1"));
    await page.reload();
    await expect(trialCard(page).getByTestId("install-trial-item")).toHaveAttribute("href", `/item/${id}`);
    await expect(trialCard(page)).toContainText("这是试存的一条");
    // The item's own page, and back.
    await trialCard(page).getByTestId("install-trial-item").click();
    await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
    await page.goto("/");
    await expect(trialCard(page)).toBeVisible();
    await trialCard(page).getByTestId("install-trial-keep").click();
    await expect(trialCard(page)).toHaveCount(0);
    await expect(page.getByTestId("install-trial-ended")).toHaveCount(0);
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
    await page.reload();
    await todayShown(page);
    await expect(trialCard(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
  });

  test("the trial item was deleted somewhere else: the card about it goes", async ({ page, request }) => {
    await signIn(page);
    const id = await trialIn(page, request);
    expect((await request.delete(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).ok()).toBe(true);
    await page.reload();
    await todayShown(page);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.trial"))).toBe("");
    await expect(trialCard(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
  });

  test("deleting the trial item fails: one calm sentence with no reason, and \"try again\"; the second press deletes it", async ({ page, request }) => {
    await signIn(page);
    const id = await trialIn(page, request);
    let fail = true;
    await page.route(`**/v1/items/${id}`, (route) => (route.request().method() === "DELETE" && fail ? route.fulfill({ status: 503, body: "busy" }) : route.fallback()));
    await trialCard(page).getByTestId("install-trial-remove").click();
    await expect(trialCard(page).getByTestId("install-trial-failed")).toHaveText("这一条还没删掉，再试一次就好。");
    await expect(trialCard(page).getByTestId("install-trial-remove")).toHaveText("再试一次");
    await expect(trialCard(page).getByTestId("install-trial-keep")).toBeVisible();
    fail = false;
    await trialCard(page).getByTestId("install-trial-remove").click();
    await expect(page.getByTestId("install-trial-ended")).toContainText("删掉了。");
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toHaveCount(0);
  });

  test("an item the owner shared themselves is not a trial: \"save your first one\" was pressed but another address came in, or the same address came in with that button never pressed", async ({ page, request }) => {
    await signIn(page);
    await press(page);
    await comeBack(page);
    await tryIt(page);
    const id = await saveOne(page, request);
    await comeBack(page);
    await expect(moment(page)).toHaveAttribute("data-kind", "saved");
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
    await expect(moment(page)).not.toContainText("试存");
    await expect(trialCard(page)).toHaveCount(0);
    await expect(page.getByTestId("install-trial-remove")).toHaveCount(0);

    // The same address, shared by hand after installing.
    await reset(request);
    await page.evaluate(() => localStorage.clear());
    await page.evaluate(() => localStorage.setItem("ke.install.iphone", "1"));
    await signIn(page);
    await press(page);
    await comeBack(page);
    const own = await saveUrl(page, request, TRIAL);
    await comeBack(page);
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${own}`);
    await expect(moment(page)).not.toContainText("试存");
    await expect(trialCard(page)).toHaveCount(0);
  });

  test("the trial's address was already saved: nothing new comes in, the shortcut ran, and the page says it was here before, with nothing to delete", async ({ page }) => {
    let ran = false;
    await withShortcut(page, () => (ran ? new Date().toISOString() : new Date(Date.now() - 3600000).toISOString()));
    await signIn(page);
    await press(page);
    await comeBack(page);
    await tryIt(page);
    ran = true;
    await comeBack(page);
    await expect(moment(page)).toHaveAttribute("data-kind", "known");
    await expect(moment(page)).toContainText("存好了，这条之前就在。");
    await expect(trialCard(page)).toHaveCount(0);
    await expect(page.getByTestId("install-trial-remove")).toHaveCount(0);
  });

  test("a device that may not delete (read tier) is told it is a trial, without \"delete\": \"not interested\" takes it out of Today, and \"keep\" leaves it", async ({ page, request }) => {
    await signIn(page);
    await readTier(page, request);
    const deletes: string[] = [];
    page.on("request", (r) => void (r.method() === "DELETE" && deletes.push(r.url())));
    const id = await trialIn(page, request);
    await expect(trialCard(page).locator(".install-saved")).toHaveText(/存好了。这是试存的一条。$/);
    await expect(trialCard(page)).not.toContainText("删掉");
    await expect(trialCard(page).getByTestId("install-trial-remove")).toHaveText("不感兴趣");
    await expect(trialCard(page).getByTestId("install-trial-keep")).toHaveText("留着");
    const marked = page.waitForRequest((r) => r.method() === "PUT" && new URL(r.url()).pathname === `/v1/items/${id}/signal`);
    await trialCard(page).getByTestId("install-trial-remove").click();
    expect((await marked).postDataJSON()).toEqual({ signal: "not_interested" });
    await expect(page.getByTestId("install-trial-ended")).toHaveAttribute("data-how", "away");
    await expect(page.getByTestId("install-trial-ended")).toHaveText(/^好，记下了。以后在哪儿看到想留的，点分享就行。\s*好$/);
    await expect(page.getByTestId("install-trial-ended")).not.toContainText("标了");
    expect(deletes).toEqual([]);
    await shot(page, "today-iphone-trial-away");
  });

  test("the same late card where the site published Apple's share link: the small line is a plain link to it, and what comes in while it shows is still found", async ({ page, request }) => {
    await withIcloud(page);
    await page.clock.install();
    await signIn(page);
    // Pressed on a page since left (the link leads away from it), and now back on one loaded anew.
    await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await page.reload();
    await todayShown(page);
    await page.clock.runFor(70000);
    await expect(card(page).getByTestId("install-late")).toHaveText(NEXT);
    const again = card(page).getByTestId("install-again");
    await expect(again).toHaveAttribute("data-way", "icloud");
    await expect(again).toHaveAttribute("href", ICLOUD);
    expect(await again.getAttribute("download")).toBeNull();
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    // "It will tell you here": saved from another app, back to this page, and it says so.
    const id = await saveOne(page, request);
    await comeBack(page);
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
  });

  test("a press from more than half an hour ago is no longer waited on", async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date(Date.now() - 31 * 60000).toISOString()));
    await signIn(page);
    await saveOne(page, request);
    const again = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items" && r.request().method() === "GET").catch(() => null);
    await page.reload();
    await again;
    await todayShown(page);
    await expect(card(page)).toBeVisible();
    await expect(moment(page)).toHaveCount(0);
  });

  test("the button was never pressed on this device: an item coming in says nothing here", async ({ page, request }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await saveOne(page, request);
    await comeBack(page);
    await page.reload();
    await todayShown(page);
    await expect(moment(page)).toHaveCount(0);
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
    await expect(page.getByTestId("device-account").getByTestId("install-section").getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(asked).toBe(0);
    await shot(page, "account-iphone-read");
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await expect(card(page).locator(".install-title")).toHaveText("Save from any app, in one tap");
    await expect(card(page).locator(".install-pitch")).toHaveText("Add it to your Share menu. When you see something worth keeping, one tap saves it.");
    await expect(card(page).getByTestId("install-main")).toHaveText("Install on iPhone");
    await expect(card(page).getByTestId("install-close")).toHaveText("Not now");
    await expect(help(page).locator("summary")).toHaveText("Can’t install it?");
    await shot(page, "today-iphone-en");
    // The fold, with the large button as the download: two parts and the way to tell us. The button is pressed first, as in the
    // Chinese picture, so that the two pictures show the same state: the fold opens by itself and the heading is what comes next.
    await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]);
    await expect(help(page)).toHaveAttribute("open", "");
    await expect(card(page).locator(".install-title")).toHaveText("Once it’s installed, save your first one");
    await expect(tapPart(page).locator("h3")).toHaveText("Tapped “Install on iPhone” and nothing happened");
    await expect(tapPart(page).locator("p")).toHaveText("Tap it once more. Then tap the download arrow next to the address bar and open the file you just downloaded.");
    await expect(card(page).getByTestId("install-help-empty").locator("h3")).toHaveText("It opened to an empty Shortcuts list");
    await expect(card(page).getByTestId("install-help-empty").locator("p")).toHaveText("It didn’t install, and you did nothing wrong. Come back to this page and tap “Install on iPhone” above.");
    await expect(card(page).getByTestId("install-help-share")).toHaveCount(0);
    await expect(card(page).getByTestId("install-help-more")).toHaveText("Still stuck? Tell us.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-help-open-en");
  });

  test("in English, with Apple's share link: the first part names the download under it", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await withIcloud(page);
    await signIn(page);
    await help(page).locator("summary").click();
    await expect(tapPart(page).locator("p")).toHaveText("Tap it once more. Still nothing? Tap “Download the install file” below, then tap the download arrow next to the address bar and open the file you just downloaded.");
    await expect(card(page).getByTestId("install-alt")).toHaveText("Download the install file");
    await expect(card(page).getByTestId("install-help-more")).toHaveAttribute("href", "/feedback");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // As in the Chinese picture: the download under the first part was pressed.
    await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-alt").click()]);
    await expect(card(page).locator(".install-title")).toHaveText("Once it’s installed, save your first one");
    await shot(page, "today-iphone-icloud-help-open-en");
  });

  test("in English: the heading once the button was pressed, the second step, the late card, the trial item and what is said after it", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.clock.install();
    await signIn(page);
    await press(page);
    await expect(card(page).locator(".install-title")).toHaveText("Once it’s installed, save your first one");
    await expect(card(page).getByTestId("install-next")).toHaveText("In any app, tap Share and choose “存入 KeepEssence”. Once it’s saved, this page will tell you.");
    await shot(page, "today-iphone-wait-en");
    await comeBack(page);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await expect(card(page).locator(".install-pitch")).toHaveText("Installed? Save your first one now.");
    await expect(card(page).getByTestId("install-try")).toHaveText("Try saving your first one");
    await expect(card(page).getByTestId("install-try-back")).toHaveText("Not installed yet?");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-try-en");
    await page.clock.runFor(70000);
    await expect(card(page).locator(".install-title")).toHaveText("Installed? Now save your first one");
    await expect(card(page).getByTestId("install-again")).toHaveText("Not installed yet? Install again");
    await expect(card(page).getByTestId("install-close")).toHaveText("Got it");
    await shot(page, "today-iphone-late-en");
  });

  for (const tier of ["manage", "read"] as const) {
    test(`in English: the trial item and what is said after it (${tier} tier)`, async ({ page, request }) => {
      await reset(request, { account_lang: "en" });
      await signIn(page);
      if (tier === "read") await readTier(page, request);
      await trialIn(page, request);
      await expect(trialCard(page).locator(".install-saved")).toHaveText(tier === "manage" ? /Saved\. This was a test save — delete it if you don’t want it\.$/ : /Saved\. This was a test save\.$/);
      await expect(trialCard(page).getByTestId("install-trial-remove")).toHaveText(tier === "manage" ? "Delete" : "Not interested");
      await expect(trialCard(page).getByTestId("install-trial-keep")).toHaveText("Keep it");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (tier === "manage") await shot(page, "today-iphone-trial-en");
      await trialCard(page).getByTestId("install-trial-remove").click();
      await expect(page.getByTestId("install-trial-ended")).toHaveText(
        tier === "manage" ? /^Deleted\. From now on, wherever you find something worth keeping, just share it\.\s*OK$/ : /^OK, noted\. From now on, wherever you find something worth keeping, just share it\.\s*OK$/,
      );
      await shot(page, tier === "manage" ? "today-iphone-trial-deleted-en" : "today-iphone-trial-away-en");
    });
  }
});

test.describe("on an iPhone, while the iPhone's entry is not out", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  const section = (page: Page) => page.getByTestId("install-section");

  test("a device that was told nothing has neither the card on Today nor the part in Account, and the site is not asked what it published", async ({ page }) => {
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/ios/latest.json" && asked++));
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await page.goto("/account");
    await expect(page.getByTestId("sign-out").or(page.locator("[data-part='session']")).first()).toBeVisible();
    await expect(section(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("安装到");
    expect(asked).toBe(0);
  });

  test("opened once with the address that lets it out, the device has both from then on, as they are; the address that takes it back takes both away", async ({ page }) => {
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/?install-entry=on");
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(await page.evaluate(() => localStorage.getItem("ke.install.iphone"))).toBe("1");
    // Kept: the plain address has it too, and so has Account.
    await page.goto("/");
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await page.goto("/account");
    await expect(section(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    // Nothing on the page names the switch.
    await expect(page.locator("body")).not.toContainText("install-entry");

    await page.goto("/?install-entry=off");
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.iphone"))).toBe("0");
    await page.goto("/account");
    await expect(page.locator("[data-part='session']").first()).toBeVisible();
    await expect(section(page)).toHaveCount(0);
  });

  test("the address counts before signing in too: the card is there after it", async ({ page }) => {
    await page.goto("/?install-entry=on");
    expect(await page.evaluate(() => localStorage.getItem("ke.install.iphone"))).toBe("1");
    await signIn(page);
    await expect(card(page).getByTestId("install-main")).toBeVisible();
  });
});

test.describe("the approval page, reached from the shortcut", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  const NOTE = "点「允许」，刚才分享的那条就会存进你的 KeepEssence；以后在任何 App 里点分享都能直接存，不用再来这一页。";
  const code = async (request: APIRequestContext, client = "shortcut", tier = "save") =>
    (await (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone", client, requested_tier: tier } })).json()).code as string;

  test("says, above the Allow button, what pressing it does; the rest of the page is as it was", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    const note = page.getByTestId("approve-note");
    await expect(note).toHaveText(NOTE);
    const allow = page.getByRole("button", { name: "允许" });
    expect((await note.boundingBox())!.y).toBeLessThan((await allow.boundingBox())!.y);
    await expect(page.getByTestId("short-code")).toBeVisible();
    await expect(page.locator('input[name="tier"]')).toHaveCount(1);
    await expect(page.getByRole("button", { name: "拒绝" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-note.png` });
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await expect(page.getByTestId("approve-note")).toHaveText("Tap Allow, and what you just shared is saved to your KeepEssence. From then on, sharing from any app saves it straight away, and you won’t need this page again.");
  });

  test("a request that is not the shortcut's own share (typed by hand, or another client) has no such sentence", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request)}`);
    await expect(page.getByTestId("short-code")).toBeVisible();
    await expect(page.getByTestId("approve-note")).toHaveCount(0);
    await page.goto(`/approve?code=${await code(request, "extension", "read")}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await expect(page.getByTestId("short-code")).toBeVisible();
    await expect(page.getByTestId("approve-note")).toHaveCount(0);
  });
});

test.describe("the approval page, after Allow was pressed for the shortcut's save", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  const code = async (request: APIRequestContext, client = "shortcut", tier = "save") =>
    (await (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone", client, requested_tier: tier } })).json()).code as string;
  const save = async (page: Page, request: APIRequestContext, url: string) => {
    const saved = await request.post("/v1/items", { data: { kind: "link", url }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` } });
    expect(saved.ok()).toBe(true);
    return (await saved.json()).item_id as string;
  };
  const saved = (page: Page) => page.getByTestId("approve-saved");
  const allow = async (page: Page) => {
    await page.getByRole("button", { name: "允许" }).click();
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
  };

  test("until the item comes in the page is as it was (allowed, and the way back to Shortcuts); once it has, the same page says \"saved\" with the item and one large button to Today, and this phone counts as having it", async ({ page, request }) => {
    await entryOut(page);
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    // Saved before Allow: not what this approval let in.
    await save(page, request, "https://example.org/saved-before-allow");
    // Longer than the difference allowed between the page's clock and the core's.
    await page.waitForTimeout(5500);
    await allow(page);
    await expect(page.getByTestId("approve-result")).toContainText("已允许");
    await comeBack(page);
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
    await expect(saved(page)).toHaveCount(0);
    await expect(page.locator("h1")).toHaveText(["允许一台设备"]);

    const id = await save(page, request, "https://example.org/shared-and-then-allowed");
    await comeBack(page);
    await expect(saved(page)).toHaveAttribute("data-kind", "saved");
    await expect(saved(page).locator(".install-saved")).toHaveText(/存好了$/);
    // "Saved" is the page's heading now: the title about allowing a device is gone.
    await expect(page.locator("h1")).toHaveText([/^✓ 存好了$/]);
    await expect(page.locator(".standalone-box")).not.toContainText("允许一台设备");
    expect(parseFloat(await page.locator("h1").evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThan(parseFloat(await saved(page).getByTestId("approve-saved-item").evaluate((el) => getComputedStyle(el).fontSize)));
    await expect(saved(page).getByTestId("approve-saved-item")).toHaveText("example.org");
    await expect(saved(page).getByTestId("approve-see")).toHaveText("去看看");
    expect((await saved(page).getByTestId("approve-see").boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await expect(page.getByTestId("approve-result")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-saved.png` });
    await saved(page).getByTestId("approve-see").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(`.page.today [data-item="${id}"]`)).toBeVisible();
    // This phone has seen it work: Today has no card.
    await expect(page.getByTestId("install-card")).toHaveCount(0);
  });

  test("Allow was pressed and nothing comes in: after about twenty seconds in front the page says no word has come that it is saved, with one large button that runs the shortcut with the approval's code, what the button does, where to look, and the way to Today; an item that comes after all is still said to be saved", async ({ page, request }) => {
    await page.clock.install();
    const asked = await code(request);
    await signIn(page, `/approve?code=${asked}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    const back = await page.getByTestId("shortcut-return").getAttribute("href");
    const late = page.getByTestId("approve-late");
    await page.clock.runFor(15000);
    await expect(late).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
    await page.clock.runFor(10000);
    // The heading is the page's only one: the title about allowing a device has given way.
    await expect(page.locator("h1")).toHaveText(["还没等到存好的消息"]);
    await expect(page.locator(".standalone-box")).not.toContainText("允许一台设备");
    const finish = late.getByTestId("approve-late-finish");
    await expect(finish).toHaveText("接着存完");
    // The button runs the shortcut by the address the page ran it back with: it carries the approval's code, so a phone
    // with nothing left to finish does nothing. Never a run without it (that one saves the screen).
    expect(back).toBe(`shortcuts://run-shortcut?name=${encodeURIComponent(NAME)}&input=text&text=${encodeURIComponent(`keepessence-approve:${asked}`)}`);
    await expect(finish).toHaveAttribute("href", back!);
    expect((await finish.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(late.getByTestId("approve-late-note")).toHaveText("刚才那条没存完的话，点一下会接着存完；已经存好了，也不会多存一份。");
    await expect(late.getByTestId("approve-late-then")).toHaveText("存好后在「今天」里能看到。要是「今天」里没有，回到刚才的地方，照样再存一次。");
    await expect(late.getByTestId("approve-late-see")).toHaveText("去看看");
    await expect(late.getByTestId("approve-late-see")).toHaveAttribute("href", "/");
    // In this order, top to bottom: heading, button, what it does, where to look, the way to Today.
    const tops = await Promise.all([page.locator("h1"), finish, late.getByTestId("approve-late-note"), late.getByTestId("approve-late-then"), late.getByTestId("approve-late-see")].map(async (l) => (await l.boundingBox())!.y));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    // Nobody is sent to the Shortcuts app to tap the shortcut there.
    await expect(late).not.toContainText("快捷指令");
    // What was there before has given way: one button, and it is this one.
    await expect(page.getByTestId("approve-result")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await expect(page.locator(".standalone-box .btn")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-late.png` });
    // It stays on a later return, and the item that comes in after all is found.
    await comeBack(page);
    await expect(late).toBeVisible();
    await save(page, request, "https://example.org/shared-once-more");
    await comeBack(page);
    await expect(saved(page).getByTestId("approve-see")).toBeVisible();
    await expect(late).toHaveCount(0);
    await expect(page.locator("h1")).toHaveText([/^✓ 存好了$/]);
  });

  test("allowed and nothing came in: the way out leads to Today", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    await page.clock.runFor(25000);
    await page.getByTestId("approve-late-see").click();
    await expect(page).toHaveURL(/\/$/);
    await todayShown(page);
  });

  test("in English: saved, and allowed with nothing coming in", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.clock.install();
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
    await page.clock.runFor(25000);
    await expect(page.locator("h1")).toHaveText(["No word yet that it’s saved"]);
    await expect(page.getByTestId("approve-late-finish")).toHaveText("Finish saving");
    await expect(page.getByTestId("approve-late-finish")).toHaveAttribute("href", /^shortcuts:\/\/run-shortcut\?name=.+&input=text&text=keepessence-approve%3A/);
    await expect(page.getByTestId("approve-late-note")).toHaveText("If the one you were just saving isn’t saved yet, tapping this finishes saving it; if it’s already saved, you won’t get a second copy.");
    await expect(page.getByTestId("approve-late-then")).toHaveText("Once it’s saved, you’ll see it in Today. If it isn’t there, go back to where you were and save it again the same way.");
    await expect(page.getByTestId("approve-late-see")).toHaveText("Take a look");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-late-en.png` });
    await save(page, request, "https://example.org/shared-and-then-allowed");
    await comeBack(page);
    await expect(page.locator("h1")).toHaveText([/^✓ Saved$/]);
    await expect(saved(page).getByTestId("approve-see")).toHaveText("Take a look");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-saved-en.png` });
  });

  test("seen while the page stays in front too; and on a device where the iPhone's entry is not out", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    await save(page, request, "https://example.org/in-front");
    await expect(saved(page).getByTestId("approve-see")).toBeVisible();
  });

  test("the item is the one \"save your first one\" put in: the page says \"saved\", and Today then has the card that says it is a trial, with \"delete\"", async ({ page, request }) => {
    await entryOut(page);
    await page.addInitScript(() => {
      const at = new Date(Date.now() - 20000).toISOString();
      if (!localStorage.getItem("ke.install.tried") && !localStorage.getItem("ke.install.trial")) {
        localStorage.setItem("ke.install.pressed", at);
        localStorage.setItem("ke.install.tried", at);
      }
    });
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    const id = await save(page, request, "https://www.keepessence.app/");
    await comeBack(page);
    await expect(saved(page)).toHaveAttribute("data-kind", "saved");
    await expect(saved(page)).not.toContainText("试存");
    await saved(page).getByTestId("approve-see").click();
    const trial = page.getByTestId("install-trial");
    await expect(trial).toContainText("存好了。这是试存的一条，不想留可以删掉。");
    await expect(trial.getByTestId("install-trial-item")).toHaveAttribute("href", `/item/${id}`);
    await expect(trial.getByTestId("install-trial-remove")).toHaveText("删掉");
  });

  test("what was shared was already there: the shortcut ran after Allow and nothing new came in, and the page says it was here before", async ({ page, request }) => {
    let ran = false;
    await page.route("**/v1/devices", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      if (ran) for (const d of body.devices) if (d.client === "shortcut") d.last_used_at = new Date().toISOString();
      await route.fulfill({ response: res, json: body });
    });
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    await comeBack(page);
    await expect(saved(page)).toHaveCount(0);
    ran = true;
    await comeBack(page);
    await expect(saved(page)).toHaveAttribute("data-kind", "known");
    await expect(saved(page)).toContainText("存好了，这条之前就在。");
    await expect(saved(page).getByTestId("approve-see")).toBeVisible();
  });

  test("an approval that is not the shortcut's own save is as it was: nothing is looked for", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request, "extension", "read")}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/v1/items" && r.method() === "GET" && asked++));
    await page.getByRole("button", { name: "允许" }).click();
    await expect(page.getByTestId("approve-result")).toContainText("已允许");
    await save(page, request, "https://example.org/not-the-shortcut");
    await comeBack(page);
    await page.waitForTimeout(500);
    await expect(saved(page)).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    expect(asked).toBe(0);
  });
});

test.describe("on an Android phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "the phone project is an Android phone"));

  test("a heading, one sentence and one button; with the browser's prompt on offer the button shows it, and the card says it is installed afterwards", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toHaveAttribute("data-platform", "android");
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    const button = card(page).getByTestId("install-android");
    await expect(button).toHaveText("安装到这部手机");
    await expect(button).toHaveAttribute("data-prompt", "none");
    await expect(card(page).getByTestId("install-close")).toHaveText("以后再说");
    await expect(card(page).locator(".install-steps")).toBeHidden();
    await page.evaluate(() => {
      const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => { (window as unknown as { prompted: number }).prompted = 1; return Promise.resolve(); },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(ev);
    });
    // The browser offered its prompt: it is a button, the same one, and the fold stays closed.
    await expect(button).toHaveAttribute("data-prompt", "offered");
    await expect(button).toBeVisible();
    await expect(help(page)).not.toHaveAttribute("open", "");
    await shot(page, "today-android-prompt");
    await button.click();
    expect(await page.evaluate(() => (window as unknown as { prompted?: number }).prompted)).toBe(1);
    await expect(card(page).getByTestId("install-stuck")).toHaveCount(0);
    await expect(help(page)).not.toHaveAttribute("open", "");
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(card(page).getByTestId("install-done")).toHaveText("装好了。现在在任何 App 里点分享，就能选 KeepEssence。");
    await page.goto("/account");
    await expect(page.getByTestId("install-section")).toHaveAttribute("data-platform", "android");
  });

  test("an Android phone has its card whether or not the iPhone's entry is out", async ({ page }) => {
    await signIn(page);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.iphone"))).toBeNull();
    await expect(card(page).getByTestId("install-android")).toBeVisible();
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
