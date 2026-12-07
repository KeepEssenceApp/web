// Notifications after the core's push key changed.
//
// A browser that turned notifications on before the key changed holds a subscription made with the old key. The
// push service refuses every notification sent to it, for good, while the page went on saying "This device can
// receive notifications" (it looked only at the core's row and the browser's permission). Now:
//   A. that sentence is said only when the browser allows notifications, the subscription it holds was made with
//      the key the core has now, and that subscription is the one the core was given for this device;
//   B. after one load of the page, one of three: A holds; or the core's row is gone (this browser holds no
//      subscription made with the present key; the page says "not turned on" and offers "Notify me"); or the
//      subscription held is a good one that could not be handed in (the page does not say "can receive", and the
//      next load hands it in);
//   C. the load asks the browser nothing and says nothing;
//   D. when everything is right, nothing is touched.
//
// The push layer is a stand-in (`standIn`): the page's PushManager and Notification are replaced before it loads,
// and the subscription "the browser holds" is kept where a browser keeps it, outside any one page (here: in the
// origin's storage, which both pages of a test share). Nothing asks the real browser, reaches a push service, or
// shows a notification. What a real browser and a real push service do is not shown by this file.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's push row and hooks");
test.beforeEach(async ({ request }) => reset(request));

type Permission = "default" | "granted" | "denied";

/** The subscription a browser had from before: its endpoint, and a key that is not the core's. */
const BEFORE = { endpoint: "https://push.example/stand-in/before", key: btoa(String.fromCharCode(4, ...Array(64).fill(7))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") };
const CAN = "这台设备收得到通知。";
const NOT_YET = "这台设备还没开通知。";
const PUSH = "/v1/devices/me/push";
const KEY = "/v1/push/key";

/**
 * The browser's side of Web Push, for every page of the context. As browsers do it:
 * - one subscription for the site, kept by the browser and seen by every page;
 * - `subscribe` gives back the one there is when it was made with the same key, and refuses another key;
 * - `unsubscribe` ends whichever subscription the browser holds at that moment, not only the one the object was
 *   read from (that is what lets two pages take each other's away).
 * Each call takes a moment, not the same one each time, so that two pages interleave, and differently from run to
 * run. `__push.refuse` makes `subscribe` fail, `__push.blind` makes the browser not say which key a subscription
 * was made with.
 */
async function standIn(context: BrowserContext, permission: Permission) {
  await context.addInitScript((perm) => {
    const note = (what: string) => localStorage.setItem(`__push.did.${performance.timeOrigin + performance.now()}.${Math.random()}`, what);
    const held = () => JSON.parse(localStorage.getItem("__push.sub") ?? "null") as { endpoint: string; key: string; n: number } | null;
    const moment = () => new Promise((done) => setTimeout(done, 10 + Math.random() * 70));
    const text = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer;
    const subscription = (s: { endpoint: string; key: string; n: number }) => ({
      endpoint: s.endpoint,
      options: localStorage.getItem("__push.blind") ? {} : { userVisibleOnly: true, applicationServerKey: bytes(s.key) },
      toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: `p256dh-${s.n}`, auth: `auth-${s.n}` } }),
      unsubscribe: async () => {
        await moment();
        note("unsubscribe");
        const had = held() !== null;
        localStorage.removeItem("__push.sub");
        return had;
      },
    });
    Object.defineProperty(Notification, "permission", { get: () => perm });
    Notification.requestPermission = async () => {
      note("ask");
      return perm;
    };
    const manager = PushManager.prototype as unknown as Record<string, unknown>;
    manager.getSubscription = async () => {
      await moment();
      note("read");
      const s = held();
      return s ? subscription(s) : null;
    };
    manager.subscribe = async (options: { applicationServerKey: ArrayBuffer }) => {
      await moment();
      note("subscribe");
      if (localStorage.getItem("__push.refuse")) throw new DOMException("the stand-in refuses", "NotAllowedError");
      const key = text(options.applicationServerKey);
      const s = held();
      if (s) {
        if (s.key !== key) throw new DOMException("a subscription with another key exists", "InvalidStateError");
        return subscription(s);
      }
      const n = Number(localStorage.getItem("__push.n") ?? 0) + 1;
      localStorage.setItem("__push.n", String(n));
      const made = { endpoint: `https://push.example/stand-in/${n}`, key, n };
      localStorage.setItem("__push.sub", JSON.stringify(made));
      return subscription(made);
    };
  }, permission);
}

