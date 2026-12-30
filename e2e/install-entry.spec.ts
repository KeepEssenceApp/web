// The way to install on a phone: one sentence and one large button on Today, and a standing part of Account.
// Where on Today: at the top while the list is empty; right under the list once anything is in it (web#245: Today is
// one list, newest saved first, and it stands above this card).
import { createHash } from "node:crypto";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, allAnswered, credentialOf, openInbox, publishedAs, reset, saidSentence, signIn, state } from "./helpers";
import { emptyTodayList } from "./today-empty";

test.skip(!FAKE, "needs the fake's seed and its set-tier hook");
test.beforeEach(async ({ request }) => reset(request));
// Everything here is about the shortcut that saves by itself: what the site published has no `way`, whatever the
// committed file says at the time. What changes when it says "web" is in install-way-web.spec.ts.
test.beforeEach(async ({ page }) => void (await publishedAs(page)));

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
const NEXT = "在任何 App 里打开分享菜单，选「存入 KeepEssence」。存好后，这一页会告诉你。";
// Four small lines, each set word for word (web#136).
/** Under the button until it was pressed, in Account until this phone has seen it work, and on the late card: someone who has it need not install it. */
const HAVE_IT = "已经装过了？不用再装，在分享菜单里选「存入 KeepEssence」就行。";
/** In Account only, until this phone has seen it work: what the phone asks the first time. */
const ASKS = "装好后第一次存东西，iPhone 会问你几次。有「始终允许」就点它；没有，就点「允许」或「好」。";
/** Shared and nothing came in: running the shortcut from the Shortcuts app carries on with the save. */
const CARRY_ON = "没存进去？打开「快捷指令」，找到「存入 KeepEssence」，点它右上角的 ▶︎（没有 ▶︎ 就点它本身），它会接着存。";
/** After it: the Shortcuts app has several copies. */
const SEVERAL = "「快捷指令」里有不止一条「存入 KeepEssence」？全部删掉，再装一次，只留一条。";
// Said on the approval page once the item is in, in place of the shortcut's own sentence (web#146).
const STAY = "以后在哪儿存，就留在哪儿，不打断你。存好的都在「今天」里。";
/** Installing again, inside "can't install it?" on the late card: for someone whose Shortcuts app does not have it. */
const AGAIN = "快捷指令里确实没有它，再装一次。";
/** On a phone that has it (web#142): no button; installing again is this one line, inside the fold, which there asks "having trouble?". */
const REINSTALL = "需要重装？先打开「快捷指令」，把名字以「存入 KeepEssence」开头的都删掉（带数字的也删），再装一次。";
const REINSTALL_EN = "Need to reinstall? First open the Shortcuts app and delete every shortcut whose name starts with “存入 KeepEssence” (the numbered ones too), then install it again.";
/** The last line of that fold, before a press and after it: the way to tell us. Not "still can't install it?": the phone has it. */
const READY_MORE = "没解决？告诉我们";
const READY_MORE_EN = "Still stuck? Tell us.";
const HAVE_IT_EN = "Already installed? No need to install it again. Just choose “存入 KeepEssence” in the share menu.";
const ASKS_EN = "After it’s installed, the first time you save something, your iPhone will ask you a few times. If there’s “Always Allow”, tap it. If not, tap “Allow” or “OK”.";
const CARRY_ON_EN = "Not saved? Open the Shortcuts app, find “存入 KeepEssence” and tap the ▶︎ in its top right corner (no ▶︎ there? tap the shortcut itself). It will pick up where it left off and finish saving.";
const SEVERAL_EN = "More than one “存入 KeepEssence” in Shortcuts? Delete them all, then install it once more so there’s just one.";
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
const EMPTY_TITLE = "打开了「快捷指令」，却没问你要不要添加";
const EMPTY = "先在列表里找一下名字以「存入 KeepEssence」开头的（后面可能带个数字）。有，就是已经装好了，不用再装，在任何 App 里点分享、选它就行。";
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
const withIcloud = (page: Page, icloud: unknown = ICLOUD) => publishedAs(page, { icloud });
/** The page comes back to the front, as it does when the owner returns from another app. */
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

// What the site published could not be read (web#428, web#429): what the cases about it share.
const SENTENCE = "安装这一步现在打不开，不是你哪里做错了。过一会儿点「再试一次」。";
const SENTENCE_EN = "Installing isn’t available right now. It’s nothing you did. Tap “Try again” in a moment.";
const NOT_READ = [
  ["the request for it fails", (page: Page) => page.route("**/ios/latest.json", (route) => route.abort("failed"))],
  ["the answer is not 200", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 404, body: "no" }))],
  ["what comes is a page, not the file", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>the page" }))],
] as const;
/** From now on the site does not answer with the file, in the way given. */
const nowNotRead = async (page: Page, set: (page: Page) => Promise<unknown> = NOT_READ[1][1]) => {
  await page.unroute("**/ios/latest.json");
  await set(page);
};
/** From now on the site answers with the file, changed as given (no `way`: the shortcut that saves by itself). */
const nowRead = async (page: Page, change: Record<string, unknown> = {}) => {
  await page.unroute("**/ios/latest.json");
  await publishedAs(page, change);
};
/** From now on the site's answer is held until it is let go; then it is the file, changed as given, or (`null`) a 404. */
const nowHeld = async (page: Page, change: Record<string, unknown> | null = {}) => {
  let letGo!: () => void;
  const held = new Promise<void>((done) => void (letGo = done));
  await page.unroute("**/ios/latest.json");
  await page.route("**/ios/latest.json", async (route) => {
    await held;
    if (!change) return route.fulfill({ status: 404, body: "no" });
    const res = await route.fetch();
    const { way: _way, ...rest } = (await res.json()) as Record<string, unknown>;
    await route.fulfill({ response: res, json: { ...rest, ...change } });
  });
  return letGo;
};
/** How often the page asked what the site published, and how many of those askings have ended. */
const askings = (page: Page) => {
  const n = { asked: 0, ended: 0 };
  const ours = (r: { url(): string }) => new URL(r.url()).pathname === "/ios/latest.json";
  page.on("request", (r) => void (ours(r) && n.asked++));
  page.on("requestfinished", (r) => void (ours(r) && n.ended++));
  page.on("requestfailed", (r) => void (ours(r) && n.ended++));
  return n;
};
/** Every asking so far has ended (`asked`: and there were that many), and the page has drawn what came of it. */
const answered = async (page: Page, n: { asked: number; ended: number }, asked?: number) => {
  await expect.poll(() => ((asked === undefined ? n.asked > 0 : n.asked === asked) && n.ended === n.asked ? "ended" : `${n.ended} ended of ${n.asked} asked`)).toBe("ended");
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
};
/** Since there were `asked` askings the page made no other: looked at once what it would have asked by now has had its time. */
const nothingAskedSince = async (page: Page, n: { asked: number }, asked: number) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
  await page.waitForTimeout(300);
  expect(n.asked).toBe(asked);
};
/** Everything that would put a shortcut on the phone, wherever it is drawn: a download, Apple's link, the buttons that begin either. */
const INSTALLS =
  'a[download], a[href$=".shortcut"], a[href*="icloud.com/shortcuts"], [data-way="download"], [data-way="icloud"], [data-testid="install-main"], [data-testid="install-alt"], [data-testid="install-again"], [data-testid="install-reinstall"], [data-testid="install-connect-add"], [data-testid="install-code-copy"], [data-testid="old-shortcut-install"]';
