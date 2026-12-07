// Notifications that were on for this device and stopped (work order of 2026-12-07).
//
// A device that had notifications on and does not get them any more is told so on whatever page the app opens: one thin
// strip on the shell, and the same sentence with the same button in Notifications. The page never says "can receive"
// for it. Someone who never had notifications on sees nothing and nothing is done for them; the page never brings up
// the browser's question by itself.
//   - the browser says "not asked": the core is told to stop, once; the sentence and "Turn notifications back on". The
//     press puts the browser's question, however often it was asked before;
//   - the browser says "not allowed": the core is told to stop, once; where it has to be turned on, and no button. Once
//     it is allowed again, the next load connects by itself, and says once that notifications are back on;
//   - the browser allows them and the core holds nothing: a load subscribes and hands in without a word; when that
//     fails, the sentence and the button.
// After a press: allowed and settled, "back on" for a few seconds; the user said no, one sentence that stays until it
// is closed, and the shell does not bring it up again; the box closed (or never there), nothing the first time and one
// sentence at the button from the second press on. The button never waits for the browser's answer.
// The two words that close the strip: "Got it" puts it away while the browser goes on saying "not allowed"; "No
// thanks" is a refusal: nothing is connected by itself any more, the core's row goes, and Notifications reads as for a
// device that never had notifications on, until "Notify me" is pressed there.
//
// The push layer is a stand-in (`push-stand-in.ts`): nothing asks the real browser, reaches a push service, or shows a
// notification. What a real browser does with its permission box, and with a gesture, is not shown by this file.
// Not here yet: the core saying that its last notification was refused (waits for the core and the contract).
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";
import { BEFORE, CAN, KEY, NOT_YET, PUSH, STOPPED, answers, askedIn, before, count, did, flag, gives, heldBy, notifyMe, open, openQuietly, permit, rows, sentence, standIn, strip } from "./push-stand-in";

test.skip(!FAKE, "these rely on the fake's push row and hooks");
test.beforeEach(async ({ request }) => reset(request));

const BACK = "通知接上了。";
const OFF = "这台设备的通知被关掉了。要在浏览器的设置里打开，这里替你开不了。";
const OFF_AFTER = "打开之后回到这里，通知会自己接上。";
const OFF_THEN_PRESS = "打开之后回到这里，点「通知我」。";
const STAYS_OFF = "好，这台设备先不开通知。以后想开，要去浏览器的设置里打开。";
const NOT_ON_YET = "还没开成。浏览器会弹出一个框问你，点允许才算开。";
const NONE = { ask: 0, read: 0, subscribe: 0, unsubscribe: 0 };

