// Notifications that were on for this device and stopped (work order of 2026-12-07).
//
// A device that had notifications on and does not get them any more is told so on whatever page the app opens: one thin
// strip on the shell, and the same sentence with the same button in Notifications. The Notifications page has no strip
// (30 to 36): it says all of it itself, so a screen has the sentence once and the button once; the strip is not in
// that page, nothing is written down or closed by going there, and on the next page the strip is what it would have
// been. The page never says "can receive" for it.
// What the browser says is looked at again each time the page is back at the front, and when the browser says its
// permission changed (40 to 47): the sentences send the user to the browser's settings and tell them to come back here,
// and the page they come back to is this one, still open. A look that finds what the last one found makes not one call.
// What the user said last counts (48): "No thanks" while a hand-in is on its way is not wiped by it. Someone who never had notifications on sees nothing and nothing is done for them; the page never brings up
// the browser's question by itself.
// Someone who told the browser no at a press and then turned notifications on in its settings is connected when the
// page is back at the front, without another press, and told once (60 to 66, web#187). A press answered with allow in
// the browser's box is told what came of it whichever the page reads first, the browser's word or the question (67).
// The installed copy on a phone or a tablet does not say whose settings the three sentences send the user to (70 to
// 74, web#188).
//   - the browser says "not asked": the core is told to stop, once; the sentence and "Turn notifications back on". The
//     press puts the browser's question, however often it was asked before;
//   - the browser says "not allowed": the core is told to stop, once; where it has to be turned on, and no button. Once
//     it is allowed again, the next load connects by itself, and says once that notifications are back on;
//   - the browser allows them and the core holds nothing: a load subscribes and hands in without a word; when that
//     fails, the sentence and the button.
// After a press: allowed and settled, "back on" for a few seconds; the user said no, one sentence that stays until it
// is closed, and the shell does not bring it up again; the box closed (or never there), nothing the first time and one
// sentence at the button from the second press on, or by itself once a first press has had no answer for three
// seconds (49 to 51). The button never waits for the browser's answer.
// The two words that close the strip: "Got it" puts it away while the browser goes on saying "not allowed"; "No
// thanks" is a refusal: nothing is connected by itself any more, the core's row goes, and Notifications reads as for a
// device that never had notifications on, until "Notify me" is pressed there.
//
// The push layer is a stand-in (`push-stand-in.ts`): nothing asks the real browser, reaches a push service, or shows a
// notification. What a real browser does with its permission box, and with a gesture, is not shown by this file.
// Not here yet: the core saying that its last notification was refused (waits for the core and the contract).
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { FAKE, reset, saveControl, signIn } from "./helpers";
import { BEFORE, CAN, KEY, NOT_YET, PUSH, STOPPED, answers, askedIn, awayAndBack, before, behind, count, did, flag, gives, heldBy, notifyMe, open, openQuietly, permit, reopen, rows, sentence, standIn, strip, tells, unreached } from "./push-stand-in";

test.skip(!FAKE, "these rely on the fake's push row and hooks");
test.beforeEach(async ({ request }) => reset(request));

const BACK = "通知接上了。";
const OFF = "这台设备的通知被关掉了。要在浏览器的设置里打开，这里替你开不了。";
/** The same for a device that never had them on, or whose user said "No thanks": nothing was "turned off" there. */
const OFF_NEVER = "这台设备没开通知。想开，要去浏览器的设置里打开，这里替你开不了。";
const OFF_AFTER = "打开之后回到这里，通知会自己接上。";
const OFF_THEN_PRESS = "打开之后回到这里，点「通知我」。";
const STAYS_OFF = "好，这台设备先不开通知。以后想开，要去浏览器的设置里打开。";
const NOT_ON_YET = "还没开成。浏览器要是问你，点允许才算开。";
const NONE = { ask: 0, read: 0, subscribe: 0, unsubscribe: 0 };
/** How long "back on" stays, and how long a first press waits for the browser's answer before "not on yet" is said by itself (`src/push.ts`; `tests/push-front.test.ts` holds the two to these numbers). */
const BACK_MS = 4000;
const NOT_YET_MS = 3000;

const stripText = (page: Page) => page.getByTestId("notify-strip-text");
/**
 * Where the strip's parts are: the end of the sentence's words (not of its box), each button, the strip's own edges
 * and gap, how high it is, and how the sentence is set (how many lines, and how much of the line the last one takes).
 */
const stripBox = (page: Page) =>
  page.evaluate(() => {
    const strip = document.querySelector<HTMLElement>('[data-testid="notify-strip"]')!;
    const text = strip.querySelector<HTMLElement>('[data-testid="notify-strip-text"]')!;
    const words = document.createRange();
    words.selectNodeContents(text);
    const lines = new Map<number, { left: number; right: number }>();
    for (const r of words.getClientRects()) {
      const top = Math.round(r.top);
      const line = lines.get(top);
      lines.set(top, line ? { left: Math.min(line.left, r.left), right: Math.max(line.right, r.right) } : { left: r.left, right: r.right });
    }
    const set = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, line]) => line);
    const last = set[set.length - 1];
    const box = text.getBoundingClientRect();
    const all = words.getBoundingClientRect();
    const edge = strip.getBoundingClientRect();
    const style = getComputedStyle(strip);
    return {
      height: Math.round(edge.height * 10) / 10,
      told: document.documentElement.style.getPropertyValue("--strip-h"),
      left: Math.round(edge.left + parseFloat(style.paddingLeft)),
      right: Math.round(edge.right - parseFloat(style.paddingRight)),
      gap: parseFloat(style.columnGap),
      textLeft: Math.round(box.left),
      wordsRight: Math.round(all.right),
      wordsBottom: Math.round(all.bottom),
      lines: set.length,
      lastShare: Math.round(((last.right - last.left) / box.width) * 100),
      buttons: [...strip.querySelectorAll("button")].map((b) => {
        const r = b.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) };
      }),
    };
  });
const stripButton = (page: Page, name: string) => strip(page).getByRole("button", { name, exact: true });
/** The part of Notifications that is about this device. */
const device = (page: Page) => page.locator("section").filter({ has: page.getByTestId("notify-state") });
const more = (page: Page) => page.getByTestId("notify-more");
const shot = async (page: Page, info: TestInfo, name: string) => {
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/${name}-${info.project.name}.png` });
};
/**
 * What the real core answers when it fails itself, sentence and all (core `src/errors.ts`). The stand-in keeps the
 * sentence: what the cases hold is that it came and is not shown (web#212).
 */
const FAILS = { status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) };
/** What every page says for an answer of 500 or more, whatever sentence came in it (`common.failed`). */
const FAILED = "出错了，请稍后再试。";
/** The core answers 500 to a hand-in, and to nothing else. */
const handInFails = (context: BrowserContext) => context.route(`**${PUSH}`, (route) => (route.request().method() === "PUT" ? route.fulfill(FAILS) : route.continue()));
/** The core answers 500 to a hand-in and, the first `times` times, to being told to stop. */
const handInAndStopFail = (context: BrowserContext, times: number) => {
  let left = times;
  return context.route(`**${PUSH}`, (route) => {
    const method = route.request().method();
    return method === "PUT" || (method === "DELETE" && left-- > 0) ? route.fulfill(FAILS) : route.continue();
  });
};
/**
 * The strip's button while a press is subscribing and handing in. It is not looked for by its name: a waiting button's
 * name gains "…" from the stylesheet (`button.btn[aria-busy="true"]::after`), so an exact name no longer finds it.
 */
const waiting = (page: Page) => strip(page).locator('button[aria-busy="true"]');
/** Right now, with no waiting for it: nothing on the shell and "back on" nowhere (a check that waits would pass once it had gone). */
async function silentNow(page: Page) {
  await page.waitForTimeout(200);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText(BACK).count()).toBe(0);
}
/** Whatever the page is doing about notifications by itself, or after a word that closed the strip, is over. */
const settled = (page: Page) => page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
/** "Back on" (「通知接上了。」) at the top of the main column, with no button, for a few seconds; then nothing is there. */
async function backOnShell(page: Page) {
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
}
/**
 * From page to page by the app's own links, as a user goes: the app is not loaded again, so nothing of what a load does
 * about notifications is done. `sameLoad` marks the load, `stillSameLoad` says whether the page is still that one.
 */
const sameLoad = (page: Page) => page.evaluate(() => void ((window as unknown as { __load?: number }).__load = 1));
const stillSameLoad = (page: Page) => page.evaluate(() => (window as unknown as { __load?: number }).__load === 1);
async function toSection(page: Page, section: "notify" | "rules") {
  if (!new URL(page.url()).pathname.startsWith("/assistants")) await page.locator('.nav-entry[data-entry="assistants"]').click();
  // The sections are the tab bar on one column and rows of a card beside a column (web#285).
  const tab = page.locator(`nav:is(.tabs, .set-list) a[href="/assistants/${section}"]`);
  await tab.click();
  await expect(page).toHaveURL(new RegExp(`/assistants/${section}$`));
  await expect(tab).toHaveAttribute("aria-current", /page|true/);
  if (section === "notify") await expect(sentence(page)).toBeVisible();
}
/** To the Notifications page, which has no strip. */
const toNotify = (page: Page) => toSection(page, "notify");
/** To another section of the same settings (Rules), which has the strip like every other page. */
const toRules = (page: Page) => toSection(page, "rules");
/** To an address of the app without a load and without a link, as the browser's back and forward do. */
const hop = (page: Page, to: string) =>
  page.evaluate((address) => {
    history.pushState(null, "", address);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);
/**
 * From now on, on this load: how often the page had a strip in it, and how often it had `text` on it, however briefly
 * (a check made afterwards would not see what came and went between two looks).
 */
const watch = (page: Page, text: string) =>
  page.evaluate((t) => {
    const w = window as unknown as { __saw: { strip: number; text: number } };
    w.__saw = { strip: 0, text: 0 };
    const look = () => {
      if (document.querySelector('[data-testid="notify-strip"]')) w.__saw.strip++;
      if (document.body.innerText.includes(t)) w.__saw.text++;
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  }, text);
const saw = (page: Page) => page.evaluate(() => (window as unknown as { __saw: { strip: number; text: number } }).__saw);
/** The height the strip tells the pages that fill the screen exactly; empty when no strip is drawn. */
const stripHeight = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue("--strip-h"));
/** What this browser wrote down about notifications that stopped. */
const written = (page: Page) => page.evaluate(() => localStorage.getItem("ke.notify.broken"));
/** A browser that had notifications on for this device, lost its subscription with its permission, and whose core still holds the row. */
const stopped = (permission: "default" | "denied") => ({ permission, sub: false }) as const;

test("1. had them on, the browser now says not asked: the core is told to stop once and the first screen says so with the button; the press asks, also when it was asked before; allowed: subscribed, handed in, back on for a few seconds", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context, stopped("default"));
  // What an earlier version wrote after its one question no longer stands in the way.
  await page.evaluate(() => localStorage.setItem("ke.notify.asked", "1"));
  await openQuietly(page, "/");

  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await rows(page)).toEqual([]);
  expect(await did(page)).toEqual(NONE);
  // It is a strip in the flow of the page: no dialog, nothing over the page, and the focus is not taken.
  await expect(page.locator('[role="dialog"]:visible, [role="alert"]:visible')).toHaveCount(0);
  expect(await page.locator(".said").count()).toBe(0);
  expect(await strip(page).evaluate((el) => el.contains(document.activeElement) || getComputedStyle(el).position !== "static")).toBe(false);
  const stoppedBox = await stripBox(page);
  console.log(`strip ${info.project.name} 1-stopped: ${JSON.stringify(stoppedBox)}`);
  // At phone width the sentence has the first line to itself and the buttons are under it, at the left, as before
  // the strip was changed for a computer (case 53).
  if (info.project.name === "phone") {
    expect(stoppedBox.buttons[0].top).toBeGreaterThanOrEqual(stoppedBox.wordsBottom - 2);
    expect(stoppedBox.buttons[0].left).toBe(stoppedBox.textLeft);
  }
  await shot(page, info, "1-stopped");

  await answers(page, "granted");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "1-back-on");
  expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  // It stays a few seconds, then goes by itself.
  await page.waitForTimeout(2500);
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page)).toHaveCount(0);

  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText(BACK).count()).toBe(0);
  expect((await did(page)).ask).toBe(1);
});

test("2. the same, and the user tells the browser no: the strip turns into one sentence with Got it; it stays over a change of page; closed, the next opening says nothing, and Notifications says where to turn them on, with no button", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();

  await expect(strip(page)).toHaveAttribute("data-says", "stays_off");
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await expect(strip(page).getByRole("button")).toHaveCount(1);
  await expect(stripButton(page, "知道了")).toBeVisible();
  expect(await page.locator(".said").count()).toBe(0);
  expect((await did(page)).ask).toBe(1);
  await shot(page, info, "2-stays-off");
  await page.locator('.nav-entry[data-entry="digest"]').click();
  await expect(page).toHaveURL(/\/digest/);
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "2-settings-off");
  // The core was told once, at the first opening, and the browser was asked once, at the press.
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual({ ...NONE, ask: 1 });
});

test("2b. the button pressed in Notifications, which has no strip, and the user tells the browser no: the sentence is said there; after Got it, where to turn them on, which has no word to close it; the page gone to next has no strip either", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await expect(reopen(page)).toHaveCount(1);
  await shot(page, info, "2b-settings-stopped");
  await answers(page, "denied");
  await device(page).getByRole("button", { name: "重新打开通知" }).click();

  await expect(sentence(page)).toHaveText(STAYS_OFF);
  expect(await strip(page).count()).toBe(0);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await shot(page, info, "2b-settings-stays-off");
  await device(page).getByRole("button", { name: "知道了" }).click();
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  // The user said no at a press: the shell does not bring it up, on a page that has the strip.
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
});

test("2c. the same as 2b, and Got it not pressed: to another page and back, that sentence is over and the page says where to turn them on; it is the one rule for a device that had them on and for one that never had; the page gone to has no strip", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await sameLoad(page);
  await answers(page, "denied");
  await device(page).getByRole("button", { name: "重新打开通知" }).click();
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();
  // Behind another app and back, the browser still not allowing them: that is not leaving the page.
  await awayAndBack(page);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await toNotify(page);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(await stillSameLoad(page)).toBe(true);
});

test("3. had them on, the browser now says not allowed: the core is told to stop once; two sentences and no button, and the browser is not asked; allowed again in the browser, the next opening connects by itself and says once, for a few seconds, that notifications are back on", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");

  await expect(strip(page)).toHaveAttribute("data-says", "off");
  // This browser is not one whose menus are known for sure: the first and the last sentence, nothing between.
  await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);
  await expect(strip(page).getByRole("button")).toHaveCount(1);
  await expect(stripButton(page, "知道了")).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await rows(page)).toEqual([]);
  expect(await did(page)).toEqual(NONE);
  const offBox = await stripBox(page);
  console.log(`strip ${info.project.name} 3-off: ${JSON.stringify(offBox)}`);
  // At phone width "Got it" is short enough to stand beside the sentence, at the right end of the line, while the
  // sentence takes its lines: as before the strip was changed for a computer.
  if (info.project.name === "phone") {
    expect(offBox.lines).toBeGreaterThan(1);
    expect(offBox.buttons[0].right).toBe(offBox.right);
    expect(offBox.buttons[0].left).toBeGreaterThanOrEqual(offBox.wordsRight);
    expect(offBox.buttons[0].top).toBeLessThan(offBox.wordsBottom);
  }
  await shot(page, info, "3-off");

  // The user went and allowed them, as the strip said: the load connects, and says so where the strip was.
  await permit(page, "granted");
  await open(page, "/");
  await expect(saveControl(page)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  expect(await page.locator(".said").count()).toBe(0);
  await shot(page, info, "3-back-on-by-itself");
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1 });
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  await expect(strip(page)).toHaveCount(0);
  // Said once: the next opening has nothing to say.
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText(BACK).count()).toBe(0);
});

test("4. had them on, the browser allows them, the core holds nothing: a load subscribes and hands in without a word, and Notifications says can receive", async ({ page, context }) => {
  const { calls, present } = await before(page, context, { row: false, sub: false, kept: true });
  await open(page, "/");
  await expect(saveControl(page)).toBeVisible();
  await silentNow(page);

  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  expect(await strip(page).count()).toBe(0);
  expect(await page.locator(".said").count()).toBe(0);
  expect(await page.getByText(BACK).count()).toBe(0);

  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
});

test("5. the same, and the hand-in fails: the sentence and the button; pressed with the core back, it works, and the browser is not asked", async ({ page, context }) => {
  const { calls } = await before(page, context, { row: false, sub: false, kept: true });
  await handInFails(context);
  await open(page, "/");

  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([]);

  // Pressed while the core still refuses: said the way every failed call is, and the button is still there.
  await stripButton(page, "重新打开通知").click();
  await expect(page.locator(".said.bad")).toHaveText(FAILED);
  await expect(stripButton(page, "重新打开通知")).toBeEnabled();

  await context.unroute(`**${PUSH}`);
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(BACK);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  expect((await did(page)).ask).toBe(0);
  // The subscription made at the load is the one handed in.
  expect((await did(page)).subscribe).toBe(1);
});

test("7. a browser without notifications, and the core holds a row: nothing is told to the core and nothing is said", async ({ page, context }) => {
  const { calls } = await before(page, context);
  await context.addInitScript(() => {
    delete (window as unknown as { PushManager?: unknown }).PushManager;
  });
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
  expect(calls).toEqual([]);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

test("8. two pages opened together, the second taking its turn just after the first told the core, and not reached by what the first wrote down: the core is told to stop once, and both say the same", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  const other = await context.newPage();
  // The order that told the core twice (web#227): the second page has read the device while the core still had the
  // row; it takes its turn at the lock after the first page's word to the core got through; and what the first page
  // wrote down about that is not what the second reads. None of the three is left to chance here.
  await unreached(other);
  let through: () => void = () => undefined;
  const kept = new Promise<void>((done) => (through = done));
  // The first page's word to the core is kept on its way until the second page waits for its turn.
  await context.route(`**${PUSH}`, async (route) => {
    if (route.request().method() === "DELETE") await kept;
    await route.continue();
  });
  const telling = page.waitForRequest((r) => r.method() === "DELETE" && new URL(r.url()).pathname === PUSH);
  await page.goto("/");
  await telling;
  const read = other.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/devices/me");
  await other.goto("/");
  expect(((await (await read).json()) as { device: { notifications: boolean } }).device.notifications).toBe(true);
  await expect.poll(() => page.evaluate(async () => ((await navigator.locks.query()).pending ?? []).filter((lock) => lock.name === "ke-push").length)).toBe(1);
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  through();
  for (const p of [page, other]) {
    await expect(stripText(p)).toHaveText(STOPPED);
    await p.evaluate(() => navigator.locks.request("ke-push", () => undefined));
  }
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  for (const p of [page, other]) {
    await expect(strip(p)).toHaveAttribute("data-says", "stopped");
    await expect(stripButton(p, "重新打开通知")).toBeVisible();
  }
  expect(await rows(page)).toEqual([]);
  // Both wrote down that the core has no row: the first when its word got through, the second when the core said so.
  for (const p of [page, other]) await expect.poll(async () => JSON.parse((await written(p)) ?? "null")).toMatchObject({ told: true });
  // "No thanks" on the second page goes the same way, and finds it written down: the core is told nothing.
  await stripButton(other, "不用了").click();
  await expect(strip(other)).toHaveCount(0);
  await settled(other);
  expect(calls).toEqual([`DELETE ${PUSH}`]);
});

test("8b. two pages loaded at the same moment, the order left to the browser: the core is told to stop once, and both say the same", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  const other = await context.newPage();
  await Promise.all([page.goto("/"), other.goto("/")]);
  for (const p of [page, other]) {
    await expect(stripText(p)).toHaveText(STOPPED);
    await p.evaluate(() => navigator.locks.request("ke-push", () => undefined));
  }
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  for (const p of [page, other]) {
    await expect(strip(p)).toHaveAttribute("data-says", "stopped");
    await expect(stripButton(p, "重新打开通知")).toBeVisible();
  }
  expect(await rows(page)).toEqual([]);
});

test("9. the page at /save, and a device of the save tier: nothing is done and nothing is said", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  await page.goto(`/save#u=${encodeURIComponent("https://example.com/notify-stopped/save")}&s=sc`);
  await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
  await page.waitForTimeout(700);
  expect(await strip(page).count()).toBe(0);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);

  // The same browser as a device of the save tier: the app's own page leaves it alone too.
  const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential") ?? "")}` };
  expect((await page.request.post("/__test/set-tier", { headers, data: { tier: "save" } })).ok()).toBe(true);
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  expect(calls).toEqual([]);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

