// web#215: a read that fails after the page is up does not take the page's content away.
//
// Notifications in settings read this device again after every press of "Notify me", whatever the press came to, and
// after every look at the front that found the browser saying something else. With no network that read failed, and the
// whole column turned into the error sentence in red: the heading, the switch, the line about this device and the
// button were gone, the sentence the press had already said at the top was on the screen twice, and it stayed so when
// the network was back, until the page was left and entered again.
// Now that read is a quiet one: when it fails nothing is said and the column stays as it is (1), the button can be
// pressed again once the network is back (2), the page back at the front asks once more for what it did not get, and
// asks nothing when it missed nothing (2b), and a look at the front with no network leaves the column there (3, 3b).
// Only a column that could not be read when the page was entered has nothing to keep: with no network it is one
// sentence in the quiet colour, not an error in red, with one button under it that reads the column again and says
// that it is trying while it does (4, user experience's words); back at the front it reads by itself (4b). When the
// core did answer that first read and the answer was a failure, the sentence is the one every page has for it, with
// the same button (4c).
// Devices in settings did the same after a change that failed (5): the list and the reason said in the device's row
// stay.
//
// "No network" is the whole network gone for the page (the browser is offline): the read of this device
// (`GET /v1/devices/me`) does not get out either, and each case checks that it was among what was lost. A stand-in that
// cut only the subscription or the hand-in would not be this.
// The push layer is a stand-in (`push-stand-in.ts`): nothing asks the real browser, reaches a push service, or shows a
// notification. A real phone in flight mode is not shown by this file.
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";
import { answers, awayAndBack, before, heldBy, openQuietly, permit, rows, sentence } from "./push-stand-in";

test.skip(!FAKE, "these rely on the fake's push row and hooks");
test.beforeEach(async ({ request }) => reset(request));

const WORDS = {
  zh: {
    heading: "通知",
    account: "账户里开着，对你所有设备生效。",
    me: "通知我",
    notYet: "这台设备还没开通知。",
    can: "这台设备收得到通知。",
    staysOff: "好，这台设备先不开通知。以后想开，要去浏览器的设置里打开。",
    oneMore: "设置里已经打开了，还差最后一下。",
    connect: "接上通知",
    back: "通知接上了。",
    offline: "连不上，请稍后再试。",
    failed: "出错了，请稍后再试。",
    // User experience's words for the column that was never read (web#215, comment 7493014909).
    unread: "暂时没连上。你存的东西都还在。",
    again: "再试一次",
    retrying: "正在重试…",
    devices: "设备",
    thisDevice: "这台设备",
    lastManager: "这是最后一台管理档的设备，不能降档或撤销。",
  },
  en: {
    heading: "Notifications",
    account: "On for your account (all your devices).",
    me: "Notify me",
    notYet: "Notifications are not turned on for this device yet.",
    can: "This device can receive notifications.",
    staysOff: "OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.",
    oneMore: "It's on in settings — one more step.",
    connect: "Connect notifications",
    back: "Notifications are on.",
    offline: "No connection. Try again later.",
    failed: "Something went wrong. Try again later.",
    unread: "Couldn't connect just now. Everything you saved is still here.",
    again: "Try again",
    retrying: "Trying again…",
    devices: "Devices",
    thisDevice: "This device",
    lastManager: "This is the last device with the manage tier. It cannot be lowered or revoked.",
  },
} as const;
type Words = (typeof WORDS)["zh" | "en"];

const ME = "GET /v1/devices/me";
/** The part of the column that is about this device: its line and the buttons beside it. */
const device = (page: Page) => page.locator("section").filter({ has: page.getByTestId("notify-state") });
/** What Notifications is when it was entered and could not be read: one sentence and one button. */
const unread = (page: Page) => page.getByTestId("notify-unread");
/** Its sentence when the read got no answer at all: this place's own, in the quiet colour. */
const unreadSentence = (page: Page) => page.getByTestId("notify-unread-sentence");
const readAgain = (page: Page) => page.getByTestId("notify-read-again");
const said = (page: Page) => page.locator(".said");
/**
 * With `KE_SHOTS` set (a folder), a picture of the page as it is now, and beside it what the page reads at that moment
 * (`<name>-<project>.json`): the pictures' captions are checked against that record.
 */