const stripText = (page: Page) => page.getByTestId("notify-strip-text");
const stripButton = (page: Page, name: string) => strip(page).getByRole("button", { name, exact: true });
/** The part of Notifications that is about this device. */
const device = (page: Page) => page.locator("section").filter({ has: page.getByTestId("notify-state") });
const more = (page: Page) => page.getByTestId("notify-more");
const shot = async (page: Page, info: TestInfo, name: string) => {
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/${name}-${info.project.name}.png` });
};
const FAILS = { status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) };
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
/** Right now, with no waiting for it: nothing on the shell and "back on" nowhere (a check that waits would pass once it had gone). */
async function silentNow(page: Page) {
  await page.waitForTimeout(200);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText(BACK).count()).toBe(0);
}
/** Whatever the page is doing about notifications by itself, or after a word that closed the strip, is over. */
const settled = (page: Page) => page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
/** "Notifications are back on." at the top of the main column, with no button, for a few seconds; then nothing is there. */
async function backOnShell(page: Page) {
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
}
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
  await expect(page.locator(".said")).toHaveCount(0);
  expect(await strip(page).evaluate((el) => el.contains(document.activeElement) || getComputedStyle(el).position !== "static")).toBe(false);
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
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByText(BACK)).toHaveCount(0);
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
  await expect(page.locator(".said")).toHaveCount(0);
  expect((await did(page)).ask).toBe(1);
  await shot(page, info, "2-stays-off");
  await page.locator('.nav-entry[data-entry="digest"]').click();
  await expect(page).toHaveURL(/\/digest/);
  await expect(stripText(page)).toHaveText(STAYS_OFF);
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "2-settings-off");
  // The core was told once, at the first opening, and the browser was asked once, at the press.
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual({ ...NONE, ask: 1 });
});

test("2b. the button pressed in Notifications, and the user tells the browser no: the sentence is said there, the strip goes at once; after Got it, where to turn them on, which has no word to close it", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await shot(page, info, "2b-settings-stopped");
  await answers(page, "denied");
  await device(page).getByRole("button", { name: "重新打开通知" }).click();

  await expect(sentence(page)).toHaveText(STAYS_OFF);
  await expect(strip(page)).toHaveCount(0);
  await expect(more(page)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await shot(page, info, "2b-settings-stays-off");
  await device(page).getByRole("button", { name: "知道了" }).click();
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_AFTER]);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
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
  await shot(page, info, "3-off");

  // The user went and allowed them, as the strip said: the load connects, and says so where the strip was.
  await permit(page, "granted");
  await open(page, "/");
  await expect(page.getByTestId("inbox-open")).toBeVisible();
  await expect(strip(page)).toHaveAttribute("data-says", "back");
  await expect(stripText(page)).toHaveText(BACK);
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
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
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByText(BACK)).toHaveCount(0);
});

test("4. had them on, the browser allows them, the core holds nothing: a load subscribes and hands in without a word, and Notifications says can receive", async ({ page, context }) => {
  const { calls, present } = await before(page, context, { row: false, sub: false, kept: true });
  await open(page, "/");
  await expect(page.getByTestId("inbox-open")).toBeVisible();
  await silentNow(page);

  expect(await did(page)).toMatchObject({ ask: 0, subscribe: 1, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
  await expect(page.getByText(BACK)).toHaveCount(0);

  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await expect(page.getByText(BACK)).toHaveCount(0);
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
  await expect(page.locator(".said.bad")).toHaveText("核心出了问题。");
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
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
  await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
  expect(calls).toEqual([]);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

test("8. two pages opened together: the core is told to stop once, and both say the same", async ({ page, context }) => {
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
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);

  // The same browser as a device of the save tier: the app's own page leaves it alone too.
  const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential") ?? "")}` };
  expect((await page.request.post("/__test/set-tier", { headers, data: { tier: "save" } })).ok()).toBe(true);
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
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
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  await expect(device(page).getByRole("button")).toHaveCount(1);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  await shot(page, info, "10-settings-after-no-thanks");
  // The core was told once, at the first opening, when the browser said "not asked"; the refusal had nothing left to remove.
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);
});

test("10b. the button pressed in Notifications, the strip still on the shell, and the browser's box answered with allow: on again, said there for a few seconds, and the strip goes", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  await expect(stripText(page)).toHaveText(STOPPED);
  await answers(page, "granted");
  await device(page).getByRole("button", { name: "重新打开通知" }).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(page.getByTestId("notify-back")).toHaveText(BACK);
  await expect(strip(page)).toHaveCount(0);
  await shot(page, info, "10-settings-back-on");
  await expect(page.getByTestId("notify-back")).toHaveCount(0);
  await expect(sentence(page)).toHaveText(CAN);
  expect((await did(page)).ask).toBe(1);
});