test("10. the strip hangs on the shell: it is the same strip from page to page; No thanks closes it for good: the next opening does not bring it up, the core is not told again, and Notifications reads as for a device that never had them on", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  // On a screen wide enough for a list and what is open beside it, the two still end where the screen ends.
  if (info.project.name === "desktop") expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  await strip(page).evaluate((el) => el.setAttribute("data-seen", "1"));
  for (const [entry, address] of [["digest", /\/digest/], ["notes", /\/notes/], ["assistants", /\/assistants/], ["today", /\/$/]] as const) {
    await page.locator(`.nav-entry[data-entry="${entry}"]`).click();
    await expect(page).toHaveURL(address);
    await expect(strip(page)).toHaveAttribute("data-seen", "1");
    await expect(stripText(page)).toHaveText(STOPPED);
  }

  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  await shot(page, info, "10-settings-after-no-thanks");
  // The core was told once, at the first opening, when the browser said "not asked"; the refusal had nothing left to remove.
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);
});

test("10b. the button pressed in Notifications, which has no strip, and the browser's box answered with allow: on again, said there once for a few seconds; the page gone to next has no strip and says nothing", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await answers(page, "granted");
  await device(page).getByRole("button", { name: "重新打开通知" }).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(page.getByTestId("notify-back")).toHaveText(BACK);
  await expect(page.getByText(BACK)).toHaveCount(1);
  expect(await strip(page).count()).toBe(0);
  await shot(page, info, "10-settings-back-on");
  await expect(page.getByTestId("notify-back")).toHaveCount(0);
  await expect(sentence(page)).toHaveText(CAN);
  expect((await did(page)).ask).toBe(1);
  await toRules(page);
  await silentNow(page);
});

test("12. the browser's box is closed, or never comes up: nothing is said and the button stays; pressed again, the browser is asked again and one sentence takes the place of the strip's own, the two buttons staying; a third press, the same; the next opening says that notifications stopped, as before", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await answers(page, "default");
  const press = stripButton(page, "重新打开通知");

  await press.click();
  await expect(press).toBeEnabled();
  expect((await did(page)).ask).toBe(1);
  expect(await page.locator(".said").count()).toBe(0);
  await expect(stripText(page)).toHaveText(STOPPED);

  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(press).toBeEnabled();
  await expect(stripButton(page, "不用了")).toBeVisible();
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  expect((await did(page)).ask).toBe(2);
  // Point twelve: how the new sentence is set on the strip (measured, not held to a number).
  console.log(`strip ${info.project.name} 12-not-on-yet zh: ${JSON.stringify(await stripBox(page))}`);
  await shot(page, info, "12-not-on-yet");

  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  await expect.poll(async () => (await did(page)).ask).toBe(3);
  // What an earlier version wrote after its one question is not written any more.
  expect(await page.evaluate(() => localStorage.getItem("ke.notify.asked"))).toBeNull();

  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(strip(page).getByRole("button")).toHaveCount(2);

  // Allowed at the next press: it is on.
  await answers(page, "granted");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(BACK);
  expect((await did(page)).ask).toBe(4);
});

test("12b. the same in Notifications, which has no strip: the sentence is said there, at the button; on the page gone to next the strip is as it was, with its own sentence", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await answers(page, "default");
  const press = device(page).getByRole("button", { name: "重新打开通知" });
  await press.click();
  await expect(press).toBeEnabled();
  await expect(page.getByTestId("notify-not-yet")).toHaveCount(0);
  await press.click();
  await expect(device(page).getByTestId("notify-not-yet")).toHaveText(NOT_ON_YET);
  await expect(press).toBeEnabled();
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await expect(reopen(page)).toHaveCount(1);
  await expect(page.getByText(NOT_ON_YET)).toHaveCount(1);
  expect((await did(page)).ask).toBe(2);
  await shot(page, info, "12b-settings-not-on-yet");
  await toRules(page);
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(strip(page).getByRole("button")).toHaveCount(2);
});

test("12c. the browser never answers its question (the box was put away, or waits in the address bar): the button can be pressed again at once; pressed again, the sentence; answered with allow much later, subscribed and handed in once each, back on, and the sentence is gone", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await flag(page, "hold", true);
  const press = stripButton(page, "重新打开通知");

  await press.click();
  await expect(press).toBeEnabled();
  await expect(press).not.toHaveAttribute("aria-busy", "true");
  await expect(stripText(page)).toHaveText(STOPPED);
  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(press).toBeEnabled();
  expect((await did(page)).ask).toBe(2);
  expect(count(calls, `PUT ${PUSH}`)).toBe(0);

  // The user finds the browser's box and allows: both questions are answered by that one click.
  await answers(page, "granted");
  await flag(page, "hold", false);
  await expect(stripText(page)).toHaveText(BACK);
  await expect(page.getByText(NOT_ON_YET)).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
  await page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
  expect(await did(page)).toMatchObject({ ask: 2, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  expect(await page.locator(".said").count()).toBe(0);
});

test("12d. the question gives back not allowed and the browser goes on saying not asked (a private window of Chrome): it is not taken for a no; nothing is said, and a second press says not on yet", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await gives(page, "denied");
  const press = stripButton(page, "重新打开通知");
  await press.click();
  await expect.poll(async () => (await did(page)).ask).toBe(1);
  await page.waitForTimeout(300);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  // The next opening goes by what the browser says: not asked, so the sentence is the one from before, in Notifications
  // and on the strip of the page gone to next.
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await toRules(page);
  await expect(stripText(page)).toHaveText(STOPPED);
});

test("12e. the browser's question is put within the press itself, on the strip and in Notifications alike: nothing is waited for before it", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await answers(page, "default");
  await stripButton(page, "重新打开通知").click();
  await expect.poll(async () => (await did(page)).ask).toBe(1);
  // The strip is not on the Notifications page: its button is pressed on the page before, the other one there.
  await toNotify(page);
  await device(page).getByRole("button", { name: "重新打开通知" }).click();
  await expect.poll(async () => (await did(page)).ask).toBe(2);
  expect(await askedIn(page)).toEqual(["press", "press"]);
});

test("12f. Notify me, for a device that never had them on: the same; and what an earlier version wrote after its one question is neither read nor written", async ({ page, context }) => {
  await before(page, context, { permission: "default", row: false, sub: false });
  await page.evaluate(() => localStorage.setItem("ke.notify.asked", "1"));
  await openQuietly(page, "/assistants/notify");
  await answers(page, "default");
  await notifyMe(page).click();
  await expect(notifyMe(page)).toBeEnabled();
  await expect(page.getByTestId("notify-not-yet")).toHaveCount(0);
  await notifyMe(page).click();
  await expect(device(page).getByTestId("notify-not-yet")).toHaveText(NOT_ON_YET);
  await expect(sentence(page)).toHaveText(NOT_YET);
  expect(await strip(page).count()).toBe(0);
  await expect.poll(async () => (await did(page)).ask).toBe(2);
  expect(await askedIn(page)).toEqual(["press", "press"]);
  expect(await page.evaluate(() => localStorage.getItem("ke.notify.asked"))).toBe("1");
});

test("13. never had them on: not asked, also when an earlier version asked once: not turned on yet and Notify me, and the press asks; not allowed in the browser's box: the sentence for a user who said no, with Got it and nothing after it, which has no clock and writes nothing; closed: that notifications are not on, where to turn them on and then to press Notify me, with no promise that they connect by themselves; no strip", async ({ page, context }, info) => {
  const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
  await page.evaluate(() => localStorage.setItem("ke.notify.asked", "1"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(await strip(page).count()).toBe(0);
  expect(calls).toEqual([]);

  await answers(page, "denied");
  await notifyMe(page).click();
  // The user said no in the browser's box: said softly first, as for a device that had them on.
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();
  expect(await strip(page).count()).toBe(0);
  expect((await did(page)).ask).toBe(1);
  // Of this opening only: nothing is written down in this browser and the core is asked nothing.
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();
  // It has no clock: past the few seconds of "back on" it is still there.
  await page.waitForTimeout(BACK_MS + 600);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await shot(page, info, "13-settings-stays-off-never-on");
  // Closed: how the device is. It never had them on, so nothing was "turned off".
  await device(page).getByRole("button", { name: "知道了" }).click();
  await expect(sentence(page)).toHaveText(OFF_NEVER);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF)).toHaveCount(0);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  await shot(page, info, "13-settings-off-never-on");
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();

  // Allowed later in the browser: still nothing by itself; Notify me turns them on, and nothing says "back on".
  await permit(page, "granted");
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  expect(calls).toEqual([]);
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(count(calls, `GET ${KEY}`)).toBeGreaterThan(0);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
});

/** A device that never had them on, in Notifications, having pressed Notify me and told the browser no: that sentence is on the page. */
async function neverOnSaidNo(page: Page, context: BrowserContext) {
  const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await sameLoad(page);
  await answers(page, "denied");
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  return calls;
}
/** How the device is, for one that never had them on, the browser not allowing them: two sentences, no button, and not that other sentence. */
async function standingNeverOn(page: Page) {
  await expect(sentence(page)).toHaveText(OFF_NEVER);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
}

test("13b. that sentence not closed, and to another page of the app and back: it is over; the page says how the device is and does not say it again; the page gone to has no strip; nothing written, not one call", async ({ page, context }) => {
  const calls = await neverOnSaidNo(page, context);
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await toNotify(page);
  await standingNeverOn(page);
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();
});

test("13c. that sentence not closed, and the page opened anew: the page says how the device is and does not say it again", async ({ page, context }) => {
  const calls = await neverOnSaidNo(page, context);
  await openQuietly(page, "/assistants/notify");
  await standingNeverOn(page);
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();
});

test("13d. that sentence not closed, the page behind another app and back at the front with the browser still not allowing them: it stays (that is not leaving the page); the browser then says not asked: it goes, and does not come back in this opening", async ({ page, context }) => {
  const calls = await neverOnSaidNo(page, context);
  await awayAndBack(page);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();
  await permit(page, "default");
  await awayAndBack(page);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  // Not allowed again, without a press: how the device is, not the sentence about having said no.
  await permit(page, "denied");
  await awayAndBack(page);
  await standingNeverOn(page);
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();
});

test("13e. not on yet for a device that never had them on, and the browser found not allowing them when the page is back at the front: that sentence takes its place, with Got it, and the two are never on the page together; closed with Got it, it does not come back: not by a change of page, not by coming back to the front, not when the open question gives back", async ({ page, context }, info) => {
  const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await sameLoad(page);
  await flag(page, "hold", true);
  await notifyMe(page).click();
  await expect(device(page).getByTestId("notify-not-yet")).toHaveText(NOT_ON_YET);
  // From now on: was there a moment with both sentences on the page?
  await page.evaluate(
    ([a, b]) => {
      const w = window as unknown as { __both: number };
      w.__both = 0;
      const look = () => {
        const text = document.body.innerText;
        if (text.includes(a) && text.includes(b)) w.__both++;
      };
      look();
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    },
    [NOT_ON_YET, STAYS_OFF],
  );
  await permit(page, "denied");
  await awayAndBack(page);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(page.getByText(NOT_ON_YET)).toHaveCount(0);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __both: number }).__both)).toBe(0);
  await shot(page, info, "13e-settings-stays-off-after-not-on-yet");
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();

  // Got it: over for good.
  await device(page).getByRole("button", { name: "知道了" }).click();
  await standingNeverOn(page);
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
  await toNotify(page);
  await standingNeverOn(page);
  await awayAndBack(page);
  await standingNeverOn(page);
  // The question that was still open gives back, with not allowed: its answer was acted on already.
  await flag(page, "hold", false);
  await page.waitForTimeout(600);
  await standingNeverOn(page);
  expect(await page.evaluate(() => (window as unknown as { __both: number }).__both)).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([]);
  expect(await written(page)).toBeNull();
});

