// Notifications after the core's push key changed.
//
// A browser that turned notifications on before the key changed holds a subscription made with the old key. The
// push service refuses every notification sent to it, for good, while the page went on saying "This device can
// receive notifications" (it looked only at the core's row and the browser's permission). Now:
//   A. that sentence is said only when the browser allows notifications, the subscription it holds was made with
//      the key the core has now, and that subscription is the one the core was given for this device;
//   B. after one load of the page, one of three: A holds; or the core's row is gone (this browser holds no
//      subscription made with the present key); or the subscription held is a good one that could not be handed in
//      (the next load hands it in). In the last two the page does not say "can receive": see E;
//   C. the load asks the browser nothing and says nothing;
//   D. when everything is right, nothing is touched.
//
// E. (work order of 2026-12-07) a device that had notifications on and whose subscription a load could not put right is
//    told that they stopped, and the next load tries again: cases 3, 4 and 4c say the new sentence and press the new
//    button. What a browser that was not asked, or said no, comes to is in `notify-stopped.spec.ts`.
//
// The push layer is a stand-in (`push-stand-in.ts`): nothing asks the real browser, reaches a push service, or shows a
// notification. What a real browser and a real push service do is not shown by this file.
import { expect, test, type BrowserContext } from "@playwright/test";
import { FAKE, reset } from "./helpers";
import { BEFORE, CAN, KEY, NOT_YET, PUSH, STOPPED, before, count, did, flag, heldBy, notifyMe, open, openQuietly, reopen, rows, sentence, strip, type Start } from "./push-stand-in";

test.skip(!FAKE, "these rely on the fake's push row and hooks");
test.beforeEach(async ({ request }) => reset(request));

test("1. a subscription made with an earlier key is replaced by opening Today: no press, no question, not a word", async ({ page, context }) => {
  const { calls, present } = await before(page, context);
  await open(page, "/");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  // The new one, made with the core's present key, is the one the core holds.
  const held = (await heldBy(page))!;
  expect(held.endpoint).not.toBe(BEFORE.endpoint);
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  // Nothing was said, and nothing stands in the way of the page.
  expect(await page.locator(".said").count()).toBe(0);
  expect(await strip(page).count()).toBe(0);
  await expect(page.locator('[role="dialog"]:visible, [role="alert"]:visible')).toHaveCount(0);

  // Notifications says so, and looking does not change anything again.
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await expect(notifyMe(page)).toHaveCount(0);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
});

test("2. when everything is right, three loads touch nothing: the first may hand the subscription in once, to write down that it is", async ({ page, context }) => {
  const { calls } = await before(page, context, { key: "present" });

  await open(page, "/");
  const first = count(calls, `PUT ${PUSH}`);
  expect(first).toBeLessThanOrEqual(1);
  for (let n = 2; n <= 3; n++) {
    await open(page, "/");
    expect(count(calls, `PUT ${PUSH}`), `load ${n}`).toBe(first);
  }
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 0, subscribe: 0 });
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect((await heldBy(page))!.endpoint).toBe(BEFORE.endpoint);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);

  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(count(calls, `PUT ${PUSH}`)).toBe(first);
});

