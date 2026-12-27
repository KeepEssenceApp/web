// internal-qa#143 / web#79: an item the deep-dive queue keeps said "0 days left" on its own page, beside "In the
// deep-dive queue", and nothing said how the two fit together. The rule stays as it is; the line under the title now
// says what the queue does: the usual clean-up is put on hold. It does not say whether the item's time is up (the
// core counts days on the calendar, so `days_left` is 0 for the whole of the last day), nor that the item is not
// deleted (its hard limit still ends it). Project's rulings on web#79: comments 7355078049 and 7355297623, after QA's
// samples 7355038339 and 7355271162.
// Synthetic items only. Each is saved through the interface's own call, sorted and analysed by the fake's hooks, and
// aged by `/__test/item-age`, so the `days_left` the page gets is the fake's own answer. The two Sydney moments are
// the exception: the fake has no clock to set, so there the item's answer is the one the core gives at that moment.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, wide } from "./helpers";

/**
 * Beside Today's list on a wide screen the column goes on to the next item once "Deep dive" is pressed (web#650), as
 * after a mark: the item that was queued is opened again by its address (these items are made up for a case, and
 * need not be among Today's cards).
 */
const openedAgain = async (page: Page, id: string) => {
  if (!wide(page)) return;
  await expect(page.locator(`[data-open-item="${id}"]`)).toHaveCount(0);
  await page.goto(`/item/${id}`);
};

test.skip(!FAKE, "relies on the fake's hooks");

const ZH = {
  hold: (days: number) => `在深挖队列里期间，普通到期清理会先暂缓；${days} 天没有动静会移出队列，之后到期就删除。`,
  zero: "还剩 0 天",
  lastDay: "今天到期",
  left: (n: number) => `还剩 ${n} 天`,
  kept: "收藏了，不过期",
  inQueue: "在深挖队列里",
  remove: "移出队列",
  dive: "深挖",
  claims: /已到期|今天到期/,
};
const EN: typeof ZH = {
  hold: (days: number) =>
    `While it is in the deep-dive queue, its usual clean-up is put on hold. After ${days} day${days === 1 ? "" : "s"} with no activity it leaves the queue, and is deleted once its time is up.`,
  zero: "0 days left",
  lastDay: "Ends today",
  left: (n: number) => `${n} day${n === 1 ? "" : "s"} left`,
  kept: "Kept, never deleted",
  inQueue: "In the deep-dive queue",
  remove: "Remove from the queue",
  dive: "Deep dive",
  claims: /Its time is up|Ends today/,
};

/** The line under the item's title: where it was saved from, when, and what is said about the time it has left. */
const header = (page: Page) => page.locator("article header .quiet");
const stateLine = (page: Page) => page.getByTestId("item-state");
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** What the core says about the item right now. */
const said = async (page: Page, request: APIRequestContext, id: string) => (await request.get(`/v1/items/${id}`, { headers: await auth(page) })).json();

let made = 0;
/**
 * A synthetic item: saved `age` days ago, sorted to be kept for `days` days and analysed; in the queue and kept when
 * asked. The page must be signed in. Returns the item's id.
 */
async function sample(page: Page, request: APIRequestContext, o: { days: number; age: number; queued?: boolean; kept?: boolean }): Promise<string> {
  const headers = await auth(page);
  const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `qa-143-${Date.now()}-${++made}` }, data: { kind: "text", text: `合成样本 ${made}，只为这一条测试而存。`, entry: "box" } });
  expect(saved.ok()).toBe(true);
  const id: string = (await saved.json()).item_id;
  for (const [hook, data] of [["triage", { item_id: id, expiry_days: o.days }], ["analyse", { item_id: id }], ["item-age", { item_id: id, days: o.age }]] as const)
    expect((await request.post(`/__test/${hook}`, { data })).ok(), hook).toBe(true);
  if (o.queued) expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);
  if (o.kept) expect((await request.put(`/v1/items/${id}/pin`, { headers })).ok()).toBe(true);
  return id;
}