test("13f. never had them on and never pressed Notify me; the browser found not allowing them when the page is back at the front: how the device is and nothing more: not the sentence about having said no, no Got it, not one call", async ({ page, context }) => {
  const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await sameLoad(page);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await watch(page, STAYS_OFF);
  await permit(page, "denied");
  await awayAndBack(page);
  await standingNeverOn(page);
  expect((await saw(page)).text).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([]);
  expect(await did(page)).toEqual(NONE);
  expect(await written(page)).toBeNull();
});

// ---- Told the browser no at a press, turned notifications on in its settings, and back at the front with that sentence
// still on the screen (web#187; user experience and cto, 2026-12-07 and 12-08). The page connects by itself and says
// once "back on", where the button was pressed. While it connects, and when that does not work, one cell stands where
// the sentence stood: "it's on in settings, one more step" with the button "Connect notifications", which reads
// "Connecting…" while it waits and waits ten seconds at most (`WAIT_MS` in `src/push.ts`; `tests/push-front.test.ts`
// holds it to that number). There is no moment between the two at which the page reads "not turned on yet" with
// "Notify me". The same when it is "not on yet" that was on the screen (66). In both languages: the words are user
// experience's.
const WAIT_MS = 10000;
const WORDS_187 = {
  zh: {
    me: "通知我",
    reopen: "重新打开通知",
    gotIt: "知道了",
    noThanks: "不用了",
    staysOff: STAYS_OFF,
    oneMore: "设置里已经打开了，还差最后一下。",
    connect: "接上通知",
    connecting: "正在接上…",
    back: BACK,
    can: CAN,
    notYet: NOT_YET,
    notOnYet: NOT_ON_YET,
    stopped: STOPPED,
    offline: "连不上，请稍后再试。",
    failed: FAILED,
  },
  en: {
    me: "Notify me",
    reopen: "Turn notifications back on",
    gotIt: "Got it",
    noThanks: "No thanks",
    staysOff: "OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.",
    oneMore: "It's on in settings — one more step.",
    connect: "Connect notifications",
    connecting: "Connecting…",
    back: "Notifications are on.",
    can: "This device can receive notifications.",
    notYet: "Notifications are not turned on for this device yet.",
    notOnYet: "Not on yet. If your browser asks, choose Allow to finish.",
    stopped: "Notifications stopped on this device.",
    offline: "No connection. Try again later.",
    failed: "Something went wrong. Try again later.",
  },
};
/** The button of "one more step", on the strip or in Notifications (a page has one of the two). */
const connect = (page: Page) => page.getByTestId("notify-connect");
/** Away and back at the front, and nothing is waited for: what the page then does may still be on its way. */
async function backAtFront(page: Page) {
  await behind(page, true);
  await behind(page, false);
}
/** The core does not answer a hand-in until what this gives back is called; then it answers it as it would have. */
async function handInHeld(context: BrowserContext) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => (release = done));
  await context.route(`**${PUSH}`, async (route) => {
    if (route.request().method() === "PUT") await gate;
    await route.continue().catch(() => undefined);
  });
  return release;
}
/** The core takes a while over a hand-in. */
const handInSlow = (context: BrowserContext, ms: number) =>
  context.route(`**${PUSH}`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, ms));
    await route.continue().catch(() => undefined);
  });
/**
 * From now on, on this load: every sentence the device's line read, and every word a button beside it or on the strip
 * read, however briefly, in the order they first came (a check made afterwards would not see what came and went).
 */
const reads = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __read: { lines: string[]; buttons: string[] } };
    w.__read = { lines: [], buttons: [] };
    const look = () => {
      const line = document.querySelector('[data-testid="notify-state"]');
      const text = line?.textContent ?? "";
      if (text && !w.__read.lines.includes(text)) w.__read.lines.push(text);
      const buttons = [...(line?.closest("section")?.querySelectorAll("button") ?? []), ...document.querySelectorAll('[data-testid="notify-strip"] button')];
      for (const b of buttons) {
        const word = b.textContent ?? "";
        if (word && !w.__read.buttons.includes(word)) w.__read.buttons.push(word);
      }
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
const readSoFar = (page: Page) => page.evaluate(() => (window as unknown as { __read: { lines: string[]; buttons: string[] } }).__read);
/**
 * From now on, on this load: what the device's line and the buttons beside it (or the strip's sentence and its buttons,
 * where the page has the strip) read after each change of the page, one entry for each time it differed from the one
 * before. `reads` keeps what was read at all; this keeps the order, so that something coming back is seen.
 */
const follows = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __followed: string[] };
    w.__followed = [];
    const look = () => {
      const line = document.querySelector('[data-testid="notify-state"]');
      const strip = document.querySelector('[data-testid="notify-strip"]');
      const text = line?.textContent ?? strip?.querySelector('[data-testid="notify-strip-text"]')?.textContent ?? "";
      const buttons = [...((line ? line.closest("section") : strip)?.querySelectorAll("button") ?? [])].map((b) => b.textContent ?? "");
      const now = [text, ...buttons].join(" | ");
      if (w.__followed[w.__followed.length - 1] !== now) w.__followed.push(now);
    };
    look();
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
const followed = (page: Page) => page.evaluate(() => (window as unknown as { __followed: string[] }).__followed);

for (const lang of ["zh", "en"] as const) {
  const w = WORDS_187[lang];
  const inLang = async (page: Page) => {
    if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  };
  /** Never had them on, in Notifications: "Notify me", "do not allow" in the browser's box, and that sentence is on the page. */
  async function neverOnToldNo(page: Page, context: BrowserContext) {
    await inLang(page);
    const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/assistants/notify");
    await sameLoad(page);
    await answers(page, "denied");
    await device(page).getByRole("button", { name: w.me, exact: true }).click();
    await expect(sentence(page)).toHaveText(w.staysOff);
    return calls;
  }
  /** Had them on, on a page with the strip: "Turn notifications back on", "do not allow", and that sentence is on the strip. */
  async function hadOnToldNo(page: Page, context: BrowserContext) {
    await inLang(page);
    const { calls } = await before(page, context, stopped("default"));
    await openQuietly(page, "/");
    await sameLoad(page);
    await answers(page, "denied");
    await stripButton(page, w.reopen).click();
    await expect(stripText(page)).toHaveText(w.staysOff);
    return calls;
  }
  /** The cell on the strip, its button not waiting: the user allowed them in the browser's settings and is back, and the hand-in failed. */
  async function cellOnStrip(page: Page, context: BrowserContext) {
    const calls = await hadOnToldNo(page, context);
    await handInFails(context);
    await permit(page, "granted");
    await awayAndBack(page);
    await expect(strip(page)).toHaveAttribute("data-says", "one_more");
    await expect(stripText(page)).toHaveText(w.oneMore);
    await expect(strip(page).getByRole("button")).toHaveText([w.connect, w.noThanks]);
    await expect(connect(page)).toBeEnabled();
    expect(await page.locator(".said").count()).toBe(0);
    return calls;
  }

  test(`60 (${lang}). never had them on, Notify me, do not allow in the browser's box, then allowed in its settings and back at the front: connected with no further press; while the hand-in is on its way the cell stands there with its button reading Connecting and waiting; then back on once and can receive; the line never read not turned on yet and no button read Notify me; back at the front again, not one call`, async ({ page, context }, info) => {
    const calls = await neverOnToldNo(page, context);
    await handInSlow(context, 1500);
    await reads(page);
    await permit(page, "granted");
    await backAtFront(page);
    await expect(connect(page)).toHaveText(w.connecting);
    await expect(connect(page)).toBeDisabled();
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(more(page)).toHaveCount(0);
    // Its own words say that it waits: the style sheet adds no second "…".
    expect(await connect(page).evaluate((b) => getComputedStyle(b, "::after").content)).toBe("none");
    await shot(page, info, `60-settings-connecting-${lang}`);

    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    expect(await strip(page).count()).toBe(0);
    expect(await page.locator(".said").count()).toBe(0);
    const read = await readSoFar(page);
    expect(read.lines).toEqual([w.staysOff, w.oneMore, w.can]);
    expect(read.buttons).toEqual([w.gotIt, w.connecting]);
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await written(page)).toBeNull();
    // Said once, for a few seconds.
    await expect(page.getByTestId("notify-back")).toHaveCount(0);
    await expect(sentence(page)).toHaveText(w.can);
    const sofar = { calls: calls.length, did: await did(page) };
    await awayAndBack(page);
    expect(calls.length).toBe(sofar.calls);
    expect(await did(page)).toEqual(sofar.did);
    expect(await page.getByText(w.back, { exact: true }).count()).toBe(0);
  });

  test(`61 (${lang}). the same, and the hand-in fails: no error on the screen; the cell stays, with Connect notifications, which can be pressed, and never not turned on yet with Notify me; pressed while it still fails, the error is said as every failed call is and the cell stays; pressed when it works, back on once`, async ({ page, context }, info) => {
    const calls = await neverOnToldNo(page, context);
    await handInFails(context);
    await reads(page);
    await permit(page, "granted");
    await awayAndBack(page);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(more(page)).toHaveCount(0);
    expect(await page.locator(".said").count()).toBe(0);
    expect(await strip(page).count()).toBe(0);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await written(page)).toBeNull();
    await shot(page, info, `61-settings-one-more-${lang}`);

    await connect(page).click();
    await expect(page.locator(".said")).toHaveText(w.failed);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    expect(count(calls, `PUT ${PUSH}`)).toBe(2);

    await context.unroute(`**${PUSH}`);
    await connect(page).click();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    const read = await readSoFar(page);
    expect(read.lines).toEqual([w.staysOff, w.oneMore, w.can]);
    expect([...read.buttons].sort()).toEqual([w.gotIt, w.connecting, w.connect].sort());
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(count(calls, `PUT ${PUSH}`)).toBe(3);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  });

  test(`62 (${lang}). the limit: the hand-in does not come back. Connecting by itself, the button waits ten seconds and can then be pressed, with no error and the cell as it was; pressed, nothing is handed in a second time and it waits again; ten seconds on, the press is told once that it did not connect and the button is back; the hand-in gets through afterwards: back on once`, async ({ page, context }, info) => {
    await page.clock.install();
    const calls = await neverOnToldNo(page, context);
    const release = await handInHeld(context);
    await permit(page, "granted");
    await backAtFront(page);
    await expect(connect(page)).toHaveText(w.connecting);
    await expect(connect(page)).toBeDisabled();
    await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(1);
    await page.clock.fastForward(WAIT_MS / 2);
    expect(await connect(page).isDisabled()).toBe(true);
    await page.clock.fastForward(WAIT_MS / 2 + 100);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(sentence(page)).toHaveText(w.oneMore);
    expect(await page.locator(".said").count()).toBe(0);

    // A press of the user's own joins what is on its way.
    await connect(page).click();
    await expect(connect(page)).toHaveText(w.connecting);
    await expect(connect(page)).toBeDisabled();
    await page.clock.fastForward(WAIT_MS + 100);
    await expect(page.locator(".said")).toHaveText(w.offline);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(sentence(page)).toHaveText(w.oneMore);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect((await did(page)).subscribe).toBe(1);
    // The sentence comes in over a fifth of a second: the picture is taken when it is fully there.
    await expect.poll(() => page.locator(".said").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    await shot(page, info, `62-settings-limit-own-press-${lang}`);

    release();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  });

  test(`63 (${lang}). had them on, the strip's button, do not allow, then allowed in the browser's settings and back at the front, and the hand-in fails: the cell is on the strip, with Connect notifications and No thanks, and no error; it stays from page to page; pressed there when it works, back on is said on the strip`, async ({ page, context }, info) => {
    const calls = await cellOnStrip(page, context);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    await shot(page, info, `63-strip-one-more-${lang}`);
    await toRules(page);
    await expect(stripText(page)).toHaveText(w.oneMore);
    await expect(strip(page).getByRole("button")).toHaveText([w.connect, w.noThanks]);

    await context.unroute(`**${PUSH}`);
    await connect(page).click();
    await expect(strip(page)).toHaveAttribute("data-says", "back");
    await expect(stripText(page)).toHaveText(w.back);
    await expect(strip(page).getByRole("button")).toHaveCount(0);
    await expect(strip(page)).toHaveCount(0);
    expect(await page.locator(".said").count()).toBe(0);
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(count(calls, `PUT ${PUSH}`)).toBe(2);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await written(page)).toBeNull();
  });

  test(`63b (${lang}). the same with the hand-in getting through: while it is on its way the strip has the cell, its button reading Connecting and waiting; then back on once, on the strip`, async ({ page, context }, info) => {
    const calls = await hadOnToldNo(page, context);
    await handInSlow(context, 1500);
    await reads(page);
    await permit(page, "granted");
    await backAtFront(page);
    await expect(strip(page)).toHaveAttribute("data-says", "one_more");
    await expect(connect(page)).toHaveText(w.connecting);
    await expect(connect(page)).toBeDisabled();
    await expect(stripText(page)).toHaveText(w.oneMore);
    await shot(page, info, `63b-strip-connecting-${lang}`);
    await expect(strip(page)).toHaveAttribute("data-says", "back");
    await expect(stripText(page)).toHaveText(w.back);
    await expect(strip(page)).toHaveCount(0);
    // The strip's own sentence and button for a device whose notifications stopped were not there for a moment.
    expect((await readSoFar(page)).buttons).toEqual([w.gotIt, w.connecting, w.noThanks]);
    await settled(page);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`64 (${lang}). No thanks on the strip under that cell: the strip is gone and the refusal is written down; the cell is on the Notifications page, with its button; pressed there, connected, and back on is said there`, async ({ page, context }) => {
    await cellOnStrip(page, context);
    await stripButton(page, w.noThanks).click();
    await expect(strip(page)).toHaveCount(0);
    await settled(page);
    expect(JSON.parse((await written(page))!)).toMatchObject({ declined: true });
    expect(await rows(page)).toEqual([]);

    await toNotify(page);
    expect(await strip(page).count()).toBe(0);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(device(page).getByRole("button")).toHaveCount(1);

    await context.unroute(`**${PUSH}`);
    await connect(page).click();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    expect(await strip(page).count()).toBe(0);
    await settled(page);
    expect(await written(page)).toBeNull();
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`64b (${lang}). the same, not pressed, and the Notifications page left: the cell is over; coming back, not turned on yet with Notify me, as for every device whose user said No thanks; no strip on any page`, async ({ page, context }) => {
    const calls = await cellOnStrip(page, context);
    await stripButton(page, w.noThanks).click();
    await expect(strip(page)).toHaveCount(0);
    await settled(page);
    await toNotify(page);
    await expect(sentence(page)).toHaveText(w.oneMore);
    const sofar = { calls: calls.length, did: await did(page) };
    await toRules(page);
    expect(await strip(page).count()).toBe(0);
    await toNotify(page);
    await expect(sentence(page)).toHaveText(w.notYet);
    await expect(device(page).getByRole("button", { name: w.me, exact: true })).toBeVisible();
    await expect(page.getByText(w.oneMore, { exact: true })).toHaveCount(0);
    await expect(connect(page)).toHaveCount(0);
    expect(await strip(page).count()).toBe(0);
    expect(await stillSameLoad(page)).toBe(true);
    expect(await did(page)).toEqual(sofar.did);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  });

  test(`65 (${lang}). No thanks on the strip while that button waits: what was handed in is removed again and back on is said nowhere; the strip is gone; on the Notifications page the cell is there, its button not waiting`, async ({ page, context }) => {
    const calls = await hadOnToldNo(page, context);
    await handInSlow(context, 1500);
    await permit(page, "granted");
    await watch(page, w.back);
    await backAtFront(page);
    await expect(connect(page)).toHaveText(w.connecting);
    await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(1);
    await stripButton(page, w.noThanks).click();
    await expect(strip(page)).toHaveCount(0);
    await page.waitForTimeout(1800);
    await settled(page);
    expect(await rows(page)).toEqual([]);
    expect((await saw(page)).text).toBe(0);
    expect(await page.locator(".said").count()).toBe(0);
    expect(JSON.parse((await written(page))!)).toMatchObject({ declined: true, told: true });

    await toNotify(page);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    expect(await strip(page).count()).toBe(0);
    expect(await stillSameLoad(page)).toBe(true);
  });

  // "Not on yet" on the screen, allowed in the browser's settings, back at the front, and the page cannot connect: the
  // same cell (cto, 2026-12-08 02:21). Before, the sentence went, the page read "not turned on yet" with "Notify me"
  // again and nothing was said; a second press brought the error.
  test(`66 (${lang}). never had them on, Notify me twice with the box closed, so not on yet is said; allowed in the browser's settings and back at the front, and the hand-in fails: the cell takes the place of the line and of Notify me, and nothing comes back between them; no error; pressed while it fails, the error; pressed when it works, back on once`, async ({ page, context }, info) => {
    await inLang(page);
    const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/assistants/notify");
    await sameLoad(page);
    await answers(page, "default");
    const me = device(page).getByRole("button", { name: w.me, exact: true });
    await me.click();
    await expect(me).toBeEnabled();
    await me.click();
    await expect(device(page).getByTestId("notify-not-yet")).toHaveText(w.notOnYet);
    await expect(sentence(page)).toHaveText(w.notYet);
    await handInFails(context);
    await follows(page);
    await permit(page, "granted");
    await awayAndBack(page);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toHaveText(w.connect);
    await expect(connect(page)).toBeEnabled();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(page.getByText(w.notOnYet, { exact: true })).toHaveCount(0);
    expect(await page.locator(".said").count()).toBe(0);
    // What the line and its button read, change by change: "not turned on yet" with "Notify me" before; then the cell,
    // waiting; then the cell, its button to be pressed. "Notify me" does not come back.
    expect(await followed(page)).toEqual([`${w.notYet} | ${w.me}`, `${w.oneMore} | ${w.connecting}`, `${w.oneMore} | ${w.connect}`]);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await written(page)).toBeNull();
    await shot(page, info, `66-settings-one-more-after-not-on-yet-${lang}`);

    await connect(page).click();
    await expect(page.locator(".said")).toHaveText(w.failed);
    await expect(sentence(page)).toHaveText(w.oneMore);
    await expect(connect(page)).toBeEnabled();
    await context.unroute(`**${PUSH}`);
    await connect(page).click();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(await did(page)).toMatchObject({ ask: 2, subscribe: 1, unsubscribe: 0 });
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  });

  test(`66b (${lang}). had them on, the strip's button twice with the box closed, so not on yet is on the strip; allowed in the browser's settings and back at the front, and the hand-in fails: the cell is on the strip, with Connect notifications and No thanks; the strip's own sentence that notifications stopped does not come up between them; no error`, async ({ page, context }, info) => {
    await inLang(page);
    const { calls } = await before(page, context, stopped("default"));
    await openQuietly(page, "/");
    await sameLoad(page);
    await answers(page, "default");
    const again = stripButton(page, w.reopen);
    await again.click();
    await expect(again).toBeEnabled();
    await again.click();
    await expect(stripText(page)).toHaveText(w.notOnYet);
    await handInFails(context);
    await follows(page);
    await permit(page, "granted");
    await awayAndBack(page);
    await expect(strip(page)).toHaveAttribute("data-says", "one_more");
    await expect(stripText(page)).toHaveText(w.oneMore);
    await expect(strip(page).getByRole("button")).toHaveText([w.connect, w.noThanks]);
    await expect(connect(page)).toBeEnabled();
    expect(await page.locator(".said").count()).toBe(0);
    expect(await followed(page)).toEqual([`${w.notOnYet} | ${w.reopen} | ${w.noThanks}`, `${w.oneMore} | ${w.connecting} | ${w.noThanks}`, `${w.oneMore} | ${w.connect} | ${w.noThanks}`]);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    await shot(page, info, `66b-strip-one-more-after-not-on-yet-${lang}`);
    expect(await stillSameLoad(page)).toBe(true);
  });

  // 67: the browser's box answered with allow on the spot, and the page reads that before the question gives back (user
  // experience on web#187, PR comment 7490287619, point 6). Nothing of the press is on the screen yet, so there is no
  // sentence for "one more step" to take the place of: what the answer comes to is the press's own, as when the question
  // gives back first. Before, a hand-in that failed left "not turned on yet" with "Notify me" again and not a word.
  /** The user chooses allow in the box: the browser allows them and says so; the question gives back only when the test lets it. */
  async function allowsBeforeGivingBack(page: Page) {
    await permit(page, "granted");
    await tells(page);
  }
  /** Never had them on, in Notifications: "Notify me", and the browser's box is open; nothing is on the screen yet. */
  async function neverOnBoxOpen(page: Page, context: BrowserContext) {
    await inLang(page);
    const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/assistants/notify");
    await sameLoad(page);
    await flag(page, "hold", true);
    await device(page).getByRole("button", { name: w.me, exact: true }).click();
    await expect.poll(async () => (await did(page)).ask).toBe(1);
    return calls;
  }
  /** The sentence about what just happened is fully there (it comes in over a fifth of a second). */
  const saidInFull = (page: Page) => expect.poll(() => page.locator(".said").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

  test(`67 (${lang}). never had them on, Notify me, and nothing on the screen yet; allow in the browser's box, read by the page before the question gives back, and the hand-in fails: the error is said once, as every failed call is; the page reads not turned on yet with Notify me, which can be pressed, and the cell never comes up; the question gives back: nothing more is said, not on yet is never said, and nothing is handed in again`, async ({ page, context }, info) => {
    const calls = await neverOnBoxOpen(page, context);
    await handInFails(context);
    await follows(page);
    await allowsBeforeGivingBack(page);
    await expect(page.locator(".said.bad")).toHaveText(w.failed);
    await expect(sentence(page)).toHaveText(w.notYet);
    await expect(device(page).getByRole("button", { name: w.me, exact: true })).toBeEnabled();
    await expect(connect(page)).toHaveCount(0);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    await saidInFull(page);
    await shot(page, info, `67-settings-allowed-read-first-press-told-${lang}`);

    // Said once: it goes after its few seconds, and the question giving back brings nothing.
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
    await flag(page, "hold", false);
    await page.waitForTimeout(500);
    await settled(page);
    expect(await page.locator(".said").count()).toBe(0);
    expect(await page.getByText(w.notOnYet).count()).toBe(0);
    expect(await followed(page)).toEqual([`${w.notYet} | ${w.me}`]);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`67b (${lang}). the same, and the hand-in does not come back: Notify me waits; ten seconds on, the press is told once that it did not connect, and the button can be pressed again; the question gives back and the hand-in gets through afterwards: back on once, and can receive`, async ({ page, context }, info) => {
    await page.clock.install();
    const calls = await neverOnBoxOpen(page, context);
    const release = await handInHeld(context);
    await allowsBeforeGivingBack(page);
    // A waiting button is not looked for by its name (the style sheet adds "…" to it).
    const waits = device(page).locator('button[aria-busy="true"]');
    await expect(waits).toHaveCount(1);
    await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(1);
    await page.clock.fastForward(WAIT_MS / 2);
    expect(await waits.count()).toBe(1);
    expect(await page.locator(".said").count()).toBe(0);
    await page.clock.fastForward(WAIT_MS / 2 + 100);
    await expect(page.locator(".said.bad")).toHaveText(w.offline);
    await expect(device(page).getByRole("button", { name: w.me, exact: true })).toBeEnabled();
    await expect(sentence(page)).toHaveText(w.notYet);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    await saidInFull(page);
    await shot(page, info, `67b-settings-allowed-read-first-limit-${lang}`);

    await flag(page, "hold", false);
    release();
    await expect(device(page).getByTestId("notify-back")).toHaveText(w.back);
    await expect(sentence(page)).toHaveText(w.can);
    await expect(page.getByText(w.back, { exact: true })).toHaveCount(1);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    expect(await stillSameLoad(page)).toBe(true);
    await settled(page);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  });

  test(`67c (${lang}). had them on, the strip's button, and nothing new on the strip yet; allow in the browser's box, read by the page before the question gives back, and the hand-in fails: the error is said once, and the strip says that notifications stopped, with its two buttons, which can be pressed`, async ({ page, context }, info) => {
    await inLang(page);
    const { calls } = await before(page, context, stopped("default"));
    await openQuietly(page, "/");
    await sameLoad(page);
    await flag(page, "hold", true);
    await stripButton(page, w.reopen).click();
    await expect.poll(async () => (await did(page)).ask).toBe(1);
    await handInFails(context);
    await allowsBeforeGivingBack(page);
    await expect(page.locator(".said.bad")).toHaveText(w.failed);
    await expect(strip(page)).toHaveAttribute("data-says", "stopped");
    await expect(stripText(page)).toHaveText(w.stopped);
    await expect(strip(page).getByRole("button")).toHaveText([w.reopen, w.noThanks]);
    await expect(stripButton(page, w.reopen)).toBeEnabled();
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    await saidInFull(page);
    await shot(page, info, `67c-strip-allowed-read-first-press-told-${lang}`);

    await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
    await flag(page, "hold", false);
    await page.waitForTimeout(500);
    await settled(page);
    expect(await page.locator(".said").count()).toBe(0);
    await expect(stripText(page)).toHaveText(w.stopped);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await stillSameLoad(page)).toBe(true);
  });
}

// ---- The two words that close the strip (cto, 2026-12-07): "Got it" and "No thanks" are not the same act.

test("20. not allowed, and Got it on the strip: the next opening, the browser still saying so, has no strip, and Notifications still says where to turn them on; allowed again in the browser, the opening after connects by itself: subscribed, handed in, can receive, and back on said once on the shell", async ({ page, context }) => {
  const { calls, present } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);

  await permit(page, "granted");
  await open(page, "/");
  await backOnShell(page);
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await silentNow(page);
});

