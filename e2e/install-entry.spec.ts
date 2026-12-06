// The way to install on a phone: one sentence and one large button at the top of Today, and a standing part of Account.
import { createHash } from "node:crypto";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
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
// Four small lines, each set word for word (web#136).
/** Under the button until it was pressed, in Account until this phone has seen it work, and on the late card: someone who has it need not install it. */
const HAVE_IT = "已经装过？不用再装。分享菜单里选「存入 KeepEssence」就行。";
/** In Account only, until this phone has seen it work: what the phone asks the first time. */
const ASKS = "这是新做好的。第一次用，iPhone 会问你几次，每次都点同意的那个；有两个同意可选时，点带「始终」（Always）的那个。";
/** Shared and nothing came in: running the shortcut from the Shortcuts app carries on with the save. */
const CARRY_ON = "没存进去？打开「快捷指令」，点一下「存入 KeepEssence」，它会接着存。";
/** After it: the Shortcuts app has several copies. */
const SEVERAL = "快捷指令里有好几条「存入 KeepEssence」？把它们都删掉，再装一次，只留一条就好。";
// Said on the approval page once the item is in, in place of the shortcut's own sentence (web#146).
const STAY = "以后在哪儿存，就留在哪儿，不打断你。存好的都在「今天」里。";
/** Installing again, inside "can't install it?" on the late card: for someone whose Shortcuts app does not have it. */
const AGAIN = "快捷指令里确实没有它，再装一次。";
/** On a phone that has it (web#142): no button; installing again is this one line, inside the fold, which there asks "having trouble?". */
const REINSTALL = "需要重装？先在「快捷指令」里把旧的那条删掉，再装一次。";
const REINSTALL_EN = "Need to reinstall? First delete the old one in the Shortcuts app, then install it again.";
/** The last line of that fold, before a press and after it: the way to tell us. Not "still can't install it?": the phone has it. */
const READY_MORE = "没解决？告诉我们";
const READY_MORE_EN = "Still stuck? Tell us.";
const HAVE_IT_EN = "Already installed? No need to install it again. Just choose “存入 KeepEssence” in the share menu.";
const ASKS_EN = "This is new. The first time you use it, your iPhone will ask a few times. Say yes each time. If there are two ways to say yes, pick the one with “Always”.";
const CARRY_ON_EN = "Not saved? Open the Shortcuts app and tap “存入 KeepEssence”. It will pick up where it left off and finish saving.";
const SEVERAL_EN = "More than one “存入 KeepEssence” in the Shortcuts app? Delete them all, then install it once more so there’s just one.";
const fontSize = (el: Locator) => el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
/**
 * The standing part in Account, on an iPhone that has not seen it work: one part on the page; under its button and
 * above "can't install it?", two lines smaller than the sentence: someone who has it need not install it, and what the
 * phone asks the first time.
 */