for (const [lang, w] of [["zh", ZH], ["en", EN]] as const) {
  test.describe(`${lang}: the line under the title of an item the deep-dive queue keeps`, () => {
    // An English account in a Chinese browser changes language after sign-in and mounts the app again.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    test("0 days and in the queue: it says what the queue does, and not '0 days left'; taken out of the queue, it ends today", async ({ page, request }) => {
      await signIn(page);
      const id = await sample(page, request, { days: 7, age: 7, queued: true });
      expect(await said(page, request, id)).toMatchObject({ days_left: 0, in_queue: true, pinned: false });

      await page.goto(`/item/${id}`);
      await expect(header(page)).toContainText(w.hold(7));
      await expect(header(page)).not.toContainText(w.zero);
      await expect(header(page)).not.toContainText(w.claims);
      // The state at the foot is as it was, and the long line does not make the page wider than the screen.
      await expect(stateLine(page)).toContainText(w.inQueue);
      expect(await fits(page)).toBe(true);

      // The user takes it out of the queue: nothing holds it now, so the line is the one of any item on its last day.
      await stateLine(page).getByRole("button", { name: w.remove }).click();
      await expect(header(page)).toContainText(w.lastDay);
      await expect(header(page)).not.toContainText(w.hold(7));
      await expect.poll(async () => (await said(page, request, id)).in_queue).toBe(false);
      await page.reload();
      await expect(header(page)).toContainText(w.lastDay);
      await expect(header(page)).not.toContainText(w.hold(7));
    });

    test("0 days and not in the queue: it ends today; added to the queue from this page, the line changes to the sentence", async ({ page, request }) => {
      await signIn(page);
      const id = await sample(page, request, { days: 7, age: 7 });
      expect(await said(page, request, id)).toMatchObject({ days_left: 0, in_queue: false, pinned: false });

      await page.goto(`/item/${id}`);
      await expect(header(page)).toContainText(w.lastDay);
      await expect(header(page)).not.toContainText(w.hold(7));
      await expect(header(page)).not.toContainText(w.zero);

      // One press (web#286): nothing to choose first.
      await page.locator(`[data-open-item="${id}"]`).getByRole("button", { name: w.dive, exact: true }).click();
      await openedAgain(page, id);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(header(page)).toContainText(w.hold(7));
      await expect(header(page)).not.toContainText(w.lastDay);
      await expect.poll(async () => (await said(page, request, id)).in_queue).toBe(true);
      await expect(stateLine(page)).toContainText(w.inQueue);
    });

    test("days left: the number of days, in the queue as well", async ({ page, request }) => {
      await signIn(page);
      const three = await sample(page, request, { days: 7, age: 4, queued: true });
      const one = await sample(page, request, { days: 7, age: 6, queued: true });
      expect(await said(page, request, three)).toMatchObject({ days_left: 3, in_queue: true });
      expect(await said(page, request, one)).toMatchObject({ days_left: 1, in_queue: true });

      await page.goto(`/item/${three}`);
      await expect(header(page)).toContainText(w.left(3));
      await expect(header(page)).not.toContainText(w.hold(7));
      await page.goto(`/item/${one}`);
      await expect(header(page)).toContainText(w.left(1));
      await expect(header(page)).not.toContainText(w.hold(7));
    });

    test("kept: never deleted, in the queue and long after it was saved", async ({ page, request }) => {
      await signIn(page);
      const id = await sample(page, request, { days: 7, age: 9, queued: true, kept: true });
      expect(await said(page, request, id)).toMatchObject({ days_left: null, in_queue: true, pinned: true });

      await page.goto(`/item/${id}`);
      await expect(header(page)).toContainText(w.kept);
      await expect(header(page)).not.toContainText(w.hold(7));
      await expect(header(page)).not.toContainText(w.lastDay);
    });

    // The number of days in the sentence is the core's limit, whatever the core answers. The limit is a constant in the
    // fake, so its answer is changed on the way to the page. (The Add-to-queue dialog, which said the same number, is
    // gone since web#286: an item added from this page says the sentence with the number at once.)
    for (const days of [1, 12]) {
      test(`the idle period is the core's limit, for an item the queue holds and for one just added to it: ${days}`, async ({ page, request }) => {
        await page.route("**/v1/meta", async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          body.limits.queue_idle_days = days;
          await route.fulfill({ response, json: body });
        });
        await signIn(page);
        expect((await request.patch("/v1/settings", { headers: await auth(page), data: { roles: { deep_read: null } } })).ok()).toBe(true);
        const held = await sample(page, request, { days: 7, age: 7, queued: true });
        const free = await sample(page, request, { days: 7, age: 7 });

        await page.goto(`/item/${held}`);
        await expect(header(page)).toContainText(w.hold(days));
        expect(await fits(page)).toBe(true);

        await page.goto(`/item/${free}`);
        await expect(header(page)).toContainText(w.lastDay);
        await page.locator(`[data-open-item="${free}"]`).getByRole("button", { name: w.dive, exact: true }).click();
        await openedAgain(page, free);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(header(page)).toContainText(w.hold(days));
      });
    }
  });

  // QA's counter-example (web#79, comment 7355038339): an account in Australia/Sydney, an item that is not kept and is
  // in the queue, its ordinary end on 2 December 2026 at 17:00 there. At 09:00 it has eight hours to go and at 18:00
  // the end is an hour past; the core says `days_left` 0 both times (past the end, the end of a held item is "now").
  // The page shows one and the same sentence, and the sentence does not say which of the two it is.
  test.describe(`${lang}: the two moments of the last day in Sydney`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Australia/Sydney" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    for (const m of [
      { name: "09:00, eight hours before the end", now: "2026-12-01T22:00:00.000Z", expires_at: "2026-12-02T06:00:00.000Z" },
      { name: "18:00, one hour after the end", now: "2026-12-02T07:00:00.000Z", expires_at: "2026-12-02T07:00:00.000Z" },
    ]) {
      test(m.name, async ({ page, request }) => {
        await page.clock.setFixedTime(new Date(m.now));
        await signIn(page);
        expect((await request.patch("/v1/settings", { headers: await auth(page), data: { timezone: "Australia/Sydney" } })).ok()).toBe(true);
        const id = await sample(page, request, { days: 7, age: 0, queued: true });
        await page.route(`**/v1/items/${id}`, async (route) => {
          if (route.request().method() !== "GET") return route.continue();
          const response = await route.fetch();
          await route.fulfill({ response, json: { ...(await response.json()), created_at: "2026-11-25T06:00:00.000Z", expiry_days: 7, expires_at: m.expires_at, days_left: 0, in_queue: true, pinned: false } });
        });

        await page.goto(`/item/${id}`);
        // The page's clock is the moment, in Sydney.
        expect(await page.evaluate(() => new Date().toLocaleString("en-AU", { timeZone: "Australia/Sydney", hourCycle: "h23", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))).toBe(
          m.name.startsWith("09") ? "02/12, 09:00" : "02/12, 18:00",
        );
        await expect(header(page)).toContainText(w.hold(7));
        await expect(header(page)).not.toContainText(w.zero);
        await expect(header(page)).not.toContainText(w.claims);
        await expect(stateLine(page)).toContainText(w.inQueue);
        expect(await fits(page)).toBe(true);
      });
    }
  });
}