test("20b. not asked, then allowed in the browser with no press here: the next opening connects by itself and says nothing (the browser had not said not allowed the time before)", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  await permit(page, "granted");
  await open(page, "/");
  await expect(saveControl(page)).toBeVisible();
  await silentNow(page);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
});

test("21. the same as 20, and the hand-in fails at that opening: the strip says that notifications stopped, with the button, and nothing says back on; put right by the opening after, without a word", async ({ page, context }) => {
  await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await permit(page, "granted");
  await handInFails(context);
  await open(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(await rows(page)).toEqual([]);

  // The time before, the browser allowed them and the strip said "stopped": this opening is not the one that follows a "not allowed".
  await context.unroute(`**${PUSH}`);
  await open(page, "/");
  await expect(saveControl(page)).toBeVisible();
  await silentNow(page);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
});

test("22. not allowed, and Got it on the strip; the browser then says not asked: the next opening says that notifications stopped, with the button, and the core is not told again; Got it does not stand for a later not allowed either", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await permit(page, "default");
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);

  await permit(page, "denied");
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  await expect(stripButton(page, "知道了")).toBeVisible();
});

test("23. the user told the browser no at a press, and Got it under that sentence; allowed again in the browser, the next opening connects by itself, and says once that notifications are back on", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await permit(page, "granted");
  await open(page, "/");
  await backOnShell(page);
  expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
});

for (const row of [true, false]) {
  test(`24. allowed, the hand-in fails, and No thanks, the core ${row ? "still holding a row for this device: it is told to stop, once" : "holding no row: it is told nothing"}; two more openings have no strip and neither subscribe nor hand in; Notifications reads not turned on yet, with Notify me; pressed, it is on`, async ({ page, context }, info) => {
    // With a row: the browser's subscription is one from before, so the load makes a new one, cannot hand it in, and the core keeps the old row.
    const { calls } = await before(page, context, row ? {} : { row: false, sub: false, kept: true });
    await handInFails(context);
    await open(page, "/");
    await expect(stripText(page)).toHaveText(STOPPED);
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
    expect(await rows(page)).toEqual(row ? [BEFORE.endpoint] : []);

    await stripButton(page, "不用了").click();
    await expect(strip(page)).toHaveCount(0);
    await settled(page);
    expect(count(calls, `DELETE ${PUSH}`)).toBe(row ? 1 : 0);
    expect(await rows(page)).toEqual([]);
    const sofar = { did: await did(page), calls: calls.length };

    for (let again = 0; again < 2; again++) {
      await openQuietly(page, "/");
      expect(await strip(page).count()).toBe(0);
    }
    await openQuietly(page, "/assistants/notify");
    expect(await strip(page).count()).toBe(0);
    await expect(sentence(page)).toHaveText(NOT_YET);
    await expect(notifyMe(page)).toBeVisible();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(page.getByText(STOPPED)).toHaveCount(0);
    if (row) await shot(page, info, "24-settings-after-no-thanks-allowed");
    // Three openings since: the browser's push layer was not touched and the core was asked nothing about notifications.
    expect(await did(page)).toEqual(sofar.did);
    expect(calls.length).toBe(sofar.calls);

    // Notify me, with the core back: on, as for anyone. The subscription made at the first load is the one handed in.
    await context.unroute(`**${PUSH}`);
    await notifyMe(page).click();
    await expect(sentence(page)).toHaveText(CAN);
    expect(await strip(page).count()).toBe(0);
    expect(count(calls, `PUT ${PUSH}`)).toBe(2);
    expect(await did(page)).toMatchObject({ ask: 0, subscribe: sofar.did.subscribe });
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    await open(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText(CAN);
  });
}

test("25. the same with a row, and the core does not take the first stop: the next opening tells it again, once, and then no more; still nothing is subscribed or handed in", async ({ page, context }) => {
  const { calls } = await before(page, context);
  await handInAndStopFail(context, 1);
  await open(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);
  await settled(page);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  const sofar = { did: await did(page), puts: count(calls, `PUT ${PUSH}`), keys: count(calls, `GET ${KEY}`) };

  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(2);
  expect(await rows(page)).toEqual([]);
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(2);
  expect(await did(page)).toEqual(sofar.did);
  expect(count(calls, `PUT ${PUSH}`)).toBe(sofar.puts);
  expect(count(calls, `GET ${KEY}`)).toBe(sofar.keys);
});

test("26. not asked, and No thanks; allowed in the browser afterwards: the next opening makes not one call and has no strip; Notifications reads not turned on yet, with Notify me; not allowed in the browser later: where to turn them on, and then to press Notify me", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);
  await settled(page);
  // The core was told when the first opening found the browser at "not asked": the refusal had nothing left to remove.
  expect(calls).toEqual([`DELETE ${PUSH}`]);

  await permit(page, "granted");
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);

  await permit(page, "denied");
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  // After "No thanks" the page reads as for a device that never had them on: not "turned off".
  await expect(sentence(page)).toHaveText(OFF_NEVER);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF)).toHaveCount(0);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "26-settings-off-after-no-thanks");
  expect(calls).toEqual([`DELETE ${PUSH}`]);
});

test("27. never had them on, and the browser says not allowed: Notifications says that they are not on (not that they were turned off), where to turn them on and then to press Notify me, not that they connect by themselves; no button, no strip, not one call", async ({ page, context }, info) => {
  const { calls } = await before(page, context, { permission: "denied", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(OFF_NEVER);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF)).toHaveCount(0);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  await shot(page, info, "27-settings-off-never-on");
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  expect(calls).toEqual([]);
  expect(await did(page)).toEqual(NONE);
});