test("12. the browser's box is closed, or never comes up: nothing is said and the button stays; pressed again, the browser is asked again and one sentence takes the place of the strip's own, the two buttons staying; a third press, the same; the next opening says that notifications stopped, as before", async ({ page, context }, info) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/");
  await answers(page, "default");
  const press = stripButton(page, "重新打开通知");

  await press.click();
  await expect(press).toBeEnabled();
  expect((await did(page)).ask).toBe(1);
  await expect(page.locator(".said")).toHaveCount(0);
  await expect(stripText(page)).toHaveText(STOPPED);

  await press.click();
  await expect(stripText(page)).toHaveText(NOT_ON_YET);
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(press).toBeEnabled();
  await expect(stripButton(page, "不用了")).toBeVisible();
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  await expect(page.getByText(STOPPED)).toHaveCount(0);
  expect((await did(page)).ask).toBe(2);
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

test("12b. the same in Notifications: the sentence is said there, at the button, and the strip on the shell stays as it was", async ({ page, context }, info) => {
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
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(strip(page).getByRole("button")).toHaveCount(2);
  expect((await did(page)).ask).toBe(2);
  await shot(page, info, "12b-settings-not-on-yet");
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
  await expect(page.locator(".said")).toHaveCount(0);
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
  // The next opening goes by what the browser says: not asked, so the strip is the one from before.
  await openQuietly(page, "/assistants/notify");
  await expect(stripText(page)).toHaveText(STOPPED);
  await expect(sentence(page)).toHaveText(STOPPED);
});

test("12e. the browser's question is put within the press itself, on the strip and in Notifications alike: nothing is waited for before it", async ({ page, context }) => {
  await before(page, context, stopped("default"));
  await openQuietly(page, "/assistants/notify");
  await answers(page, "default");
  await stripButton(page, "重新打开通知").click();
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
  await expect(strip(page)).toHaveCount(0);
  await expect.poll(async () => (await did(page)).ask).toBe(2);
  expect(await askedIn(page)).toEqual(["press", "press"]);
  expect(await page.evaluate(() => localStorage.getItem("ke.notify.asked"))).toBe("1");
});

test("13. never had them on: not asked, also when an earlier version asked once: not turned on yet and Notify me, and the press asks; not allowed: where to turn them on and then to press Notify me, with no promise that they connect by themselves, and no strip", async ({ page, context }) => {
  const { calls } = await before(page, context, { permission: "default", row: false, sub: false });
  await page.evaluate(() => localStorage.setItem("ke.notify.asked", "1"));
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  expect(calls).toEqual([]);

  await answers(page, "denied");
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
  expect((await did(page)).ask).toBe(1);
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
  expect(calls).toEqual([]);

  // Allowed later in the browser: still nothing by itself; Notify me turns them on, and nothing says "back on".
  await permit(page, "granted");
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  expect(calls).toEqual([]);
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(page.getByText(BACK)).toHaveCount(0);
  expect(count(calls, `GET ${KEY}`)).toBeGreaterThan(0);
  expect(await rows(page)).toEqual([(await heldBy(page))!.endpoint]);
});

// ---- The two words that close the strip (cto, 2026-12-07): "Got it" and "No thanks" are not the same act.

test("20. not allowed, and Got it on the strip: the next opening, the browser still saying so, has no strip, and Notifications still says where to turn them on; allowed again in the browser, the opening after connects by itself: subscribed, handed in, can receive, and back on said once on the shell", async ({ page, context }) => {
  const { calls, present } = await before(page, context, stopped("denied"));
  await openQuietly(page, "/");
  await stripButton(page, "知道了").click();
  await expect(strip(page)).toHaveCount(0);

  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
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
  await expect(page.getByTestId("inbox-open")).toBeVisible();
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
  await expect(page.getByTestId("inbox-open")).toBeVisible();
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
      await expect(strip(page)).toHaveCount(0);
    }
    await openQuietly(page, "/assistants/notify");
    await expect(strip(page)).toHaveCount(0);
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
    await expect(strip(page)).toHaveCount(0);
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
  await expect(strip(page)).toHaveCount(0);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(2);
  expect(await rows(page)).toEqual([]);
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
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
  await expect(strip(page)).toHaveCount(0);
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(calls).toEqual([`DELETE ${PUSH}`]);
  expect(await did(page)).toEqual(NONE);

  await permit(page, "denied");
  await openQuietly(page, "/assistants/notify");
  await expect(strip(page)).toHaveCount(0);
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await shot(page, info, "26-settings-off-after-no-thanks");
  expect(calls).toEqual([`DELETE ${PUSH}`]);
});

