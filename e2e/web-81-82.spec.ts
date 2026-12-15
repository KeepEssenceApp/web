// web#81 and web#82 (Project's ruling: web#79, comment 7356147495). The rule stays as it is: the deep-dive queue puts
// an item's usual clean-up on hold, and its hard limit still ends it.
// - web#81: the Add-to-queue dialog, when nobody does the deep read, said that a queued item "is not deleted" and that
//   queueing "keeps the item". Its two sentences now say that the usual clean-up is put on hold.
// - web#82: in Today, the row of an item nobody has analysed yet said "0 days left" when the queue held it at 0 days.
//   It now says "In the deep-dive queue", the words of the digest's state.
// Since web#245 Today is one list of like cards. The three actions (and so the Add-to-queue dialog) are on the item's own
// page, and so are the full words about the time an item has left ("5 days left", "Kept, never deleted") and "Received,
// working on it". A card of Today says in its mark that the item is in the queue, and beside the mark only the days that
// are few: "2 days left", "1 day left", "Ends today"; never "0 days left", and not "Ends today" for an item the queue
// holds, which is what web#82 asked for. Each case below looks at the card, and at the item's page for what moved there.
// Synthetic items only. Each is saved through the interface's own call, sorted by the fake's hook and aged by
// `/__test/item-age`, so the `days_left` the list gets is the fake's own answer. The two Sydney moments are the
// exception: the fake has no clock to set, so there the item's answer is the one the core gives at that moment.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, actionBar } from "./helpers";

test.skip(!FAKE, "relies on the fake's hooks");

const ZH = {
  noReader: (days: number) => `还没有精读助手，所以没有人会先替你精读。在队列里期间，普通到期清理会先暂缓，这一条排在笔记页的「在等深挖」里等你；${days} 天没有动静会自动移出队列。`,
  nobody: (days: number) => `还没有能精读或深挖的助手。现在加入队列只是暂缓它的普通到期清理，并让它排在笔记页的「在等深挖」里；${days} 天没有动静会自动移出队列。接入能精读的助手之前，没有人会读它。`,
  reader: "精读助手下次来时先精读这一条，读好了在笔记页的「在等深挖」里等你。",
  // What the dialog must not say any more, in any of its sentences.
  promise: /不会删除|留住|一定保留/,
  dive: "深挖",
  inQueue: "在深挖队列里",
  // What is in the queue is a line under "handled" at the foot of Today's list (web#368), which says how it was marked.
  markedQueue: "你标的：在深挖队列里",
  zero: "还剩 0 天",
  lastDay: "今天到期",
  left: (n: number) => `还剩 ${n} 天`,
  kept: "收藏了，不过期",
  justSaved: "已收到，正在处理",
  claims: /到期|不会删除/,
};
const EN: typeof ZH = {
  noReader: (days: number) =>
    `No assistant does the deep read yet, so nothing is read ahead of you. While it is in the queue its usual clean-up is put on hold, and it waits for you under “Waiting for a deep dive” in Notes; after ${days} day${days === 1 ? "" : "s"} with no activity it leaves the queue.`,
  nobody: (days: number) =>
    `No assistant can deep read or deep dive yet. Adding it to the queue now only puts its usual clean-up on hold and places it under “Waiting for a deep dive” in Notes; after ${days} day${days === 1 ? "" : "s"} with no activity it leaves the queue. Nothing reads it until you connect an assistant that does deep reads.`,
  reader: "The deep-read assistant reads it on its next visit. It then waits for you under “Waiting for a deep dive” in Notes.",
  promise: /not deleted|keeps the item|\bkept\b/i,
  dive: "Deep dive",
  inQueue: "In the deep-dive queue",
  markedQueue: "You marked it: In the deep-dive queue",
  zero: "0 days left",
  lastDay: "Ends today",
  left: (n: number) => `${n} day${n === 1 ? "" : "s"} left`,
  kept: "Kept, never deleted",
  justSaved: "Received, working on it",
  claims: /Ends today|time is up|not deleted/i,
};

const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/**
 * The Add-to-queue dialog, opened where the three actions are since web#245: the page of an item that has an analysis
 * (beside Today on a wide screen, a page of its own on a phone). Today's cards carry no button any more.
 */