test("27b. in English, that sentence names the button by the name the button has", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await before(page, context, { permission: "denied", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText("Notifications aren't on for this device. To turn them on, you'll need to do it in your browser settings — we can't do it from here.");
  await expect(more(page)).toHaveText(["Once it's on, come back here and choose Notify me."]);
  await permit(page, "default");
  await openQuietly(page, "/assistants/notify");
  await expect(device(page).getByRole("button", { name: "Notify me", exact: true })).toBeVisible();
});

test("28. No thanks, then Notify me pressed and the browser's box closed: nothing is said and Notify me stays; the press took the refusal back, so the next opening says that notifications stopped, as before it", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await answers(page, "default");
  await notifyMe(page).click();
  await expect.poll(async () => (await did(page)).ask).toBe(1);
  await page.waitForTimeout(300);
  await expect(notifyMe(page)).toBeEnabled();
  await expect(sentence(page)).toHaveText(NOT_YET);
  expect(await strip(page).count()).toBe(0);
  expect(await page.locator(".said").count()).toBe(0);

  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
});

// ---- No strip on the Notifications page (cto, 2026-12-07 17:44): that page says all of it itself.

test("30. notifications stopped, and from a page that has the strip to the Notifications page: the strip is not in the page and takes no height, the column has the sentence once and the one button; nothing is written down, closed or told to the core; on the page gone to next the strip is back, the same", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await expect(stripText(page)).toHaveText(STOPPED);
  expect(await stripHeight(page)).toMatch(/^[1-9]\d*px$/);
  const note = await written(page);
  expect(note).not.toBeNull();

  await toNotify(page);
  expect(await strip(page).count()).toBe(0);
  expect(await page.locator(".notify-strip, [data-testid='notify-strip-text']").count()).toBe(0);
  expect(await stripHeight(page)).toBe("");
  await expect(sentence(page)).toHaveText(STOPPED);
  await expect(page.getByText(STOPPED)).toHaveCount(1);
  await expect(reopen(page)).toHaveCount(1);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "不用了" })).toHaveCount(0);
  expect(await written(page)).toBe(note);
  await shot(page, info, "30-notify-page-stopped");

  await toRules(page);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(await stripHeight(page)).toMatch(/^[1-9]\d*px$/);
  expect(await written(page)).toBe(note);
  await shot(page, info, "30-rules-strip-back");
  // One load all along: the core was told once, at the opening; the browser was asked nothing.
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);
});

test("31. not allowed, and Got it not pressed: the Notifications page has no strip and says where to turn them on and what comes after, with no button; Got it was not pressed by going there: on the page gone to next the strip is still there, with Got it", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  const note = await written(page);

  await toNotify(page);
  expect(await strip(page).count()).toBe(0);
  expect(await stripHeight(page)).toBe("");
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(1);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "知道了" })).toHaveCount(0);
  await shot(page, info, "31-notify-page-off");

  await toRules(page);
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);
  await expect(stripButton(page, "知道了")).toBeVisible();
  expect(await written(page)).toBe(note);
  expect((JSON.parse(note!) as { hushed?: boolean; declined?: boolean }).hushed).toBeUndefined();
  expect(await stillSameLoad(page)).toBe(true);
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);
});

test("32. the button pressed on the strip, the browser told no, and that sentence not closed: on the Notifications page it is said in the column, with Got it; going there closed nothing, so the page gone to next still has it on the strip; closed in the column, the page gone to next has no strip", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(STAYS_OFF);

  await toNotify(page);
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(page.getByText(STAYS_OFF)).toHaveCount(1);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();
  await shot(page, info, "32-notify-page-stays-off");

  await toRules(page);
  await expect(strip(page)).toHaveAttribute("data-says", "stays_off");
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await expect(stripButton(page, "知道了")).toBeVisible();

  await toNotify(page);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await device(page).getByRole("button", { name: "知道了" }).click();
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText(STAYS_OFF).count()).toBe(0);
  await shot(page, info, "32-rules-no-strip-after-got-it");
  expect(await stillSameLoad(page)).toBe(true);
  expect((await did(page)).ask).toBe(1);
});

test("33. the Notifications page is the one opened, the browser having said not allowed the time before and allowing now: connected by itself, and back on is said in the column, once, for a few seconds; no strip, then or after", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "off");

  // The user went and allowed them, as the second sentence said, and comes back to this very page.
  await permit(page, "granted");
  await open(page, "/assistants/notify");
  const back = page.getByTestId("notify-back");
  await expect(back).toHaveText(BACK);
  await expect(device(page).getByTestId("notify-back")).toHaveCount(1);
  await expect(page.getByText(BACK)).toHaveCount(1);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await strip(page).count()).toBe(0);
  expect(await stripHeight(page)).toBe("");
  expect(await page.locator(".said").count()).toBe(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "33-notify-page-back-on-by-itself");
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1 });
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  // It stays a few seconds, then goes by itself; nothing comes up on the shell in its place.
  await page.waitForTimeout(2000);
  await expect(back).toHaveText(BACK);
  await expect(back).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(CAN);
  await toRules(page);
  await silentNow(page);
  // Said once: the next opening of the same page has nothing to say.
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await silentNow(page);
});

test("33b. the same, and the page is left within those few seconds: back on is over; it is not on the strip of the page gone to next, not for a moment, and it is not said again on coming back", async ({ page, context }) => {
  await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await permit(page, "granted");
  await open(page, "/assistants/notify");
  await sameLoad(page);
  await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);

  await watch(page, BACK);
  await toRules(page);
  await silentNow(page);
  expect((await saw(page)).strip).toBe(0);
  await toNotify(page);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(BACK).count()).toBe(0);
  await page.waitForTimeout(300);
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
});

test("34. on a screen wide enough for the list and what is open beside it, the Notifications page ends where the screen ends: no height is kept back for a strip that is not there", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "the two columns side by side are for a wide screen");
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  const box = () =>
    page.locator(".split").evaluate((el) => {
      const r = el.getBoundingClientRect();
      const part = (name: string) => Math.round(el.querySelector(name)!.getBoundingClientRect().bottom);
      // `top`: how far below the top of the main column the two begin (0 with nothing above them).
      return { top: Math.round(r.top - el.closest("main")!.getBoundingClientRect().top), bottom: Math.round(r.bottom), list: part(".split-list"), panel: part(".split-panel"), screen: window.innerHeight, over: document.documentElement.scrollHeight - window.innerHeight };
    });
  expect(await strip(page).count()).toBe(0);
  expect(await stripHeight(page)).toBe("");
  const here = await box();
  expect(here).toEqual({ top: 0, bottom: here.screen, list: here.screen, panel: here.screen, screen: here.screen, over: 0 });
  await shot(page, info, "34-notify-page-wide");

  // A page with the strip: the two columns begin under it and still end where the screen ends.
  await toRules(page);
  await expect(stripText(page)).toHaveText(STOPPED);
  const tall = await strip(page).evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(tall).toBeGreaterThan(0);
  expect(await box()).toEqual({ ...here, top: tall });
  // And back to Notifications: the whole screen again.
  await toNotify(page);
  expect(await strip(page).count()).toBe(0);
  expect(await box()).toEqual(here);
});

test("35. the strip's button pressed twice and the browser's box closed both times: on the Notifications page not on yet is said in the column, at its one button; the page gone to next still has it on the strip", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await answers(page, "default");
  const press = stripButton(page, "重新打开通知");
  await press.click();
  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);

  await toNotify(page);
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(STOPPED);
  await expect(device(page).getByTestId("notify-not-yet")).toHaveText(NOT_ON_YET);
  await expect(page.getByText(NOT_ON_YET)).toHaveCount(1);
  await expect(reopen(page)).toHaveCount(1);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await shot(page, info, "35-notify-page-not-on-yet");

  await toRules(page);
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  expect(await stillSameLoad(page)).toBe(true);
  expect((await did(page)).ask).toBe(2);
});

test("36. the strip's button pressed and the browser's box answered with allow, then to the Notifications page within those few seconds: back on is said in the column, in one place; the page left again within them, it is on no strip and is not said again on coming back", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await answers(page, "granted");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(BACK);

  await hop(page, "/assistants/notify");
  await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
  await expect(page.getByText(BACK)).toHaveCount(1);
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(CAN);
  // Said here, it is over when the page is left: not on the strip of the page gone to next, and not again on coming back.
  await watch(page, BACK);
  await toRules(page);
  await silentNow(page);
  expect((await saw(page)).strip).toBe(0);
  await toNotify(page);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
  expect((await did(page)).ask).toBe(1);
});

test("37. the sentence about having told the browser no, not closed, is taken to the Notifications page; the user then allows them in the browser's settings and is back at the front: connected by itself, and only back on is said; the old sentence and its Got it are gone", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await toNotify(page);
  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(device(page).getByRole("button", { name: "知道了" })).toBeVisible();

  await permit(page, "granted");
  await awayAndBack(page);
  await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(STAYS_OFF).count()).toBe(0);
  await expect(page.getByText(BACK)).toHaveCount(1);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await expect(more(page)).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  await shot(page, info, "37-notify-page-only-back-on");
  expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  await expect(page.getByTestId("notify-back")).toHaveCount(0);
  await expect(sentence(page)).toHaveText(CAN);
  await toRules(page);
  await silentNow(page);
  expect(await stillSameLoad(page)).toBe(true);
});

test("38. that sentence closed with Got it on the strip: on the Notifications page it is not said again; the column says where to turn them on, which has no word to close it", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await toNotify(page);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  expect(await page.getByText(STAYS_OFF).count()).toBe(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await toRules(page);
  expect(await strip(page).count()).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
});

// ---- What the browser says is looked at again when the page is back at the front (cto, 2026-12-07 17:48).

for (const who of ["never had them on", "said No thanks"] as const) {
  test(`40. a device that ${who}, the browser not allowing them, on the Notifications page; allowed in the browser's settings and back at the front: not turned on yet, with Notify me, and not one call`, async ({ page, context }) => {
    const { calls } = await before(page, context, who === "never had them on" ? { permission: "denied", row: false, sub: false } : stopped("default"));
    if (who === "said No thanks") {
      await openQuietly(page, "/");
      await stripButton(page, "不用了").click();
      await expect(strip(page)).toHaveCount(0);
      await settled(page);
      await permit(page, "denied");
    }
    await openQuietly(page, "/assistants/notify");
    await sameLoad(page);
    await expect(sentence(page)).toHaveText(OFF_NEVER);
    await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    const sofar = { did: await did(page), calls: calls.length };

    await permit(page, "granted");
    await awayAndBack(page);
    await expect(sentence(page)).toHaveText(NOT_YET);
    await expect(notifyMe(page)).toBeVisible();
    await expect(device(page).getByRole("button")).toHaveCount(1);
    await expect(more(page)).toHaveCount(0);
    expect(await page.getByText(BACK).count()).toBe(0);
    expect(await did(page)).toEqual(sofar.did);
    expect(calls.length).toBe(sofar.calls);
    // And not allowed again: the two sentences from before, still without a call.
    await permit(page, "denied");
    await awayAndBack(page);
    await expect(sentence(page)).toHaveText(OFF_NEVER);
    await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
    await expect(page.getByText(STAYS_OFF)).toHaveCount(0);
    expect(await did(page)).toEqual(sofar.did);
    expect(calls.length).toBe(sofar.calls);
    await toRules(page);
    expect(await strip(page).count()).toBe(0);
    expect(await stillSameLoad(page)).toBe(true);
  });
}

test("41. had them on, the browser not allowing them, on a page with the strip; allowed in the browser's settings and back at the front: subscribed and handed in once each, and back on for a few seconds; away and back once more: not one call, and it is not said again", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);

  await permit(page, "granted");
  await awayAndBack(page);
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "41-back-on-at-the-front");
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  await expect(strip(page)).toHaveCount(0);

  const sofar = { did: await did(page), calls: calls.length };
  await awayAndBack(page);
  await silentNow(page);
  expect(await did(page)).toEqual(sofar.did);
  expect(calls.length).toBe(sofar.calls);
  expect(await stillSameLoad(page)).toBe(true);
  // The page that says how the device is agrees.
  await toNotify(page);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await page.getByText(BACK).count()).toBe(0);
});

test("41b. the same, and the browser still holds the subscription it handed in (made with the core's present key, and written down as handed in for this device): the row the load removed is handed in again, once, with no new subscription, and back on is said (web#195)", async ({ page, context }) => {
  const { calls, present } = await before(page, context, { permission: "denied", key: "present", kept: true });
  await openQuietly(page, "/");
  await sameLoad(page);
  await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);
  // The load told the core to stop: it holds nothing for this device now. The browser still has its subscription.
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([]);
  expect(await heldBy(page)).toMatchObject({ endpoint: BEFORE.endpoint, key: present });

  await permit(page, "granted");
  await awayAndBack(page);
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  // The device as the load read it says the core has a row, and the subscription is the one handed in before: it is
  // handed in all the same, because this opening removed that row.
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 0, unsubscribe: 0 });
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  expect(await heldBy(page)).toMatchObject({ endpoint: BEFORE.endpoint, key: present });
  expect(await stillSameLoad(page)).toBe(true);
  await expect(strip(page)).toHaveCount(0);
  // The page that says how the device is agrees.
  await toNotify(page);
  await expect(sentence(page)).toHaveText(CAN);
});

test("42. the same on the Notifications page: back on is said in the column, with can receive, and there is no strip", async ({ page, context }, info) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/assistants/notify");
  await sameLoad(page);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);

  await permit(page, "granted");
  await awayAndBack(page);
  await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
  await expect(sentence(page)).toHaveText(CAN);
  await expect(page.getByText(BACK)).toHaveCount(1);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  expect(await stripHeight(page)).toBe("");
  await shot(page, info, "42-notify-page-back-on-at-the-front");
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  await expect(page.getByTestId("notify-back")).toHaveCount(0);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await stillSameLoad(page)).toBe(true);
});

test("43. the same, and the hand-in fails: the strip says that notifications stopped, with the button, and nothing says back on", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  await handInFails(context);
  await watch(page, BACK);

  await permit(page, "granted");
  await awayAndBack(page);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(await page.locator(".said").count()).toBe(0);
  expect((await saw(page)).text).toBe(0);
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([]);
  // The press, with the core back, puts it right.
  await context.unroute(`**${PUSH}`);
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(BACK);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  expect((await did(page)).ask).toBe(0);
  expect(await stillSameLoad(page)).toBe(true);
});

test("44. not allowed, and Got it on the strip; the browser then says not asked, and the page is back at the front: the strip says that notifications stopped, with the button; the core is not told again", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await sameLoad(page);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await permit(page, "default");
  await awayAndBack(page);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(stripButton(page, "重新打开通知")).toBeVisible();
  await expect(stripButton(page, "不用了")).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);
  expect(await stillSameLoad(page)).toBe(true);
});

for (const [what, start] of [
  ["notifications on and working", {}],
  ["notifications stopped and the browser not allowing them", stopped("denied")],
] as const) {
  test(`45. ${what}, and what the browser says does not change: away and back five times makes not one call, and nothing on the screen moves`, async ({ page, context }) => {
    const { calls } = await before(page, context, start);
    await (what.startsWith("notifications on") ? open(page, "/") : openQuietly(page, "/"));
    await expect(saveControl(page)).toBeVisible();
    await sameLoad(page);
    const had = await strip(page).count();
    if (had) await strip(page).evaluate((el) => el.setAttribute("data-seen", "1"));
    await watch(page, BACK);
    const sofar = { did: await did(page), calls: calls.length };
    for (let n = 0; n < 5; n++) await awayAndBack(page);
    // The browser says so itself as well, with nothing changed: still nothing.
    await tells(page);
    await page.waitForTimeout(300);
    await settled(page);
    expect(await did(page)).toEqual(sofar.did);
    expect(calls.length).toBe(sofar.calls);
    expect(await strip(page).count()).toBe(had);
    if (had) await expect(strip(page)).toHaveAttribute("data-seen", "1");
    expect((await saw(page)).text).toBe(0);
    expect(await stillSameLoad(page)).toBe(true);
  });
}