const shot = async (page: Page, info: TestInfo, name: string) => {
  const out = process.env.KE_SHOTS;
  if (!out) return;
  await page.screenshot({ path: `${out}/${name}-${info.project.name}.png` });
  const reads = await page.evaluate(() => {
    const texts = (selector: string) => [...document.querySelectorAll(selector)].map((el) => el.textContent ?? "");
    return {
      top: texts(".said"),
      red: texts("main p.sentence.bad"),
      headings: texts("main h2"),
      unread: texts('[data-testid="notify-unread-sentence"]'),
      line: document.querySelector('[data-testid="notify-state"]')?.textContent ?? null,
      back: texts('[data-testid="notify-back"]'),
      buttons: [...document.querySelectorAll<HTMLButtonElement>("main button")].map((b) => ({ word: b.getAttribute("aria-label") ?? b.textContent ?? "", disabled: b.disabled, waiting: b.getAttribute("aria-busy") === "true" })),
      devices: document.querySelectorAll("main [data-device]").length,
      reasons: texts('main [data-device] [role="alert"]'),
    };
  });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${out}/${name}-${info.project.name}.json`, JSON.stringify({ name, project: info.project.name, ...reads }, null, 2));
};
/** The sentence at the top is fully there (it comes in over a fifth of a second). */
const saidInFull = (page: Page) => expect.poll(() => said(page).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
/** Marks this load of the app, and says whether the page is still that one: nothing below loads the app again. */
const sameLoad = (page: Page) => page.evaluate(() => void ((window as unknown as { __load?: number }).__load = 1));
const stillSameLoad = (page: Page) => page.evaluate(() => (window as unknown as { __load?: number }).__load === 1);
/** From now on: every call to the core that did not get out, as `METHOD path`. */
function lostFrom(context: BrowserContext) {
  const lost: string[] = [];
  context.on("requestfailed", (r) => lost.push(`${r.method()} ${new URL(r.url()).pathname}`));
  return lost;
}
/** From now on: every call the pages make to the core, as `METHOD path`. */
function askedFrom(context: BrowserContext) {
  const asked: string[] = [];
  context.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/v1/")) asked.push(`${r.method()} ${path}`);
  });
  return asked;
}
const times = (all: string[], what: string) => all.filter((x) => x === what).length;

/**
 * The column is there, all of it: the heading, the account's switch and the line under it, and `line` about this
 * device. It is not the error sentence, and no error sentence is in the page's main part.
 */
async function whole(page: Page, w: Words, line: string) {
  await expect(unread(page)).toHaveCount(0);
  await expect(page.locator("main p.sentence.bad")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: w.heading, exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: w.heading, exact: true })).toBeEnabled();
  await expect(page.getByTestId("notify-scope")).toHaveText(w.account);
  await expect(sentence(page)).toHaveText(line);
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  const inLang = async (page: Page) => {
    if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  };
  const me = (page: Page) => device(page).getByRole("button", { name: w.me, exact: true });
  const connect = (page: Page) => page.getByTestId("notify-connect");

  /** A device that never had notifications on, the browser not asked yet, Notifications open: "not turned on yet" and "Notify me". */
  async function neverOn(page: Page, context: BrowserContext) {
    await inLang(page);
    await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/assistants/notify");
    await sameLoad(page);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
  }
  /** The same, the network gone, "Notify me" pressed and allow chosen in the browser's box: told once, at the top. */
  async function pressedWithNoNetwork(page: Page, context: BrowserContext) {
    await neverOn(page, context);
    const lost = lostFrom(context);
    await answers(page, "granted");
    await context.setOffline(true);
    await me(page).click();
    await expect(page.locator(".said.bad")).toHaveText(w.offline);
    // The read of this device after the press did not get out either.
    await expect.poll(() => times(lost, ME)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    return lost;
  }
  /** Signed in, on Today, and then the network gone: Notifications is entered by the app's own links and cannot be read. */
  async function enteredWithNoNetwork(page: Page, context: BrowserContext) {
    await inLang(page);
    await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/");
    await sameLoad(page);
    const lost = lostFrom(context);
    await context.setOffline(true);
    await page.locator('.nav-entry[data-entry="assistants"]').click();
    await page.locator('nav.tabs a[href="/assistants/notify"]').click();
    await expect(page).toHaveURL(/\/assistants\/notify$/);
    await expect(unreadSentence(page)).toHaveText(w.unread);
    await expect.poll(() => times(lost, ME)).toBeGreaterThan(0);
    return lost;
  }
  /** The column that was never read, as it must be with no network: that one sentence, not in red, and that one button, which can be pressed. */
  async function neverRead(page: Page) {
    await expect(unread(page).locator("p")).toHaveCount(1);
    await expect(unreadSentence(page)).toHaveText(w.unread);
    await expect(unreadSentence(page)).toHaveClass(/\bquiet\b/);
    await expect(unreadSentence(page)).not.toHaveClass(/\bbad\b/);
    await expect(page.locator("main p.sentence.bad")).toHaveCount(0);
    await expect(page.locator('main [role="alert"]')).toHaveCount(0);
    // The page-wide sentence for no connection is not on the screen, here or at the top.
    await expect(page.getByText(w.offline, { exact: true })).toHaveCount(0);
    await expect(said(page)).toHaveCount(0);
    await expect(unread(page).getByRole("button")).toHaveCount(1);
    await expect(readAgain(page)).toHaveText(w.again);
    await expect(readAgain(page)).toBeEnabled();
    await expect(sentence(page)).toHaveCount(0);
  }

  test(`1 (${lang}). no network, Notify me, allow in the browser's box: said once, at the top; the column keeps its heading, its switch, the line about this device and Notify me, which can be pressed; the sentence is not in the column, and nowhere once its few seconds are over`, async ({ page, context }, info) => {
    await pressedWithNoNetwork(page, context);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(page.getByText(w.offline, { exact: true })).toHaveCount(1);
    await saidInFull(page);
    await shot(page, info, `215-no-network-${lang}-a`);

    await expect(said(page)).toHaveCount(0, { timeout: 8000 });
    await expect(page.getByText(w.offline, { exact: true })).toHaveCount(0);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    await shot(page, info, `215-no-network-${lang}-b`);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`2 (${lang}). after that the network is back and Notify me is pressed again, the page not left: connected, can receive, and the core holds the browser's subscription`, async ({ page, context }, info) => {
    await pressedWithNoNetwork(page, context);
    await expect(said(page)).toHaveCount(0, { timeout: 8000 });
    await context.setOffline(false);
    await me(page).click();
    await expect(sentence(page)).toHaveText(w.can);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    await expect(page.locator(".said.bad")).toHaveCount(0);
    await whole(page, w, w.can);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    await shot(page, info, `215-no-network-${lang}-c`);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`2b (${lang}). after that the network is back and the page is away and back at the front, nothing pressed: this device is read once more than a coming back reads it otherwise, nothing is said, the column is as it was; away and back again: not read again`, async ({ page, context }) => {
    await neverOn(page, context);
    // What a coming back asks of the core when the column missed nothing.
    const asked = askedFrom(context);
    await awayAndBack(page);
    await page.waitForTimeout(400);
    const usual = times(asked, ME);
    asked.length = 0;

    await answers(page, "granted");
    await context.setOffline(true);
    await me(page).click();
    await expect(page.locator(".said.bad")).toHaveText(w.offline);
    await expect(said(page)).toHaveCount(0, { timeout: 8000 });
    await context.setOffline(false);
    asked.length = 0;
    await awayAndBack(page);
    await expect.poll(() => times(asked, ME)).toBe(usual + 1);
    await page.waitForTimeout(400);
    expect(times(asked, ME)).toBe(usual + 1);
    await expect(said(page)).toHaveCount(0);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();

    asked.length = 0;
    await awayAndBack(page);
    await page.waitForTimeout(400);
    expect(times(asked, ME)).toBe(usual);
    await whole(page, w, w.notYet);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`3 (${lang}). never had them on; allowed in the browser's settings while the page was behind, and no network when it is back at the front: the column is as it was, with Notify me to be pressed, and nothing is said; the network back, Notify me: connected`, async ({ page, context }) => {
    await neverOn(page, context);
    const lost = lostFrom(context);
    await context.setOffline(true);
    await permit(page, "granted");
    await awayAndBack(page);
    // The look found the browser saying something else, and the read of this device that follows did not get out.
    await expect.poll(() => times(lost, ME)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    await expect(said(page)).toHaveCount(0);
    expect(await page.getByText(w.offline, { exact: true }).count()).toBe(0);

    await context.setOffline(false);
    await me(page).click();
    await expect(sentence(page)).toHaveText(w.can);
    await whole(page, w, w.can);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`3b (${lang}). Notify me, do not allow in the browser's box; allowed in its settings, and no network when the page is back at the front: one more step stands in the column with Connect notifications, which can be pressed, and nothing is said; the network back, Connect notifications: connected, back on said once`, async ({ page, context }, info) => {
    await neverOn(page, context);
    await answers(page, "denied");
    await me(page).click();
    await expect(sentence(page)).toHaveText(w.staysOff);
    const lost = lostFrom(context);
    await context.setOffline(true);
    await permit(page, "granted");
    await awayAndBack(page);
    await expect.poll(() => times(lost, ME)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await whole(page, w, w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(said(page)).toHaveCount(0);
    expect(await page.getByText(w.offline, { exact: true }).count()).toBe(0);
    await shot(page, info, `215-look-no-network-${lang}-a`);

    await context.setOffline(false);
    await connect(page).click();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`4 (${lang}). Notifications entered with no network: one sentence in the quiet colour, not an error in red, and one button under it; pressed with still no network: the same sentence and the same button, nothing added; the network back, pressed: the button says that it is trying while it reads, and then the column is there, with Notify me`, async ({ page, context }, info) => {
    await enteredWithNoNetwork(page, context);
    await neverRead(page);
    // The button is under the sentence, not beside it.
    const line = (await unreadSentence(page).boundingBox())!;
    const button = (await readAgain(page).boundingBox())!;
    expect(button.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
    await shot(page, info, `215-entered-no-network-${lang}-a`);

    const lost = lostFrom(context);
    await readAgain(page).click();
    await expect.poll(() => times(lost, "GET /v1/settings") + times(lost, ME)).toBeGreaterThan(0);
    await neverRead(page);

    // The network is back, and the core takes a moment over the account's settings: the button waits, in its own words.
    await context.setOffline(false);
    await context.route("**/v1/settings", async (route) => {
      await new Promise((done) => setTimeout(done, 1200));
      await route.continue().catch(() => undefined);
    });
    await readAgain(page).click();
    await expect(readAgain(page)).toHaveText(w.retrying);
    await expect(readAgain(page)).toBeDisabled();
    expect(await readAgain(page).evaluate((b) => getComputedStyle(b, "::after").content)).toBe("none");
    await expect(unreadSentence(page)).toHaveText(w.unread);
    await shot(page, info, `215-entered-no-network-${lang}-b`);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    await expect(page.getByText(w.unread, { exact: true })).toHaveCount(0);
    await shot(page, info, `215-entered-no-network-${lang}-c`);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`4b (${lang}). Notifications entered with no network; the network back, the page away and back at the front, nothing pressed: the column is read by itself`, async ({ page, context }) => {
    await enteredWithNoNetwork(page, context);
    await neverRead(page);
    await context.setOffline(false);
    await awayAndBack(page);
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    await expect(said(page)).toHaveCount(0);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`4c (${lang}). Notifications entered, and the core answers the read of the account's settings with a failure of its own: the sentence every page has for that, as an error, and the same button under it; not the sentence for no connection; pressed with the core answering: the column`, async ({ page, context }) => {
    await inLang(page);
    await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/");
    await sameLoad(page);
    // What the real core answers when it fails itself, sentence and all (web#212: the sentence is not shown).
    await context.route("**/v1/settings", (route) =>
      route.request().method() === "GET" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) }) : route.continue(),
    );
    await page.locator('.nav-entry[data-entry="assistants"]').click();
    await page.locator('nav.tabs a[href="/assistants/notify"]').click();
    await expect(page).toHaveURL(/\/assistants\/notify$/);
    await expect(unread(page).locator('p.sentence.bad[role="alert"]')).toHaveText(w.failed);
    await expect(unread(page).locator("p")).toHaveCount(1);
    await expect(unreadSentence(page)).toHaveCount(0);
    await expect(page.getByText(w.unread, { exact: true })).toHaveCount(0);
    await expect(unread(page).getByRole("button")).toHaveCount(1);
    await expect(readAgain(page)).toHaveText(w.again);
    await expect(readAgain(page)).toBeEnabled();

    await readAgain(page).click();
    await expect(unread(page).locator('p.sentence.bad[role="alert"]')).toHaveText(w.failed);
    await expect(readAgain(page)).toBeEnabled();

    await context.unroute("**/v1/settings");
    await readAgain(page).click();
    await whole(page, w, w.notYet);
    await expect(me(page)).toBeEnabled();
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`5 (${lang}). Devices: a change the core refuses, and the read of the list that follows does not get out: the list is there, and the reason stays in the device's row; then the whole network gone and another device's change: the list is there, and that row says no connection; the network back, the change goes through`, async ({ page, context }, info) => {
    await inLang(page);
    await signIn(page, "/assistants/devices");
    await sameLoad(page);
    const all = page.locator("[data-device]");
    const mine = all.filter({ hasText: w.thisDevice });
    const other = page.locator('[data-device="dev_ext"]');
    await expect(mine).toHaveCount(1);
    await expect(other.locator("select")).toHaveValue("save");
    const n = await all.count();
    expect(n).toBeGreaterThan(1);
    /** The column is there: its heading and every device's row; it is not the error sentence. */
    const listed = async () => {
      await expect(page.locator("main p.sentence.bad")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: w.devices, exact: true })).toBeVisible();
      await expect(all).toHaveCount(n);
    };

    // This device is the only one with the manage tier: the core refuses to lower it and says why. The change reaches
    // the core; the read of the list that follows is lost on the way.
    const lost = lostFrom(context);
    await context.route("**/v1/devices", (route) => (route.request().method() === "GET" ? route.abort("internetdisconnected") : route.continue()));
    await mine.locator("select").selectOption("read");
    await expect(mine.locator('[role="alert"]')).toHaveText(w.lastManager);
    await expect.poll(() => times(lost, "GET /v1/devices")).toBe(1);
    await page.waitForTimeout(300);
    await listed();
    await expect(mine.locator('[role="alert"]')).toHaveText(w.lastManager);
    await expect(mine.locator("select")).toHaveValue("manage");
    await expect(mine.locator("select")).toBeEnabled();
    await shot(page, info, `215-devices-${lang}-a`);
    await context.unroute("**/v1/devices");

    // The whole network gone: the change does not get out, and neither does the read.
    await context.setOffline(true);
    await other.locator("select").selectOption("read");
    await expect(other.locator('[role="alert"]')).toHaveText(w.offline);
    await expect.poll(() => times(lost, "GET /v1/devices")).toBe(2);
    await page.waitForTimeout(300);
    await listed();
    await expect(other.locator('[role="alert"]')).toHaveText(w.offline);
    await expect(page.getByText(w.offline, { exact: true })).toHaveCount(1);
    await expect(mine.locator('[role="alert"]')).toHaveCount(0);
    await expect(other.locator("select")).toHaveValue("save");
    await shot(page, info, `215-devices-${lang}-b`);

    await context.setOffline(false);
    await other.locator("select").selectOption("read");
    await expect(other.locator("select")).toHaveValue("read");
    await expect(other.locator('[role="alert"]')).toHaveCount(0);
    await listed();
    expect(await stillSameLoad(page)).toBe(true);
  });
}