/** How often the page did each thing to the browser's push layer, on any page, since the test began. */
async function did(page: Page) {
  const all = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("__push.did.")).map((k) => localStorage.getItem(k)));
  const count = (what: string) => all.filter((x) => x === what).length;
  return { ask: count("ask"), read: count("read"), subscribe: count("subscribe"), unsubscribe: count("unsubscribe") };
}

/** The subscription the browser holds now. */
const heldBy = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("__push.sub") ?? "null") as { endpoint: string; key: string } | null);

/** The endpoints the core holds (one device in these tests, so none or one). */
const rows = async (page: Page) => ((await state(page.request)).pushes as { endpoint: string }[]).map((p) => p.endpoint);

const flag = (page: Page, name: string, on: boolean) => page.evaluate(({ k, on }) => (on ? localStorage.setItem(k, "1") : localStorage.removeItem(k)), { k: `__push.${name}`, on });

interface Start {
  permission?: Permission;
  /** The key the browser's subscription was made with: one from before (the default), or the core's present one. */
  key?: "before" | "present";
  /** Whether the core has a row for this device (the default: it has, with the browser's endpoint). */
  row?: boolean;
  tier?: "save";
}

/**
 * A signed-in browser as it was left by an earlier visit: a subscription, and the core's row for it. Gives back the
 * calls the pages make about push from here on (`METHOD path`), and the core's present key.
 */
async function before(page: Page, context: BrowserContext, { permission = "granted", key = "before", row = true, tier }: Start = {}) {
  await standIn(context, permission);
  await signIn(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const present = ((await (await page.request.get(KEY, { headers })).json()) as { public_key: string }).public_key;
  await page.evaluate((s) => localStorage.setItem("__push.sub", JSON.stringify(s)), { endpoint: BEFORE.endpoint, key: key === "present" ? present : BEFORE.key, n: 0 });
  if (row) expect((await page.request.put(PUSH, { headers, data: { kind: "webpush", endpoint: BEFORE.endpoint, keys: { p256dh: "p256dh-0", auth: "auth-0" } } })).status()).toBe(204);
  if (tier) expect((await page.request.post("/__test/set-tier", { headers, data: { tier } })).ok()).toBe(true);
  const calls: string[] = [];
  context.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path === KEY || path === PUSH) calls.push(`${r.method()} ${path}`);
  });
  return { calls, present };
}

const count = (calls: string[], what: string) => calls.filter((c) => c === what).length;

/**
 * A load of the page, up to the end of what it does about notifications by itself. That work asks for the core's key
 * first and holds one lock from before that until it is over, so: the key was asked for, then the lock is free again.
 */
async function open(page: Page, path: string) {
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname === KEY, { timeout: 5000 });
  await page.goto(path);
  await asked;
  await page.evaluate(() => navigator.locks.request("ke-push", () => undefined));
}

const sentence = (page: Page) => page.getByTestId("notify-state");
const notifyMe = (page: Page) => page.getByRole("button", { name: "通知我" });

/**
 * A load of the page that is to do nothing about notifications: the page is up (Today's and the save-only page's round
 * button, or the sentence of Notifications), so the device is known, and then a while passes.
 */
async function openQuietly(page: Page, path: string) {
  await page.goto(path);
  await expect(path === "/" ? page.getByTestId("inbox-open") : sentence(page)).toBeVisible();
  await page.waitForTimeout(700);
}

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
  await expect(page.locator(".said")).toHaveCount(0);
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