for (const first of ["the browser's own word of the change", "the question's answer"] as const) {
  test(`46. the question put twice and left unanswered (the box was put away), then answered with allow, and the browser says its permission changed as well, ${first} coming first: subscribed and handed in once each, back on said once`, async ({ page, context }) => {
    const { calls } = await before(page, context, stopped("default"));
    await openQuietly(page, "/");
    await flag(page, "hold", true);
    const press = stripButton(page, "重新打开通知");
    await press.click();
    await press.click();
    await expect(stripText(page)).toHaveText(NOT_ON_YET);
    expect(count(calls, `PUT ${PUSH}`)).toBe(0);

    if (first === "the question's answer") {
      await answers(page, "granted");
      await flag(page, "hold", false);
      await expect(stripText(page)).toHaveText(BACK);
      await tells(page);
    } else {
      // The browser allows them now and says so; the questions give back only afterwards.
      await permit(page, "granted");
      await tells(page);
      await expect(stripText(page)).toHaveText(BACK);
      await flag(page, "hold", false);
    }
    await expect(page.getByText(NOT_ON_YET)).toHaveCount(0);
    await page.waitForTimeout(300);
    await settled(page);
    expect(await did(page)).toMatchObject({ ask: 2, subscribe: 1, unsubscribe: 0 });
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    await expect(strip(page)).toHaveCount(0);
    expect(await page.locator(".said").count()).toBe(0);
  });
}

test("46b. the question left unanswered, the browser then says not allowed and says so itself, and that sentence is closed with Got it; the question gives back afterwards: the sentence does not come back", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await flag(page, "hold", true);
  await stripButton(page, "重新打开通知").click();
  await expect.poll(async () => (await did(page)).ask).toBe(1);

  await permit(page, "denied");
  await tells(page);
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);
  await watch(page, STAYS_OFF);
  await flag(page, "hold", false);
  await page.waitForTimeout(500);
  expect(await strip(page).count()).toBe(0);
  expect((await saw(page)).text).toBe(0);
});

test("47. the browser says its permission changed while the page is behind something else: nothing is done until the page is back at the front, then once", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "off");
  const sofar = { did: await did(page), calls: calls.length };

  await behind(page, true);
  await permit(page, "granted");
  await tells(page);
  await page.waitForTimeout(400);
  await settled(page);
  expect(await did(page)).toEqual(sofar.did);
  expect(calls.length).toBe(sofar.calls);
  await expect(strip(page)).toHaveAttribute("data-says", "off");

  await behind(page, false);
  await expect(stripText(page)).toHaveText(BACK);
  await page.waitForTimeout(300);
  await settled(page);
  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
});

// ---- What the user said last counts (cto, 2026-12-07 18:26).

test("48. Turn notifications back on is pressed and, while the subscription is being handed in, No thanks: the refusal stands; the row just handed in is removed again, nothing says back on, and the next openings neither subscribe nor hand in", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  // A hand-in is on its way for a while.
  await context.route(`**${PUSH}`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await openQuietly(page, "/");
  await answers(page, "granted");
  await watch(page, BACK);
  await stripButton(page, "重新打开通知").click();
  await expect(waiting(page)).toHaveCount(1);
  await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(1);
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);

  // The hand-in gets through; what was handed in is removed again, under the same lock.
  await page.waitForTimeout(1800);
  await settled(page);
  expect(await rows(page)).toEqual([]);
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  // Told to stop twice in all: at the opening (the browser said "not asked"), and for the refusal.
  expect(count(calls, `DELETE ${PUSH}`)).toBe(2);
  expect(await strip(page).count()).toBe(0);
  expect((await saw(page)).text).toBe(0);
  expect(await page.locator(".said").count()).toBe(0);
  expect(JSON.parse((await written(page))!)).toMatchObject({ declined: true, told: true });

  await context.unroute(`**${PUSH}`);
  const sofar = { did: await did(page), calls: calls.length };
  await openQuietly(page, "/");
  expect(await strip(page).count()).toBe(0);
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(await did(page)).toEqual(sofar.did);
  expect(calls.length).toBe(sofar.calls);
});

test("48b. the same from the start cto pinned: the browser allows them, the load's hand-in fails and the strip says that notifications stopped; with the hand-in slow, Turn notifications back on and then No thanks: the refusal stands; nothing says back on, the core holds no row, and the next openings do not connect by themselves", async ({ page, context }) => {
  // Case 24's start without a row: this browser wrote down that it handed in, the core holds nothing, the browser allows.
  const { calls } = await before(page, context, { row: false, sub: false, kept: true });
  await handInFails(context);
  await open(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([]);

  // The core is back, and slow: a hand-in is on its way for a while.
  await context.unroute(`**${PUSH}`);
  await context.route(`**${PUSH}`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await watch(page, BACK);
  await stripButton(page, "重新打开通知").click();
  await expect(waiting(page)).toHaveCount(1);
  await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(2);
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);

  // The hand-in gets through; what was handed in is removed again, under the same lock.
  await page.waitForTimeout(1800);
  await settled(page);
  expect(count(calls, `PUT ${PUSH}`)).toBe(2);
  // The core has no registration for this device. It was told to stop once in all: for the row the press had just
  // handed in (at the opening it held none, so it was told nothing then; the number was read off the first run).
  expect(await rows(page)).toEqual([]);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  // Nothing said "back on", on the strip or anywhere, not for a moment; the browser was not asked (it allows them).
  expect(await strip(page).count()).toBe(0);
  expect((await saw(page)).text).toBe(0);
  expect(await page.locator(".said").count()).toBe(0);
  expect(JSON.parse((await written(page))!)).toMatchObject({ declined: true, told: true });
  expect(await did(page)).toMatchObject({ ask: 0 });

  // The browser still allows them: the next openings neither subscribe nor hand in, so nothing connects by itself.
  await context.unroute(`**${PUSH}`);
  const sofar = { did: await did(page), calls: calls.length };
  for (let again = 0; again < 2; again++) {
    await openQuietly(page, "/");
    expect(await strip(page).count()).toBe(0);
  }
  await openQuietly(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(await page.getByText(BACK).count()).toBe(0);
  expect(await did(page)).toEqual(sofar.did);
  expect(calls.length).toBe(sofar.calls);
  expect(await rows(page)).toEqual([]);
});

test("48c. the other way round: the browser's question is still open, No thanks, and then allow in the browser's box: that answer is the user's own word and comes after; subscribed and handed in once each, back on said once, and the next opening finds it on", async ({ page, context }) => {
  const { calls } = await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  // Told to stop once, at the opening (the browser said "not asked").
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  // The box is up and not answered.
  await flag(page, "hold", true);
  await stripButton(page, "重新打开通知").click();
  await expect.poll(async () => (await did(page)).ask).toBe(1);
  await stripButton(page, "不用了").click();
  await expect(strip(page)).toHaveCount(0);
  await settled(page);
  expect(JSON.parse((await written(page))!)).toMatchObject({ declined: true });
  expect(await did(page)).toMatchObject({ subscribe: 0 });

  // Allow, in the box that was still up.
  await answers(page, "granted");
  await flag(page, "hold", false);
  await backOnShell(page);
  await settled(page);
  expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  // What was handed in stays: the core is not told to stop a second time, and nothing of the refusal is left.
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
  expect(await written(page)).toBeNull();

  const sofar = { did: await did(page), puts: count(calls, `PUT ${PUSH}`) };
  await open(page, "/assistants/notify");
  expect(await strip(page).count()).toBe(0);
  await expect(sentence(page)).toHaveText(CAN);
  expect(await did(page)).toMatchObject({ ask: sofar.did.ask, subscribe: sofar.did.subscribe });
  expect(count(calls, `PUT ${PUSH}`)).toBe(sofar.puts);
});

// ---- On a computer the strip's button follows the sentence (cto's point nine, 2026-12-07 18:21): sentence, button,
// "No thanks" from the left, one gap apart, the rest of the line empty; what does not fit goes to the next line, at
// the left. Phone width is as it was (cases 1 and 3 print the strip's height there).
test("53. on a computer the strip's parts follow one another from the left, one gap apart, and the right of the line is empty: the sentence, the button and No thanks; the two that have only Got it; narrower, what does not fit goes to the next line, at the left", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "a computer's width; the phone is as it was");
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(STOPPED);
  const first = await stripBox(page);
  console.log(`strip desktop 53 stopped: ${JSON.stringify(first)}`);
  expect(first.buttons).toHaveLength(2);
  expect(first.lines).toBe(1);
  expect(first.textLeft).toBe(first.left);
  // The button is one gap from the end of the words, "No thanks" one gap from the button, all on one line.
  expect(first.buttons[0].left - first.wordsRight).toBeGreaterThanOrEqual(0);
  expect(first.buttons[0].left - first.wordsRight).toBeLessThanOrEqual(first.gap + 1);
  expect(first.buttons[1].left - first.buttons[0].right).toBeLessThanOrEqual(first.gap + 1);
  // Nothing is pushed to the right edge: the rest of the line is empty.
  expect(first.right - first.buttons[1].right).toBeGreaterThan(200);
  expect(first.told).toBe(`${Math.round(first.height)}px`);
  await shot(page, info, "53-strip-stopped");

  // The user tells the browser no: one sentence and "Got it", which follows it too.
  await answers(page, "denied");
  await stripButton(page, "重新打开通知").click();
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  const third = await stripBox(page);
  console.log(`strip desktop 53 stays off: ${JSON.stringify(third)}`);
  expect(third.buttons).toHaveLength(1);
  expect(third.buttons[0].left - third.wordsRight).toBeGreaterThanOrEqual(0);
  expect(third.buttons[0].left - third.wordsRight).toBeLessThanOrEqual(third.gap + 1);
  expect(third.right - third.buttons[0].right).toBeGreaterThan(200);
  await shot(page, info, "53-strip-stays-off");
});

test("53b. the same for where they are turned on, which has only Got it; on a narrower computer screen the sentence takes its lines and Got it goes to the next one, at the left, not to the right edge", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "a computer's width; the phone is as it was");
  await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);
  const wide = await stripBox(page);
  console.log(`strip desktop 53b off, 1280: ${JSON.stringify(wide)}`);
  expect(wide.buttons).toHaveLength(1);
  expect(wide.lines).toBe(1);
  expect(wide.buttons[0].left - wide.wordsRight).toBeGreaterThanOrEqual(0);
  expect(wide.buttons[0].left - wide.wordsRight).toBeLessThanOrEqual(wide.gap + 1);
  expect(wide.right - wide.buttons[0].right).toBeGreaterThan(200);
  await shot(page, info, "53b-strip-off");

  await page.setViewportSize({ width: 800, height: 860 });
  // No screen has a rail since web#285, so at 800 wide the strip has 728 px for its words and this sentence, 637 px
  // long, stays on one line with its button after it (with the rail it had 516). No width at which the computer's
  // rule holds (761 and up) is narrow enough for these words any more, so the strip itself is made narrower here:
  // what is held is the rule, that a sentence which does not fit takes its lines and the button goes under it.
  await page.addStyleTag({ content: ".notify-strip { max-width: 588px; }" });
  await expect.poll(async () => (await stripBox(page)).lines).toBeGreaterThan(1);
  // The page is told the strip's new height by the strip's ResizeObserver, which answers with the next frame and not
  // within the resize: read at once, `--strip-h` can still be the height before (42px, as on the wide screen; web#206).
  // So the told height is waited for, in one look with the strip's own. It still has to come: with the telling taken
  // out of `NotifyStrip` this stays red.
  await expect
    .poll(async () => {
      const now = await stripBox(page);
      return now.told === `${Math.round(now.height)}px` || `the page was told ${now.told || "nothing"}, the strip is ${now.height}px high`;
    })
    .toBe(true);
  const narrow = await stripBox(page);
  console.log(`strip desktop 53b off, 800: ${JSON.stringify(narrow)}`);
  // Under the sentence, at the left where the sentence begins.
  expect(narrow.buttons[0].top).toBeGreaterThanOrEqual(narrow.wordsBottom - 2);
  expect(narrow.buttons[0].left).toBe(narrow.textLeft);
  expect(narrow.told).toBe(`${Math.round(narrow.height)}px`);
  await shot(page, info, "53b-strip-off-800");
});

// ---- How "not on yet" is set on the strip of a phone, in both languages (cto's point twelve): measured and printed,
// for the receipt; nothing is changed for it and nothing is held to a number here.
for (const lang of ["zh", "en"] as const) {
  test(`12g. not on yet on the strip of a phone, in ${lang}: how many lines it takes and how much of the line the last one fills`, async ({ page, context }, info) => {
    test.skip(info.project.name !== "phone", "the phone's width");
    if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await before(page, context, stopped("default"));
    await openQuietly(page, "/");
    await answers(page, "default");
    const press = strip(page).getByRole("button").first();
    await press.click();
    await expect.poll(async () => (await did(page)).ask).toBe(1);
    await press.click();
    await expect(stripText(page)).toHaveText(lang === "zh" ? NOT_ON_YET : "Not on yet. If your browser asks, choose Allow to finish.");
    const box = await stripBox(page);
    console.log(`strip phone 12g not on yet ${lang}: ${box.lines} line(s), the last one ${box.lastShare}% of the line; ${JSON.stringify(box)}`);
    expect(box.lines).toBeGreaterThanOrEqual(1);
    if (lang === "en") await shot(page, info, "12g-not-on-yet-en");
  });
}

// ---- A browser that does not answer its question (cto, 2026-12-07 17:53; user experience, 18:40): the page is not
// left waiting, and a first press that got no answer for three seconds says so by itself.

const BUTTONS = ["Turn notifications back on, on the strip", "Turn notifications back on, in Notifications", "Notify me, in Notifications, for a device that never had them on"] as const;
/** One of the three buttons that put the browser's question, on the page it is on: the button, and where "not on yet" is said for it. */
async function atButton(page: Page, context: BrowserContext, which: (typeof BUTTONS)[number]) {
  const never = which.startsWith("Notify me");
  const onStrip = which.endsWith("on the strip");
  const { calls } = await before(page, context, never ? { permission: "default", row: false, sub: false } : stopped("default"));
  await openQuietly(page, onStrip ? "/" : "/assistants/notify");
  await sameLoad(page);
  const press = onStrip ? stripButton(page, "重新打开通知") : never ? notifyMe(page) : device(page).getByRole("button", { name: "重新打开通知" });
  const said = onStrip ? stripText(page) : device(page).getByTestId("notify-not-yet");
  return { calls, never, onStrip, press, said, waits: page.locator('[aria-busy="true"]') };
}