const nothingInstalls = (page: Page) => expect(page.locator(INSTALLS)).toHaveCount(0);
const said = (el: Locator) => el.evaluate((e) => (e as HTMLElement).innerText.replace(/\s+/g, ""));

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  // Everything here is on a device that was told to have the card on Today; what a device that was told nothing has is further down.
  test.beforeEach(({ page }) => entryOut(page));
  // An iPhone's Safari has the system's Share sheet, which "save your first one" opens; the browser here has none.
  // One stands in for it: it keeps what the page hands it (`__shared`), and ends as it is told to (`__shareEnds`:
  // unset, the owner chose something in it; a name, it ended with an error of that name).
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      const w = window as unknown as { __shared: unknown[]; __shareEnds?: string };
      w.__shared = [];
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (data: unknown) => {
          w.__shared.push(data);
          if (w.__shareEnds) throw new DOMException("the sheet", w.__shareEnds);
        },
      });
    }),
  );
  const sharedSoFar = (page: Page) => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);

  test("Today has the card, right under the list of what was saved: a heading, one sentence and one large button that downloads the file; under it only \"can't install it?\", which opens by itself once the button was pressed", async ({ page }) => {
    await signIn(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-platform", "iphone");
    // Where it stands. Since web#245 Today is one list, and a list with anything in it stands whole above this card:
    // what was saved last is the first thing on the page, card or no card. (Before, the card was above the analyses
    // and below the group "just saved", web#139.) The card is the next thing after the list, and the last thing on
    // the page. With an empty list the card is first, as it was: that is a case of web-245.spec.ts.
    await todayShown(page);
    const todayList = page.locator('.page.today section[data-part="list"]');
    await expect(todayList.locator("li.today-row").first()).toBeVisible();
    const top = (await card(page).boundingBox())!.y;
    const listBox = (await todayList.boundingBox())!;
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(top);
    expect(await card(page).evaluate((el) => el.previousElementSibling?.getAttribute("data-part"))).toBe("list");
    // The foot of the page was the quiet line that leads to Account. For a device with the manage tier that line is
    // at the foot of the settings since web#283, and nothing of Today stands under the card.
    await expect(page.locator(".page.today .today-foot")).toHaveCount(0);
    expect(await card(page).evaluate((el) => el.nextElementSibling === null)).toBe(true);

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

  // A file that was read and names a link that is not Apple's is a file that names none. (One that could not be read
  // has no button at all: web#429, further down.)
  test("what the site published names a link that is not Apple's: the button downloads the file", async ({ page }) => {
    await withIcloud(page, "https://www.icloud.com.example.org/shortcuts/abc");
    await signIn(page);
    const main = card(page).getByTestId("install-main");
    await expect(main).toHaveAttribute("data-way", "download");
    await expect(main).toHaveAttribute("href", FILE);
    await expect(card(page).getByTestId("install-alt")).toHaveCount(0);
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
    await expect(part.locator(".install-pitch")).toHaveText(PITCH);
    await expect(part.getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(part.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(part.getByTestId("install-help-tap")).toBeHidden();
    await standingPart(page);
    await shot(page, "account-iphone-manage");
  });

  test("an account that already has a shortcut (on some phone): Today has the whole card all the same, drawn without waiting for the device list, and Account has the button; neither says it is installed", async ({ page }) => {
    // The card does not wait for the device list. Today asks for that list now, for the line about the last save sent from
    // another device (web#224), so it is no longer "never asked": here its answer is held back until the card has been
    // read whole, and none of it has been answered by then.
    let asked = 0, answered = 0;
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/v1/devices", async (route) => {
      asked++;
      await held;
      const res = await route.fetch();
      const body = await res.json();
      body.devices.push({ id: "dev_sc", name: "iPhone", category: "client", client: "shortcut", tier: "save", created_at: new Date().toISOString(), last_used_at: new Date(Date.now() - 180000).toISOString() });
      answered++;
      await route.fulfill({ response: res, json: body });
    });
    await signIn(page);
    await todayShown(page);
    await expect(card(page).locator(".install-title")).toHaveText(TITLE);
    await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    expect(answered).toBe(0);
    release();
    // The list has answered, with the shortcut in it: the card is as it was.
    await expect.poll(() => answered).toBe(asked);
    expect(asked).toBeGreaterThan(0);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(page.getByTestId("install-moment")).toHaveCount(0);
    await expect(page.locator(".page.today")).not.toContainText("这部手机已经装好");

    await page.goto("/account");
    const part = page.getByTestId("install-section");
    await expect(part.getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(part.locator(".install-pitch")).toHaveText(PITCH);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    await expect(part).not.toContainText("这部手机已经装好");
  });

  test("this phone has seen an item come in through the Share menu: Today has no card, and Account says this phone has it and when the shortcut last saved, with no button; installing again is one line inside \"having trouble?\", and only a press of it downloads; the fold's last line, before the press and after it, is the way to tell us; no list of devices", async ({ page }) => {
    // Used three minutes ago. The sentence names the day by the account's calendar (the fake's account is in
    // Asia/Shanghai, as the browser is) and the time by its clock; just after midnight there, that is yesterday.
    const used = new Date(Date.now() - 180000);
    const last = used.toISOString();
    const shanghai = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hourCycle: "h23", ...o }).format(d);
    const sameDay = shanghai(used, { dateStyle: "short" }) === shanghai(new Date(), { dateStyle: "short" });
    const said = `这部手机已经装好，不用再装。最近一次存入是${sameDay ? "今天" : "昨天"} ${shanghai(used, { hour: "2-digit", minute: "2-digit" })}。`;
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
    await expect(page.getByTestId("install-section").getByTestId("install-ready")).toHaveText("这部手机已经装好，不用再装。");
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
    // This is a phone's screen: the notice says what was saved, a link by its host (web#283), not the core's sentence.
    await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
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
    test(`the install button was pressed and the page ${how}: the card is the second step, one sentence and one large button that opens the Share sheet with an address to save; "not installed yet?" leads back to the first step`, async ({ page }) => {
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
      // A button, not a link: it has no address to go to, and nothing on the card runs or opens a shortcut by a name
      // (the card on this phone may be named otherwise than the file was published; internal-qa#196 c7787813767).
      expect(await button.evaluate((el) => el.tagName)).toBe("BUTTON");
      await expect(button).toHaveAttribute("data-way", "share");
      await expect(card(page).locator("a[href^='shortcuts:'], [href*='run-shortcut'], [href*='name=']")).toHaveCount(0);
      // Nothing was handed to the Share sheet before a press, and the line about its menu is not there yet.
      expect(await sharedSoFar(page)).toEqual([]);
      await expect(card(page).getByTestId("install-try-hint")).toHaveCount(0);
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

  // web#417 (internal-qa#196): the button names no shortcut. It hands the address to the system's Share sheet, where the
  // owner picks the card under whatever name it has on this phone; no address of the Shortcuts app is gone to.
  test("\"save your first one\" is pressed: the Share sheet is handed the address and nothing else, the page goes nowhere, and a line says which line of the menu; the sheet closed without a choice is no failure; a sheet that could not open takes the line away again", async ({ page }) => {
    const left: string[] = [];
    page.on("request", (r) => void (r.url().startsWith("shortcuts:") && left.push(r.url())));
    await signIn(page);
    await press(page);
    await comeBack(page);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    const hint = card(page).getByTestId("install-try-hint");
    // The owner picks the shortcut in the sheet.
    await tryIt(page);
    expect(await sharedSoFar(page)).toEqual([{ url: TRIAL }]);
    // Settled by user experience as it was drafted (web#417 c7792358247): the card is told by how its name begins,
    // as the menu shows the name it has on this phone.
    await expect(hint).toHaveText(`在菜单里点名字以「${NAME}」开头的那一条（后面可能带个数字）。`);
    await expect(hint).toHaveClass("small");
    await expect(card(page)).toHaveAttribute("data-step", "try");
    // The owner closes the sheet without choosing: nothing is said of it, the line stays, the button can be pressed again.
    await page.evaluate(() => void ((window as unknown as { __shareEnds?: string }).__shareEnds = "AbortError"));
    await card(page).getByTestId("install-try").click();
    await expect.poll(() => sharedSoFar(page)).toEqual([{ url: TRIAL }, { url: TRIAL }]);
    await expect(hint).toBeVisible();
    await expect(card(page).locator(".bad, [role='alert']")).toHaveCount(0);
    await expect(card(page).getByTestId("install-try")).toBeEnabled();
    // The sheet could not be opened: there is no menu to look in, so the line goes; nothing else is tried.
    await page.evaluate(() => void ((window as unknown as { __shareEnds?: string }).__shareEnds = "NotAllowedError"));
    await card(page).getByTestId("install-try").click();
    await expect.poll(() => sharedSoFar(page)).toHaveLength(3);
    await expect(hint).toHaveCount(0);
    await expect(card(page).locator(".bad, [role='alert']")).toHaveCount(0);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    // In all three the page stayed where it was and asked for no address of the Shortcuts app.
    await expect(page).toHaveURL(/\/$/);
    expect(left).toEqual([]);
    await expect(card(page).locator("a[href^='shortcuts:']")).toHaveCount(0);
  });

  test("a browser that cannot open the Share sheet: there is no second step and nothing in its place that runs a shortcut; back on the page the card says to share from any app, as it does after the button was pressed", async ({ page, request }) => {
    // Added after the stand-in above, so it is what the page finds: no `navigator.share` (an in-app browser, an old Safari).
    await page.addInitScript(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined }));
    await signIn(page);
    await press(page);
    await comeBack(page);
    await expect(card(page)).toHaveAttribute("data-step", "install");
    await expect(card(page).getByTestId("install-try")).toHaveCount(0);
    await expect(card(page).getByTestId("install-try-back")).toHaveCount(0);
    await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
    await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
    await expect(card(page).locator("a[href^='shortcuts:'], [href*='run-shortcut']")).toHaveCount(0);
    // It still finds what comes in afterwards.
    const id = await saveOne(page, request);
    await comeBack(page);
    await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
  });

  // web#428, web#429. What the site published could not be read: which shortcut is out is not known. Until now such a
  // visit was taken for the shortcut that saves by itself: its install button downloaded the file at once, and on a
  // site that publishes the one that takes a save code the shortcut installed so was never handed its code. And what
  // the first asking of a visit came to was kept to the visit's end, a failure too. Now nothing that would put a
  // shortcut on the phone is drawn where the file was not read; a file not read is asked for again when the page comes
  // back to the front (never while it stays in front), and one that was read is kept as before. The three ways of not
  // being read, on Today and in Account; and, by the same steps, a file that was read, which is as it was.
  /** The owner is back on the page with a press waited on: where the second step is drawn. The page looks for what came in, as on every return. */
  const backOnThePage = async (page: Page, how: "comes back to the front" | "is loaded anew") => {
    const looked = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items" && r.request().method() === "GET");
    if (how === "is loaded anew") await page.reload();
    else await comeBack(page);
    await looked;
  };
  const part = (page: Page) => page.getByTestId("install-section");
  const firstRow = (page: Page) => page.locator(".page.today li.today-row").first();
  const top = async (el: Locator) => (await el.boundingBox())!.y;
  /** Where something stands once it has stopped moving: what is above Today's list arrives after it and pushes it down. */
  const settledTop = async (el: Locator) => {
    let at = await top(el);
    await expect
      .poll(async () => {
        await el.page().waitForTimeout(250);
        const was = at;
        at = await top(el);
        return at === was;
      })
      .toBe(true);
    return at;
  };
  /** What marks the way that was published, in the part in Account and on the card: the control that begins installing. */
  const WAYS = [
    ["no `way`, the shortcut that saves by itself", {}, "install-main"],
    ["\"web\"", { way: "web" }, "install-main"],
    ["\"paste\"", { way: "paste" }, "install-code-copy"],
    ["\"connect\"", { way: "connect" }, "install-connect-add"],
  ] as const;

  for (const [what, set] of NOT_READ) {
    test(`what the site published could not be read (${what}): Today has no card, says nothing and has nothing that installs; in front for ten minutes it asks nothing; back at the front it asks once more, and read then, the card is drawn as what was published asks, under the list`, async ({ page }) => {
      const n = askings(page);
      await page.clock.install();
      await set(page);
      await signIn(page);
      await todayShown(page);
      await expect(firstRow(page)).toBeVisible();
      await answered(page, n);
      await expect(card(page)).toHaveCount(0);
      await nothingInstalls(page);
      // Today says nothing of it: no sentence, no button, nothing red, no room kept.
      await expect(page.getByTestId("install-unread")).toHaveCount(0);
      await expect(page.getByTestId("install-reading")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(SENTENCE);
      await expect(page.locator(".page.today")).not.toContainText("安装");
      await expect(page.locator(".page.today [role='alert']")).toHaveCount(0);
      // The page stays in front: nothing asks.
      const asked = n.asked;
      await page.clock.runFor(10 * 60000);
      expect(n.asked).toBe(asked);
      // Back at the front and still not to be read: asked once, and nothing is drawn.
      await comeBack(page);
      await answered(page, n, asked + 1);
      await expect(card(page)).toHaveCount(0);
      await nothingInstalls(page);
      // Back at the front once more, and this time the file is there: the card as it has always been for it.
      const at = await settledTop(firstRow(page));
      await nowRead(page);
      await comeBack(page);
      await answered(page, n, asked + 2);
      await expect(card(page).locator(".install-title")).toHaveText(TITLE);
      await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
      await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
      // It stands under the list, and the first item is where it was.
      expect(await top(card(page))).toBeGreaterThan(await top(firstRow(page)));
      expect(await top(firstRow(page))).toBe(at);
      // Read: asked once more at each coming back (web#444), and the card is as it was; never while the page stays in front.
      for (let i = 1; i <= 3; i++) {
        await comeBack(page);
        await answered(page, n, asked + 2 + i);
        await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
      }
      await page.clock.runFor(10 * 60000);
      expect(n.asked).toBe(asked + 5);
    });

    test(`what the site published could not be read (${what}): Account has the part's heading, one sentence and "try again", and nothing that installs; in front for ten minutes it asks nothing; back at the front it asks once more, and read then, the part is what was published asks for`, async ({ page }) => {
      const n = askings(page);
      await page.clock.install();
      await set(page);
      await signIn(page);
      await page.goto("/account");
      await expect(part(page).getByTestId("install-unread-say")).toHaveText(SENTENCE);
      await answered(page, n);
      const retry = part(page).getByTestId("install-unread-retry");
      await expect(retry).toHaveText("再试一次");
      await expect(retry).toBeEnabled();
      // The whole of the part: the heading as ever, the sentence, the button. One thing in it can be pressed.
      expect(await said(part(page))).toBe(`安装到手机${SENTENCE}再试一次`.replace(/\s+/g, ""));
      await expect(part(page).locator("a, button, summary, details")).toHaveCount(1);
      await nothingInstalls(page);
      for (const id of ["install-help", "install-have-it", "install-asks", "install-code-pitch", "install-ready", "install-reading"]) await expect(part(page).getByTestId(id)).toHaveCount(0);
      await expect(part(page)).not.toContainText(PITCH);
      await expect(part(page)).not.toContainText("装不上");
      await expect(part(page)).not.toContainText("下载安装文件");
      // Nothing red, and no notice.
      await expect(part(page).locator(".bad, [role='alert']")).toHaveCount(0);
      expect(await saidSentence(page).count()).toBe(0);
      // The button is the part's large one, as high as the install button whose place it stands in.
      expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(52);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      // The page stays in front: nothing asks.
      const asked = n.asked;
      await page.clock.runFor(10 * 60000);
      expect(n.asked).toBe(asked);
      // Back at the front and still not to be read: asked once, and the sentence and the button are as they were.
      await comeBack(page);
      await answered(page, n, asked + 1);
      expect(await said(part(page))).toBe(`安装到手机${SENTENCE}再试一次`.replace(/\s+/g, ""));
      await nothingInstalls(page);
      // Back at the front once more, and the file is there: the part of the shortcut that was published.
      await nowRead(page, { way: "connect" });
      await comeBack(page);
      await answered(page, n, asked + 2);
      await expect(part(page).getByTestId("install-connect-add")).toBeVisible();
      await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
      // Read: asked once more at each coming back (web#444), and the part is as it was; never while the page stays in front.
      for (let i = 1; i <= 3; i++) {
        await comeBack(page);
        await answered(page, n, asked + 2 + i);
        await expect(part(page).getByTestId("install-connect-add")).toBeVisible();
        await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
      }
      await page.clock.runFor(10 * 60000);
      expect(n.asked).toBe(asked + 5);
    });

    test(`the install button was pressed, and the page is loaded anew while what the site published cannot be read (${what}): the card has its heading, what to do next and the way to put it away, and nothing that installs; after a minute in front the same three under the late heading; read at a coming back, it is at once the card of what was published`, async ({ page, request }) => {
      const n = askings(page);
      await page.clock.install();
      await signIn(page);
      await press(page);
      await nowNotRead(page, set);
      await page.reload();
      await todayShown(page);
      const c = card(page);
      await expect(c).toHaveAttribute("data-published", "unread");
      await expect(c).toHaveAttribute("data-step", "install");
      await expect(c.locator(".install-title")).toHaveText("装好后，去存第一条");
      await expect(c.getByTestId("install-next")).toHaveText(NEXT);
      await expect(c.getByTestId("install-close")).toHaveText("以后再说");
      // Only those three, and the one thing that can be pressed is the way to put the card away.
      expect(await said(c)).toBe(`装好后，去存第一条${NEXT}以后再说`.replace(/\s+/g, ""));
      await expect(c.locator("a, button, summary, details")).toHaveCount(1);
      await nothingInstalls(page);
      for (const id of ["install-main", "install-help", "install-again", "install-try", "install-try-back", "install-have-it", "install-asks", "install-late-carry-on", "install-late-several", "install-unread"]) await expect(c.getByTestId(id)).toHaveCount(0);
      await expect(c).not.toContainText(TRY);
      expect(await sharedSoFar(page)).toEqual([]);
      // A minute in front with nothing seen: the late heading and "got it", the same sentence, and still nothing else.
      await answered(page, n);
      const asked = n.asked;
      await page.clock.runFor(70000);
      await expect(c.locator(".install-title")).toHaveText("装好了吗？现在去存第一条");
      await expect(c.getByTestId("install-late")).toHaveText(NEXT);
      await expect(c.getByTestId("install-close")).toHaveText("知道了");
      expect(await said(c)).toBe(`装好了吗？现在去存第一条${NEXT}知道了`.replace(/\s+/g, ""));
      await expect(c.locator("a, button, summary, details")).toHaveCount(1);
      await nothingInstalls(page);
      await expect(c).toHaveAttribute("data-published", "unread");
      // Nothing was asked in that minute.
      expect(n.asked).toBe(asked);
      // Back at the front, and the file is there: the late card of the shortcut that saves by itself, as it always was.
      await nowRead(page);
      await comeBack(page);
      await expect(c.getByTestId("install-late-carry-on")).toHaveText(CARRY_ON);
      await expect(c.getByTestId("install-late")).toHaveText(NEXT);
      await expect(c.getByTestId("install-again")).toHaveText(AGAIN);
      expect(await c.getAttribute("data-published")).toBeNull();
      expect(n.asked).toBe(asked + 1);
      // It still finds what comes in afterwards.
      const id = await saveOne(page, request);
      await comeBack(page);
      await expect(moment(page).getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
    });

    test(`the note under an old shortcut's share is not drawn where what the site published cannot be read (${what}): its button installs; read at a coming back, it is there`, async ({ page }) => {
      const n = askings(page);
      await set(page);
      await signIn(page, `/share?url=${encodeURIComponent("https://example.org/shared-by-the-old-one")}`);
      await expect(page.getByTestId("share-result")).toHaveText("已存入。");
      await answered(page, n);
      await expect(page.getByTestId("old-shortcut")).toHaveCount(0);
      await nothingInstalls(page);
      await expect(page.locator("body")).not.toContainText("更省事");
      await expect(page.locator("body")).not.toContainText(SENTENCE);
      // Not counted as shown: it is there the full number of times once the site can be read.
      expect(await page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBeNull();
      await nowRead(page);
      await comeBack(page);
      await expect(page.getByTestId("old-shortcut").locator("p").first()).toHaveText("有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。");
      await expect(page.getByTestId("old-shortcut-install")).toHaveAttribute("data-way", "download");
    });
  }

  test("\"try again\" in Account asks the site again: while it is asked the button is greyed and says the same; still not read, in each of the three ways, the sentence and the button stay, with nothing red and no notice; read, the part is at once what was published asks for, and the page was not loaded anew", async ({ page }) => {
    const n = askings(page);
    await nowNotRead(page);
    await signIn(page);
    await page.goto("/account");
    const retry = part(page).getByTestId("install-unread-retry");
    await expect(retry).toBeEnabled();
    await answered(page, n);
    await page.evaluate(() => void ((window as unknown as { __same?: boolean }).__same = true));
    // The site is slow this time: its answer is held.
    const letGo = await nowHeld(page, null);
    let asked = n.asked;
    await retry.click();
    await expect(retry).toBeDisabled();
    await expect(retry).toHaveText("再试一次");
    expect(await retry.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
    await expect(part(page).getByTestId("install-unread-say")).toHaveText(SENTENCE);
    await nothingInstalls(page);
    expect(n.asked).toBe(++asked);
    // Still not read: the two are as they were, and the button can be pressed again.
    letGo();
    await answered(page, n, asked);
    await expect(retry).toBeEnabled();
    expect(await said(part(page))).toBe(`安装到手机${SENTENCE}再试一次`.replace(/\s+/g, ""));
    await expect(part(page).locator(".bad, [role='alert']")).toHaveCount(0);
    expect(await saidSentence(page).count()).toBe(0);
    for (const [, set] of NOT_READ) {
      await nowNotRead(page, set);
      await retry.click();
      await answered(page, n, ++asked);
      await expect(retry).toBeEnabled();
      expect(await said(part(page))).toBe(`安装到手机${SENTENCE}再试一次`.replace(/\s+/g, ""));
      await expect(part(page).locator(".bad, [role='alert']")).toHaveCount(0);
      expect(await saidSentence(page).count()).toBe(0);
      await nothingInstalls(page);
    }
    // Read: the part of the shortcut that was published, at this press.
    await nowRead(page, { way: "connect" });
    await retry.click();
    await expect(part(page).getByTestId("install-connect-add")).toBeVisible();
    await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
    expect(n.asked).toBe(++asked);
    expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true);
    await shot(page, "account-iphone-unread-retried-read-connect");
  });

  for (const [name, change, begins] of WAYS) {
    test(`read after "try again" (${name}): the part in Account is the very part of a visit that read the file at once, and Today, come to after it, has that way's card`, async ({ page }) => {
      // A visit that reads the file at once: what the part is then.
      await nowRead(page, change);
      await signIn(page);
      await page.goto("/account");
      await expect(part(page).getByTestId(begins)).toBeVisible();
      const whole = await part(page).evaluate((el) => el.innerHTML);
      // A visit that cannot read it, until "try again" does.
      await nowNotRead(page);
      await page.goto("/account");
      await expect(part(page).getByTestId("install-unread-retry")).toBeEnabled();
      await nothingInstalls(page);
      await nowRead(page, change);
      await part(page).getByTestId("install-unread-retry").click();
      await expect(part(page).getByTestId(begins)).toBeVisible();
      await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
      expect(await part(page).evaluate((el) => el.innerHTML)).toBe(whole);
      // Today, come to by the row at the foot: the card is there with the list, by what was read.
      await page.locator('.nav a[data-entry="today"]').click();
      await todayShown(page);
      await expect(card(page).getByTestId(begins)).toBeVisible();
      await expect(card(page)).toHaveAttribute("data-step", "install");
      expect(await card(page).getAttribute("data-published")).toBeNull();
    });
  }

  for (const [comes, change] of [["cannot be read", null], ["is the file", {}]] as const) {
    test(`Account while the site is still being asked: the heading alone, and under it the room of one button, kept empty; no sentence and no greyed button; the answer, which ${comes}, begins where the room was, and its button is as high as the room`, async ({ page }) => {
      const letGo = await nowHeld(page, change);
      await signIn(page);
      await page.goto("/account");
      const room = part(page).getByTestId("install-reading");
      await expect(room).toHaveCount(1);
      expect(await said(part(page))).toBe("安装到手机");
      await expect(part(page).locator("a, button, summary, details, p")).toHaveCount(0);
      await nothingInstalls(page);
      await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
      const box = (await room.boundingBox())!;
      expect(box.height).toBe(52);
      expect(await room.evaluate((el) => (el as HTMLElement).innerText)).toBe("");
      // It stays so for as long as the answer is on its way.
      await page.waitForTimeout(500);
      await expect(room).toHaveCount(1);
      await expect(part(page).locator("a, button, summary, details, p")).toHaveCount(0);
      if (!change) await shot(page, "account-iphone-reading");
      letGo();
      const first = part(page).getByTestId(change ? "install-main" : "install-unread-say");
      await expect(first).toBeVisible();
      await expect(room).toHaveCount(0);
      const button = part(page).getByTestId(change ? "install-main" : "install-unread-retry");
      expect((await button.boundingBox())!.height).toBe(52);
      // What stands first in the part stands where the room began.
      expect(await top(part(page).locator(":scope > :nth-child(2)"))).toBe(box.y);
    });
  }

  test("this phone has it, and what the site published cannot be read: Account says it has it, as ever; inside \"having trouble?\" the sentence and \"try again\" stand where the line that installs again was, small, and the way to tell us stays; read at a press, the fold is the one it always was", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await nowNotRead(page);
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveCount(0);
    await page.goto("/account");
    await expect(part(page).getByTestId("install-ready")).toContainText("这部手机已经装好，不用再装。");
    const fold = part(page).getByTestId("install-help");
    await expect(fold.locator("summary")).toHaveText("遇到问题？");
    await expect(fold).not.toHaveAttribute("open", "");
    await nothingInstalls(page);
    await fold.locator("summary").click();
    await expect(fold.getByTestId("install-unread-say")).toHaveText(SENTENCE);
    const retry = fold.getByTestId("install-unread-retry");
    await expect(retry).toHaveText("再试一次");
    await expect(fold.getByTestId("install-ready-more")).toHaveText(READY_MORE);
    expect(await said(fold)).toBe(`遇到问题？${SENTENCE}再试一次${READY_MORE}`.replace(/\s+/g, ""));
    // Small, as the fold's other lines; and nothing in it installs.
    expect(await fontSize(fold.getByTestId("install-unread-say"))).toBeLessThan(16);
    expect((await retry.boundingBox())!.height).toBeLessThan(52);
    await expect(part(page)).not.toContainText(REINSTALL);
    await nothingInstalls(page);
    await shot(page, "account-iphone-ready-unread-fold");
    // Read at a press: the line that installs again is back, in the fold as it always was.
    await nowRead(page);
    await retry.click();
    await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
    await part(page).getByTestId("install-help").locator("summary").click();
    await expect(part(page).getByTestId("install-reinstall")).toHaveText(REINSTALL);
    await expect(part(page).getByTestId("install-ready")).toContainText("这部手机已经装好，不用再装。");
  });

  test("read once, the site is asked again at each coming back, and whatever becomes of it then takes nothing away (web#444): it fails from then on, the install button is pressed and the page comes back to the front, and the card is the second step as ever", async ({ page }) => {
    const n = askings(page);
    await signIn(page);
    await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
    await answered(page, n);
    let asked = n.asked;
    await nowNotRead(page);
    await press(page);
    await comeBack(page);
    await answered(page, n, ++asked);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await expect(card(page).getByTestId("install-try")).toHaveText(TRY);
    for (let i = 0; i < 3; i++) {
      await comeBack(page);
      await answered(page, n, ++asked);
    }
    await expect(card(page)).toHaveAttribute("data-step", "try");
    await expect(page.getByTestId("install-unread")).toHaveCount(0);
    expect(await card(page).getAttribute("data-published")).toBeNull();
    // One request for one coming back, and none while the page stays where it is.
    await nothingAskedSince(page, n, asked);
  });

  // web#444. What the site published was read once and kept to the visit's end: a page opened while the site published
  // the shortcut that saves through the web page went on drawing that one's plain download after the site had changed
  // to the shortcut that takes a save code, and the download then fetched the new shortcut with no code handed over.
  // Now the site is asked once more each time the page comes back to the front, also where the file was read. Read, the
  // entry is drawn by the answer. The same file again changes nothing on the page. Not read (the three ways, or no
  // answer within five seconds) while a file was read: what was read stays and nothing on the page changes (KE v2 cto,
  // 2026-12-17: someone comes back to the page at every step of installing); the next coming back asks again. The
  // links that fetch the shortcut are plain links as before: no press is waited on. Nothing here presses a button
  // that hands the save code over: the case of someone halfway through those steps is in install-connect.spec.ts.
  /** Every element of a part is given a mark of the case's own, by its place: found there again, it is the very element, not one drawn in its place. */
  const mark = (el: Locator) => el.evaluate((root) => [root, ...root.querySelectorAll("*")].map((e, i) => ((e as unknown as { __was?: number }).__was = i)).length);
  /** How many elements the part has now, and how many of them are the marked ones, each still in its place. */
  const kept = (el: Locator) =>
    el.evaluate((root) => {
      const now = [root, ...root.querySelectorAll("*")];
      return { all: now.length, same: now.filter((e, i) => (e as unknown as { __was?: number }).__was === i).length };
    });
  /** What fetches the shortcut by a plain link: the download, in any of its places. */
  const PLAIN = 'a[download], a[href$=".shortcut"], [data-way="download"]';
  /** The part of the shortcut that takes its save code by itself: its steps, and the button that asks for the code before anything is fetched. */
  const connectDrawn = async (entry: Locator) => {
    await expect(entry.locator('[data-testid="install-code"][data-way="connect"]')).toBeVisible();
    await expect(entry.getByTestId("install-connect-add")).toBeVisible();
    await expect(entry.getByTestId("install-main")).toHaveCount(0);
    await expect(entry.page().locator(PLAIN)).toHaveCount(0);
  };
  /** The part of the shortcut that saves through the web page: its button is the plain download. */
  const webDrawn = async (entry: Locator) => {
    await expect(entry.getByTestId("install-main")).toHaveAttribute("data-way", "download");
    await expect(entry.getByTestId("install-main")).toHaveAttribute("download", `${NAME}.shortcut`);
    await expect(entry.locator('[data-way="connect"]')).toHaveCount(0);
    await expect(entry.getByTestId("install-unread")).toHaveCount(0);
  };
  /** From now on the site gives no answer at all. */
  const nowSilent = async (page: Page) => {
    await page.unroute("**/ios/latest.json");
    await page.route("**/ios/latest.json", () => new Promise<void>(() => {}));
  };
  const sameLoad = {
    note: (page: Page) => page.evaluate(() => void ((window as unknown as { __same?: boolean }).__same = true)),
    still: (page: Page) => page.evaluate(() => (window as unknown as { __same?: boolean }).__same),
  };
  /**
   * How many requests one coming back makes while a file is read and the site cannot be read in the way named: a
   * request that itself failed is sent once more at once; an answer of any kind is not asked for a second time.
   */
  const sentFor = (what: string) => (what === NOT_READ[0][0] ? 2 : 1);
  const PLACES = [
    ["Today's card", "/", (page: Page) => card(page)],
    ["the part in Account", "/account", (page: Page) => part(page)],
  ] as const;

  for (const [where, path, entryOf] of PLACES) {
    test(`a page opened while the site published the shortcut that saves through the web page; the site changes to the one that takes its save code by itself, and the page comes back to the front: ${where} is that one's, the plain download is gone, and the page was not loaded anew`, async ({ page }) => {
      const n = askings(page);
      await nowRead(page, { way: "web" });
      await signIn(page, path);
      const entry = entryOf(page);
      await webDrawn(entry);
      await answered(page, n);
      const asked = n.asked;
      await sameLoad.note(page);
      // The site changes what it publishes. The page stays in front: it asks nothing, and is drawn as it was.
      await nowRead(page, { way: "connect" });
      await nothingAskedSince(page, n, asked);
      await webDrawn(entry);
      // Back at the front: asked once, and the entry is drawn by the answer.
      await comeBack(page);
      await answered(page, n, asked + 1);
      await connectDrawn(entry);
      expect(await sameLoad.still(page)).toBe(true);
      // And back again: asked once more, the same file, and the part is the very one that was drawn.
      const all = await mark(entry);
      await comeBack(page);
      await answered(page, n, asked + 2);
      expect(await kept(entry)).toEqual({ all, same: all });
      await connectDrawn(entry);
    });

    test(`the same file at every coming back changes nothing in ${where}: the install button was pressed and the fold opened by it; three times back at the front, one request each, and every element is the one that was there, the fold still open`, async ({ page }) => {
      const n = askings(page);
      await nowRead(page, { way: "web" });
      await signIn(page, path);
      const entry = entryOf(page);
      await webDrawn(entry);
      await Promise.all([page.waitForEvent("download"), entry.getByTestId("install-main").click()]);
      // The press left the owner on the page: the fold opened by itself, and says where the downloaded file is.
      await expect(entry.getByTestId("install-help")).toHaveAttribute("open", "");
      await expect(entry.getByTestId("install-help-tap")).toContainText(TAP_ONLY);
      await answered(page, n);
      let asked = n.asked;
      // The first coming back after a press is where the card may still be drawn anew for the press itself: marked after it.
      await comeBack(page);
      await answered(page, n, ++asked);
      await expect(entry.getByTestId("install-help")).toHaveAttribute("open", "");
      const all = await mark(entry);
      const whole = await entry.evaluate((el) => el.innerHTML);
      for (let i = 0; i < 3; i++) {
        await comeBack(page);
        await answered(page, n, ++asked);
        expect(await kept(entry)).toEqual({ all, same: all });
        expect(await entry.evaluate((el) => el.innerHTML)).toBe(whole);
        await expect(entry.getByTestId("install-help")).toHaveAttribute("open", "");
      }
      await webDrawn(entry);
    });
  }

  for (const [what, set] of NOT_READ) {
    test(`back at the front while the site cannot be read (${what}), on a page that has read the file: what was read stays, and Today's card is the very card that was there, its fold still open; nothing says "not read"; at the next coming back the file is there, another one, and the card is drawn by it`, async ({ page }) => {
      const n = askings(page);
      await nowRead(page, { way: "web" });
      await signIn(page);
      await webDrawn(card(page));
      await answered(page, n);
      let asked = n.asked;
      await help(page).locator("summary").click();
      await expect(help(page)).toHaveAttribute("open", "");
      const all = await mark(card(page));
      const whole = await card(page).evaluate((el) => el.innerHTML);
      await nowNotRead(page, set);
      for (let i = 0; i < 2; i++) {
        await comeBack(page);
        await answered(page, n, (asked += sentFor(what)));
        expect(await kept(card(page))).toEqual({ all, same: all });
        expect(await card(page).evaluate((el) => el.innerHTML)).toBe(whole);
        await expect(help(page)).toHaveAttribute("open", "");
        await webDrawn(card(page));
        expect(await card(page).getAttribute("data-published")).toBeNull();
        await expect(page.locator("body")).not.toContainText(SENTENCE);
      }
      // The site is back, and publishes the other shortcut by now: seen at this coming back.
      await nowRead(page, { way: "connect" });
      await comeBack(page);
      await answered(page, n, ++asked);
      await connectDrawn(card(page));
    });

    test(`back at the front while the site cannot be read (${what}), on a page that has read the file of the shortcut that takes its save code by itself: the part in Account is the very part that was there, with its steps and its fold still open, and no "try again"; at the next coming back the file is read again and nothing has changed`, async ({ page }) => {
      const n = askings(page);
      await nowRead(page, { way: "connect" });
      await signIn(page, "/account");
      await connectDrawn(part(page));
      await answered(page, n);
      let asked = n.asked;
      await part(page).getByTestId("install-help").locator("summary").click();
      await expect(part(page).getByTestId("install-help")).toHaveAttribute("open", "");
      const all = await mark(part(page));
      const whole = await part(page).evaluate((el) => el.innerHTML);
      await nowNotRead(page, set);
      for (let i = 0; i < 2; i++) {
        await comeBack(page);
        await answered(page, n, (asked += sentFor(what)));
        expect(await kept(part(page))).toEqual({ all, same: all });
        expect(await part(page).evaluate((el) => el.innerHTML)).toBe(whole);
        await expect(part(page).getByTestId("install-unread")).toHaveCount(0);
        await expect(part(page).getByTestId("install-reading")).toHaveCount(0);
        await connectDrawn(part(page));
      }
      await nowRead(page, { way: "connect" });
      await comeBack(page);
      await answered(page, n, ++asked);
      expect(await kept(part(page))).toEqual({ all, same: all });
      expect(await part(page).evaluate((el) => el.innerHTML)).toBe(whole);
    });
  }

  test("back at the front and the site gives no answer: for five seconds it is waited for, with the card as it was; then the asking is given up and its request dropped, and the card is still the very card that was there; the next coming back asks anew and is drawn by what it reads", async ({ page }) => {
    const n = askings(page);
    await page.clock.install();
    await nowRead(page, { way: "web" });
    await signIn(page);
    await webDrawn(card(page));
    await answered(page, n);
    const asked = n.asked;
    await help(page).locator("summary").click();
    await expect(help(page)).toHaveAttribute("open", "");
    const all = await mark(card(page));
    await nowSilent(page);
    await comeBack(page);
    await expect.poll(() => n.asked).toBe(asked + 1);
    // Three seconds on: still waited for, nothing given up, nothing drawn anew.
    await page.clock.runFor(3000);
    expect(n.ended).toBe(asked);
    expect(await kept(card(page))).toEqual({ all, same: all });
    await webDrawn(card(page));
    // Past five: given up. What was read stays; no "not read", no greyed button, the fold as it was.
    await page.clock.runFor(2500);
    await answered(page, n, asked + 1);
    expect(await kept(card(page))).toEqual({ all, same: all });
    await expect(help(page)).toHaveAttribute("open", "");
    await webDrawn(card(page));
    await expect(page.locator("body")).not.toContainText(SENTENCE);
    // In front for ten minutes after that: nothing asks.
    await page.clock.runFor(10 * 60000);
    expect(n.asked).toBe(asked + 1);
    // The next coming back does not wait behind the request that never ended.
    await nowRead(page, { way: "connect" });
    await comeBack(page);
    await answered(page, n, asked + 2);
    await connectDrawn(card(page));
  });

  test("back at the front and the request for the file fails once: it is sent once more at once, and Today's card is drawn by what the second one reads, at that same coming back; two requests, and none after", async ({ page }) => {
    const n = askings(page);
    await nowRead(page, { way: "web" });
    await signIn(page);
    await webDrawn(card(page));
    await answered(page, n);
    const asked = n.asked;
    // From now on the site has the other shortcut's file, and the first request for it fails on the way.
    await nowRead(page, { way: "connect" });
    let sent = 0;
    await page.route("**/ios/latest.json", (route) => (sent++ ? route.fallback() : route.abort("failed")));
    await comeBack(page);
    await answered(page, n, asked + 2);
    await connectDrawn(card(page));
    await nothingAskedSince(page, n, asked + 2);
  });

  test("gone to another page of the app while the asking of a coming back is still on its way: the part there (Settings, where a device that manages the account has its Account) did not ask, is drawn by what the visit has read, and follows the answer when it comes; Today, gone back to, has it too; one request for all of it", async ({ page }) => {
    const n = askings(page);
    await nowRead(page, { way: "web" });
    await signIn(page);
    await webDrawn(card(page));
    await answered(page, n);
    const asked = n.asked;
    await sameLoad.note(page);
    const letGo = await nowHeld(page, { way: "connect" });
    await comeBack(page);
    await expect.poll(() => n.asked).toBe(asked + 1);
    // On its way: the card is as it was.
    await webDrawn(card(page));
    // By the row at the foot and the tab of Settings: no page is loaded, and no coming back is reported.
    await page.locator('.nav a[data-entry="assistants"]').click();
    await page.locator('nav.tabs a[href="/assistants/account"]').click();
    await expect(page.locator(".page.today")).toHaveCount(0);
    await webDrawn(part(page));
    expect(n.asked).toBe(asked + 1);
    letGo();
    await answered(page, n, asked + 1);
    await connectDrawn(part(page));
    await page.locator('.nav a[data-entry="today"]').click();
    await todayShown(page);
    await connectDrawn(card(page));
    expect(n.asked).toBe(asked + 1);
    expect(await sameLoad.still(page)).toBe(true);
  });

  test("the page under an old shortcut's share, opened while the site published the shortcut that saves through the web page: no note; the site changes to the one that takes its save code by itself, and back at the front the note is there, counted once", async ({ page }) => {
    const n = askings(page);
    await nowRead(page, { way: "web" });
    await signIn(page, `/share?url=${encodeURIComponent("https://example.org/shared-by-the-old-one")}`);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await answered(page, n);
    const asked = n.asked;
    await expect(page.getByTestId("old-shortcut")).toHaveCount(0);
    await nothingInstalls(page);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBeNull();
    await nowRead(page, { way: "connect" });
    await comeBack(page);
    await answered(page, n, asked + 1);
    // What its button does there is the note's own matter (web#438): here, only that it is drawn by the new reading.
    await expect(page.getByTestId("old-shortcut")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBe("1");
  });

  // An answer that comes after Today's list is on the page (web#429). The card that asks someone to install is not put
  // in then: it is drawn the next time Today is come to, or the page comes back to the front. With items on the list
  // it would stand under them and move none; with an empty list it would stand above the sentence of an empty day
  // and push it down. Someone who pressed the install button is waiting for what comes next: their card is drawn the
  // moment the answer comes, and comes in as the rows of a list do (user experience, web#429, 2026-12-17).
  /** Every card put on the page from now on is noted as it is put there: its classes, its place in a row of rows, how it comes in. */
  const noteCards = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __cards: unknown[] };
      w.__cards = [];
      new MutationObserver((records) => {
        for (const r of records) {
          for (const added of r.addedNodes) {
            if (!(added instanceof HTMLElement)) continue;
            // The card itself, or what was put on the page with the card inside it.
            for (const node of added.matches("[data-testid='install-card']") ? [added] : [...added.querySelectorAll<HTMLElement>("[data-testid='install-card']")]) {
              const s = getComputedStyle(node);
              w.__cards.push({ enters: node.classList.contains("enters"), i: node.style.getPropertyValue("--i").trim(), animation: s.animationName, lasts: s.animationDuration, step: node.dataset.step, published: node.dataset.published ?? "read" });
            }
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
  const cardsNoted = (page: Page) => page.evaluate(() => (window as unknown as { __cards: unknown[] }).__cards);

  test("the site's answer comes after Today's list is on the page, with items on the list: the card that asks to install is not put in this time, and the first item stays where it is; nothing is asked meanwhile; Today come to again by the row at the foot has the card, under the list", async ({ page }) => {
    const n = askings(page);
    const letGo = await nowHeld(page);
    await signIn(page);
    await todayShown(page);
    const at = await settledTop(firstRow(page));
    await expect(card(page)).toHaveCount(0);
    letGo();
    await answered(page, n);
    await expect(card(page)).toHaveCount(0);
    await nothingInstalls(page);
    expect(await top(firstRow(page))).toBe(at);
    const asked = n.asked;
    // Gone to another page of the app and back to Today: the card is there, and the first item where it was.
    await page.locator('.nav a[data-entry="notes"]').click();
    await expect(page.locator(".page.today")).toHaveCount(0);
    await page.locator('.nav a[data-entry="today"]').click();
    await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
    await expect(firstRow(page)).toBeVisible();
    expect(await settledTop(firstRow(page))).toBe(at);
    expect(await top(card(page))).toBeGreaterThan(await top(firstRow(page)));
    expect(n.asked).toBe(asked);
  });

  test("the site's answer comes after Today's list is on the page, with items on the list: back at the front, the card that was held back is there, under the list, and the first item has not moved", async ({ page }) => {
    const n = askings(page);
    const letGo = await nowHeld(page);
    await signIn(page);
    await todayShown(page);
    const at = await settledTop(firstRow(page));
    letGo();
    await answered(page, n);
    await expect(card(page)).toHaveCount(0);
    expect(await top(firstRow(page))).toBe(at);
    const asked = n.asked;
    await comeBack(page);
    await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
    expect(await settledTop(firstRow(page))).toBe(at);
    expect(await top(card(page))).toBeGreaterThan(await top(firstRow(page)));
    // The coming back asked once more, though the file was read (web#444): the same file, and the card and the first item are where they were.
    await answered(page, n, asked + 1);
    await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
    expect(await top(firstRow(page))).toBe(at);
    expect(await top(card(page))).toBeGreaterThan(await top(firstRow(page)));
  });

  test("the site's answer comes after an empty Today is on the page: the card that asks to install is not put in above the sentence of an empty day, which stays where it is; back at the front the card is there, above it", async ({ page, request }) => {
    const n = askings(page);
    await signIn(page);
    await todayShown(page);
    await emptyTodayList(page, request);
    const letGo = await nowHeld(page);
    await page.reload();
    const empty = page.locator(".page.today [data-testid='today-empty']");
    await expect(empty).toBeVisible();
    const at = await settledTop(empty);
    await expect(card(page)).toHaveCount(0);
    letGo();
    await answered(page, n);
    await expect(card(page)).toHaveCount(0);
    expect(await top(empty)).toBe(at);
    await comeBack(page);
    await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
    expect(await top(card(page))).toBeLessThan(await top(empty));
  });

  for (const motion of ["with motion", "with less motion asked for"] as const) {
    test(`the site's answer comes after Today's list is on the page, to someone who pressed the install button (${motion}): their card is drawn the moment the answer comes, ${motion === "with motion" ? "and comes in as a list's rows do, by the motion tokens" : "and is simply there: nothing moves"}; the mark of coming in is taken off when it is over`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion === "with motion" ? "no-preference" : "reduce" });
      const n = askings(page);
      await noteCards(page);
      await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
      const letGo = await nowHeld(page);
      await signIn(page);
      await todayShown(page);
      await expect(firstRow(page)).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      letGo();
      await answered(page, n);
      // The second step, as for anyone who pressed and is back; marked as coming in, first in its row.
      await expect(card(page)).toHaveAttribute("data-step", "try");
      expect(await cardsNoted(page)).toEqual([
        { enters: true, i: "0", animation: motion === "with motion" ? "ke-enter" : "none", lasts: motion === "with motion" ? "0.26s" : "0s", step: "try", published: "read" },
      ]);
      await expect(card(page)).not.toHaveClass(/enters/);
      expect(await card(page).evaluate((el) => (el as HTMLElement).style.getPropertyValue("--i"))).toBe("");
    });
  }

  test("the site's answer comes late and cannot be read, to someone who pressed the install button: the card with its heading, what to do next and the way to put it away is drawn then, and comes in the same way", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const n = askings(page);
    await noteCards(page);
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    const letGo = await nowHeld(page, null);
    await signIn(page);
    await todayShown(page);
    await expect(firstRow(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    letGo();
    await answered(page, n);
    await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
    expect(await cardsNoted(page)).toEqual([{ enters: true, i: "0", animation: "ke-enter", lasts: "0.26s", step: "install", published: "unread" }]);
    await nothingInstalls(page);
  });

  test("the site's answer is there before Today's list, to someone who pressed the install button: the card is there with the list, and is not marked as coming in", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await noteCards(page);
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await signIn(page);
    await todayShown(page);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    // One card is put on the page, the second step, and it does not come in. (Until web#471 the card of the first
    // step was put there before it, for the moment before the page had looked for what came in.)
    expect(await cardsNoted(page)).toEqual([{ enters: false, i: "", animation: "none", lasts: "0s", step: "try", published: "read" }]);
  });

  // web#471. A visit that has read the file knows it at the card's first drawing (web#428), and the file is asked for
  // before anything is drawn (`askAtStart`). So the card of someone who pressed the install button and is back was
  // drawn while the page did not yet know that they are back: for a frame it was the card they pressed, with the
  // install button in it, and then the second step. It was not so before web#436 (the card waited for the answer),
  // and it is not so where the answer comes after the card's first drawing.
  /** Every frame from now on is read as it is drawn: the step of the card on Today and whether the install button is in it. A run of like frames is one entry. */
  const readFrames = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __frames: { step: string | null; main: boolean }[] };
      w.__frames = [];
      const tick = () => {
        const c = document.querySelector<HTMLElement>("[data-testid='install-card']");
        const now = { step: c?.dataset.step ?? null, main: !!c?.querySelector("[data-testid='install-main']") };
        const last = w.__frames[w.__frames.length - 1];
        if (!last || last.step !== now.step || last.main !== now.main) w.__frames.push(now);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  /** What the frames with the card in them showed since the page was loaded, or since this was last asked; and the cards put on the page since then. */
  const seenSince = async (page: Page) => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
    return page.evaluate(() => {
      const w = window as unknown as { __frames: { step: string | null; main: boolean }[]; __cards: { step?: string }[] };
      const seen = { frames: w.__frames.filter((f) => f.step), cards: w.__cards.map((c) => c.step) };
      w.__frames = [];
      w.__cards = [];
      return seen;
    });
  };

  test("someone who pressed the install button and is back, the file read (web#471): the card is the second step from its first frame, at the first load after signing in, at a load anew and at Today come to again; no frame has the card of the first step or the install button, and no such card is put on the page", async ({ page }) => {
    await noteCards(page);
    await readFrames(page);
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    const SECOND = { frames: [{ step: "try", main: false }], cards: ["try"] };
    await signIn(page);
    await expect(card(page)).toHaveAttribute("data-step", "try");
    expect(await seenSince(page), "the first load after signing in").toEqual(SECOND);
    for (let i = 0; i < 3; i++) {
      await page.reload();
      await expect(card(page)).toHaveAttribute("data-step", "try");
      expect(await seenSince(page), `loaded anew, ${i + 1}`).toEqual(SECOND);
    }
    for (let i = 0; i < 3; i++) {
      await page.locator('.nav a[data-entry="notes"]').click();
      await expect(page.locator(".page.today")).toHaveCount(0);
      // What was read while Today left the page is not what is asked about: from here on, Today come to again.
      await seenSince(page);
      await page.locator('.nav a[data-entry="today"]').click();
      await expect(card(page)).toHaveAttribute("data-step", "try");
      expect(await seenSince(page), `Today come to again, ${i + 1}`).toEqual(SECOND);
    }
  });

  // web#482. The press is kept on the device, and a page does not listen for one made in another tab: it reads it the
  // next time it is drawn, and Today is drawn again by its clock every twenty seconds. A page on which the install
  // button was never pressed has not come back from anything, so the card it is then drawn is the first step's, the
  // same one the tab that pressed has while its owner is still reading: the heading says what to do once it is
  // installed, and the install button is there. The second step is for a page that came (back) to the front with a
  // press waited on. (Were the hook to begin as come back whenever the card is on, instead of when a press is waited
  // on at the first drawing, the clock alone would make this page's card the second step; no other case here saw that.)
  /** Whatever tells the page that it went behind something or came back is written down from now on, as it comes. */
  const noteFront = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __front: string[] };
      w.__front = [];
      document.addEventListener("visibilitychange", () => w.__front.push(`visibilitychange, ${document.visibilityState}`));
      // The window's own, not those of what is in it: `focus` and `blur` do not rise from a field to the window.
      for (const kind of ["pageshow", "pagehide", "focus", "blur"]) window.addEventListener(kind, () => w.__front.push(kind));
    });
  /** What told the page so since it was loaded, or since this was last asked. */
  const frontSince = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { __front: string[] };
      const told = w.__front;
      w.__front = [];
      return told;
    });
  /** The card on Today as it stands: its step, its heading, and which large button it has. */
  const cardNow = (page: Page) =>
    card(page).evaluate((c) => ({
      step: (c as HTMLElement).dataset.step,
      title: c.querySelector(".install-title")?.textContent,
      main: !!c.querySelector("[data-testid='install-main']"),
      try: !!c.querySelector("[data-testid='install-try']"),
    }));

  test("a page on which the install button was never pressed, the press made in another tab (web#482): drawn again by Today's clock and not come back to the front, its card is still the first step, with the install button and the heading of someone who pressed; come back to the front, it is the second step", async ({ page, baseURL }) => {
    await noteFront(page);
    await page.clock.install();
    await signIn(page);
    await expect(card(page)).toBeVisible();
    const FIRST = { step: "install", title: TITLE, main: true, try: false };
    expect(await cardNow(page)).toEqual(FIRST);
    // From here on nothing is to tell this page that it went behind something or came back.
    await frontSince(page);
    // Another tab of the same browser: the same device, signed in. What it asks for stays with this site.
    const other = await page.context().newPage();
    const asked: string[] = [];
    other.on("request", (r) => asked.push(r.url()));
    await publishedAs(other);
    await other.goto("/");
    const [file] = await Promise.all([other.waitForEvent("download"), card(other).getByTestId("install-main").click()]);
    const here = new URL(baseURL!).origin;
    expect(new URL(file.url()).origin).toBe(here);
    expect(asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).origin !== here)).toEqual([]);
    // The press is on the device, where this page reads it; the page has not been drawn since, and its card is as it was.
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(await cardNow(page)).toEqual(FIRST);
    // Today's clock draws the page again, and the card with it. What it then is is read once, not waited for: the
    // heading of someone who pressed, on the card of the first step.
    await page.clock.runFor(20000);
    await expect.poll(() => cardNow(page)).not.toEqual(FIRST);
    expect(await cardNow(page)).toEqual({ step: "install", title: "装好后，去存第一条", main: true, try: false });
    expect(await frontSince(page), "what told this page that it went behind something or came back").toEqual([]);
    // Come back to the front, it is where the tab that pressed is once its owner is back: the second step.
    await comeBack(page);
    await expect.poll(() => cardNow(page)).toEqual({ step: "try", title: TITLE, main: false, try: true });
  });

  test("in English: the sentence and \"Try again\" in Account, and the card of someone who pressed the install button and is back while the file cannot be read; \"Not now\" puts it away", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await press(page);
    await nowNotRead(page);
    await page.reload();
    await todayShown(page);
    const c = card(page);
    await expect(c).toHaveAttribute("data-published", "unread");
    expect(await said(c)).toBe("Once it’s installed, save your first oneIn any app, open the share menu and choose “存入 KeepEssence”. Once it’s saved, this page will tell you.Not now".replace(/\s+/g, ""));
    await nothingInstalls(page);
    await shot(page, "today-iphone-pressed-unread-en");
    await page.goto("/account");
    await expect(part(page).getByTestId("install-unread-say")).toHaveText(SENTENCE_EN);
    await expect(part(page).getByTestId("install-unread-retry")).toHaveText("Try again");
    expect(await said(part(page))).toBe(`Install on your phone${SENTENCE_EN}Try again`.replace(/\s+/g, ""));
    await nothingInstalls(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "account-iphone-unread-en");
    // The card is put away by its one control, as any card is.
    await page.goto("/");
    await card(page).getByTestId("install-close").click();
    await expect(card(page)).toHaveCount(0);
  });

  // Pictures of web#429 for user experience, taken only when a directory is named (SHOTS): the iPhone's screen
  // (390×844), both languages, light and dark. The numbers are the order of user experience's list.
  test.describe("pictures of what is drawn where what the site published cannot be read", () => {
    test.skip(!process.env.SHOTS, "only when a directory for pictures is named");
    test.use({ viewport: { width: 390, height: 844 } });
    for (const lang of ["zh", "en"] as const) {
      for (const scheme of ["light", "dark"] as const) {
        test(`${lang}, ${scheme}`, async ({ page, request }) => {
          test.setTimeout(120000);
          const pic = async (name: string, el?: Locator) => {
            if (el) await el.evaluate((e) => e.scrollIntoView({ block: "center" }));
            await page.screenshot({ path: `${process.env.SHOTS}/429-${name}-390x844-${lang}-${scheme}.png` });
          };
          if (lang === "en") await reset(request, { account_lang: "en" });
          await page.emulateMedia({ colorScheme: scheme });
          await page.clock.install();
          await signIn(page);
          await todayShown(page);
          // To compare with: a file that was read and names "connect". The part in Account, and the card on Today.
          await nowRead(page, { way: "connect" });
          await page.goto("/account");
          await expect(part(page).getByTestId("install-connect-add")).toBeVisible();
          await pic("6-account-read-connect", part(page));
          await page.goto("/");
          await expect(card(page).getByTestId("install-connect-add")).toBeVisible();
          await pic("6-today-read-connect", card(page));
          // Account, not read.
          await nowNotRead(page);
          await page.goto("/account");
          const retry = part(page).getByTestId("install-unread-retry");
          await expect(retry).toBeEnabled();
          await pic("1-account-unread", part(page));
          // "Try again" while the site is asked: greyed, the same word.
          const answer = await nowHeld(page, { way: "web" });
          await retry.click();
          await expect(retry).toBeDisabled();
          await pic("3-account-try-again-asking", part(page));
          // And read: the part of what the site publishes today, the shortcut that saves through the web page.
          answer();
          await expect(part(page).getByTestId("install-main")).toBeVisible();
          await pic("3-account-try-again-read-web", part(page));
          // Account while the site is still being asked.
          const letGo = await nowHeld(page, null);
          await page.goto("/account");
          await expect(part(page).getByTestId("install-reading")).toHaveCount(1);
          await pic("2-account-reading", part(page));
          letGo();
          await expect(part(page).getByTestId("install-unread-retry")).toBeEnabled();
          // Today, not read: no card. The top of the page, and the end of the list, where the card stands when there is one.
          await nowNotRead(page);
          await page.goto("/");
          await todayShown(page);
          await expect(firstRow(page)).toBeVisible();
          await allAnswered(page);
          await expect(card(page)).toHaveCount(0);
          await pic("4-today-unread-no-card");
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await pic("4-today-unread-no-card-end-of-the-list");
          // The install button was pressed, and the page is loaded anew while the file cannot be read.
          await nowRead(page);
          await page.reload();
          await press(page);
          await nowNotRead(page);
          await page.reload();
          await expect(card(page)).toHaveAttribute("data-published", "unread");
          await pic("5-today-pressed-unread", card(page));
          await page.clock.runFor(70000);
          await expect(card(page).getByTestId("install-late")).toBeVisible();
          await pic("5-today-pressed-unread-after-a-minute", card(page));
        });
      }
    }
  });

  for (const how of ["comes back to the front", "is loaded anew"] as const) {
    test(`what the site published was read and names a way the page does not know, the install button was pressed and the page ${how}: the second step is there, as for a file that names no way`, async ({ page }) => {
      await publishedAs(page, { way: "later" });
      await signIn(page);
      await expect(card(page).getByTestId("install-main")).toHaveAttribute("data-way", "download");
      await press(page);
      await backOnThePage(page, how);
      await expect(card(page)).toHaveAttribute("data-step", "try");
      await expect(card(page).getByTestId("install-try")).toHaveText(TRY);
      await expect(card(page).getByTestId("install-next")).toHaveCount(0);
    });
  }

  // web#236. Someone at the second step whose Shortcuts app does not have it presses "not installed yet?": what to do when
  // it cannot be installed is what they are after, so the first step comes back with its fold open, in one press. The
  // card stays where it was under their finger: the fold is not brought into view as it is after a download.
  test.describe("back at the first step from the second, by \"not installed yet?\"", () => {
    // The iPhone's own screen, and one so short that the open fold reaches past its lower edge: there a fold that is
    // brought into view moves the page.
    for (const [screen, height] of [["390×844", 844], ["a short screen", 420]] as const) {
      for (const published of ["the file", "Apple's share link"] as const) {
        test(`the fold "can't install it?" is open, with what to do in view; the card has not moved and the page was not loaded anew; the install button pressed again and back, it is the second step as before (${screen}, the site published ${published})`, async ({ page }) => {
          await page.setViewportSize({ width: 390, height });
          const icloud = published === "Apple's share link";
          if (icloud) await withIcloud(page);
          await signIn(page);
          await page.evaluate(() => void ((window as unknown as { same: number }).same = 1));
          // Where the site published Apple's link, the download is the one inside the fold: the way of web#236.
          const install = async () => {
            if (!icloud) return void (await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]));
            if (!(await help(page).evaluate((el) => (el as HTMLDetailsElement).open))) await help(page).locator("summary").click();
            await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-alt").click()]);
          };
          await install();
          await comeBack(page);
          await expect(card(page)).toHaveAttribute("data-step", "try");
          await expect(help(page)).toHaveCount(0);
          const back = card(page).getByTestId("install-try-back");
          // On the iPhone's screen the line is pressed as a finger does. On the short one the page stands where the download
          // left it (the fold was brought into view then), with the line on the screen: the press is handed to the line as
          // it is, since a press made the usual way here first moves the page to suit itself. That is the state in which a
          // browser that keeps what is below in place would move the card up by what it grew.
          if (height === 844) await back.click({ trial: true });
          else await expect(back).toBeInViewport({ ratio: 1 });
          const at = () => page.evaluate(() => ({ top: document.querySelector("[data-testid='install-card']")!.getBoundingClientRect().top, scroll: window.scrollY }));
          const before = await at();
          if (height === 844) await back.click();
          else await back.dispatchEvent("click");
          await expect(card(page)).toHaveAttribute("data-step", "install");
          // Open at once, with nothing pressed on the first step.
          await expect(help(page)).toHaveAttribute("open", "");
          await expect(tapPart(page).locator("p")).toBeVisible();
          await expect(tapPart(page).locator("p")).toHaveText(icloud ? TAP : TAP_ONLY);
          await expect(card(page).getByTestId("install-help-empty").locator("p")).toBeVisible();
          await expect(card(page).getByTestId("install-help-more")).toBeVisible();
          if (icloud) await expect(card(page).getByTestId("install-alt")).toBeVisible();
          // The first step's own words, with no way out added to it.
          await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
          await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
          // Two frames on, so that a page that was moved has moved.
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
          const after = await at();
          expect(Math.abs(after.top - before.top)).toBeLessThan(1);
          expect(after.scroll).toBe(before.scroll);
          expect(await page.evaluate(() => (window as unknown as { same?: number }).same)).toBe(1);
          if (height === 844) await shot(page, `today-iphone-back-from-try${icloud ? "-icloud" : ""}`);
          // Coming back without pressing the button leaves the first step, the fold still open.
          await comeBack(page);
          await expect(card(page)).toHaveAttribute("data-step", "install");
          await expect(help(page)).toHaveAttribute("open", "");
          // Pressed again and back: the second step, as it is.
          await install();
          await comeBack(page);
          await expect(card(page)).toHaveAttribute("data-step", "try");
          await expect(help(page)).toHaveCount(0);
          await expect(card(page).getByTestId("install-try-back")).toHaveText("快捷指令里还没有它？");
        });
      }
    }

    test("in English: the same fold, open", async ({ page, request }) => {
      await reset(request, { account_lang: "en" });
      await page.setViewportSize({ width: 390, height: 844 });
      await withIcloud(page);
      await signIn(page);
      await help(page).locator("summary").click();
      await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-alt").click()]);
      await comeBack(page);
      await card(page).getByTestId("install-try-back").click();
      await expect(help(page)).toHaveAttribute("open", "");
      await expect(tapPart(page).locator("p")).toBeVisible();
      await expect(card(page).getByTestId("install-help-more")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await shot(page, "today-iphone-back-from-try-icloud-en");
    });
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
    // The page that signs in is still of the manage tier, and it does ask for the devices (the line about the last save),
    // a moment after the sign-in form has gone. That one is waited for here, answered, so that it cannot be sent while the
    // count below is already running: everything counted is asked by a page of the read tier.
    const first = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices" && r.request().method() === "GET");
    await signIn(page);
    expect((await first).status()).toBe(200);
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
    await expect(card(page).getByTestId("install-help-empty").locator("h3")).toHaveText("Shortcuts opened, but didn’t ask to add anything");
    await expect(card(page).getByTestId("install-help-empty").locator("p")).toHaveText("First look in the list for a shortcut whose name starts with “存入 KeepEssence” (it may end in a number). If it’s there, it’s already installed, and there’s nothing more to do here. In any app, tap Share and choose it.");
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
    await expect(card(page).getByTestId("install-next")).toHaveText("In any app, open the share menu and choose “存入 KeepEssence”. Once it’s saved, this page will tell you.");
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

// web#438. Where the published shortcut is given a save code ("connect", "paste"), one put on the phone from the note
// under an old shortcut's share would come without its code. The note's button installs nothing there: it leads to
// the part in Account, which hands the code over. The words, and on which device the note is drawn, are user
// experience's (2026-12-17). The shortcut that saves by itself (no `way`) is installed from the note as ever.
test.describe("on an iPhone, under an old shortcut's share, where the published shortcut is given a save code (web#438)", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));
  test.beforeEach(({ page }) => entryOut(page));

  const SHARE = `/share?url=${encodeURIComponent("https://example.org/shared-by-the-old-one")}&title=${encodeURIComponent("An example page")}`;
  const shareOf = (n: number) => `/share?url=${encodeURIComponent(`https://example.org/shared-by-the-old-one-${n}`)}`;
  const OLD_SAID = "有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。";
  const OLD_SAID_EN = "There’s a quicker way to save now. Install it, and sharing saves right away. No need to open this page.";
  const GO = "去安装 ›";
  const GO_EN = "Set it up ›";
  const HINT = "下载完点地址栏旁的下载箭头，再点刚下载的那一个，选「添加快捷指令」。";
  const LANDS = "/assistants/account#install";
  /** The two ways a save code is given, each with what the part in Account then installs by (never pressed here). */
  const WAYS = [
    ["connect", "install-connect-add"],
    ["paste", "install-code-copy"],
  ] as const;
  /** Under the top of the screen by this much: `--ke-space-4`, the room the style sheet keeps above the part. */
  const ROOM = 16;

  const note = (page: Page) => page.getByTestId("old-shortcut");
  const go = (page: Page) => note(page).getByTestId("old-shortcut-go");
  const section = (page: Page) => page.getByTestId("install-section");
  const frames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
  const kept = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
  /** The saves the page asks of the core, counted from now on. */
  const saves = (page: Page) => {
    const n = { asked: 0 };
    page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/v1/items" && n.asked++));
    return n;
  };
  /** What the browser was handed to keep as a file, from now on. */
  const files = (page: Page) => {
    const names: string[] = [];
    page.on("download", (d) => void names.push(d.suggestedFilename()));
    return names;
  };
  /** The device is made one of another tier; the page learns it when it is next loaded. */
  const tierIs = async (page: Page, request: APIRequestContext, tier: "read" | "save") => {
    const res = await request.post("/__test/set-tier", { data: { tier }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
  };
  /** From now on the core's answer to a reading of `path` is held until it is let go. */
  const held = async (page: Page, path: string) => {
    let letGo!: () => void;
    const wait = new Promise<void>((done) => void (letGo = done));
    await page.route(
      (url) => url.pathname === path,
      async (route) => {
        if (route.request().method() === "GET") await wait;
        await route.fallback();
      },
    );
    return letGo;
  };
  // Every time the page itself brings something into view is kept, with what the part held at that moment; and every
  // place the page was seen to be scrolled to. Per document: a page loaded anew starts its own.
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      const w = window as unknown as { __placed: { part: boolean; reading: boolean; height: number }[]; __scrolled: number[] };
      w.__placed = [];
      w.__scrolled = [];
      const real = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, ...how: Parameters<typeof real>) {
        w.__placed.push({ part: this.getAttribute("data-testid") === "install-section", reading: !!this.querySelector('[data-testid="install-reading"]'), height: Math.round(this.getBoundingClientRect().height) });
        return real.apply(this, how);
      };
      addEventListener("scroll", () => void w.__scrolled.push(Math.round(scrollY)), { passive: true });
    }),
  );
  /** Where the part stands and what was done to put it there. */
  const standing = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { __placed: { part: boolean; reading: boolean; height: number }[]; __scrolled: number[] };
      const part = document.querySelector<HTMLElement>('[data-testid="install-section"]');
      const title = part?.querySelector<HTMLElement>(":scope > .label") ?? null;
      const box = title?.getBoundingClientRect();
      const over = box ? document.elementFromPoint(box.left + 4, box.top + box.height / 2) : null;
      return {
        top: part ? Math.round(part.getBoundingClientRect().top) : null,
        titleTop: box ? Math.round(box.top) : null,
        height: part ? Math.round(part.getBoundingClientRect().height) : null,
        y: Math.round(scrollY),
        // Nothing lies over the heading: what is at its place on the screen is the heading.
        seen: !!title && !!over && (over === title || title.contains(over)),
        focused: !!title && document.activeElement === title,
        ring: title ? getComputedStyle(title).outlineStyle : null,
        placed: w.__placed.filter((p) => p.part),
        scrolled: [...new Set(w.__scrolled)],
      };
    });
  /**
   * The part in Account was come to by its own address, and `ready` is in it. It was put in its place once, when it
   * held what it holds now; it stands the kept room under the top of the screen with nothing over its heading, which
   * has the focus and is not drawn as something to press; the page was never seen anywhere else on its way; and a
   * moment later all of that is the same.
   */
  const landed = async (page: Page, ready: string, heading = "安装到手机") => {
    await expect(page).toHaveURL(new RegExp(`${LANDS}$`));
    await expect(section(page).getByTestId(ready)).toBeVisible();
    await frames(page);
    const at = await standing(page);
    expect(at.placed).toEqual([{ part: true, reading: false, height: at.height }]);
    expect(at.top).toBe(ROOM);
    expect(at.titleTop).toBe(ROOM);
    expect(at.y).toBeGreaterThan(0);
    expect(at.scrolled).toEqual([at.y]);
    expect(at.seen).toBe(true);
    expect(at.focused).toBe(true);
    expect(at.ring).toBe("none");
    await expect(section(page).locator("> .label")).toHaveText(heading);
    expect(await section(page).locator("> .label").getAttribute("tabindex")).toBe("-1");
    await page.waitForTimeout(400);
    await frames(page);
    expect(await standing(page)).toEqual(at);
    return at;
  };
  /** Nothing was done to bring the part into view: the page is at its top, and the focus is not on the part's heading. */
  const notPlaced = async (page: Page) => {
    await frames(page);
    await page.waitForTimeout(300);
    const at = await standing(page);
    expect({ placed: at.placed, y: at.y, scrolled: at.scrolled, focused: at.focused }).toEqual({ placed: [], y: 0, scrolled: [], focused: false });
  };

  for (const [way, ready] of WAYS) {
    for (const icloud of [null, ICLOUD]) {
      test(`"${way}"${icloud ? ", with Apple's share link in the file" : ""}: the note's button installs nothing and leads to the part in Account, in the same tab; pressed, nothing is downloaded, no press is kept and no line about a download is said; the part is in its place with its heading focused; Back says "saved" again and saves nothing`, async ({ page, request }) => {
        await publishedAs(page, { way, ...(icloud ? { icloud } : {}) });
        const n = saves(page);
        const got = files(page);
        await signIn(page, SHARE);
        await expect(page.getByTestId("share-result")).toHaveText("已存入。");
        // The sentence is the one it was; the button has its own words, and "not now" is beside it.
        await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
        await expect(go(page)).toHaveText(GO);
        await expect(go(page)).toHaveAttribute("href", LANDS);
        await expect(go(page)).toHaveAttribute("data-way", "account");
        expect(await go(page).getAttribute("download")).toBeNull();
        expect(await go(page).getAttribute("target")).toBeNull();
        await expect(note(page).getByTestId("old-shortcut-close")).toHaveText("以后再说");
        await expect(note(page).locator("a, button")).toHaveCount(2);
        // The sentence is all the note says: no line about a download, before the press as after it.
        await expect(note(page).locator("p")).toHaveCount(1);
        await expect(note(page).getByTestId("old-shortcut-hint")).toHaveCount(0);
        await expect(page.locator("body")).not.toContainText(HINT);
        // Nothing on the page would put a shortcut on the phone: not the file, not Apple's link.
        await expect(note(page).getByTestId("old-shortcut-install")).toHaveCount(0);
        await nothingInstalls(page);
        await expect(page.locator("body")).not.toContainText("安装到 iPhone");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await expect.poll(() => kept(page, "ke.install.old.shown")).toBe("1");
        expect(n.asked).toBe(1);
        const items = (await state(request)).counts.items;
        await page.evaluate(() => void ((window as unknown as { __same?: boolean }).__same = true));

        await go(page).click();
        await landed(page, ready);
        // The same page of the app in the same tab: nothing was loaded anew, and no other tab was opened.
        expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true);
        expect(page.context().pages()).toHaveLength(1);
        expect(got).toEqual([]);
        expect(await kept(page, "ke.install.pressed")).toBeNull();
        await expect(page.getByTestId("old-shortcut-hint")).toHaveCount(0);
        await expect(page.locator("body")).not.toContainText(HINT);
        // The button that really installs is the part's own, with its own words.
        await expect(section(page).getByTestId(ready)).not.toHaveText(GO);

        await page.goBack();
        await expect(page).toHaveURL(/\/share$/);
        await expect(page.getByTestId("share-result")).toHaveText("已存入。");
        await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
        await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
        await expect(page.getByTestId("share-again")).toHaveCount(0);
        await frames(page);
        await page.waitForTimeout(300);
        // Nothing was saved again: the page asked the core for no save, and the account holds what it held.
        expect(n.asked).toBe(1);
        expect((await state(request)).counts.items).toBe(items);
        // The note is said under a share that was just taken; come back to, the page only says what it said.
        await expect(note(page)).toHaveCount(0);
        expect(await kept(page, "ke.install.old.shown")).toBe("1");
        expect(await kept(page, "ke.install.pressed")).toBeNull();
      });
    }
  }

  test.describe("in English", () => {
    // The sentence about the save is the core's, in the language the request asked for: an English page on an English phone.
    test.use({ locale: "en-US" });
    for (const [way, ready] of WAYS) {
      test(`"${way}", in English: the button says "Set it up ›" and leads to the part in Account; Back says "Saved." again`, async ({ page, request }) => {
        await reset(request, { account_lang: "en" });
        await publishedAs(page, { way });
        const n = saves(page);
        await signIn(page, SHARE);
        await expect(page.getByTestId("share-result")).toHaveText("Saved.");
        await expect(note(page).locator("p").first()).toHaveText(OLD_SAID_EN);
        await expect(go(page)).toHaveText(GO_EN);
        await expect(go(page)).toHaveAttribute("href", LANDS);
        await expect(note(page).getByTestId("old-shortcut-close")).toHaveText("Not now");
        await nothingInstalls(page);
        await expect(page.locator("body")).not.toContainText("Install on iPhone");
        await go(page).click();
        await landed(page, ready, "Install on your phone");
        await page.goBack();
        await expect(page).toHaveURL(/\/share$/);
        // Looked at once the page has had its time to take a share, had there been one to take.
        await frames(page);
        await page.waitForTimeout(300);
        await expect(page.getByTestId("share-result")).toHaveText("Saved.");
        await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
        expect(n.asked).toBe(1);
      });
    }
  });

  for (const [way] of WAYS) {
    for (const tier of ["read", "save"] as const) {
      test(`"${way}", on a device that may only ${tier}: the note is not drawn (${tier === "read" ? "it would lead to a part that says to use another device" : "it has no Account"}); the share is saved as ever`, async ({ page, request }) => {
        await publishedAs(page, { way, icloud: ICLOUD });
        await signIn(page);
        await tierIs(page, request, tier);
        const asked = askings(page);
        await page.goto(SHARE);
        await expect(page.getByTestId("share-result")).toHaveText("已存入。");
        await answered(page, asked);
        await page.waitForTimeout(300);
        await expect(note(page)).toHaveCount(0);
        await expect(page.getByTestId("old-shortcut-go")).toHaveCount(0);
        await nothingInstalls(page);
        await expect(page.locator("body")).not.toContainText("更省事");
        // Not counted as shown: it is there the full number of times on a device that manages the account.
        expect(await kept(page, "ke.install.old.shown")).toBeNull();
        await expect(page.getByRole("link", { name: "去今天" })).toHaveCount(tier === "read" ? 1 : 0);
      });
    }
  }

  for (const tier of ["manage", "read", "save"] as const) {
    for (const icloud of [null, ICLOUD]) {
      test(`the shortcut that saves by itself (no \`way\`${icloud ? ", Apple's share link in the file" : ""}), on a device that may ${tier}: the note installs it as ever, by ${icloud ? "Apple's link" : "the file"}, and leads nowhere`, async ({ page, request }) => {
        await publishedAs(page, icloud ? { icloud } : {});
        await signIn(page);
        if (tier !== "manage") await tierIs(page, request, tier);
        await page.goto(SHARE);
        await expect(page.getByTestId("share-result")).toHaveText("已存入。");
        await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
        const button = note(page).getByTestId("old-shortcut-install");
        await expect(button).toHaveText("安装到 iPhone");
        await expect(button).toHaveAttribute("data-way", icloud ? "icloud" : "download");
        await expect(button).toHaveAttribute("href", icloud ?? FILE);
        expect(await button.getAttribute("download")).toBe(icloud ? null : `${NAME}.shortcut`);
        await expect(page.getByTestId("old-shortcut-go")).toHaveCount(0);
        await expect(page.locator("body")).not.toContainText(GO);
        if (icloud) return;
        // Pressed, it is the file, the line about it, and the press kept: as before.
        const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
        expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
        await expect(note(page).getByTestId("old-shortcut-hint")).toHaveText(HINT);
        expect(await kept(page, "ke.install.pressed")).toMatch(/^\d{4}-\d\d-\d\dT/);
        await expect(page).toHaveURL(/\/share$/);
      });
    }
  }

  for (const icloud of [null, ICLOUD]) {
    test(`the published shortcut saves by opening a page of this site (\`way\` "web"${icloud ? ", Apple's share link in the file" : ""}): the note is not drawn, as before`, async ({ page }) => {
      await publishedAs(page, { way: "web", ...(icloud ? { icloud } : {}) });
      const asked = askings(page);
      await signIn(page, SHARE);
      await expect(page.getByTestId("share-result")).toHaveText("已存入。");
      await answered(page, asked);
      await page.waitForTimeout(300);
      await expect(note(page)).toHaveCount(0);
      await expect(page.getByTestId("old-shortcut-go")).toHaveCount(0);
      await nothingInstalls(page);
      await expect(page.locator("body")).not.toContainText("更省事");
      expect(await kept(page, "ke.install.old.shown")).toBeNull();
      await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    });
  }

  test("what the site published could not be read: no note; read at a coming back and naming \"connect\", the note is there and leads", async ({ page }) => {
    const asked = askings(page);
    await nowNotRead(page);
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await answered(page, asked);
    await expect(note(page)).toHaveCount(0);
    await nothingInstalls(page);
    expect(await kept(page, "ke.install.old.shown")).toBeNull();
    await nowRead(page, { way: "connect", icloud: ICLOUD });
    await comeBack(page);
    await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
    await expect(go(page)).toHaveText(GO);
    await expect(go(page)).toHaveAttribute("href", LANDS);
    await nothingInstalls(page);
  });

  test.describe("in another browser of the iPhone", () => {
    test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1" });
    for (const [way] of WAYS) {
      test(`"${way}", not in Safari: the note is drawn and leads all the same; the part it leads to says to open this page in Safari`, async ({ page }) => {
        await publishedAs(page, { way });
        const got = files(page);
        await signIn(page, SHARE);
        await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
        await expect(go(page)).toHaveText(GO);
        await expect(go(page)).toHaveAttribute("href", LANDS);
        await nothingInstalls(page);
        await go(page).click();
        await landed(page, "install-safari-open");
        await expect(section(page).getByTestId("install-safari-pitch")).toBeVisible();
        expect(got).toEqual([]);
        expect(await kept(page, "ke.install.pressed")).toBeNull();
      });
    }
  });

  for (const motion of ["with motion", "with less motion asked for"] as const) {
    test(`${motion}: the part is in its place in the first frame it is on the page, and nothing moves it there: no scroll of the browser's own making, no entrance`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion === "with motion" ? "no-preference" : "reduce" });
      await publishedAs(page, { way: "connect" });
      await signIn(page, SHARE);
      await expect(go(page)).toHaveText(GO);
      // Looked at in every frame from the press on: where the part stands, from the first frame it is there.
      await page.evaluate(() => {
        const w = window as unknown as { __tops: number[] };
        w.__tops = [];
        let left = 90;
        const look = () => {
          const part = document.querySelector('[data-testid="install-section"]');
          if (part) w.__tops.push(Math.round(part.getBoundingClientRect().top));
          if (--left > 0) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await go(page).click();
      await landed(page, "install-connect-add");
      await page.waitForTimeout(600);
      const tops = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
      expect(tops.length).toBeGreaterThan(10);
      expect([...new Set(tops)]).toEqual([ROOM]);
      const style = await section(page).evaluate((el) => ({ animation: getComputedStyle(el).animationName, transition: getComputedStyle(el).transitionDuration, enters: el.classList.contains("enters"), page: getComputedStyle(document.documentElement).scrollBehavior }));
      expect(style).toEqual({ animation: "none", transition: "0s", enters: false, page: "auto" });
    });
  }

  test("the account's settings answer late: nothing is placed while they are waited for; the part is placed once, as it comes onto the page with what stands above it, and does not move after", async ({ page }) => {
    await publishedAs(page, { way: "connect" });
    await signIn(page, SHARE);
    await expect(go(page)).toHaveText(GO);
    const letGo = await held(page, "/v1/settings");
    await go(page).click();
    await expect(page).toHaveURL(new RegExp(`${LANDS}$`));
    await expect(page.getByTestId("account")).toHaveCount(0);
    await expect(section(page)).toHaveCount(0);
    await notPlaced(page);
    letGo();
    await expect(page.getByTestId("language")).toBeVisible();
    await expect(page.getByTestId("timezone")).toBeVisible();
    await landed(page, "install-connect-add");
  });

  test("come to by the address itself while the site is still asked what it published: the part is not placed while it is the heading and an empty room; it is placed once, when the answer has made it what it is, and does not move after", async ({ page }) => {
    await signIn(page);
    const letGo = await nowHeld(page, { way: "connect" });
    await page.goto(LANDS);
    await expect(page.getByTestId("timezone")).toBeVisible();
    await expect(section(page).getByTestId("install-reading")).toHaveCount(1);
    await notPlaced(page);
    letGo();
    const at = await landed(page, "install-connect-add");
    // Placed with all of it there: far taller than the heading and the room it was while the site was asked.
    expect(at.height).toBeGreaterThan(200);
  });

  test("come to by the address itself on a phone where the part looks at the account's devices (the button that adds the shortcut was pressed here): it is not placed before the list is in, and once after", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await signIn(page);
    await nowRead(page, { way: "connect" });
    const letGo = await held(page, "/v1/devices");
    await page.goto(LANDS);
    await expect(section(page).getByTestId("install-connect-add")).toBeVisible();
    await notPlaced(page);
    letGo();
    await landed(page, "install-connect-add");
  });

  // The same phone, the two answers in the other order (web#460): the site's comes when the part is on the page already,
  // and the list of devices, asked for only then, is still on its way. Every time the page brought anything into view
  // is counted, whatever it was.
  const brought = (page: Page) => page.evaluate(() => (window as unknown as { __placed: unknown[] }).__placed.length);
  const listAsked = (page: Page) => page.waitForRequest((r) => new URL(r.url()).pathname === "/v1/devices" && r.method() === "GET");

  test("come to by the address itself on such a phone while the site is still asked what it published, and the site answers before the list of devices does: the part is not placed when the site's answer has made it what it is, with the list still on its way; it is placed once, when the list is in, and does not move after", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await signIn(page);
    const site = await nowHeld(page, { way: "connect" });
    const list = await held(page, "/v1/devices");
    await page.goto(LANDS);
    await expect(page.getByTestId("timezone")).toBeVisible();
    await expect(section(page).getByTestId("install-reading")).toHaveCount(1);
    await notPlaced(page);
    const asked = listAsked(page);
    site();
    // The site's answer is in and has made the part what it is; the list is asked for, and not answered.
    await expect(section(page).getByTestId("install-connect-add")).toBeVisible();
    await asked;
    await notPlaced(page);
    expect(await brought(page)).toBe(0);
    list();
    await landed(page, "install-connect-add");
    expect(await brought(page)).toBe(1);
  });

  test("in that order, and the list of devices cannot be had: the part is not placed while the list is on its way; it is placed once, when the asking for it has failed, and does not move after", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await signIn(page);
    const site = await nowHeld(page, { way: "connect" });
    let fail!: () => void;
    const wait = new Promise<void>((done) => void (fail = done));
    await page.route(
      (url) => url.pathname === "/v1/devices",
      async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        await wait;
        await route.abort("failed");
      },
    );
    await page.goto(LANDS);
    await expect(section(page).getByTestId("install-reading")).toHaveCount(1);
    const asked = listAsked(page);
    site();
    await expect(section(page).getByTestId("install-connect-add")).toBeVisible();
    await asked;
    await notPlaced(page);
    expect(await brought(page)).toBe(0);
    fail();
    await landed(page, "install-connect-add");
    expect(await brought(page)).toBe(1);
  });

  test("any other address of Account is as it was: the page from its top, nothing brought into view, the focus not on the part's heading; and a link inside the app still starts the page it leads to from its top", async ({ page }) => {
    await publishedAs(page, { way: "connect" });
    await signIn(page);
    for (const address of ["/assistants/account", "/assistants/account#", "/assistants/account#install-help", "/assistants/account#Install", "/assistants/account#install/", "/assistants/account?install", "/account"]) {
      await page.goto(address);
      // An address that differs from the one before by what follows "#" alone does not load the page anew: it is
      // loaded with that address, so that the part comes onto the page under it.
      await page.reload();
      expect(new URL(page.url()).hash, address).toBe(address.includes("#") ? address.slice(address.indexOf("#")).replace(/^#$/, "") : "");
      await expect(section(page).getByTestId("install-connect-add"), address).toBeVisible();
      await expect(section(page).locator("> .label")).toHaveText("安装到手机");
      await notPlaced(page);
    }
    // From the settings, scrolled to their foot, by the line that leads to Account.
    await page.goto("/assistants");
    const link = page.getByTestId("settings-foot").getByTestId("settings-account");
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(/\/assistants\/account$/);
    await expect(section(page).getByTestId("install-connect-add")).toBeVisible();
    await frames(page);
    const at = await standing(page);
    expect({ placed: at.placed, y: at.y, focused: at.focused }).toEqual({ placed: [], y: 0, focused: false });
    // The heading is never in the order of the Tab key.
    expect(await section(page).locator("> .label").evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
  });

  test("Back after the page of Account was loaded anew, as a phone does when it had let the page go: /share says \"saved\" again and saves nothing; loaded anew where it stands, or opened by its bare address, it says that nothing was shared, as it always did; the next share is taken and saved, and the note is under it", async ({ page, request }) => {
    await publishedAs(page, { way: "paste" });
    const n = saves(page);
    await signIn(page, SHARE);
    await expect(go(page)).toHaveText(GO);
    const items = (await state(request)).counts.items;
    await go(page).click();
    await landed(page, "install-code-copy");
    await page.reload();
    await landed(page, "install-code-copy");
    await page.goBack();
    await expect(page).toHaveURL(/\/share$/);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
    await frames(page);
    await page.waitForTimeout(300);
    expect(n.asked).toBe(1);
    expect((await state(request)).counts.items).toBe(items);
    await expect(note(page)).toHaveCount(0);
    // Loaded anew where it stands, and opened by its bare address: not a coming back. It says that nothing was
    // shared, as it always did (QA #123), and still nothing is saved.
    for (const anew of [() => page.reload(), () => page.goto("/share")]) {
      await anew();
      await expect(page.getByTestId("share-result")).toHaveText("没有收到可以存入的东西。");
      await expect(page.getByTestId("share-result")).toHaveClass(/bad/);
      await expect(note(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(n.asked).toBe(1);
    }
    // A share in the address is a share to take, whatever the page said before.
    await page.goto(shareOf(2));
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(go(page)).toHaveText(GO);
    expect(n.asked).toBe(2);
    expect((await state(request)).counts.items).toBe(items + 1);
    // Another page is loaded in the same tab, and Back: the browser loads /share by its history. It says what it
    // said of that share, and saves nothing.
    await page.goto("/");
    await todayShown(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/share$/);
    await frames(page);
    await page.waitForTimeout(300);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
    expect(await page.evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).type)).toBe("back_forward");
    expect(n.asked).toBe(2);
    expect((await state(request)).counts.items).toBe(items + 1);
  });

  // What the site published is asked again each time the page comes back to the front (web#444), so a page that was
  // open when the site changed to a shortcut that is given a save code learns of it there, and the note with it.
  test("a share taken while the site published the shortcut that saves through the web page: no note; the site changes to one that is given a save code, and back at the front the note is there and leads to the part in Account, with nothing on the page that installs; the part is placed once, also when the site changes again and that page comes back to the front; Back says \"saved\" again and saves nothing, at the front again too", async ({ page, request }) => {
    const asks = askings(page);
    const n = saves(page);
    const got = files(page);
    await nowRead(page, { way: "web" });
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await answered(page, asks);
    await expect(note(page)).toHaveCount(0);
    await nothingInstalls(page);
    expect(await kept(page, "ke.install.old.shown")).toBeNull();
    const items = (await state(request)).counts.items;

    let asked = asks.asked;
    await nowRead(page, { way: "connect" });
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
    await expect(go(page)).toHaveText(GO);
    await expect(go(page)).toHaveAttribute("href", LANDS);
    await expect(note(page).locator("a, button")).toHaveCount(2);
    await expect(note(page).locator("p")).toHaveCount(1);
    await expect(note(page).getByTestId("old-shortcut-install")).toHaveCount(0);
    await nothingInstalls(page);
    expect(await kept(page, "ke.install.old.shown")).toBe("1");
    // The coming back took no share: the one save is the one the page was opened with.
    expect(n.asked).toBe(1);

    await go(page).click();
    const at = await landed(page, "install-connect-add");
    expect(got).toEqual([]);
    expect(await kept(page, "ke.install.pressed")).toBeNull();

    // The site changes once more, and the page of Account comes back to the front: the part is the new shortcut's, and
    // nothing is brought into view a second time.
    asked = asks.asked;
    await nowRead(page, { way: "paste" });
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await expect(section(page).getByTestId("install-code-copy")).toBeVisible();
    await expect(section(page).getByTestId("install-connect-add")).toHaveCount(0);
    await frames(page);
    await page.waitForTimeout(300);
    expect((await standing(page)).placed).toEqual(at.placed);

    await page.goBack();
    await expect(page).toHaveURL(/\/share$/);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
    await expect(note(page)).toHaveCount(0);
    // Back at the front on the page come back to: it says what it said, draws no note, and takes no share.
    await comeBack(page);
    await frames(page);
    await page.waitForTimeout(300);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(note(page)).toHaveCount(0);
    expect(n.asked).toBe(1);
    expect((await state(request)).counts.items).toBe(items);
    expect(await kept(page, "ke.install.old.shown")).toBe("1");
    expect(got).toEqual([]);
  });

  test("a share taken while the site published the shortcut that saves by itself, and its file pressed for from the note; the site changes to one that is given a save code, and back at the front the note leads to the part in Account and the line about the file is gone with the button that installed; changed to the one that saves through the web page, the note is gone", async ({ page }) => {
    const asks = askings(page);
    await nowRead(page);
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await answered(page, asks);
    const button = note(page).getByTestId("old-shortcut-install");
    await expect(button).toHaveAttribute("data-way", "download");
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(note(page).getByTestId("old-shortcut-hint")).toHaveText(HINT);
    expect(await kept(page, "ke.install.pressed")).toMatch(/^\d{4}-\d\d-\d\dT/);

    let asked = asks.asked;
    await nowRead(page, { way: "connect" });
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await expect(go(page)).toHaveText(GO);
    await expect(go(page)).toHaveAttribute("href", LANDS);
    await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
    // The sentence is all the note says now: the line about the file went with the button that fetched it.
    await expect(note(page).locator("p")).toHaveCount(1);
    await expect(note(page).getByTestId("old-shortcut-hint")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(HINT);
    await expect(note(page).getByTestId("old-shortcut-install")).toHaveCount(0);
    await nothingInstalls(page);
    // The same note on the same share: not counted a second time.
    expect(await kept(page, "ke.install.old.shown")).toBe("1");

    asked = asks.asked;
    await nowRead(page, { way: "web" });
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await expect(note(page)).toHaveCount(0);
    await nothingInstalls(page);
    await expect(page.locator("body")).not.toContainText(HINT);
  });

  // An asking at a coming back that cannot read the file leaves what was read (web#444): nothing on these pages changes.
  test("back at the front the site cannot be read, where it was read before: the note under the share is the one it was, not drawn anew, and leads to the part in Account; come to, that part is as it was and is not placed again when the same happens there; Back says \"saved\" again and saves nothing", async ({ page, request }) => {
    const asks = askings(page);
    const n = saves(page);
    const got = files(page);
    await nowRead(page, { way: "connect" });
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await answered(page, asks);
    await expect(go(page)).toHaveText(GO);
    await expect.poll(() => kept(page, "ke.install.old.shown")).toBe("1");
    const items = (await state(request)).counts.items;
    // A mark of the case's own on what is on the page: put on again, the note would come without it.
    await note(page).evaluate((el) => void el.setAttribute("data-case", "the one it was"));

    let asked = asks.asked;
    await nowNotRead(page);
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await page.waitForTimeout(300);
    await expect(note(page)).toHaveAttribute("data-case", "the one it was");
    await expect(note(page).locator("p").first()).toHaveText(OLD_SAID);
    await expect(note(page).locator("p")).toHaveCount(1);
    await expect(go(page)).toHaveText(GO);
    await expect(go(page)).toHaveAttribute("href", LANDS);
    await expect(note(page).locator("a, button")).toHaveCount(2);
    await nothingInstalls(page);
    await expect(page.getByTestId("install-unread")).toHaveCount(0);
    expect(await kept(page, "ke.install.old.shown")).toBe("1");
    expect(n.asked).toBe(1);

    await go(page).click();
    const at = await landed(page, "install-connect-add");
    await section(page).evaluate((el) => void el.setAttribute("data-case", "the one it was"));
    asked = asks.asked;
    await comeBack(page);
    await answered(page, asks, asked + 1);
    await page.waitForTimeout(300);
    await expect(section(page)).toHaveAttribute("data-case", "the one it was");
    await expect(section(page).getByTestId("install-connect-add")).toBeVisible();
    await expect(section(page).getByTestId("install-unread")).toHaveCount(0);
    await expect(section(page).getByTestId("install-reading")).toHaveCount(0);
    // Where it stands, what was done to put it there, and the focus: all as they were.
    expect(await standing(page)).toEqual(at);
    expect(got).toEqual([]);

    await page.goBack();
    await expect(page).toHaveURL(/\/share$/);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByTestId("share-result")).not.toHaveClass(/bad/);
    await frames(page);
    await page.waitForTimeout(300);
    await expect(note(page)).toHaveCount(0);
    expect(n.asked).toBe(1);
    expect((await state(request)).counts.items).toBe(items);
  });

  // Pictures for user experience, taken only when a directory is named (SHOTS): the iPhone's screen (390×844), both
  // languages, light and dark. The screen as it is, nothing scrolled for the picture: where the page stands is part of it.
  test.describe("pictures", () => {
    test.skip(!process.env.SHOTS, "only when a directory for pictures is named");
    for (const lang of ["zh", "en"] as const) {
      test.describe(lang, () => {
        test.use({ viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US" });
        for (const scheme of ["light", "dark"] as const) {
          test(`${lang}, ${scheme}`, async ({ page, request }) => {
            test.setTimeout(180000);
            const pic = (name: string) => page.screenshot({ path: `${process.env.SHOTS}/438-${name}-390x844-${lang}-${scheme}.png` });
            const title = lang === "zh" ? "安装到手机" : "Install on your phone";
            if (lang === "en") await reset(request, { account_lang: "en" });
            await page.emulateMedia({ colorScheme: scheme });
            await signIn(page);
            /** One share by the old shortcut with the site publishing `change`; the note's count starts anew each time. */
            const share = async (name: string, change: Record<string, unknown>) => {
              await nowRead(page, change);
              await page.evaluate(() => {
                for (const k of ["ke.install.old.shown", "ke.install.old.closed", "ke.install.pressed", "ke.install.saved"]) localStorage.removeItem(k);
              });
              const read = page.waitForResponse((r) => new URL(r.url()).pathname === "/ios/latest.json");
              await page.goto(`/share?url=${encodeURIComponent(`https://example.org/438-${name}`)}&title=${encodeURIComponent("An example page")}`);
              await expect(page.getByTestId("share-result")).toBeVisible();
              await read;
              await frames(page);
              await page.waitForTimeout(300);
            };
            for (const [way, ready] of WAYS) {
              await share(way, { way });
              await expect(go(page)).toHaveText(lang === "zh" ? GO : GO_EN);
              await pic(`1-share-${way}-note-leads`);
              await go(page).click();
              await landed(page, ready, title);
              await pic(`2-account-${way}-landed`);
              await page.goBack();
              await expect(page.getByTestId("share-result")).toBeVisible();
              await frames(page);
              await pic(`3-share-${way}-back`);
            }
            await share("web", { way: "web" });
            await expect(note(page)).toHaveCount(0);
            await pic("4-share-web-no-note");
            // The picture web#436 owes: a phone that has it, the file not read, "having trouble?" unfolded.
            await nowNotRead(page);
            await page.evaluate(() => localStorage.setItem("ke.install.saved", "1"));
            await page.goto("/assistants/account");
            const part = section(page);
            await expect(part.getByTestId("install-ready")).toBeVisible();
            await part.getByTestId("install-help").locator("summary").click();
            await expect(part.getByTestId("install-unread-say")).toBeVisible();
            await part.evaluate((el) => el.scrollIntoView({ block: "center" }));
            await frames(page);
            await pic("7-owed-436-account-has-it-unread-trouble-unfolded");
            await page.evaluate(() => localStorage.removeItem("ke.install.saved"));
            // A device that may only read, then one that may only save: no note under "connect".
            for (const [tier, name] of [["read", "5-share-connect-read-tier-no-note"], ["save", "6-share-connect-save-tier-no-note"]] as const) {
              await tierIs(page, request, tier);
              await share(`connect-${tier}`, { way: "connect" });
              await expect(note(page)).toHaveCount(0);
              await pic(name);
            }
          });
        }
      });
    }
  });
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

  test("what the site published cannot be read: Today has no card and the site is still not asked there; Account has the sentence and \"try again\" in the button's place, and nothing that installs; read at a press, the part is the standing part it always was", async ({ page }) => {
    const n = askings(page);
    await nowNotRead(page);
    await signIn(page);
    await noCard(page);
    expect(n.asked).toBe(0);
    await page.goto("/account");
    await expect(section(page).getByTestId("install-unread-say")).toHaveText(SENTENCE);
    await expect(section(page).getByTestId("install-unread-retry")).toHaveText("再试一次");
    expect(await said(section(page))).toBe(`安装到手机${SENTENCE}再试一次`.replace(/\s+/g, ""));
    await nothingInstalls(page);
    await fits(page);
    await nowRead(page);
    await section(page).getByTestId("install-unread-retry").click();
    await standingPart(page);
    expect(await said(section(page))).toBe(`安装到手机${PITCH}安装到 iPhone${HAVE_IT}${ASKS}装不上？`.replace(/\s+/g, ""));
    // Today, come to after it, has no card: this device was told nothing.
    await page.locator('.nav a[data-entry="today"]').click();
    await noCard(page);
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
    // Shortcuts opened and did not ask to add anything: first look for it in the list (words of web#170).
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
  const NOTE = "刚才要存的已经替你留着，还没存进去。点「允许」，再到「快捷指令」里点它一下，就存进你的 KeepEssence。";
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
    await expect(page.getByTestId("approve-note")).toHaveText("What you were about to save is being kept for you. It isn’t saved yet. Tap “Allow”, then tap the shortcut once in the Shortcuts app, and it is saved to your KeepEssence.");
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

  test("until the item comes in the page is as it was (allowed, and the button that opens Shortcuts); once it has, the same page says \"saved\" with the item and one large button to Today, and this phone counts as having it", async ({ page, request }) => {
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
    // The button's name (user experience, web#417 c7792358247): it goes there for one tap, it is no way "back".
    await expect(page.getByTestId("shortcut-return")).toHaveText("打开快捷指令");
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

  test("Allow was pressed and nothing comes in: after about twenty seconds in front the page says it is allowed and to share once more, keeps the button that opens Shortcuts, and has the way to Today; an item that comes after all is still said to be saved", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page, `/approve?code=${await code(request)}&from=shortcut&name=${encodeURIComponent(NAME)}`);
    await allow(page);
    const late = page.getByTestId("approve-late");
    await page.clock.runFor(15000);
    await expect(late).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toBeVisible();
    await page.clock.runFor(10000);
    await expect(late.locator("p")).toHaveText(["已经允许了。回到刚才的 App 再点一次分享就好。", CARRY_ON, SEVERAL]);
    // The two under the sentence are the smaller ones, one after the other, above the way out; nothing here is about what the phone asks.
    const small = [late.getByTestId("approve-late-carry-on"), late.getByTestId("approve-late-several")];
    let under = (await late.locator("p").first().boundingBox())!;
    for (const line of small) {
      const at = (await line.boundingBox())!;
      expect(at.y).toBeGreaterThanOrEqual(under.y + under.height);
      expect(await fontSize(line)).toBeLessThan(await fontSize(late.locator("p").first()));
      under = at;
    }
    // Under them the button that opens the Shortcuts app, kept from before (user experience, web#417 c7792358247:
    // the sentence after "Allow" is read first now, so a slow reader meets this card with that tap still to do): the
    // same name, the address that names no shortcut, above the way out.
    const open = late.getByTestId("shortcut-return");
    await expect(open).toHaveText("打开快捷指令");
    await expect(open).toHaveAttribute("href", "shortcuts://");
    const openAt = (await open.boundingBox())!;
    expect(under.y + under.height).toBeLessThanOrEqual(openAt.y);
    expect(openAt.y + openAt.height).toBeLessThanOrEqual((await late.getByTestId("approve-late-see").boundingBox())!.y);
    for (const id of ["install-asks", "install-have-it"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(late.getByTestId("approve-late-see")).toHaveText("去看看");
    await expect(late.getByTestId("approve-late-see")).toHaveAttribute("href", "/");
    expect((await late.getByTestId("approve-late-see").boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // The sentence that was there before has given way, the title with it: the late card's sentence, two small lines
    // under it, the button to the Shortcuts app once, and the way out.
    await expect(page.locator("h1")).toHaveCount(0);
    await expect(page.getByTestId("approve-result")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(1);
    await expect(page.locator(".standalone-box .btn")).toHaveCount(2);
    await expect(page.locator("a[href^='shortcuts:']")).toHaveCount(1);
    await expect(page.locator("[href*='run-shortcut'], [href*='open-shortcut']")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/approve-iphone-late.png` });
    // It stays on a later return, and the item that comes in after all is found.
    await comeBack(page);
    await expect(late).toBeVisible();
    await save(page, request, "https://example.org/shared-once-more");
    await comeBack(page);
    await expect(saved(page).getByTestId("approve-see")).toBeVisible();
    await expect(late).toHaveCount(0);
    // Saved: nothing is left to tap in the Shortcuts app, and the button goes.
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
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
    await expect(page.getByTestId("shortcut-return")).toHaveText("Open Shortcuts");
    await page.clock.runFor(25000);
    await expect(page.getByTestId("approve-late").locator("p")).toHaveText(["It’s allowed now. Go back to the app you were in and tap Share again.", CARRY_ON_EN, SEVERAL_EN]);
    // The late card keeps the button, under the same name.
    await expect(page.getByTestId("approve-late").getByTestId("shortcut-return")).toHaveText("Open Shortcuts");
    await expect(page.getByTestId("approve-late").getByTestId("shortcut-return")).toHaveAttribute("href", "shortcuts://");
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
      // It was saved last, so it is the first card of Today's one list (web#245), an image nobody has analysed. Its
      // card says so in the short words of its mark, "could not be read" (not the whole sentence). The seed's page
      // that could not be read is on the same list now, further down, with the same mark: an analysed link.
      const entry = page.locator(".page.today li.today-row").first();
      await expect(entry).toHaveAttribute("data-mark", "unreadable");
      await expect(entry.getByTestId("mark")).toHaveText(lang === "zh" ? "没能解读" : "Couldn't analyse");
      await expect(entry.locator(".tcard-about")).toHaveAttribute("data-second", "about_unreadable");
      await expect(page.locator('.page.today li.today-row[data-mark="unreadable"]')).toHaveCount(2);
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

  for (const lang of ["zh", "en"] as const) {
    test(`what the site published cannot be read, on a computer (${lang}): the site is not asked, Today has no card, and Account says what it always said`, async ({ page, request, baseURL }) => {
      const n = askings(page);
      await nowNotRead(page);
      if (lang === "en") await reset(request, { account_lang: "en" });
      await signIn(page);
      await todayShown(page);
      await expect(card(page)).toHaveCount(0);
      await page.goto("/account");
      const part = page.getByTestId("install-section");
      await expect(part.getByTestId("install-desktop")).toHaveText(lang === "zh" ? `用手机打开 ${new URL(baseURL!).host} 安装。` : `Open ${new URL(baseURL!).host} on your phone to install.`);
      expect(await said(part)).toBe((lang === "zh" ? `安装到手机用手机打开 ${new URL(baseURL!).host} 安装。` : `Install on your phone Open ${new URL(baseURL!).host} on your phone to install.`).replace(/\s+/g, ""));
      for (const id of ["install-unread", "install-reading", "install-main"]) await expect(page.getByTestId(id)).toHaveCount(0);
      await nothingInstalls(page);
      expect(n.asked).toBe(0);
      if (!process.env.SHOTS) return;
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await part.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.screenshot({ path: `${process.env.SHOTS}/429-account-computer-unread-1280x860-${lang}-${scheme}.png` });
      }
    });
  }
});