async function dialogHint(page: Page, dive: string) {
  await page.goto("/item/it_worth");
  await actionBar(page).locator(".actions").getByRole("button", { name: dive, exact: true }).click();
  return page.getByRole("dialog").getByTestId("queue-hint");
}
/**
 * The item's row in Today (web#245). Since web#368 it is a card only while it is not dealt with; one that is marked or
 * in the deep-dive queue is a line under "handled" (the fold is open unless it was pressed shut), still on the page.
 */
const card = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
/**
 * The words of the row's mark, and what stands beside it: on a card the days left when they are few, else the site
 * (`.tcard-where`; the samples are text and have no site); on a line under "handled", which has no such place, the days
 * after the mark when they are few (`left`, web#369). Both are asked for, so "nothing beside it" can be untrue of either.
 */
const markOf = (page: Page, id: string) => card(page, id).getByTestId("mark");
const beside = (page: Page, id: string) => card(page, id).locator('.tcard-where, [data-testid="left"]');
async function today(page: Page) {
  await page.goto("/");
  await page.locator(".page.today li.today-row").first().waitFor();
}
/** The line under the title on the item's own page: the site, when it was saved, and the words about the time it has left. */
async function itemLine(page: Page, id: string) {
  await page.goto(`/item/${id}`);
  return page.locator(`.page.reading[data-open-item="${id}"] header p.quiet.small`);
}
/** What the core lists for the item right now. */
async function listed(page: Page, request: APIRequestContext, id: string) {
  const body = await (await request.get("/v1/items?state=today&limit=100", { headers: await auth(page) })).json();
  return (body.items as { id: string }[]).find((i) => i.id === id);
}

let made = 0;
/**
 * A synthetic item nobody has analysed: saved `age` days ago and, unless `unsorted`, sorted to be kept for `days` days;
 * in the queue and kept when asked. The page must be signed in. Returns the item's id.
 */
async function sample(page: Page, request: APIRequestContext, o: { days?: number; age: number; queued?: boolean; kept?: boolean; unsorted?: boolean }): Promise<string> {
  const headers = await auth(page);
  const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `web-82-${Date.now()}-${++made}` }, data: { kind: "text", text: `合成样本 ${made}，只为这一条测试而存。`, entry: "box" } });
  expect(saved.ok()).toBe(true);
  const id: string = (await saved.json()).item_id;
  if (!o.unsorted) expect((await request.post("/__test/triage", { data: { item_id: id, expiry_days: o.days } })).ok(), "triage").toBe(true);
  expect((await request.post("/__test/item-age", { data: { item_id: id, days: o.age } })).ok(), "item-age").toBe(true);
  if (o.queued) expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);
  if (o.kept) expect((await request.put(`/v1/items/${id}/pin`, { headers })).ok()).toBe(true);
  return id;
}