for (const which of BUTTONS) {
  test(`49. the browser never answers its question; ${which}: after the press the button can be pressed and nothing on the page waits; three seconds on, not on yet is said where the button is, and stays: over a second press, past the few seconds of back on, over a walk to another page and back, and over a third press; nothing is subscribed or handed in`, async ({ page, context }) => {
    const { calls, onStrip, press, said, waits } = await atButton(page, context, which);
    await flag(page, "hold", true);
    const sofar = { did: await did(page), calls: calls.length };

    const pressed = Date.now();
    await press.click();
    await expect.poll(async () => (await did(page)).ask).toBe(1);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    // Not before the three seconds are over: nothing is said two seconds after the press.
    await page.waitForTimeout(Math.max(0, pressed + NOT_YET_MS - 1000 - Date.now()));
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    // Then, by itself, where the button is.
    await expect(said).toHaveText(NOT_ON_YET);
    expect(Date.now() - pressed).toBeGreaterThanOrEqual(NOT_YET_MS - 100);
    await expect(page.getByText(NOT_ON_YET)).toHaveCount(1);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);

    await press.click();
    await expect.poll(async () => (await did(page)).ask).toBe(2);
    await expect(said).toHaveText(NOT_ON_YET);
    await expect(page.getByText(NOT_ON_YET)).toHaveCount(1);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);
    if (onStrip) {
      await expect(strip(page).getByRole("button")).toHaveCount(2);
      await expect(stripButton(page, "不用了")).toBeEnabled();
    } else await expect(device(page).getByRole("button")).toHaveCount(1);

    // It has no clock of its own: a second longer than "back on" would stay, it is still there.
    await page.waitForTimeout(BACK_MS + 1000);
    await expect(said).toHaveText(NOT_ON_YET);
    await expect(press).toBeEnabled();

    // To another page and back, without a load.
    if (onStrip) {
      await page.locator('.nav-entry[data-entry="digest"]').click();
      await expect(page).toHaveURL(/\/digest/);
      await expect(said).toHaveText(NOT_ON_YET);
      await page.locator('.nav-entry[data-entry="today"]').click();
      // A phone's round button is on every page of the shell (web#283), so Today itself is looked for with it.
      await expect(page.locator(".page.today")).toBeVisible();
      await expect(saveControl(page)).toBeVisible();
    } else {
      await toRules(page);
      await toNotify(page);
    }
    await expect(said).toHaveText(NOT_ON_YET);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);

    await press.click();
    await expect.poll(async () => (await did(page)).ask).toBe(3);
    await expect(said).toHaveText(NOT_ON_YET);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);

    expect(await did(page)).toEqual({ ...sofar.did, ask: 3 });
    expect(count(calls, `PUT ${PUSH}`)).toBe(0);
    expect(calls.length).toBe(sofar.calls);
    expect(await stillSameLoad(page)).toBe(true);
  });

  test(`49b. the browser's box is closed at the first press (the question gives back, the browser still saying not asked); ${which}: that is its answer, so not on yet is not said by itself, at three seconds or after; the button can be pressed, and nothing is subscribed or handed in (web#195)`, async ({ page, context }) => {
    const { calls, press, waits } = await atButton(page, context, which);
    await answers(page, "default");
    await watch(page, NOT_ON_YET);
    const sofar = { did: await did(page), calls: calls.length };

    const pressed = Date.now();
    await press.click();
    await expect.poll(async () => (await did(page)).ask).toBe(1);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);
    // Past the three seconds, and a while more: it was never on the page, however briefly.
    await page.waitForTimeout(Math.max(0, pressed + NOT_YET_MS + 1500 - Date.now()));
    expect((await saw(page)).text).toBe(0);
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    await expect(press).toBeEnabled();
    await expect(waits).toHaveCount(0);
    expect(await did(page)).toEqual({ ...sofar.did, ask: 1 });
    expect(calls.length).toBe(sofar.calls);
    expect(await stillSameLoad(page)).toBe(true);
  });

  for (const answer of ["granted", "denied"] as const) {
    test(`50. the browser answers ${answer === "granted" ? "allow" : "not allowed"} within the three seconds; ${which}: not on yet is never said, and what the answer comes to is said as before`, async ({ page, context }) => {
      const { never, onStrip, press } = await atButton(page, context, which);
      await flag(page, "hold", true);
      await watch(page, NOT_ON_YET);
      await press.click();
      await expect.poll(async () => (await did(page)).ask).toBe(1);
      await page.waitForTimeout(1000);
      await answers(page, answer);
      await flag(page, "hold", false);

      if (answer === "granted") {
        if (onStrip) await expect(stripText(page)).toHaveText(BACK);
        else await expect(sentence(page)).toHaveText(CAN);
        if (!onStrip && !never) await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
      } else if (onStrip) await expect(stripText(page)).toHaveText(STAYS_OFF);
      else await expect(sentence(page)).toHaveText(STAYS_OFF);
      // Past the three seconds, and a while more: it was never said.
      await page.waitForTimeout(NOT_YET_MS);
      expect((await saw(page)).text).toBe(0);
      expect((await did(page)).ask).toBe(1);
    });
  }

  test(`51. three seconds without an answer, not on yet is said, and the browser then answers allow; ${which}: the sentence goes at that moment, while the subscription is still being handed in, and back on is said once where the button is, for a device that never had them on too`, async ({ page, context }) => {
    const { calls, never, onStrip, press, said, waits } = await atButton(page, context, which);
    // A hand-in is on its way for a while.
    await context.route(`**${PUSH}`, async (route) => {
      if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    await flag(page, "hold", true);
    await press.click();
    await expect(said).toHaveText(NOT_ON_YET);

    await answers(page, "granted");
    await flag(page, "hold", false);
    await expect(waits).toHaveCount(1);
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    await expect.poll(() => count(calls, `PUT ${PUSH}`)).toBe(1);
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    if (onStrip) await expect(stripText(page)).toHaveText(BACK);
    else await expect(sentence(page)).toHaveText(CAN);
    // Having been told "not on yet", the user is told that it came on, whether the device ever had them on or not.
    if (!onStrip) await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
    void never;
    await expect(waits).toHaveCount(0);
    expect(await page.getByText(NOT_ON_YET).count()).toBe(0);
    expect(await did(page)).toMatchObject({ ask: 1, subscribe: 1 });
    expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  });
}

// ---- "Not on yet" is on the Notifications page, which has no "No thanks" beside it; the user turns notifications on
// in the browser's own settings and comes back to this page (user experience's condition, cto 2026-12-07 20:00 and
// 20:14): the sentence goes by itself, with no reload and no reopening, the device is connected, and "back on" is
// said once, in the column, whether the device ever had notifications on or not. Only the coming back to the front
// is used here: the browser does not say that its permission changed.
for (const who of ["had them on", "never had them on"] as const) {
  for (const how of ["one press and no answer for three seconds, the question still open", "two presses, the box closed both times"] as const) {
    test(`52. not on yet in Notifications (${who}; ${how}), then allowed in the browser's settings and back at the front: the sentence is gone without a reload, subscribed and handed in once each, back on said once in the column; back at the front again, not one call and it is not said again`, async ({ page, context }, info) => {
      const never = who === "never had them on";
      const { calls } = await before(page, context, never ? { permission: "default", row: false, sub: false } : stopped("default"));
      await openQuietly(page, "/assistants/notify");
      await sameLoad(page);
      const press = never ? notifyMe(page) : device(page).getByRole("button", { name: "重新打开通知" });
      const said = device(page).getByTestId("notify-not-yet");
      const stillOpen = how.startsWith("one press");
      if (stillOpen) {
        await flag(page, "hold", true);
        await press.click();
      } else {
        await answers(page, "default");
        await press.click();
        await expect.poll(async () => (await did(page)).ask).toBe(1);
        await press.click();
      }
      await expect(said).toHaveText(NOT_ON_YET);
      await expect(device(page).getByRole("button")).toHaveCount(1);
      if (!never && stillOpen) await shot(page, info, "52-notify-page-not-on-yet-before");
      const before52 = { did: await did(page), puts: count(calls, `PUT ${PUSH}`) };
      expect(before52).toMatchObject({ did: { subscribe: 0 }, puts: 0 });

      // In the browser's own settings; nothing tells the page but its coming back to the front.
      await permit(page, "granted");
      await awayAndBack(page);
      await expect(said).toHaveCount(0);
      await expect(page.getByText(NOT_ON_YET)).toHaveCount(0);
      await expect(device(page).getByTestId("notify-back")).toHaveText(BACK);
      await expect(sentence(page)).toHaveText(CAN);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      expect(await stillSameLoad(page)).toBe(true);
      if (never && !stillOpen) await shot(page, info, "52-notify-page-back-on-never-on");
      expect(await did(page)).toMatchObject({ ask: before52.did.ask, subscribe: 1 });
      expect(count(calls, `PUT ${PUSH}`)).toBe(1);
      expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);

      // Back on goes by itself after its few seconds; away and back once more: nothing is done and it is not said again.
      await expect(device(page).getByTestId("notify-back")).toHaveCount(0, { timeout: BACK_MS + 2000 });
      const sofar = { did: await did(page), calls: calls.length };
      await watch(page, BACK);
      await awayAndBack(page);
      expect(await did(page)).toEqual(sofar.did);
      expect(calls.length).toBe(sofar.calls);
      // A question that was still open gives back now: its answer has been acted on already. (The column reads the
      // device again after any press that is over, which is a read of the key and of the subscription, no more.)
      if (stillOpen) {
        await flag(page, "hold", false);
        await page.waitForTimeout(600);
        await settled(page);
        expect(await did(page)).toMatchObject({ ask: sofar.did.ask, subscribe: sofar.did.subscribe, unsubscribe: sofar.did.unsubscribe });
        expect(count(calls, `PUT ${PUSH}`)).toBe(1);
      }
      expect((await saw(page)).text).toBe(0);
      await expect(sentence(page)).toHaveText(CAN);
      expect(await stillSameLoad(page)).toBe(true);
    });
  }
}

test.describe("a browser whose language is neither Chinese nor English", () => {
  test.use({ locale: "ja-JP" });
  test("14. not allowed: the first and the last sentence, nothing between", async ({ page, context }) => {
    // The page's language is its own matter: it is kept Chinese here, in a browser set to Japanese.
    await page.addInitScript(() => localStorage.setItem("ke.lang", "zh"));
    await before(page, context, stopped("denied"));
    await openQuietly(page, "/");
    expect(await page.evaluate(() => navigator.language)).toBe("ja-JP");
    await expect(stripText(page)).toHaveText(OFF + OFF_AFTER);
    await openQuietly(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText(OFF);
    await expect(more(page)).toHaveText([OFF_AFTER]);
  });
});

test("15. in English: the sentences stand apart, and the buttons are the ones user experience gave", async ({ page, context }, info) => {
  await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText("Notifications are turned off on this device. You'll need to turn them on in your browser settings — we can't do it from here. Once it's on, come back here and notifications will reconnect on their own.");
  await expect(stripButton(page, "Got it")).toBeVisible();
  await shot(page, info, "15-off-en");

  await permit(page, "default");
  await openQuietly(page, "/");
  await expect(stripText(page)).toHaveText("Notifications stopped on this device.");
  await expect(stripButton(page, "No thanks")).toBeVisible();
  await shot(page, info, "15-stopped-en");
  await answers(page, "default");
  const press = stripButton(page, "Turn notifications back on");
  await press.click();
  await expect(press).toBeEnabled();
  await press.click();
  await expect(stripText(page)).toHaveText("Not on yet. If your browser asks, choose Allow to finish.");
  await answers(page, "denied");
  await press.click();
  await expect(stripText(page)).toHaveText("OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.");
});

const TOO_OLD = "这部 iPhone 的系统太旧，收不到通知。把系统更新到 16.4 或更新的版本，再回到这里。";
const TOO_OLD_TODAY = "解读好了的都在「今天」里。";
const ADD_FIRST = "在 iPhone 上，要先把 KeepEssence 加到主屏幕才能收到通知。";
const iphoneWith = (system: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${system} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1`;
/** A browser without notifications; `mainScreen`: the app opened from the main screen; `touchPoints`: how many the device says it has. */
async function iphoneWithout(context: BrowserContext, mainScreen: boolean, touchPoints?: number) {
  await standIn(context, "default");
  await context.addInitScript(
    ({ installed, touch }) => {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
      if (installed) Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
      if (touch !== undefined) Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => touch });
    },
    { installed: mainScreen, touch: touchPoints },
  );
}

// An iPhone or iPad in a browser tab, the app not on its main screen (user experience and cto, 2026-12-07 evening):
// Safari is told that notifications arrive only in the app opened from its icon on the main screen, in three numbered
// steps how to get there, and where what is ready can be read; a page opened inside another app is told to open the
// app in Safari first; every other browser is told the one sentence from before. Which is which goes by the browser's
// name alone (`tabBrowserOf`). The names below have the shape these browsers give; none was read off a real phone.
const FROM_ICON = "在 iPhone 上，通知要从主屏幕上的 KeepEssence 图标打开才收得到。";
const STEPS = ["点浏览器的「分享」，选「添加到主屏幕」。", "回到主屏幕，点 KeepEssence 图标打开。", "再来这一页，点「通知我」，然后点「允许」。"];
const STEPS_EN = ['Tap Share in your browser, then "Add to Home Screen".', "Go to your Home Screen and open KeepEssence from its icon.", 'Come back to this page, tap "Notify me", then "Allow".'];
const IN_APP = "这里开不了通知。请先用 Safari 打开 KeepEssence，再来这一页。";
const steps = (page: Page) => page.getByTestId("notify-steps");
/** The three steps are a numbered list, one under the other, under the sentence and above the last line. */
async function numbered(page: Page) {
  expect(await steps(page).evaluate((ol) => ({ tag: ol.tagName, numbers: getComputedStyle(ol).listStyleType, items: ol.children.length }))).toEqual({ tag: "OL", numbers: "decimal", items: 3 });
  const tops = await page.evaluate(() => {
    const top = (el: Element) => Math.round(el.getBoundingClientRect().top);
    const list = document.querySelector('[data-testid="notify-steps"]')!;
    return { sentence: top(document.querySelector('[data-testid="notify-state"]')!), steps: [...list.children].map(top), last: top(document.querySelector('[data-testid="notify-more"]')!), left: Math.round(list.getBoundingClientRect().left), screen: window.innerHeight, ends: Math.round(document.querySelector('[data-testid="notify-more"]')!.getBoundingClientRect().bottom) };
  });
  expect([tops.sentence, ...tops.steps, tops.last]).toEqual([tops.sentence, ...tops.steps, tops.last].slice().sort((a, b) => a - b));
  expect(new Set([tops.sentence, ...tops.steps, tops.last]).size).toBe(5);
  // The numbers are drawn inside the page, not cut off at its left edge.
  expect(tops.left).toBeGreaterThanOrEqual(0);
  return tops;
}
const inIphone = (rest: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`;

test.describe("an iPhone, in a tab of Safari", () => {
  test.use({ userAgent: inIphone("Version/18.5 Mobile/15E148 Safari/604.1") });
  test("16. no notifications until the app is opened from its icon on the main screen: one sentence says so, three numbered steps say how, and the last line where what is ready can be read; nothing says not supported", async ({ page, context }, info) => {
    await standIn(context, "default");
    await context.addInitScript(() => {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
    });
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText(FROM_ICON);
    await expect(steps(page).locator("li")).toHaveText(STEPS);
    await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
    const tops = await numbered(page);
    console.log(`16 ${info.project.name}: ${JSON.stringify(tops)}`);
    // All of it is on the screen the page opens with.
    expect(tops.ends).toBeLessThanOrEqual(tops.screen);
    await expect(page.getByText(ADD_FIRST)).toHaveCount(0);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText("不支持")).toHaveCount(0);
    await expect(page.getByText("iPhone 上要先把网页加到主屏幕。")).toHaveCount(0);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    expect(await strip(page).count()).toBe(0);
    await shot(page, info, "16-iphone-tab");
  });
});

for (const [name, rest] of [
  ["Chrome", "CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1"],
  ["Edge", "Version/17.0 EdgiOS/126.2592.86 Mobile/15E148 Safari/605.1.15"],
  ["Firefox", "FxiOS/127.0 Mobile/15E148 Safari/605.1.15"],
  ["a browser not known here, which puts its own mark into Safari's name", "Version/18.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15"],
] as const) {
  test.describe(`an iPhone, in a tab of ${name}`, () => {
    test.use({ userAgent: inIphone(rest) });
    test("16b. the one sentence from before, to add it to the main screen first: no steps, which are Safari's, no last line, and nothing about Safari", async ({ page, context }, info) => {
      await iphoneWithout(context, false);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(ADD_FIRST);
      await expect(steps(page)).toHaveCount(0);
      await expect(more(page)).toHaveCount(0);
      await expect(page.getByText(FROM_ICON)).toHaveCount(0);
      await expect(page.getByText("Safari")).toHaveCount(0);
      await expect(page.getByText(TOO_OLD_TODAY)).toHaveCount(0);
      await expect(page.getByText("不支持")).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      if (name === "Chrome") await shot(page, info, "16b-iphone-tab-chrome");
    });
  });
}

const WECHAT = "Mobile/15E148 MicroMessenger/8.0.50(0x1800323a) NetType/WIFI Language/zh_CN";
for (const [name, userAgent] of [
  ["WeChat's name on an iPhone", inIphone(WECHAT)],
  ["WeChat's name on an iPad", `Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${WECHAT}`],
  ["a name that carries Safari's part and WeChat's mark", inIphone(`Version/18.5 Mobile/15E148 Safari/604.1 MicroMessenger/8.0.50(0x1800323a)`)],
  ["a name without Safari's part (the web view an app opens its links in)", inIphone("Mobile/15E148")],
] as const) {
  test.describe(`a page opened inside another app: ${name}`, () => {
    test.use({ userAgent });
    test("16c. it is told to open the app in Safari first, and where what is ready can be read: nothing about the main screen, no steps, and nothing says not supported", async ({ page, context }, info) => {
      await iphoneWithout(context, false, name.includes("iPad") ? 5 : undefined);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(IN_APP);
      await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
      await expect(steps(page)).toHaveCount(0);
      await expect(page.getByText("主屏幕")).toHaveCount(0);
      await expect(page.getByText("不支持")).toHaveCount(0);
      await expect(page.getByTestId("notify-here")).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      if (name === "WeChat's name on an iPhone") await shot(page, info, "16c-iphone-in-app");
    });
  });
}

test.describe("a page opened inside another app, in English", () => {
  test.use({ userAgent: inIphone(WECHAT) });
  test("16d. the two sentences are the ones user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("Notifications can't be turned on here. Open KeepEssence in Safari first, then come back to this page.");
    await expect(more(page)).toHaveText(["Your finished analyses are in Today."]);
    await expect(steps(page)).toHaveCount(0);
  });
});