test("3. the browser refuses to subscribe: the core's row goes and the page says notifications stopped; the next load tries again without a word more; one press puts it right", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context);
  await flag(page, "refuse", true);
  await open(page, "/");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(count(calls, `PUT ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([]);
  expect(await page.locator(".said").count()).toBe(0);
  // The device had notifications on and has none now: the shell says so, with the button.
  await expect(strip(page)).toContainText(STOPPED);

  // The next load tries again (the key, and one more try to subscribe); the core, which holds nothing, is not told again.
  // Notifications says it itself, with the one button: the strip is not drawn on that page.
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await expect(reopen(page)).toHaveCount(1);
  await expect(notifyMe(page)).toHaveCount(0);
  await expect(page.getByText(NOT_YET)).toHaveCount(0);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(count(calls, `GET ${KEY}`)).toBe(2);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 2 });
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/3-stopped-${info.project.name}.png`, fullPage: true });

  // The browser subscribes again when asked from a press.
  await flag(page, "refuse", false);
  await page.locator("section").getByRole("button", { name: "重新打开通知" }).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(reopen(page)).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  // The browser had allowed notifications all along: it is not asked again.
  expect((await did(page)).ask).toBe(0);
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/3-after-one-press-${info.project.name}.png`, fullPage: true });
});

/**
 * The core answers 500 to a hand-in, and to nothing else: telling it to stop, were that done, would get through. The
 * answer is what the real core gives, sentence and all; the page says its own sentence for a 500 and does not show
 * the one that came (web#212).
 */
const handInFails = (context: BrowserContext) =>
  context.route(`**${PUSH}`, (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) }) : route.continue(),
  );

test("4. subscribed, but the hand-in fails (the core answers 500): the core is not told to stop, and the page says notifications stopped, not that it can receive; the next load, with the core back, hands in the subscription made the first time, and nothing is said", async ({ page, context }) => {
  const { calls, present } = await before(page, context);
  await handInFails(context);
  await open(page, "/assistants/notify");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  // The core still has the row from before, and the browser allows notifications: it is still not said.
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  await expect(sentence(page)).toHaveText(STOPPED);
  expect(await strip(page).count()).toBe(0);
  await expect(reopen(page)).toHaveCount(1);
  expect(await page.locator(".said").count()).toBe(0);
  const made = (await heldBy(page))!;
  expect(made.endpoint).not.toBe(BEFORE.endpoint);
  expect(made.key).toBe(present);

  await context.unroute(`**${PUSH}`);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await expect(reopen(page)).toHaveCount(0);
  expect(await strip(page).count()).toBe(0);
  expect(await page.getByText("通知接上了。").count()).toBe(0);
  // The subscription made on the first load is the one handed in: this time none was ended and none was made.
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(2);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect((await heldBy(page))!.endpoint).toBe(made.endpoint);
  expect(await rows(page)).toEqual([made.endpoint]);
});

test("4b. everything right, nothing written down in this browser, and the hand-in fails: nothing is ended, made or taken away, and the page does not say it can receive; the next load hands it in", async ({ page, context }) => {
  const { calls } = await before(page, context, { key: "present" });
  await handInFails(context);
  await open(page, "/assistants/notify");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 0, subscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  await expect(sentence(page)).toBeVisible();
  await expect(sentence(page)).not.toHaveText(CAN);
  expect(await page.locator(".said").count()).toBe(0);

  await context.unroute(`**${PUSH}`);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  // One hand-in on this load, and that is all: the subscription and the core's row are the ones from before.
  expect(count(calls, `PUT ${PUSH}`)).toBe(2);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 0, subscribe: 0 });
  expect((await heldBy(page))!.endpoint).toBe(BEFORE.endpoint);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

test("4c. Turn notifications back on, and the hand-in fails: the press says what went wrong and the core is not told to stop; a second press, with the core back, finishes", async ({ page, context }) => {
  // As 4b was left by its first load: a good subscription that is not handed in, and the core's row still there.
  const { calls } = await before(page, context, { key: "present" });
  await handInFails(context);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toBeVisible();
  await expect(sentence(page)).not.toHaveText(CAN);
  expect(await page.locator(".said").count()).toBe(0);

  const press = page.locator("section").getByRole("button", { name: "重新打开通知" });
  await press.click();
  await expect(page.locator(".said.bad")).toHaveText("出错了，请稍后再试。");
  expect(count(calls, `PUT ${PUSH}`)).toBe(2);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  await expect(sentence(page)).toHaveText(STOPPED);
  await expect(press).toBeVisible();

  await context.unroute(`**${PUSH}`);
  await press.click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(reopen(page)).toHaveCount(0);
  expect(count(calls, `PUT ${PUSH}`)).toBe(3);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 0, subscribe: 0 });
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

for (const [name, start] of [
  ["the device never had notifications on, and the browser allows them", { row: false }],
  ["the device never had notifications on, and the browser was not asked", { row: false, permission: "default" }],
  ["the device never had notifications on, and the browser said no", { row: false, permission: "denied" }],
  ["the device is of the save tier", { tier: "save" }],
] as [string, Start][]) {
  test(`5. ${name}: a load does nothing about notifications, does not take the key, and says nothing`, async ({ page, context }) => {
    const { calls } = await before(page, context, start);
    await openQuietly(page, "/");
    expect(await strip(page).count()).toBe(0);
    // The page that says how it is does not need the key either, when the answer does not hang on it.
    if (!start.tier) {
      await openQuietly(page, "/assistants/notify");
      await expect(sentence(page)).not.toHaveText(CAN);
    }
    expect(calls).toEqual([]);
    expect(await did(page)).toEqual({ ask: 0, read: 0, subscribe: 0, unsubscribe: 0 });
    expect((await heldBy(page))!.endpoint).toBe(BEFORE.endpoint);
  });
}

test("6. two pages opened together: at the end the core holds the subscription the browser holds", async ({ page, context }) => {
  const { calls, present } = await before(page, context);
  // A hand-in is on its way for a while, not the same while each time: one made first can arrive last.
  await context.route(`**${PUSH}`, async (route) => {
    await new Promise((done) => setTimeout(done, Math.random() * 200));
    await route.continue();
  });
  const other = await context.newPage();
  const asked = [page, other].map((p) => p.waitForRequest((r) => new URL(r.url()).pathname === KEY, { timeout: 8000 }));
  await Promise.all([page.goto("/"), other.goto("/")]);
  await Promise.all(asked);
  for (const p of [page, other]) await p.evaluate(() => navigator.locks.request("ke-push", () => undefined));

  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  // One of the two did the work; the other found everything right and touched nothing.
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  for (const p of [page, other]) {
    await open(p, "/assistants/notify");
    await expect(sentence(p)).toHaveText(CAN);
  }
});

test("7. a browser that does not say which key a subscription was made with: replaced once, then taken at what was written down", async ({ page, context }) => {
  // The present key, and still nothing to tell it by: it counts as another key, once.
  const { calls } = await before(page, context, { key: "present" });
  await flag(page, "blind", true);
  await open(page, "/");
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  const held = (await heldBy(page))!;
  expect(await rows(page)).toEqual([held.endpoint]);

  for (let n = 2; n <= 3; n++) await open(page, "/");
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect((await heldBy(page))!.endpoint).toBe(held.endpoint);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
});

test("8. the core's key cannot be read: a load touches nothing, and the page says it could not read, not that the device can receive", async ({ page, context }) => {
  const { calls } = await before(page, context);
  await context.route(`**${KEY}`, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) }));
  await open(page, "/assistants/notify");

  expect(await did(page)).toEqual({ ask: 0, read: 0, subscribe: 0, unsubscribe: 0 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(0);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  // The page's own sentence for a 500, not the one in the answer (web#212).
  await expect(page.getByRole("alert")).toHaveText("出错了，请稍后再试。");
  await expect(sentence(page)).toHaveCount(0);
  await expect(page.getByText(CAN)).toHaveCount(0);

  // The next load, with the key readable, goes on.
  await context.unroute(`**${KEY}`);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(await did(page)).toMatchObject({ unsubscribe: 1, subscribe: 1 });
});