const standingPart = async (page: Page, haveIt = HAVE_IT, asks = ASKS) => {
  const part = page.getByTestId("install-section");
  await expect(part).toHaveCount(1);
  const lines = [part.getByTestId("install-have-it"), part.getByTestId("install-asks")];
  await expect(lines[0]).toHaveText(haveIt);
  await expect(lines[1]).toHaveText(asks);
  let under = (await part.getByTestId("install-main").boundingBox())!;
  for (const line of lines) {
    const at = (await line.boundingBox())!;
    expect(at.y).toBeGreaterThanOrEqual(under.y + under.height);
    expect(await fontSize(line)).toBeLessThan(await fontSize(part.locator(".install-pitch")));
    under = at;
  }
  expect(under.y + under.height).toBeLessThanOrEqual((await part.getByTestId("install-help").boundingBox())!.y + 1);
};
/** Inside "can't install it?": the button did nothing (said two ways: with another way to install under it, and without), an empty Shortcuts list, and a way to tell us. */
const TAP_TITLE = "点了「安装到 iPhone」没反应";
const TAP = "没反应？点下面的「下载安装文件」，然后点地址栏旁的下载箭头，再点刚下载的那一个。";
const TAP_ONLY = "点地址栏旁的下载箭头，再点刚下载的那一个。";
const EMPTY_TITLE = "打开后只看到空的「快捷指令」列表";
const EMPTY = "没装上，不是你点错了。回到 Safari，点地址栏旁的下载箭头，再点一次刚才那个文件就好，不用重新下载。";
const MORE = "还是装不上？告诉我们";
const tapPart = (page: Page) => page.getByTestId("install-card").getByTestId("install-help-tap");
/** This device was told to have the iPhone's card on Today (a device that was told nothing has none). */
const entryOut = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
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
  // Everything here is on a device that was told to have the card on Today; what a device that was told nothing has is further down.
  test.beforeEach(({ page }) => entryOut(page));

  test("Today has the card on top: a heading, one sentence and one large button that downloads the file; under it only \"can't install it?\", which opens by itself once the button was pressed", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-platform", "iphone");
    // On top: above the first list.
    const top = (await card(page).boundingBox())!.y;
    await todayShown(page);
    expect(top).toBeLessThan((await page.locator(".page.today section:not(.install-card)").first().boundingBox())!.y);

    // What is in view: the heading, the sentence, the button, a small line for someone who has it already, "not now" and "can't install it?". Nothing else.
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
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`${TITLE}${PITCH}安装到 iPhone${HAVE_IT}以后再说装不上？`.replace(/\s+/g, ""));
    // The small line is under the button, and it is the only one: what the phone asks the first time is the standing part's, in Account.
    const haveIt = card(page).getByTestId("install-have-it");
    await expect(haveIt).toHaveText(HAVE_IT);
    expect((await haveIt.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(await fontSize(haveIt)).toBeLessThan(await fontSize(card(page).locator(".install-pitch")));
    await expect(card(page).getByTestId("install-asks")).toHaveCount(0);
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
    // Pressed: the line for someone who has it already has given way too. Nothing in view says to download once more:
    // one download on the card (the button), and the fold says where the downloaded file is.
    await expect(haveIt).toHaveCount(0);
    await expect(card(page).locator("a[download]")).toHaveCount(1);
    for (const gone of ["再点一次。", "再装一次", "还没装上"]) await expect(card(page)).not.toContainText(gone);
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
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`${TITLE}${PITCH}安装到 iPhone${HAVE_IT}以后再说装不上？`.replace(/\s+/g, ""));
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
    await standingPart(page);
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

  test("this phone has seen an item come in through the Share menu: Today has no card, and Account says this phone has it and when the shortcut last saved, with no button; installing again is one line inside \"having trouble?\", and only a press of it downloads; the fold's last line, before the press and after it, is the way to tell us; no list of devices", async ({ page }) => {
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
    // No button (web#142): someone who has it is not shown one that downloads a copy more. In view: the heading, the sentence, the fold's line.
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.locator(".btn")).toHaveCount(0);
    await expect(part.locator("a:visible, button:visible")).toHaveCount(0);
    await expect(part).not.toContainText("重新安装");
    await expect(part.locator(".install-pitch")).toHaveCount(0);
    await expect(part.locator("table, ul")).toHaveCount(0);
    await expect(part).not.toContainText("iPhone");
    // It has it, and has been through what the phone asks: neither small line is there.
    await expect(part.getByTestId("install-have-it")).toHaveCount(0);
    await expect(part.getByTestId("install-asks")).toHaveCount(0);
    const fold = part.getByTestId("install-help");
    await expect(fold.locator("summary")).toHaveText("遇到问题？");
    await expect(fold).not.toHaveAttribute("open", "");
    expect(await part.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`安装到手机${said}遇到问题？`.replace(/\s+/g, ""));
    await shot(page, "account-iphone-installed");

    // Inside the fold: the one line, word for word, and under it the way to tell us; nothing else. The whole line is the link.
    await fold.locator("summary").click();
    const again = fold.getByTestId("install-reinstall");
    await expect(again).toHaveText(REINSTALL);
    await expect(again).toBeVisible();
    await expect(again).toHaveAttribute("data-way", "download");
    await expect(again).toHaveAttribute("href", FILE);
    await expect(again).toHaveAttribute("download", `${NAME}.shortcut`);
    // The last line: for a trouble that installing again does not mend. It leads to the feedback page and downloads nothing.
    const more = fold.getByTestId("install-ready-more");
    await expect(more).toHaveText(READY_MORE);
    await expect(more).toBeVisible();
    await expect(more).toHaveAttribute("href", "/feedback");
    await expect(more).not.toHaveAttribute("download", /.*/);
    expect((await more.boundingBox())!.y).toBeGreaterThanOrEqual((await again.boundingBox())!.y + (await again.boundingBox())!.height);
    // The line of the other looks ("still can't install it?") is not here: this phone has it.
    await expect(fold.getByTestId("install-help-more")).toHaveCount(0);
    await expect(fold).not.toContainText("装不上");
    await expect(fold.locator("a, button")).toHaveCount(2);
    expect(await fold.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`遇到问题？${REINSTALL}${READY_MORE}`.replace(/\s+/g, ""));
    // The line is whole on the screen: nothing of it is past either edge.
    const line = (await again.boundingBox())!;
    expect(line.x).toBeGreaterThanOrEqual(0);
    expect(line.x + line.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Nothing was downloaded so far, and no press is kept.
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toBeNull();
    await shot(page, "account-iphone-installed-fold");

    // A press of the line downloads the file, once; the owner stays here, and the fold then says where the downloaded
    // file is and what an empty Shortcuts list means. The line itself is still the first thing in it, and the way to
    // tell us is still the last, in the same words: it takes the place the other looks' line has, and is not beside it.
    const [file] = await Promise.all([page.waitForEvent("download"), again.click()]);
    expect(file.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(page).toHaveURL(/\/account$/);
    await expect(fold.getByTestId("install-reinstall-file")).toHaveText(TAP_ONLY);
    await expect(fold.getByTestId("install-help-empty").locator("h3")).toHaveText(EMPTY_TITLE);
    await expect(fold.getByTestId("install-help-empty").locator("p")).toHaveText(EMPTY);
    await expect(more).toHaveText(READY_MORE);
    await expect(more).toHaveAttribute("href", "/feedback");
    await expect(fold.getByTestId("install-help-more")).toHaveCount(0);
    await expect(fold).not.toContainText(MORE);
    await expect(fold.locator("a, button")).toHaveCount(2);
    const empty = (await fold.getByTestId("install-help-empty").boundingBox())!;
    expect((await more.boundingBox())!.y).toBeGreaterThanOrEqual(empty.y + empty.height);
    await expect(fold.getByTestId("install-help-tap")).toHaveCount(0);
    await expect(fold.getByTestId("install-alt")).toHaveCount(0);
    await expect(fold).toHaveAttribute("open", "");
    expect(await fold.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`遇到问题？${REINSTALL}${TAP_ONLY}${EMPTY_TITLE}${EMPTY}${READY_MORE}`.replace(/\s+/g, ""));
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
    // Still a phone that has it: no button came back.
    await expect(part.getByTestId("install-ready")).toHaveText(said);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await shot(page, "account-iphone-installed-fold-pressed");

    // The last line leads to the feedback page, and nothing more is downloaded on the way.
    let second = 0;
    page.on("download", () => second++);
    await more.click();
    await expect(page).toHaveURL(/\/feedback$/);
    await expect(page.locator("h1")).toHaveText("反馈");
    expect(second).toBe(0);
  });

  test("this phone has it, and the site has Apple's share link: still no button; the line inside \"having trouble?\" leads to that link", async ({ page }) => {
    await withIcloud(page);
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page);
    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-ready")).toBeVisible();
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.locator(".btn")).toHaveCount(0);
    const fold = part.getByTestId("install-help");
    await expect(fold.locator("summary")).toHaveText("遇到问题？");
    await fold.locator("summary").click();
    const again = fold.getByTestId("install-reinstall");
    await expect(again).toHaveText(REINSTALL);
    await expect(again).toHaveAttribute("data-way", "icloud");
    await expect(again).toHaveAttribute("href", ICLOUD);
    await expect(again).not.toHaveAttribute("download", /.*/);
    // Here too the fold ends with the way to tell us; a press of it goes to the feedback page, not to Apple's link.
    const more = fold.getByTestId("install-ready-more");
    await expect(more).toHaveText(READY_MORE);
    await expect(fold.getByTestId("install-help-more")).toHaveCount(0);
    await expect(fold.locator("a, button")).toHaveCount(2);
    expect(await fold.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`遇到问题？${REINSTALL}${READY_MORE}`.replace(/\s+/g, ""));
    await more.click();
    await expect(page).toHaveURL(/\/feedback$/);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toBeNull();
  });

  test("this phone has it, in English: no button; \"Having trouble?\" and the one line, whole on the screen and pressable", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page);
    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-ready")).toBeVisible();
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.locator(".btn")).toHaveCount(0);
    await expect(part).not.toContainText("Install again");
    const fold = part.getByTestId("install-help");
    await expect(fold.locator("summary")).toHaveText("Having trouble?");
    await fold.locator("summary").click();
    const again = fold.getByTestId("install-reinstall");
    await expect(again).toHaveText(REINSTALL_EN);
    // The last line, in KE Market's words (the same sentence the other looks end with in English).
    const more = fold.getByTestId("install-ready-more");
    await expect(more).toHaveText(READY_MORE_EN);
    await expect(more).toHaveAttribute("href", "/feedback");
    await expect(fold.locator("a, button")).toHaveCount(2);
    expect(await fold.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`Having trouble?${REINSTALL_EN}${READY_MORE_EN}`.replace(/\s+/g, ""));
    const line = (await again.boundingBox())!;
    expect(line.x).toBeGreaterThanOrEqual(0);
    expect(line.x + line.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "account-iphone-installed-fold-en");
    const [file] = await Promise.all([page.waitForEvent("download"), again.click()]);
    expect(file.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(fold.getByTestId("install-reinstall-file")).toHaveText("Tap the download arrow next to the address bar, then open the file you just downloaded.");
    // After the press it is still the fold's one line of that kind, and still its last.
    await expect(more).toHaveText(READY_MORE_EN);
    await expect(fold.getByTestId("install-help-more")).toHaveCount(0);
    await expect(fold.locator("a, button")).toHaveCount(2);
    expect((await fold.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).endsWith(READY_MORE_EN.replace(/\s+/g, ""))).toBe(true);
    await shot(page, "account-iphone-installed-fold-pressed-en");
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
    // No large button: the heading, the sentence, three small lines, and "can't install it?" (closed) with "got it" at its other end (nothing is being put off).
    await expect(card(page).getByTestId("install-close")).toHaveText("知道了");
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    await expect(card(page).locator(".btn")).toHaveCount(0);
    // Under the sentence, smaller, one after the other: something was shared and did not come in; the Shortcuts app has several
    // copies; and, where installing again was, that someone who has it need not install it. Sentences, with nothing to press.
    const lines = [card(page).getByTestId("install-late-carry-on"), card(page).getByTestId("install-late-several"), card(page).getByTestId("install-have-it")];
    await expect(lines[0]).toHaveText(CARRY_ON);
    await expect(lines[1]).toHaveText(SEVERAL);
    await expect(lines[2]).toHaveText(HAVE_IT);
    let under = (await late.boundingBox())!;
    for (const line of lines) {
      const at = (await line.boundingBox())!;
      expect(at.y).toBeGreaterThanOrEqual(under.y + under.height);
      expect(await fontSize(line)).toBeLessThan(await fontSize(late));
      under = at;
    }
    await expect(card(page).locator("a[href^='shortcuts:']")).toHaveCount(0);
    await expect(card(page).getByTestId("install-asks")).toHaveCount(0);
    // Installing again is not in view: it is inside the fold, which is closed.
    const again = card(page).getByTestId("install-again");
    await expect(help(page)).not.toHaveAttribute("open", "");
    await expect(again).toBeHidden();
    await expect(card(page).locator("a:visible, button:visible")).toHaveCount(1); // "got it"
    expect(await card(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装好了吗？现在去存第一条${NEXT}${CARRY_ON}${SEVERAL}${HAVE_IT}知道了装不上？`.replace(/\s+/g, ""));
    // Nobody here is told that nothing was seen, that nothing is lost, or to press again.
    for (const gone of ["还没看到", "不会丢", "做错", "再点一次", "安装到 iPhone"]) await expect(card(page)).not.toContainText(gone);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-late");
    // Coming back once more leaves the card as it is: the large button does not return under them.
    await comeBack(page);
    await page.clock.runFor(5000);
    await expect(late).toHaveText(NEXT);
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    // The fold, opened: one line, said to be for someone whose Shortcuts app does not have it. It is the only thing in it.
    await help(page).locator("summary").click();
    await expect(again).toHaveText(AGAIN);
    await expect(again).toHaveAttribute("href", FILE);
    expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect(await fontSize(again)).toBeLessThan(await fontSize(late));
    await expect(card(page).locator(".install-help a, .install-help button")).toHaveCount(1);
    expect(await help(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装不上？${AGAIN}`.replace(/\s+/g, ""));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-late-help-open");
    // Installing again downloads the file and starts over: the first card's button, with the fold open on what to do with the file.
    const [download] = await Promise.all([page.waitForEvent("download"), again.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    // The tap downloaded the file and went nowhere: the card is drawn anew after it, not under it.
    await expect(page).toHaveURL(/\/$/);
    await expect(late).toHaveCount(0);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(card(page).getByTestId("install-close")).toHaveText("以后再说");
    await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
    for (const id of ["install-late-carry-on", "install-late-several", "install-have-it", "install-again"]) await expect(card(page).getByTestId(id)).toHaveCount(0);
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
      await expect(card(page).getByTestId("install-try-back")).toHaveText("快捷指令里还没有它？");
      for (const id of ["install-have-it", "install-asks", "install-late-carry-on", "install-late-several"]) await expect(card(page).getByTestId(id)).toHaveCount(0);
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
    await page.evaluate(() => localStorage.setItem("ke.install.entry", "1"));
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
    await expect(card(page).getByTestId("install-have-it")).toHaveText(HAVE_IT_EN);
    await shot(page, "today-iphone-en");
    // The fold, with the large button as the download: two parts and the way to tell us. The button is pressed first, as in the
    // Chinese picture, so that the two pictures show the same state: the fold opens by itself and the heading is what comes next.
    await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]);
    await expect(help(page)).toHaveAttribute("open", "");
    await expect(card(page).locator(".install-title")).toHaveText("Once it’s installed, save your first one");
    await expect(tapPart(page).locator("h3")).toHaveText("Tapped “Install on iPhone” and nothing happened");
    await expect(tapPart(page).locator("p")).toHaveText("Tap the download arrow next to the address bar, then open the file you just downloaded.");
    await expect(card(page).getByTestId("install-help-empty").locator("h3")).toHaveText("It opened to an empty Shortcuts list");
    await expect(card(page).getByTestId("install-help-empty").locator("p")).toHaveText("It didn’t install, and it’s nothing you did. Go back to Safari, tap the download arrow next to the address bar, and tap that same file again. There’s no need for a second download.");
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
    await expect(tapPart(page).locator("p")).toHaveText("Nothing happened? Tap “Download the install file” below, then tap the download arrow next to the address bar and open the file you just downloaded.");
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
    await expect(card(page).getByTestId("install-try-back")).toHaveText("Not in Shortcuts yet?");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-iphone-try-en");
    await page.clock.runFor(70000);
    await expect(card(page).locator(".install-title")).toHaveText("Installed? Now save your first one");
    await expect(card(page).getByTestId("install-late-carry-on")).toHaveText(CARRY_ON_EN);
    await expect(card(page).getByTestId("install-late-several")).toHaveText(SEVERAL_EN);
    await expect(card(page).getByTestId("install-have-it")).toHaveText(HAVE_IT_EN);
    await expect(card(page).getByTestId("install-again")).toBeHidden();
    await expect(card(page).getByTestId("install-again")).toHaveText("If it really isn’t in Shortcuts, install it again.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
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

test.describe("on an iPhone that was told nothing", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  const section = (page: Page) => page.getByTestId("install-section");
  const told = (page: Page) => page.evaluate(() => localStorage.getItem("ke.install.entry"));
  const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  /** Today with no card, and nothing else of the entry. */
  const noCard = async (page: Page) => {
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(page.locator(".page.today")).not.toContainText("安装到");
  };
  /** Account without the part, on a device that may see everything else there. */
  const noPart = async (page: Page) => {
    await expect(page.locator("[data-part='session']").first()).toBeVisible();
    await expect(section(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("安装到");
  };

  test("Today has no card, and the site is not asked there what it published; Account has the standing part all the same, where it always was, with two small lines under its button", async ({ page }) => {
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/ios/latest.json" && asked++));
    await signIn(page);
    await noCard(page);
    expect(asked).toBe(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/today-iphone-told-nothing.png` });
    // Opened again while signed in, by the plain address: the same.
    await page.goto("/");
    await noCard(page);
    expect(asked).toBe(0);

    await page.goto("/account");
    await expect(section(page).locator(".install-pitch")).toHaveText(PITCH);
    const main = section(page).getByTestId("install-main");
    await expect(main).toHaveText("安装到 iPhone");
    await expect(main).toHaveAttribute("href", FILE);
    await expect(main).toHaveAttribute("download", `${NAME}.shortcut`);
    await standingPart(page);
    expect(await section(page).evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`安装到手机${PITCH}安装到 iPhone${HAVE_IT}${ASKS}装不上？`.replace(/\s+/g, ""));
    // Where it was: beside the language and the time zone, after them on a phone's one column, above signing out.
    await expect(page.locator(".cols [data-testid='install-section']")).toHaveCount(1);
    expect((await section(page).boundingBox())!.y).toBeGreaterThan((await page.getByTestId("timezone").boundingBox())!.y);
    expect((await section(page).boundingBox())!.y).toBeLessThan((await page.locator(".cols [data-part='session']").boundingBox())!.y);
    // It is not something this device was told: nothing was kept, and nothing on the page names the switch.
    expect(await told(page)).toBeNull();
    await expect(page.locator("body")).not.toContainText("install-entry");
    await fits(page);
    await shot(page, "account-iphone-told-nothing");
  });

  test("the part's button was pressed once: the fold opens on where the downloaded file is, and nothing in view sends someone who has it to download once more", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    await Promise.all([page.waitForEvent("download"), part.getByTestId("install-main").click()]);
    await expect(part.getByTestId("install-help")).toHaveAttribute("open", "");
    // The button is itself the download: no second download is drawn or named, and the first part only says where to press.
    await expect(part.getByTestId("install-alt")).toHaveCount(0);
    await expect(part.locator("a[download]")).toHaveCount(1);
    await expect(part.getByTestId("install-help-tap").locator("p")).toHaveText(TAP_ONLY);
    // An empty Shortcuts list: the same file once more, from Safari's list, and no new download.
    await expect(part.getByTestId("install-help-empty").locator("p")).toHaveText(EMPTY);
    expect(await part.getByTestId("install-help").evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`装不上？${TAP_TITLE}${TAP_ONLY}${EMPTY_TITLE}${EMPTY}${MORE}`.replace(/\s+/g, ""));
    for (const gone of ["再点一次。", "再装一次", "还没装上", "下载安装文件", "回到这一页"]) await expect(part).not.toContainText(gone);
    // The standing part is not told about the press: both small lines stay, the first for someone who has it already.
    await standingPart(page);
    await expect(part.getByTestId("install-again")).toHaveCount(0);
    await fits(page);
    await shot(page, "account-iphone-pressed-help-open");
  });

  test("a device without the manage tier has the part on its own Account page, last, as it was", async ({ page, request }) => {
    await signIn(page);
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    await page.reload();
    await noCard(page);
    await page.goto("/account");
    const account = page.getByTestId("device-account");
    await expect(account.getByTestId("install-section").getByTestId("install-main")).toHaveText("安装到 iPhone");
    await standingPart(page);
    expect((await account.locator("[data-part='storage']").boundingBox())!.y).toBeLessThan((await account.getByTestId("install-section").boundingBox())!.y);
    await fits(page);
    await shot(page, "account-iphone-told-nothing-read");
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/account");
    await expect(section(page).getByTestId("install-main")).toHaveText("Install on iPhone");
    await standingPart(page, HAVE_IT_EN, ASKS_EN);
    await fits(page);
    await shot(page, "account-iphone-told-nothing-en");
  });

  test("opened once with the address that lets the card out, the device has it on Today from then on, as it is, and the part as before; the address that takes it back takes the card and the part away", async ({ page }) => {
    await signIn(page);
    await noCard(page);
    await page.goto("/?install-entry=on");
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(await told(page)).toBe("1");
    // Kept: the plain address has it too. Account has its part, as it had.
    await page.goto("/");
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await page.goto("/account");
    await expect(section(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    await standingPart(page);
    // Nothing on the page names the switch.
    await expect(page.locator("body")).not.toContainText("install-entry");

    // Told off: neither, on this device, and the site is no longer asked what it published.
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/ios/latest.json" && asked++));
    await page.goto("/?install-entry=off");
    await noCard(page);
    expect(await told(page)).toBe("0");
    await page.goto("/");
    await noCard(page);
    await page.goto("/account");
    await noPart(page);
    expect(asked).toBe(0);

    // And on again: both.
    await page.goto("/?install-entry=on");
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(await told(page)).toBe("1");
    await page.goto("/account");
    await standingPart(page);
  });

  test("a device that was only ever told off has neither the card nor the part", async ({ page }) => {
    await page.goto("/?install-entry=off");
    expect(await told(page)).toBe("0");
    await signIn(page);
    await noCard(page);
    await page.goto("/account");
    await noPart(page);
  });

  test("a device that was let in under the name the switch had before starts like any other: no card on Today, the part in Account; what it kept then is neither read nor carried over", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.iphone", "1"));
    await signIn(page);
    await noCard(page);
    expect(await told(page)).toBeNull();
    await page.goto("/account");
    await standingPart(page);
    expect(await told(page)).toBeNull();
    // Told off under that name, it is not without the part either.
    await page.evaluate(() => localStorage.setItem("ke.install.iphone", "0"));
    await page.reload();
    await standingPart(page);
    await page.goto("/");
    await noCard(page);
  });

  test("the address counts before signing in too: the card is there after it", async ({ page }) => {
    await page.goto("/?install-entry=on");
    expect(await told(page)).toBe("1");
    await signIn(page);
    await expect(card(page).getByTestId("install-main")).toBeVisible();
  });
});

test.describe("the approval page, reached from the shortcut", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  const NOTE = "刚才要存的已经替你留着，还没存进去。点「允许」，就存进你的 KeepEssence。";
  const AFTER = "以后在任何 App 里点分享就能存，不用再来这一页。";
  const code = async (request: APIRequestContext, client = "shortcut", tier = "save") =>
    (await (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone", client, requested_tier: tier } })).json()).code as string;

  test("says, above the Allow button, what pressing it does; no short code to compare and no tier to pick, and a way to say no", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    const note = page.getByTestId("approve-note");
    await expect(note).toHaveText(NOTE);
    const allow = page.getByRole("button", { name: "允许" });
    expect((await note.boundingBox())!.y).toBeLessThan((await allow.boundingBox())!.y);
    // Under the buttons, in small print: what is different from then on.
    const after = page.getByTestId("approve-after");
    await expect(after).toHaveText(AFTER);
    expect((await after.boundingBox())!.y).toBeGreaterThan((await allow.boundingBox())!.y);
    await expect(page.getByTestId("short-code")).toHaveCount(0);
    await expect(page.locator('input[name="tier"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "拒绝" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-note.png` });
  });

  test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await expect(page.getByTestId("approve-note")).toHaveText("What you were about to save is being kept for you. It isn’t saved yet. Tap Allow, and it’s saved to your KeepEssence.");
    await expect(page.getByTestId("approve-after")).toHaveText("From then on, you can save from any app by tapping Share, and you won’t need this page again.");
  });

  test("a request that is not the shortcut's own share (typed by hand, or another client) has no such sentence", async ({ page, request }) => {
    await signIn(page, `/approve?code=${await code(request)}`);
    await expect(page.getByTestId("short-code")).toBeVisible();
    await expect(page.getByTestId("approve-note")).toHaveCount(0);
    await expect(page.getByTestId("approve-after")).toHaveCount(0);
    await page.goto(`/approve?code=${await code(request, "extension", "read")}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await expect(page.getByTestId("short-code")).toBeVisible();
    await expect(page.getByTestId("approve-note")).toHaveCount(0);
    await expect(page.getByTestId("approve-after")).toHaveCount(0);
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
  // What the shortcut does with the screen: it says what bytes are coming, uploads them where the core has room, and saves an image by the file's id.
  const savePicture = async (page: Page, request: APIRequestContext) => {
    const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
    const bytes = Buffer.from(`a screen, ${Date.now()}-${Math.random()}`);
    const asked = await (await request.post("/v1/assets", { headers, data: { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, content_type: "image/jpeg" } })).json();
    if (asked.status === "upload") {
      expect((await request.put(asked.upload_url, { data: bytes, headers: { "Content-Type": "image/jpeg" } })).ok()).toBe(true);
      expect((await request.post(`/v1/assets/${asked.asset_id}/complete`, { headers })).ok()).toBe(true);
    }
    const res = await request.post("/v1/items", { data: { kind: "image", asset_id: asked.asset_id, entry: "ios-shortcut" }, headers: { ...headers, "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` } });
    expect(res.ok()).toBe(true);
    return (await res.json()) as { item_id: string; message_key: string };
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
    // On the route from the shortcut the title about allowing a device is not drawn, before "saved" or after it.
    await expect(page.locator("h1")).toHaveCount(0);
    await expect(page.locator(".standalone-box")).not.toContainText("允许一台设备");

    const id = await save(page, request, "https://example.org/shared-and-then-allowed");
    await comeBack(page);
    await expect(saved(page)).toHaveAttribute("data-kind", "saved");
    await expect(saved(page).locator(".install-saved")).toHaveText(/存好了$/);
    // "Saved" is the page's heading now: the title about allowing a device is gone.
    await expect(page.locator("h1")).toHaveText([/^✓ 存好了$/]);
    await expect(page.locator(".standalone-box")).not.toContainText("允许一台设备");
    expect(parseFloat(await page.locator("h1").evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThan(parseFloat(await saved(page).getByTestId("approve-saved-item").evaluate((el) => getComputedStyle(el).fontSize)));
    await expect(saved(page).getByTestId("approve-saved-item")).toHaveText("example.org");
    // What came in is a link: nothing is said about the screen.
    await expect(saved(page).getByTestId("approve-saved-screen")).toHaveCount(0);
    // From now on saving stays where it was done, and what is saved is in Today: one sentence, between the item and the button.
    const stay = saved(page).getByTestId("approve-saved-stay");
    await expect(stay).toHaveText(STAY);
    expect((await stay.boundingBox())!.y).toBeGreaterThan((await saved(page).getByTestId("approve-saved-item").boundingBox())!.y);
    expect((await stay.boundingBox())!.y + (await stay.boundingBox())!.height).toBeLessThanOrEqual((await saved(page).getByTestId("approve-see").boundingBox())!.y);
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
    // These five and nothing else (user experience, 2026-12-06). The two small lines of the late card are not here:
    // not the one that sends to the Shortcuts app to tap the shortcut, not the one about several copies; nothing
    // here is about what the phone asks either.
    for (const id of ["approve-late-carry-on", "approve-late-several", "install-late-carry-on", "install-late-several", "install-asks", "install-have-it"]) await expect(page.getByTestId(id)).toHaveCount(0);
    for (const gone of [CARRY_ON, SEVERAL, "快捷指令"]) await expect(page.locator(".standalone-box")).not.toContainText(gone);
    await expect(late.locator("p")).toHaveText(["刚才那条没存完的话，点一下会接着存完；已经存好了，也不会多存一份。", "存好后在「今天」里能看到。要是「今天」里没有，回到刚才的地方，照样再存一次。"]);
    expect(await late.locator(":scope > *").evaluateAll((els) => els.map((e) => e.tagName.toLowerCase()))).toEqual(["h1", "a", "p", "p", "a"]);
    expect(await late.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe("还没等到存好的消息接着存完刚才那条没存完的话，点一下会接着存完；已经存好了，也不会多存一份。存好后在「今天」里能看到。要是「今天」里没有，回到刚才的地方，照样再存一次。去看看");
    // In this order, top to bottom: heading, button, what it does, where to look, the way to Today.
    const tops = await Promise.all([page.locator("h1"), finish, late.getByTestId("approve-late-note"), late.getByTestId("approve-late-then"), late.getByTestId("approve-late-see")].map(async (l) => (await l.boundingBox())!.y));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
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
    // The same five in English, and neither of the late card's two small lines.
    await expect(page.getByTestId("approve-late").locator("p")).toHaveText(["If the one you were just saving isn’t saved yet, tapping this finishes saving it; if it’s already saved, you won’t get a second copy.", "Once it’s saved, you’ll see it in Today. If it isn’t there, go back to where you were and save it again the same way."]);
    for (const id of ["approve-late-carry-on", "approve-late-several"]) await expect(page.getByTestId(id)).toHaveCount(0);
    for (const gone of [CARRY_ON_EN, SEVERAL_EN, "Shortcuts"]) await expect(page.locator(".standalone-box")).not.toContainText(gone);
    expect(await page.getByTestId("approve-late").locator(":scope > *").evaluateAll((els) => els.map((e) => e.tagName.toLowerCase()))).toEqual(["h1", "a", "p", "p", "a"]);
    expect(await page.getByTestId("approve-late").evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, " ").trim())).toBe("No word yet that it’s saved Finish saving If the one you were just saving isn’t saved yet, tapping this finishes saving it; if it’s already saved, you won’t get a second copy. Once it’s saved, you’ll see it in Today. If it isn’t there, go back to where you were and save it again the same way. Take a look");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(page.getByTestId("approve-late-see")).toHaveText("Take a look");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-late-en.png` });
    await save(page, request, "https://example.org/shared-and-then-allowed");
    await comeBack(page);
    await expect(page.locator("h1")).toHaveText([/^✓ Saved$/]);
    await expect(saved(page).getByTestId("approve-saved-stay")).toHaveText("From now on, when you save, you’ll stay right where you are and we won’t interrupt you. Everything you save is in Today.");
    await expect(saved(page).getByTestId("approve-see")).toHaveText("Take a look");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-saved-en.png` });
  });

  for (const [lang, heading, line] of [
    ["zh", /^✓ 存好了$/, "这次没收到链接，存的是当前画面。"],
    ["en", /^✓ Saved$/, "No link came through this time, so what was saved is a screenshot."],
  ] as const) {
    test(`what came in is a picture (the shortcut was handed no link and saved the screen): under "saved" a small line says so (${lang})`, async ({ page, request }) => {
      await reset(request, { account_lang: lang });
      await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
      await page.getByRole("button", { name: lang === "zh" ? "允许" : "Allow" }).click();
      await expect(page.getByTestId("shortcut-return")).toBeVisible();
      expect((await savePicture(page, request)).message_key).toBe("saved");
      await comeBack(page);
      await expect(page.locator("h1")).toHaveText([heading]);
      const said = saved(page).getByTestId("approve-saved-screen");
      await expect(said).toHaveText(line);
      // Heading, the item, the small line, the sentence about saving from now on, then the button.
      const tops = await Promise.all([page.locator("h1"), saved(page).getByTestId("approve-saved-item"), said, saved(page).getByTestId("approve-saved-stay"), saved(page).getByTestId("approve-see")].map(async (l) => (await l.boundingBox())!.y));
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      expect(parseFloat(await said.evaluate((el) => getComputedStyle(el).fontSize))).toBeLessThan(parseFloat(await saved(page).getByTestId("approve-saved-item").evaluate((el) => getComputedStyle(el).fontSize)));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-saved-screen-${lang}.png` });
    });
  }

  for (const [lang, said] of [
    ["zh", ["这张图片没存进去", "空间满了。删掉一些带图片或文件的条目，再回到刚才的地方重新存一次。", "去「今天」看看"]],
    ["en", ["This image wasn’t saved", "Your storage is full. Delete some items with images or files, then go back to where you were and save again.", "Go to Today"]],
  ] as const) {
    test(`a picture that came in without its bytes (the account had no room for it): the page does not say "saved" and does not name the entry; it says the picture was not saved and what to do, with one button to Today, and nothing about the empty entry (${lang})`, async ({ page, request }) => {
      await reset(request, { over_quota: true, account_lang: lang });
      await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
      await page.getByRole("button", { name: lang === "zh" ? "允许" : "Allow" }).click();
      await expect(page.getByTestId("shortcut-return")).toBeVisible();
      expect((await savePicture(page, request)).message_key).toBe("saved_image_skipped_quota");
      await comeBack(page);
      const room = page.getByTestId("approve-no-room");
      await expect(room).toBeVisible();
      // The heading, one sentence, one button: nothing else on the page.
      await expect(page.locator("h1")).toHaveText([said[0]]);
      await expect(page.locator(".standalone-box")).toHaveText(said.join(""));
      await expect(page.locator(".standalone-box").locator("a, button, input")).toHaveCount(1);
      const see = page.getByTestId("approve-no-room-see");
      await expect(see).toHaveAttribute("href", "/");
      expect((await see.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      const tops = await Promise.all([page.locator("h1"), room.locator("p.sentence"), see].map(async (l) => (await l.boundingBox())!.y));
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      // No small print: the empty entry the core leaves in Today is not spoken of.
      await expect(room.locator("p")).toHaveCount(1);
      await expect(page.getByTestId("approve-no-room-entry")).toHaveCount(0);
      // No tick, no "saved", not the line about the screen, and the entry is not named, as what was saved or otherwise.
      await expect(saved(page)).toHaveCount(0);
      await expect(page.getByTestId("approve-saved-item")).toHaveCount(0);
      await expect(page.getByTestId("approve-saved-screen")).toHaveCount(0);
      await expect(page.getByTestId("approve-saved-stay")).toHaveCount(0);
      for (const absent of ["✓", "存好了", "Saved", "这次没收到链接", "No link came through", "没取到内容", "Content could not be fetched"]) await expect(page.locator(".standalone-box")).not.toContainText(absent);
      // The core still leaves the empty entry in Today, under the name it gives such an entry.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-no-room-${lang}.png` });
      await see.click();
      await expect(page.locator(".page.today")).toBeVisible();
      await expect(page.locator(".page.today")).toContainText(lang === "zh" ? "没取到内容" : "Content could not be fetched");
    });
  }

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
    await expect(saved(page).getByTestId("approve-saved-stay")).toHaveText(STAY);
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
    // Not the iPhone's: none of its small lines, and the part is where it was, after the language and the time zone.
    for (const id of ["install-asks", "install-have-it"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByTestId("install-section")).toHaveCount(1);
    await expect(page.locator(".cols [data-testid='install-section']")).toHaveCount(1);
    expect((await page.getByTestId("install-section").boundingBox())!.y).toBeGreaterThan((await page.getByTestId("timezone").boundingBox())!.y);
  });

  test("an Android phone has its card whether or not the iPhone's entry is out", async ({ page }) => {
    await signIn(page);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.entry"))).toBeNull();
    await expect(card(page).getByTestId("install-android")).toBeVisible();
    for (const id of ["install-asks", "install-have-it"]) await expect(card(page).getByTestId(id)).toHaveCount(0);
    // Told off, as an iPhone can be: an Android phone has its card and its part all the same.
    await page.goto("/?install-entry=off");
    expect(await page.evaluate(() => localStorage.getItem("ke.install.entry"))).toBe("0");
    await expect(card(page).getByTestId("install-android")).toBeVisible();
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
    // Where it was, beside the language and the time zone and above signing out; none of the iPhone's small lines.
    for (const id of ["install-asks", "install-have-it"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(part).toHaveCount(1);
    await expect(page.locator(".cols [data-testid='install-section']")).toHaveCount(1);
    expect((await part.boundingBox())!.y).toBeLessThan((await page.locator(".cols [data-part='session']").boundingBox())!.y);
    await shot(page, "account-desktop");
  });
});