test.describe("the app opened from the main screen, whose name has no Safari's part either", () => {
  test.use({ userAgent: inIphone("Mobile/15E148") });
  test("16e. it is not taken for a page inside another app: the sentences are the ones from before", async ({ page, context }) => {
    await iphoneWithout(context, true);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
    await expect(page.getByText(IN_APP)).toHaveCount(0);
    await expect(page.getByText("主屏幕")).toHaveCount(0);
    await expect(steps(page)).toHaveCount(0);
    await expect(more(page)).toHaveCount(0);
  });
});

test.describe("WeChat's name on an iPhone with iPhone OS 16_3", () => {
  test.use({ userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${WECHAT}` });
  test("16f. too old comes first: opening it in Safari would not help it", async ({ page, context }) => {
    await iphoneWithout(context, false);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText(TOO_OLD);
    await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
    await expect(page.getByText(IN_APP)).toHaveCount(0);
  });
});

// An iPhone whose system is older than 16.4: the same in a browser tab and opened from the main screen.
for (const [system, mainScreen] of [
  ["16_3", true],
  ["15_8", true],
  ["16_3", false],
  ["15_8", false],
] as const) {
  test.describe(`an iPhone with iPhone OS ${system}, ${mainScreen ? "opened from the main screen" : "in a browser tab"}`, () => {
    test.use({ userAgent: iphoneWith(system) });
    test("17. no notifications: the system is too old, and where what is ready can be read; nothing says to add it to the main screen, and nothing says not supported", async ({ page, context }, info) => {
      await iphoneWithout(context, mainScreen);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(TOO_OLD);
      await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
      await expect(page.getByText("主屏幕")).toHaveCount(0);
      await expect(page.getByTestId("notify-here")).toHaveCount(0);
      await expect(page.getByText("不支持")).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      if (system === "16_3") await shot(page, info, `17-iphone-too-old-${mainScreen ? "main-screen" : "tab"}`);
    });
  });
}

for (const system of ["16_4", "18_6"]) {
  test.describe(`an iPhone with iPhone OS ${system}, opened from the main screen`, () => {
    test.use({ userAgent: iphoneWith(system) });
    test("18. no notifications: the system is not too old, and the sentences are the ones from before; nothing tells an app that is on the main screen to be added to it", async ({ page, context }) => {
      await iphoneWithout(context, true);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
      await expect(page.getByTestId("notify-here")).toHaveCount(0);
      await expect(page.getByText("这个浏览器不支持")).toHaveCount(1);
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
      await expect(page.getByText(TOO_OLD_TODAY)).toHaveCount(0);
      await expect(page.getByText("主屏幕")).toHaveCount(0);
    });
  });

  test.describe(`an iPhone with iPhone OS ${system}, in a browser tab`, () => {
    test.use({ userAgent: iphoneWith(system) });
    test("18b. no notifications: the system is not too old, so it is told to open the app from the main screen, with the three steps (the name is Safari's)", async ({ page, context }) => {
      await iphoneWithout(context, false);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(FROM_ICON);
      await expect(steps(page).locator("li")).toHaveText(STEPS);
      await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
      await expect(page.getByTestId("notify-here")).toHaveCount(0);
      await expect(page.getByText("不支持")).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveCount(0);
    });
  });
}

test.describe("an iPhone with iPhone OS 16_3, in a browser tab, in English", () => {
  test.use({ userAgent: iphoneWith("16_3") });
  test("17b. the two sentences are the ones user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("This iPhone's software is too old for notifications. Update to iOS 16.4 or later, then come back here.");
    await expect(more(page)).toHaveText(["Your finished analyses are in Today."]);
  });
});

// An iPad gives a Mac's name; it is told from a Mac by its touch points (`platformOf`), here as everywhere.
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
test.describe("a browser that gives a Mac's name, without notifications, in a browser tab", () => {
  test.use({ userAgent: MAC });
  test("19. five touch points, so an iPad: the sentence names the iPad, the three steps and the last line are the iPhone's, and nothing says not supported", async ({ page, context }, info) => {
    await iphoneWithout(context, false, 5);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText(FROM_ICON.replace("iPhone", "iPad"));
    await expect(steps(page).locator("li")).toHaveText(STEPS);
    await expect(more(page)).toHaveText([TOO_OLD_TODAY]);
    await numbered(page);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText("不支持")).toHaveCount(0);
    await expect(page.getByText("iPhone")).toHaveCount(0);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    expect(await strip(page).count()).toBe(0);
    await shot(page, info, "19-ipad-tab");
  });

  test("19b. no touch points, so a Mac: the sentences are the ones from before, and nothing speaks of the main screen", async ({ page, context }) => {
    await iphoneWithout(context, false, 0);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText("这个浏览器不支持")).toHaveCount(1);
    await expect(page.getByText("主屏幕")).toHaveCount(0);
  });

  test("19c. in English, the iPad's sentence, the steps and the last line are the ones user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false, 5);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("On iPad, notifications only arrive when you open KeepEssence from its Home Screen icon.");
    await expect(steps(page).locator("li")).toHaveText(STEPS_EN);
    await expect(more(page)).toHaveText(["Your finished analyses are in Today."]);
  });
});

test.describe("an iPhone, in a browser tab, in English", () => {
  test.use({ userAgent: iphoneWith("18_6") });
  test("19d. the iPhone's sentence, the steps and the last line are the ones user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("On iPhone, notifications only arrive when you open KeepEssence from its Home Screen icon.");
    await expect(steps(page).locator("li")).toHaveText(STEPS_EN);
    await expect(more(page)).toHaveText(["Your finished analyses are in Today."]);
    await numbered(page);
  });
});

// ---- The installed copy on a phone or a tablet (the app opened from its icon) does not say whose settings they are
// (web#188; user experience, 2026-12-07): the three sentences that say "browser settings" everywhere else say "this
// device's settings" there, and that it is KeepEssence's notifications that are to be turned on. A browser tab on the
// same device, and the installed window on a computer, read the sentences from before. Which it is goes by how the
// page runs (`notify-settings.ts`): nothing is written down for it and not one call is made for it.
// Installed is made as above (`iphoneWithout`): the browser says the page stands alone. The names have the shape these
// browsers give; none was read off a real device, and what a real phone's settings list is not shown by this file.
const INSTALLED = {
  zh: {
    off: "这台设备的通知被关掉了。要去这台设备的设置里，把 KeepEssence 的通知打开，这里替你开不了。",
    offNever: "这台设备没开通知。想开，要去这台设备的设置里，把 KeepEssence 的通知打开，这里替你开不了。",
    staysOff: "好，这台设备先不开通知。以后想开，去这台设备的设置里，把 KeepEssence 的通知打开。",
    offAfter: OFF_AFTER,
    offThenPress: OFF_THEN_PRESS,
    tab: { off: OFF, offNever: OFF_NEVER, staysOff: STAYS_OFF },
    me: "通知我",
    gotIt: "知道了",
  },
  en: {
    off: "Notifications are turned off on this device. You'll need to go to this device's settings and turn on notifications for KeepEssence — we can't do it from here.",
    offNever: "Notifications aren't on for this device. To turn them on, you'll need to go to this device's settings and turn on notifications for KeepEssence — we can't do it from here.",
    staysOff: "OK, notifications stay off on this device. To turn them on later, go to this device's settings and turn on notifications for KeepEssence.",
    offAfter: "Once it's on, come back here and notifications will reconnect on their own.",
    offThenPress: "Once it's on, come back here and choose Notify me.",
    tab: {
      off: "Notifications are turned off on this device. You'll need to turn them on in your browser settings — we can't do it from here.",
      offNever: "Notifications aren't on for this device. To turn them on, you'll need to do it in your browser settings — we can't do it from here.",
      staysOff: "OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.",
    },
    me: "Notify me",
    gotIt: "Got it",
  },
};
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE = inIphone("Version/18.5 Mobile/15E148 Safari/604.1");
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** The page says it runs as the installed app; `touchPoints` when the device's name alone does not tell what it is (an iPad that says it is a Mac). */
const opensFromIcon = (context: BrowserContext, touchPoints?: number) =>
  context.addInitScript((touch) => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
    if (touch !== undefined) Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => touch });
  }, touchPoints);
const inEnglish = (page: Page, lang: "zh" | "en") => (lang === "en" ? page.addInitScript(() => localStorage.setItem("ke.lang", "en")) : Promise.resolve());

for (const lang of ["zh", "en"] as const) {
  const w = INSTALLED[lang];
  const o = WORDS_187[lang];

  test.describe(`the installed copy on an Android phone (${lang})`, () => {
    test.use({ userAgent: ANDROID });
    test(`70 (${lang}). had them on, the browser not allowing them: the strip and the Notifications page say to turn KeepEssence's notifications on in this device's settings, not the browser's; what follows is as it was; not one call more than before`, async ({ page, context }, info) => {
      await inEnglish(page, lang);
      await opensFromIcon(context);
      const { calls } = await before(page, context, stopped("denied"));
      await openQuietly(page, "/");
      await expect(stripText(page)).toHaveText(`${w.off}${lang === "en" ? " " : ""}${w.offAfter}`);
      await expect(strip(page).getByRole("button")).toHaveText([w.gotIt]);
      await expect(page.getByText(w.tab.off)).toHaveCount(0);
      await shot(page, info, `70-installed-android-strip-off-${lang}`);
      // Told to stop once, as in a tab; the wording asks nothing of the core and writes nothing of its own.
      expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
      expect(count(calls, `PUT ${PUSH}`)).toBe(0);
      expect(Object.keys(JSON.parse((await written(page))!)).sort()).toEqual(["device", "off", "told"]);
      await toNotify(page);
      await expect(sentence(page)).toHaveText(w.off);
      await expect(more(page)).toHaveText([w.offAfter]);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      await shot(page, info, `70-installed-android-settings-off-${lang}`);
      expect(calls.filter((c) => c.endsWith(PUSH))).toEqual([`DELETE ${PUSH}`]);
      expect(await did(page)).toEqual(NONE);
    });
  });

  test.describe(`the installed copy on an iPhone (${lang})`, () => {
    test.use({ userAgent: IPHONE });
    test(`71 (${lang}). never had them on, the browser not allowing them: Notifications says that they are not on and to turn KeepEssence's notifications on in this device's settings, then to press Notify me; no strip, not one call`, async ({ page, context }, info) => {
      await inEnglish(page, lang);
      await opensFromIcon(context);
      const { calls } = await before(page, context, { permission: "denied", row: false, sub: false });
      await openQuietly(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(w.offNever);
      await expect(more(page)).toHaveText([w.offThenPress]);
      await expect(page.getByText(w.tab.offNever)).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveCount(0);
      expect(await strip(page).count()).toBe(0);
      await shot(page, info, `71-installed-iphone-settings-off-never-${lang}`);
      expect(calls).toEqual([]);
      expect(await written(page)).toBeNull();
    });
  });

  test.describe(`the installed copy on an iPad that says it is a Mac and has touch points (${lang})`, () => {
    test.use({ userAgent: MAC });
    test(`72 (${lang}). never had them on, Notify me, do not allow in the box: the sentence for a user who said no names this device's settings; turned on there and back at the front: connected with no further press and told once (web#187 goes by what the press came to, not by the sentence)`, async ({ page, context }, info) => {
      await inEnglish(page, lang);
      await opensFromIcon(context, 5);
      const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
      await openQuietly(page, "/assistants/notify");
      await sameLoad(page);
      await answers(page, "denied");
      await device(page).getByRole("button", { name: w.me, exact: true }).click();
      await expect(sentence(page)).toHaveText(w.staysOff);
      await expect(page.getByText(w.tab.staysOff)).toHaveCount(0);
      await expect(more(page)).toHaveCount(0);
      await expect(device(page).getByRole("button")).toHaveText([w.gotIt]);
      await shot(page, info, `72-installed-ipad-settings-stays-off-${lang}`);
      expect(calls).toEqual([]);

      await reads(page);
      await permit(page, "granted");
      await awayAndBack(page);
      await expect(device(page).getByTestId("notify-back")).toHaveText(o.back);
      await expect(sentence(page)).toHaveText(o.can);
      const read = await readSoFar(page);
      expect(read.lines).toEqual([w.staysOff, o.oneMore, o.can]);
      expect(read.buttons).toEqual([w.gotIt, o.connecting]);
      expect(await stillSameLoad(page)).toBe(true);
      await settled(page);
      expect(count(calls, `PUT ${PUSH}`)).toBe(1);
      expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
    });
  });

  test.describe(`the installed copy on an iPad that says so (${lang})`, () => {
    test.use({ userAgent: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" });
    test(`72b (${lang}). had them on, the strip's button, do not allow in the box: the sentence on the strip names this device's settings; closed with Got it, the strip is gone and Notifications says the same of where they are turned on`, async ({ page, context }, info) => {
      await inEnglish(page, lang);
      await opensFromIcon(context);
      await before(page, context, stopped("default"));
      await openQuietly(page, "/");
      await answers(page, "denied");
      await stripButton(page, o.reopen).click();
      await expect(stripText(page)).toHaveText(w.staysOff);
      await expect(strip(page).getByRole("button")).toHaveText([w.gotIt]);
      await shot(page, info, `72b-installed-ipad-strip-stays-off-${lang}`);
      await stripButton(page, w.gotIt).click();
      await expect(strip(page)).toHaveCount(0);
      await toNotify(page);
      await expect(sentence(page)).toHaveText(w.off);
      await expect(more(page)).toHaveText([w.offAfter]);
    });
  });
}

test.describe("a browser tab on an Android phone, not the installed copy", () => {
  test.use({ userAgent: ANDROID });
  test("73. the three sentences are the ones from before: the settings are the browser's", async ({ page, context }) => {
    const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
    await openQuietly(page, "/assistants/notify");
    await answers(page, "denied");
    await notifyMe(page).click();
    await expect(sentence(page)).toHaveText(STAYS_OFF);
    await device(page).getByRole("button", { name: "知道了" }).click();
    await expect(sentence(page)).toHaveText(OFF_NEVER);
    await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
    await expect(page.getByText("这台设备的设置")).toHaveCount(0);
    expect(calls).toEqual([]);
  });
});

test.describe("the installed window on a computer", () => {
  test.use({ userAgent: WINDOWS });
  test("74. the three sentences are the ones from before: a computer's installed window is not in this", async ({ page, context }) => {
    await opensFromIcon(context);
    await before(page, context, stopped("denied"));
    await openQuietly(page, "/");
    await expect(stripText(page)).toHaveText(`${OFF}${OFF_AFTER}`);
    await permit(page, "default");
    await openQuietly(page, "/");
    await answers(page, "denied");
    await stripButton(page, "重新打开通知").click();
    await expect(stripText(page)).toHaveText(STAYS_OFF);
    await expect(page.getByText("这台设备的设置")).toHaveCount(0);
  });
});