test("27. never had them on, and the browser says not allowed: Notifications says where to turn them on and then to press Notify me, not that they connect by themselves; no button, no strip, not one call", async ({ page, context }, info) => {
  const { calls } = await before(page, context, { permission: "denied", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(OFF);
  await expect(more(page)).toHaveText([OFF_THEN_PRESS]);
  await expect(page.getByText(OFF_AFTER)).toHaveCount(0);
  await expect(device(page).getByRole("button")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
  await shot(page, info, "27-settings-off-never-on");
  await openQuietly(page, "/");
  await expect(strip(page)).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await did(page)).toEqual(NONE);
});

test("27b. in English, that sentence names the button by the name the button has", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await before(page, context, { permission: "denied", row: false, sub: false });
  await openQuietly(page, "/assistants/notify");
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
  await expect(page.locator(".said")).toHaveCount(0);

  await openQuietly(page, "/");
  await expect(strip(page)).toHaveAttribute("data-says", "stopped");
  await expect(stripText(page)).toHaveText(STOPPED);
});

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
  await expect(stripText(page)).toHaveText("Not on yet. Your browser should ask for permission. Choose Allow to finish.");
  await answers(page, "denied");
  await press.click();
  await expect(stripText(page)).toHaveText("OK, notifications stay off on this device. To turn them on later, you'll need to do it in your browser settings.");
});

test.describe("an iPhone, in a browser tab", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" });
  test("16. no notifications until the app is on the main screen: one sentence says so, and nothing says not supported", async ({ page, context }, info) => {
    await standIn(context, "default");
    await context.addInitScript(() => {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
    });
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("在 iPhone 上，要先把 KeepEssence 加到主屏幕才能收到通知。");
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText("不支持")).toHaveCount(0);
    await expect(page.getByText("iPhone 上要先把网页加到主屏幕。")).toHaveCount(0);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    await expect(strip(page)).toHaveCount(0);
    await shot(page, info, "16-iphone-tab");
  });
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
      await expect(strip(page)).toHaveCount(0);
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
      await expect(page.getByTestId("notify-here")).toHaveText("本设备：这个浏览器不支持通知，这里收不到。");
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
      await expect(page.getByText(TOO_OLD_TODAY)).toHaveCount(0);
      await expect(page.getByText("主屏幕")).toHaveCount(0);
    });
  });

  test.describe(`an iPhone with iPhone OS ${system}, in a browser tab`, () => {
    test.use({ userAgent: iphoneWith(system) });
    test("18b. no notifications: the system is not too old, so the one sentence is still to add it to the main screen first", async ({ page, context }) => {
      await iphoneWithout(context, false);
      await signIn(page, "/assistants/notify");
      await expect(sentence(page)).toHaveText(ADD_FIRST);
      await expect(more(page)).toHaveCount(0);
      await expect(page.getByText(TOO_OLD)).toHaveCount(0);
      await expect(page.getByText(TOO_OLD_TODAY)).toHaveCount(0);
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
  test("19. five touch points, so an iPad: one sentence that names the iPad, and nothing says not supported", async ({ page, context }, info) => {
    await iphoneWithout(context, false, 5);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("在 iPad 上，要先把 KeepEssence 加到主屏幕才能收到通知。");
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText("不支持")).toHaveCount(0);
    await expect(page.getByText("iPhone")).toHaveCount(0);
    await expect(device(page).getByRole("button")).toHaveCount(0);
    await expect(strip(page)).toHaveCount(0);
    await shot(page, info, "19-ipad-tab");
  });

  test("19b. no touch points, so a Mac: the sentences are the ones from before, and nothing speaks of the main screen", async ({ page, context }) => {
    await iphoneWithout(context, false, 0);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("这台设备收不到通知：这个浏览器不支持。");
    await expect(page.getByTestId("notify-here")).toHaveText("本设备：这个浏览器不支持通知，这里收不到。");
    await expect(page.getByText("主屏幕")).toHaveCount(0);
  });

  test("19c. in English, the iPad's sentence is the one user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false, 5);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("On iPad, add KeepEssence to your Home Screen first to get notifications.");
  });
});

test.describe("an iPhone, in a browser tab, in English", () => {
  test.use({ userAgent: iphoneWith("18_6") });
  test("19d. the iPhone's sentence is the one user experience gave", async ({ page, context }) => {
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await iphoneWithout(context, false);
    await signIn(page, "/assistants/notify");
    await expect(sentence(page)).toHaveText("On iPhone, add KeepEssence to your Home Screen first to get notifications.");
  });
});