test("3. the browser refuses to subscribe: the core's row goes, the page says not turned on and offers Notify me, and one press puts it right", async ({ page, context }, info) => {
  const { calls, present } = await before(page, context);
  await flag(page, "refuse", true);
  await open(page, "/");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(count(calls, `PUT ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([]);
  await expect(page.locator(".said")).toHaveCount(0);

  // The device has no notifications at the core now: a load leaves it alone (not one call), and the page says how it is.
  await openQuietly(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  expect(count(calls, `DELETE ${PUSH}`)).toBe(1);
  expect(count(calls, `GET ${KEY}`)).toBe(1);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/3-not-turned-on-${info.project.name}.png`, fullPage: true });

  // The browser subscribes again when asked from a press.
  await flag(page, "refuse", false);
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(notifyMe(page)).toHaveCount(0);
  const held = (await heldBy(page))!;
  expect(held.key).toBe(present);
  expect(await rows(page)).toEqual([held.endpoint]);
  // The browser had allowed notifications all along: it is not asked again.
  expect((await did(page)).ask).toBe(0);
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/3-after-one-press-${info.project.name}.png`, fullPage: true });
});

/** The core answers 500 to a hand-in, and to nothing else: telling it to stop, were that done, would get through. */
const handInFails = (context: BrowserContext) =>
  context.route(`**${PUSH}`, (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "核心出了问题。" } }) }) : route.continue(),
  );

test("4. subscribed, but the hand-in fails (the core answers 500): the core is not told to stop, and the page does not say it can receive; the next load, with the core back, hands in the subscription made the first time", async ({ page, context }) => {
  const { calls, present } = await before(page, context);
  await handInFails(context);
  await open(page, "/assistants/notify");

  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 1, subscribe: 1 });
  expect(count(calls, `PUT ${PUSH}`)).toBe(1);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  // The core still has the row from before, and the browser allows notifications: it is still not said.
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  await expect(sentence(page)).toHaveText(NOT_YET);
  await expect(notifyMe(page)).toBeVisible();
  await expect(page.locator(".said")).toHaveCount(0);
  const made = (await heldBy(page))!;
  expect(made.endpoint).not.toBe(BEFORE.endpoint);
  expect(made.key).toBe(present);

  await context.unroute(`**${PUSH}`);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  await expect(notifyMe(page)).toHaveCount(0);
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
  await expect(page.locator(".said")).toHaveCount(0);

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

test("4c. Notify me, and the hand-in fails: the press says what went wrong and the core is not told to stop; a second press, with the core back, finishes", async ({ page, context }) => {
  // As 4b was left by its first load: a good subscription that is not handed in, and the core's row still there.
  const { calls } = await before(page, context, { key: "present" });
  await handInFails(context);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toBeVisible();
  await expect(sentence(page)).not.toHaveText(CAN);
  await expect(page.locator(".said")).toHaveCount(0);

  await notifyMe(page).click();
  await expect(page.locator(".said.bad")).toHaveText("核心出了问题。");
  expect(count(calls, `PUT ${PUSH}`)).toBe(2);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
  await expect(sentence(page)).not.toHaveText(CAN);
  await expect(notifyMe(page)).toBeVisible();

  await context.unroute(`**${PUSH}`);
  await notifyMe(page).click();
  await expect(sentence(page)).toHaveText(CAN);
  await expect(notifyMe(page)).toHaveCount(0);
  expect(count(calls, `PUT ${PUSH}`)).toBe(3);
  expect(count(calls, `DELETE ${PUSH}`)).toBe(0);
  expect(await did(page)).toMatchObject({ ask: 0, unsubscribe: 0, subscribe: 0 });
  expect(await rows(page)).toEqual([BEFORE.endpoint]);
});

for (const [name, start] of [
  ["the browser was not asked", { permission: "default" }],
  ["the browser said no", { permission: "denied" }],
  ["the device has no notifications at the core", { row: false }],
  ["the device is of the save tier", { tier: "save" }],
] as [string, Start][]) {
  test(`5. ${name}: a load does nothing about notifications, and does not take the key`, async ({ page, context }) => {
    const { calls } = await before(page, context, start);
    await openQuietly(page, "/");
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
  await expect(page.getByRole("alert")).toHaveText("核心出了问题。");
  await expect(sentence(page)).toHaveCount(0);
  await expect(page.getByText(CAN)).toHaveCount(0);

  // The next load, with the key readable, goes on.
  await context.unroute(`**${KEY}`);
  await open(page, "/assistants/notify");
  await expect(sentence(page)).toHaveText(CAN);
  expect(await did(page)).toMatchObject({ unsubscribe: 1, subscribe: 1 });
});