for (const [lang, w] of [["zh", ZH], ["en", EN]] as const) {
  const seed = lang === "en" ? { account_lang: "en" } : {};

  test.describe(`${lang}: what the Add-to-queue dialog says queueing does (web#81)`, () => {
    // An English account in a Chinese browser changes language after sign-in and mounts the app again.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("somebody can deep dive and nobody does the deep read: the usual clean-up is put on hold, and nothing says 'not deleted'", async ({ page, request }) => {
      await reset(request, seed);
      await signIn(page);
      expect((await request.patch("/v1/settings", { headers: await auth(page), data: { roles: { deep_read: null } } })).ok()).toBe(true);
      await page.reload();
      const hint = await dialogHint(page, w.dive);
      await expect(hint).toHaveText(w.noReader(7));
      await expect(page.getByRole("dialog")).not.toContainText(w.promise);
      // Somebody can deep dive, so "Go now" is there as before.
      await expect(page.getByRole("dialog").getByRole("radio").first()).toBeVisible();
      expect(await fits(page)).toBe(true);
    });

    test("no assistant for the deep read or the deep dive: the same hold, and nothing reads it until one is connected", async ({ page, request }) => {
      await reset(request, { ...seed, no_deep: true });
      await signIn(page);
      const hint = await dialogHint(page, w.dive);
      await expect(hint).toHaveText(w.nobody(7));
      await expect(page.getByRole("dialog")).not.toContainText(w.promise);
      await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(0);
      expect(await fits(page)).toBe(true);
    });

    test("somebody does the deep read: the sentence that was there, unchanged", async ({ page, request }) => {
      await reset(request, seed);
      await signIn(page);
      const hint = await dialogHint(page, w.dive);
      await expect(hint).toHaveText(w.reader);
      await expect(page.getByRole("dialog")).not.toContainText(w.promise);
    });

    // The number in the two sentences is the core's limit, whatever the core answers. The limit is a constant in the
    // fake, so its answer is changed on the way to the page.
    for (const days of [1, 12]) {
      test(`the idle period in both sentences is the core's limit: ${days}`, async ({ page, request }) => {
        await page.route("**/v1/meta", async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          body.limits.queue_idle_days = days;
          await route.fulfill({ response, json: body });
        });
        await reset(request, seed);
        await signIn(page);
        expect((await request.patch("/v1/settings", { headers: await auth(page), data: { roles: { deep_read: null } } })).ok()).toBe(true);
        await page.reload();
        await expect(await dialogHint(page, w.dive)).toHaveText(w.noReader(days));

        await reset(request, { ...seed, no_deep: true });
        await signIn(page);
        await expect(await dialogHint(page, w.dive)).toHaveText(w.nobody(days));
      });
    }
  });

  test.describe(`${lang}: the card in Today of an item nobody has analysed yet (web#82)`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, seed));

    test("0 days and in the queue: 'In the deep-dive queue', and not '0 days left'; 0 days and not in the queue: it ends today", async ({ page, request }) => {
      await signIn(page);
      const held = await sample(page, request, { days: 7, age: 7, queued: true });
      const free = await sample(page, request, { days: 7, age: 7 });
      expect(await listed(page, request, held)).toMatchObject({ stage: "triaged", days_left: 0, in_queue: true, pinned: false, analysis: null });
      expect(await listed(page, request, free)).toMatchObject({ stage: "triaged", days_left: 0, in_queue: false, pinned: false, analysis: null });

      await today(page);
      // The queue's words are the card's mark, exactly (web#245), and nothing about days stands beside it: no number,
      // no "ends today". The time of saving at the end of the line is a date, the one place a digit is.
      await expect(card(page, held)).toHaveAttribute("data-mark", "queued");
      await expect(markOf(page, held)).toHaveText(w.markedQueue);
      await expect(beside(page, held)).toHaveCount(0);
      await expect(card(page, held)).not.toContainText(w.zero);
      await expect(card(page, held)).not.toContainText(w.claims);
      await expect(markOf(page, held)).not.toContainText(/\d/);

      await expect(beside(page, free)).toHaveText(w.lastDay);
      await expect(card(page, free)).not.toContainText(w.inQueue);
      await expect(card(page, free)).not.toContainText(w.zero);
      expect(await fits(page)).toBe(true);
    });

    test("days left: the number of days, in the queue as well: on the card when fewer than three are left, on the item's page always", async ({ page, request }) => {
      await signIn(page);
      const three = await sample(page, request, { days: 7, age: 4, queued: true });
      const one = await sample(page, request, { days: 7, age: 6, queued: true });
      const five = await sample(page, request, { days: 7, age: 2 });
      expect(await listed(page, request, three)).toMatchObject({ days_left: 3, in_queue: true });
      expect(await listed(page, request, one)).toMatchObject({ days_left: 1, in_queue: true });
      expect(await listed(page, request, five)).toMatchObject({ days_left: 5, in_queue: false });

      await today(page);
      // One day left and in the queue: since web#368 it is a line under "handled", which has the title, how it was
      // marked and, with fewer than three days left, the days after that (web#369: " · 还剩 1 天"). Three days left
      // and in the queue: the same line without days.
      await expect(markOf(page, one)).toHaveText(w.markedQueue);
      await expect(card(page, one).getByTestId("left")).toHaveText(`· ${w.left(1)}`);
      await expect(card(page, three).getByTestId("left")).toHaveCount(0);
      // Three days and more: the card says nothing about days (web#245: only fewer than three are said on the list).
      for (const id of [three, five]) {
        await expect(beside(page, id)).toHaveCount(0);
        await expect(card(page, id)).not.toContainText(w.lastDay);
      }
      await expect(markOf(page, three)).toHaveText(w.markedQueue);
      await expect(card(page, five)).not.toContainText(w.inQueue);
      // The number itself is on the item's page, in the queue as well.
      await expect(await itemLine(page, three)).toContainText(w.left(3));
      await expect(await itemLine(page, one)).toContainText(w.left(1));
      await expect(await itemLine(page, five)).toContainText(w.left(5));
    });

    test("kept: never deleted, in the queue and long after it was saved", async ({ page, request }) => {
      await signIn(page);
      const id = await sample(page, request, { days: 7, age: 9, queued: true, kept: true });
      expect(await listed(page, request, id)).toMatchObject({ days_left: null, in_queue: true, pinned: true });

      await today(page);
      // The card says no days and no end: nine days after a save kept for seven, nothing stands beside the mark. Its
      // mark says the queue, as every card in the queue does (web#245); "kept" is said on the item's page.
      await expect(markOf(page, id)).toHaveText(w.markedQueue);
      await expect(beside(page, id)).toHaveCount(0);
      await expect(card(page, id)).not.toContainText(w.lastDay);
      await expect(card(page, id)).not.toContainText(w.zero);
      const line = await itemLine(page, id);
      await expect(line).toContainText(w.kept);
      await expect(line).not.toContainText(w.lastDay);
    });

    test("just saved, not sorted yet: no days on the card and none on the item's page, which says it was received", async ({ page, request }) => {
      await signIn(page);
      // The fake gives an unsorted item 30 days: 30 days on it has none left, and it is in the queue.
      const id = await sample(page, request, { age: 30, queued: true, unsorted: true });
      expect(await listed(page, request, id)).toMatchObject({ stage: "saved", days_left: 0, in_queue: true, pinned: false });

      await today(page);
      // How long it is kept is not decided, so the card gives no days, though the core's placeholder has run out
      // (QA #32). The card's mark does say the queue now: in Today's one list what the user did with an item comes
      // first (web#245), where the old row said only "received".
      await expect(markOf(page, id)).toHaveText(w.markedQueue);
      await expect(beside(page, id)).toHaveCount(0);
      await expect(card(page, id)).not.toContainText(w.zero);
      await expect(card(page, id)).not.toContainText(w.lastDay);
      // "Received, working on it" is on the item's page (web#245), and no days there either.
      const line = await itemLine(page, id);
      await expect(page.getByTestId("item-stage")).toHaveText(w.justSaved);
      await expect(line).not.toContainText(w.zero);
      await expect(line).not.toContainText(w.lastDay);
    });
  });

  // The moments of QA's counter-example on web#79 (comment 7355038339), which web#82 names for this row: an account in
  // Australia/Sydney, an item that is not kept and is in the queue, its ordinary end on 2 December 2026 at 17:00 there.
  // At 09:00 it has eight hours to go and at 18:00 the end is an hour past; the core says `days_left` 0 both times.
  test.describe(`${lang}: the card at the two moments of the last day in Sydney (web#82)`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Australia/Sydney" });
    test.beforeEach(async ({ request }) => reset(request, seed));

    for (const m of [
      { name: "09:00, eight hours before the end", now: "2026-12-01T22:00:00.000Z" },
      { name: "18:00, one hour after the end", now: "2026-12-02T07:00:00.000Z" },
    ]) {
      test(m.name, async ({ page, request }) => {
        await page.clock.setFixedTime(new Date(m.now));
        await signIn(page);
        expect((await request.patch("/v1/settings", { headers: await auth(page), data: { timezone: "Australia/Sydney" } })).ok()).toBe(true);
        const id = await sample(page, request, { days: 7, age: 0, queued: true });
        await page.route("**/v1/items?*", async (route) => {
          if (route.request().method() !== "GET" || !route.request().url().includes("state=today")) return route.continue();
          const response = await route.fetch();
          const body = await response.json();
          body.items = body.items.map((i: { id: string }) => (i.id === id ? { ...i, created_at: "2026-11-25T06:00:00.000Z", days_left: 0, in_queue: true, pinned: false } : i));
          await route.fulfill({ response, json: body });
        });

        await page.goto("/");
        // The page's clock is the moment, in Sydney.
        expect(await page.evaluate(() => new Date().toLocaleString("en-AU", { timeZone: "Australia/Sydney", hourCycle: "h23", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))).toBe(
          m.name.startsWith("09") ? "02/12, 09:00" : "02/12, 18:00",
        );
        await expect(markOf(page, id)).toHaveText(w.markedQueue);
        await expect(beside(page, id)).toHaveCount(0);
        await expect(card(page, id)).not.toContainText(w.zero);
        await expect(card(page, id)).not.toContainText(w.claims);
        expect(await fits(page)).toBe(true);
      });
    }
  });
}
