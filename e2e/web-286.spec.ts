// web#286: "Deep dive" is pressed once, and the deep-dive queue's entries are cards with nothing to press.
//
// - On an item (its page, the card that comes up for it on a phone), "Deep dive" puts the item into the queue at once:
//   no dialog. One sentence says so, with "Undo"; the button stays, says "In the deep-dive queue" on a fainter ground,
//   and pressed it opens this item's entry of the queue (cto, c8105686554).
// - From the item itself the opening line for another assistant is two presses away, and the item is not queued.
// - The queue's page has one card an entry, the same card Today and the notes have: no button on it, the whole card a
//   link, and at the right end of its last line how far the deep read got (waiting, being read, ready, couldn't be
//   read, not read yet).
// - A card opens the entry's own page: a page on a phone, the column beside the queue on a desk. Read: the report.
//   Not read: one sentence. Then the first button (on in the item's conversation; to the item where there is none),
//   "Connect an assistant" where nobody reads, the opening line for another assistant, pasting back, and last
//   "Remove from the queue". Never an empty page.
// - From the queue to starting a deep dive is no more presses than before: two.
//
// The words are user experience's (web#286, c8102169417), letter for letter; `tests/queue-card.test.ts` holds the
// dictionary and the rules without a browser. The core is the fake; nothing of the contract changes.
import { expect, test, type Locator, type Page, type APIRequestContext } from "@playwright/test";
import { FAKE, readAgainAfterPress, reset, resetAtNoon, signIn, state, wide, NOON } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");

const H = 3600e3;
const ago = (ms: number) => new Date(Date.parse(NOON) - ms).toISOString();
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const REPORT = { read: "编的一份报告：读出来的。", found: "编的：另外查到的。", questions: ["编的第一问？"], assistant: { id: "as_adu", name: "阿读" } };
type Entry = { item_id: string; title: string; added_at: string; deep_read: string; report?: unknown; unreadable?: boolean; went_at?: string | null };
/** The queue as the core would list it: these entries, whatever the fake holds. The items are the fake's own. */
const answerQueue = (page: Page, entries: Entry[]) =>
  page.route(/\/v1\/deep-read-queue$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { entries: entries.map((e) => ({ report: null, went_at: null, ...e })) } }) : route.fallback()));
/** One entry in each of the five states, on items of the fake's seed. */
const FIVE: Entry[] = [
  { item_id: "it_queued", title: "durable-harness：可重放的工具调用", added_at: ago(1 * H), deep_read: "waiting" },
  { item_id: "it_worth", title: "租约与认领：一份活怎么只归一个人", added_at: ago(26 * H), deep_read: "reading" },
  { item_id: "d2_q1", title: "认领过期之后：重放安全的三种做法", added_at: ago(6 * 24 * H), deep_read: "ready", report: REPORT },
  { item_id: "it_unavail", title: "example.org 上的一个页面", added_at: ago(7 * 24 * H), deep_read: "waiting", unreadable: true },
  { item_id: "it_know", title: "十分钟看懂向量检索", added_at: ago(400 * 24 * H), deep_read: "none" },
];
const STATES = ["waiting", "reading", "ready", "failed", "none"] as const;
const WORDS = {
  zh: { label: ["等着读", "正在读", "读好了", "没读成", "还没人读"], added: ["今天加入", "昨天加入", "12月10日加入", "12月9日加入", "2025年11月11日加入"] },
  en: { label: ["Waiting", "Being read", "Ready", "Couldn’t be read", "Not read yet"], added: ["Added today", "Added yesterday", "Added 10 Dec", "Added 9 Dec", "Added 11 Nov 2025"] },
};
const SAID = {
  waiting: "助手还没读到这一条。它下次来时会先读，读好了这里就有一份报告。不想等，现在就可以聊。",
  reading: "助手正在读这一条，读好了这里就有一份报告。不想等，现在就可以聊。",
  failed: "这一条的内容没能读出来，所以没法替你先读。打开这一条，看看存下了什么。",
  none: "还没有助手会替你先读这一条。现在就可以自己聊。",
};
/** The sentence of the notice at the top, without the word of its one action. */
const saidSentence = (page: Page) => page.locator('[data-testid="said"] > span:not(.said-acts)');
const phone360 = async (page: Page) => page.setViewportSize({ width: 360, height: 600 });
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
const top = async (page: Page, testid: string) => (await page.getByTestId(testid).boundingBox())!.y;
/** One item of Today that was analysed and that nobody dealt with. */
const oneItem = async (page: Page, id = "it_one") =>
  expect((await page.request.post("/__test/today-items", { data: { items: [{ id, title: "编的一条：值得深挖的", url: "https://made-up.example/one", age_ms: 2 * H, analysis: { verdict: "worth_deep_dive", summary: "编的一句概述。" } }] } })).ok()).toBe(true);

/** What the core holds of an item's mark and of its place in the queue, asked with the page's own credential. */
const kept = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const it = await (await fetch(`/v1/items/${id}`, { headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json();
    return { signal: it.signal ?? null, in_queue: !!it.in_queue };
  }, id);

/**
 * Beside Today's list on a wide screen the column goes on to the next item once "Deep dive" is pressed (web#650), as
 * it does after "seen": the item that was queued is opened again by its card. With another item left its card stays
 * where it was; the day's last one goes under the line of the handled ones at once (web#368), which is opened first.
 */
const openedAgain = async (page: Page, id = "it_one", last = true) => {
  if (!wide(page)) return false;
  await expect(page.locator(`[data-open-item="${id}"]`)).toHaveCount(0);
  if (last) {
    await expect(page.getByTestId("panel-none")).toHaveAttribute("data-why", "done");
    const line = page.getByTestId("today-handled").locator(".tfold-line");
    if ((await line.getAttribute("aria-expanded")) !== "true") await line.click();
  }
  // Its card, or under the line its short row.
  await page.locator(`li.today-row[data-item="${id}"]`).locator("a.tcard, a.tdone").click();
  await expect(page.locator(`[data-open-item="${id}"]`)).toHaveCount(1);
  return true;
};

test.describe("web#286: \"Deep dive\" is pressed once", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`on the item's page one press puts it into the queue: no dialog, one sentence with Undo, and the button says it is in the queue and leads to its entry there; Undo takes it out again (${lang})`, async ({ page, request }) => {
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      await oneItem(page);
      const puts: string[] = [];
      page.on("request", (r) => /\/v1\/deep-read-queue\/it_one$/.test(r.url()) && puts.push(r.method()));
      await signIn(page, "/item/it_one");
      const dive = page.locator('[data-act="deep_dive"]');
      await expect(dive).toHaveText(lang === "zh" ? "深挖" : "Deep dive");
      await expect(dive).toBeEnabled();
      const before = (await state(request)).counts.queue;
      // One press.
      await dive.click();
      await expect(saidSentence(page)).toHaveText(lang === "zh" ? "已加入深挖队列。" : "Added to the deep-dive queue.");
      await expect(page.locator(".said button")).toHaveText([lang === "zh" ? "撤销" : "Undo"]);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await openedAgain(page);
      await expect(dive).toHaveText(lang === "zh" ? "已在深挖队列" : "In the deep-dive queue");
      // It is a way to the item's entry of the queue now (it could not be pressed): a link, on the faint ground.
      await expect(dive).toHaveAttribute("href", "/notes/queue?read=it_one");
      await expect(dive).toHaveClass(/\bquiet\b/);
      await expect.poll(async () => (await state(request)).counts.queue).toBe(before + 1);
      expect(puts).toEqual(["PUT"]);
      // The state's line has the way out too, as before.
      await expect(page.getByTestId("item-state")).toContainText(lang === "zh" ? "在深挖队列里" : "In the deep-dive queue");
      // Undo: out of the queue, said without a button, and the button is "Deep dive" again.
      await page.locator(".said button").click();
      await expect(saidSentence(page)).toHaveText(lang === "zh" ? "已移出队列。" : "Removed from the queue.");
      await expect(page.locator(".said button")).toHaveCount(0);
      await expect(dive).toHaveText(lang === "zh" ? "深挖" : "Deep dive");
      await expect(dive).toBeEnabled();
      await expect.poll(async () => (await state(request)).counts.queue).toBe(before);
      expect(puts).toEqual(["PUT", "DELETE"]);
    });
  }

  test("an item that was marked seen: one press on Deep dive takes the mark away and queues it", async ({ page, request }) => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    // The page says what was pressed before the core has it (web#664). Before the page is left, by an address or by
    // a reload, the core's side is waited for: a page that goes away takes with it the requests it has not sent.
    const marked = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/items/it_one/signal");
    await page.locator('[data-act="seen"]').click();
    expect((await marked).status()).toBe(204);
    // Beside Today's list a wide screen gives the column to the next item (web#285): the marked one is opened again.
    if (wide(page)) {
      await expect(page.locator('[data-open-item="it_one"]')).toHaveCount(0);
      await page.goto("/item/it_one");
    }
    await expect(page.getByTestId("item-state")).toContainText("看过了");
    const queued = (await state(request)).counts.queue;
    // A short time for it (web#685): with no such request at all the case is red in seconds, not at the end of its time.
    const unmarked = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_one/signal", { timeout: 7000 }).then((r) => r.status(), () => "no answer in 7 s");
    await page.locator('[data-act="deep_dive"]').click();
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await openedAgain(page);
    await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
    await expect(page.locator('[data-act="seen"]')).toBeVisible();
    // Two requests, one after the other (the case after this one holds which is first). Both are waited for before
    // the reload: the item is in the core's queue, and the core has answered that the mark is gone.
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    expect(await unmarked).toBe(204);
    await page.reload();
    await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
    await expect(page.locator('[data-act="deep_dive"]')).toHaveAttribute("href", "/notes/queue?read=it_one");
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
  });

  // web#665. The item is queued first, and its mark is taken away when the core has answered that: a page that goes
  // away between the two requests (a reload, a closed tab) leaves the item in the queue with its mark still on it,
  // never without both. The answer to the second request is held back here for good, and the page is left.
  test("an item that was marked seen, Deep dive pressed: it is queued first and the mark is taken away after; a page left between the two leaves it in the queue", async ({ page, request }) => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    const marked = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/items/it_one/signal");
    await page.locator('[data-act="seen"]').click();
    expect((await marked).status()).toBe(204);
    if (wide(page)) {
      await expect(page.locator('[data-open-item="it_one"]')).toHaveCount(0);
      await page.goto("/item/it_one");
    }
    await expect(page.getByTestId("item-state")).toContainText("看过了");
    const queued = (await state(request)).counts.queue;
    // What the page writes from the press on, as it is sent and as it is answered.
    const writes: string[] = [];
    page.on("request", (r) => void (r.method() !== "GET" && writes.push(`sent ${r.method()} ${new URL(r.url()).pathname}`)));
    page.on("response", (r) => void (r.request().method() !== "GET" && writes.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)));
    let held = 0;
    await page.route(/\/v1\/items\/it_one\/signal$/, (route) => (route.request().method() === "DELETE" ? void held++ : route.fallback()));
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect.poll(() => held).toBe(1);
    expect(writes).toEqual(["sent PUT /v1/deep-read-queue/it_one", "200 PUT /v1/deep-read-queue/it_one", "sent DELETE /v1/items/it_one/signal"]);
    expect((await state(request)).counts.queue).toBe(queued + 1);
    // The page is left while the second request has no answer: the core never got it.
    await page.goto("/item/it_one");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
    await expect(page.locator('[data-open-item="it_one"] [data-act="deep_dive"]')).toHaveAttribute("href", "/notes/queue?read=it_one");
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
    expect(held).toBe(1);
  });

  // web#685 (the look at web PR #677 after it was merged). Four ways the press could go wrong that no case held.
  /** The one item of Today on its own page, marked (`act`) or not, and every write of the page from now on, as sent and as answered. */
  const pressable = async (page: Page, request: APIRequestContext, act?: "seen" | "not_interested") => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    if (act) {
      const marked = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/items/it_one/signal");
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      expect((await marked).status()).toBe(204);
      if (wide(page)) {
        await expect(page.locator('[data-open-item="it_one"]')).toHaveCount(0);
        await page.goto("/item/it_one");
      }
      await expect(page.getByTestId("item-state")).toContainText(act === "seen" ? "看过了" : "不感兴趣");
    }
    await page.waitForLoadState("networkidle");
    const writes: string[] = [];
    page.on("request", (r) => void (r.method() !== "GET" && writes.push(`sent ${r.method()} ${new URL(r.url()).pathname}`)));
    page.on("response", (r) => void (r.request().method() !== "GET" && writes.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)));
    return writes;
  };
  const refusal = (said: string) => ({ status: 409, json: { error: { code: "conflict", message: said } } });
  /** These writes and no more: waited for, and still all there is a moment later. (An answer is heard a moment after the page has it: not waited for, the list was one short once, ci run 52150672794.) */
  const only = async (page: Page, writes: string[], these: string[]) => {
    await expect.poll(() => writes).toEqual(these);
    await page.waitForTimeout(500);
    expect(writes).toEqual(these);
  };

  test("an item that was marked seen, and the core refuses to queue it: the mark is not asked to be taken away, and it is still on the item", async ({ page, request }) => {
    const writes = await pressable(page, request, "seen");
    await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "PUT" ? route.fulfill(refusal("编的：这一条进不了队列。")) : route.fallback()));
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect(page.getByText("编的：这一条进不了队列。")).toBeVisible();
    await only(page, writes, ["sent PUT /v1/deep-read-queue/it_one", "409 PUT /v1/deep-read-queue/it_one"]);
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: false });
  });

  test("an item that was never marked: Deep dive is one write, the item into the queue, and no mark is asked to be taken away", async ({ page, request }) => {
    const writes = await pressable(page, request);
    const queued = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    await only(page, writes, ["sent PUT /v1/deep-read-queue/it_one", "200 PUT /v1/deep-read-queue/it_one"]);
  });

  test("an item that was marked not interested: Deep dive takes that mark away too, and queues it", async ({ page, request }) => {
    const writes = await pressable(page, request, "not_interested");
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await only(page, writes, ["sent PUT /v1/deep-read-queue/it_one", "200 PUT /v1/deep-read-queue/it_one", "sent DELETE /v1/items/it_one/signal", "204 DELETE /v1/items/it_one/signal"]);
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
  });

  test("an item that was marked seen, and the core refuses to take the mark away: that is said, not that it was queued; the item is in the queue with its mark still on it", async ({ page, request }) => {
    const writes = await pressable(page, request, "seen");
    await page.route(/\/v1\/items\/it_one\/signal$/, (route) => (route.request().method() === "DELETE" ? route.fulfill(refusal("编的：这个标记撤不掉。")) : route.fallback()));
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect(page.getByText("编的：这个标记撤不掉。")).toBeVisible();
    await expect(page.getByText("已加入深挖队列。")).toHaveCount(0);
    await only(page, writes, ["sent PUT /v1/deep-read-queue/it_one", "200 PUT /v1/deep-read-queue/it_one", "sent DELETE /v1/items/it_one/signal", "409 DELETE /v1/items/it_one/signal"]);
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
  });

  // web#687, the other way round. An item that is in the queue is marked seen or not interested: the mark is put
  // first, and the item is taken out of the queue when the core has answered that. A page that goes away between the
  // two, or a second request that is refused, leaves the item marked and in the queue, never out of the queue with no
  // mark (back among what Today has not dealt with). A first request that is refused changes nothing.
  for (const [act, signal] of [["seen", "seen"], ["not_interested", "not_interested"]] as const) {
    /** The one item of Today, in the queue, on its own page. */
    const queuedOne = async (page: Page, request: APIRequestContext) => {
      await reset(request);
      // The item leaves the queue when the sentence about the mark goes (web#717): the page's clock is put forward for that.
      await page.clock.install();
      await oneItem(page);
      await signIn(page, "/item/it_one");
      const queued = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/deep-read-queue/it_one");
      await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
      expect((await queued).status()).toBe(200);
      if (wide(page)) await page.goto("/item/it_one");
      await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
      expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
    };
    const MARKED = ["sent PUT /v1/items/it_one/signal", "204 PUT /v1/items/it_one/signal"];
    const undoOf = (page: Page) => page.locator(".said").getByRole("button", { name: "撤销" });
    const badOf = (page: Page) => page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first();
    const writesOf = (page: Page) => {
      const writes: string[] = [];
      page.on("request", (r) => void (r.method() !== "GET" && writes.push(`sent ${r.method()} ${new URL(r.url()).pathname}`)));
      page.on("response", (r) => void (r.request().method() !== "GET" && writes.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)));
      return writes;
    };

    test(`an item in the queue, ${act} pressed: it is marked first and taken out of the queue after; a page left between the two leaves it marked and in the queue`, async ({ page, request }) => {
      await queuedOne(page, request);
      const writes = writesOf(page);
      let held = 0;
      await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "DELETE" ? void held++ : route.fallback()));
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      // While the sentence with "Undo" stands the mark is all that was sent (web#717); when it has gone, the item is
      // asked out of the queue.
      await expect.poll(() => writes).toEqual(MARKED);
      await expect(undoOf(page)).toBeVisible();
      await page.clock.fastForward(6000);
      await expect(undoOf(page)).toBeVisible();
      expect(held).toBe(0);
      expect(writes).toEqual(MARKED);
      await page.clock.fastForward(3000);
      await expect.poll(() => held).toBe(1);
      expect(writes).toEqual(["sent PUT /v1/items/it_one/signal", "204 PUT /v1/items/it_one/signal", "sent DELETE /v1/deep-read-queue/it_one"]);
      // The page is left while the second request has no answer: the core never got it.
      await page.goto("/item/it_one");
      await page.unrouteAll({ behavior: "ignoreErrors" });
      expect(await kept(page, "it_one")).toEqual({ signal, in_queue: true });
      expect(held).toBe(1);
    });

    test(`an item in the queue, ${act} pressed and the core refuses the mark: the reason is said, nothing is sent after, and the item is in the queue with no mark as before`, async ({ page, request }) => {
      await queuedOne(page, request);
      const writes = writesOf(page);
      await page.route(/\/v1\/items\/it_one\/signal$/, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      await expect(page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first()).toBeVisible();
      expect(writes).toEqual(["sent PUT /v1/items/it_one/signal", "500 PUT /v1/items/it_one/signal"]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
      // And the page shows what the core has (web#716): the item in the queue, both marks still to be pressed.
      await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
      await expect(page.getByTestId("item-state")).not.toContainText(act === "seen" ? "看过了" : "不感兴趣");
      for (const mark of ["seen", "not_interested"]) await expect(page.locator(`[data-open-item="it_one"] [data-act="${mark}"]`)).toBeVisible();
    });

    test(`an item in the queue, ${act} pressed and the core refuses to take it out of the queue: the reason is said, and the item is marked and in the queue`, async ({ page, request }) => {
      await queuedOne(page, request);
      const writes = writesOf(page);
      await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      // Nothing is asked of the queue, and so nothing refused, while the sentence with "Undo" stands (web#717).
      await expect.poll(() => writes).toEqual(MARKED);
      await page.clock.fastForward(6000);
      await expect(undoOf(page)).toBeVisible();
      await expect(badOf(page)).toHaveCount(0);
      expect(writes).toEqual(MARKED);
      await page.clock.fastForward(3000);
      await expect(badOf(page)).toBeVisible();
      expect(writes).toEqual(["sent PUT /v1/items/it_one/signal", "204 PUT /v1/items/it_one/signal", "sent DELETE /v1/deep-read-queue/it_one", "500 DELETE /v1/deep-read-queue/it_one"]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      expect(await kept(page, "it_one")).toEqual({ signal, in_queue: true });
      // Beside Today's list the column went on when the mark was pressed, and a refusal that comes this late does not
      // bring it back (web#769): the item is opened by its card.
      if (wide(page)) {
        // The address first: it is changed in the same stroke as the column is turned, while an item the column was
        // turned back to is some hundred milliseconds in coming, and "not there" is true of it meanwhile (web#784).
        expect(new URL(page.url()).pathname).toBe("/");
        await expect(page.getByTestId("panel").locator('[data-open-item="it_one"]')).toHaveCount(0);
        await page.locator('[data-testid="split-list"] [data-open="/item/it_one"]').click();
      }
      // And the page shows what the core has (web#716): the item is in the queue.
      await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
      // The button that was pressed is there to be pressed again, and the other one too (web#717).
      for (const mark of ["seen", "not_interested"]) await expect(page.locator(`[data-open-item="it_one"] [data-act="${mark}"]`)).toBeVisible();
    });

    // web#717 (user experience, web#687 c8131259744). An item that carries a mark and is in the queue still: the page
    // says "in the queue" and has both marks; either one, pressed, is put and the item taken out of the queue.
    const other = act === "seen" ? "not_interested" : "seen";
    /** The one item of Today marked `act` and in the queue still, on its own page: the core refused to take it out. */
    const markedInQueue = async (page: Page, request: APIRequestContext) => {
      await queuedOne(page, request);
      await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
      const refused = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === "/v1/deep-read-queue/it_one");
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      await expect(undoOf(page)).toBeVisible();
      await page.clock.fastForward(9000);
      expect((await refused).status()).toBe(500);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      // Beside Today's list the column is not brought back by a refusal that comes this late (web#769).
      if (wide(page)) await page.locator('[data-testid="split-list"] [data-open="/item/it_one"]').click();
      await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
      expect(await kept(page, "it_one")).toEqual({ signal, in_queue: true });
      await page.waitForLoadState("networkidle");
    };
    const DONE = ["sent PUT /v1/items/it_one/signal", "204 PUT /v1/items/it_one/signal", "sent DELETE /v1/deep-read-queue/it_one", "204 DELETE /v1/deep-read-queue/it_one"];

    test(`an item marked ${act} and in the queue still: both marks are there, and ${act} pressed again puts the mark once more and takes the item out of the queue`, async ({ page, request }) => {
      await markedInQueue(page, request);
      for (const mark of ["seen", "not_interested"]) await expect(page.locator(`[data-open-item="it_one"] [data-act="${mark}"]`)).toBeVisible();
      const writes = writesOf(page);
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      await expect.poll(() => writes).toEqual(MARKED);
      await expect(undoOf(page)).toBeVisible();
      await page.clock.fastForward(9000);
      await expect.poll(() => writes).toEqual(DONE);
      await page.waitForLoadState("networkidle");
      expect(writes).toEqual(DONE);
      expect(await kept(page, "it_one")).toEqual({ signal, in_queue: false });
      await page.goto("/item/it_one");
      await expect(page.getByTestId("item-state")).toContainText(act === "seen" ? "看过了" : "不感兴趣");
      await expect(page.locator(`[data-open-item="it_one"] [data-act="${act}"]`)).toHaveCount(0);
    });

    test(`an item marked ${act} and in the queue still, the page loaded again: both marks are there as before, and the other one pressed puts that mark and takes the item out of the queue`, async ({ page, request }) => {
      await markedInQueue(page, request);
      await page.goto("/item/it_one");
      await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
      await expect(page.getByTestId("item-state")).not.toContainText(act === "seen" ? "看过了" : "不感兴趣");
      for (const mark of ["seen", "not_interested"]) await expect(page.locator(`[data-open-item="it_one"] [data-act="${mark}"]`)).toBeVisible();
      await page.waitForLoadState("networkidle");
      const writes = writesOf(page);
      await page.locator(`[data-open-item="it_one"] [data-act="${other}"]`).click();
      await expect.poll(() => writes).toEqual(MARKED);
      await expect(undoOf(page)).toBeVisible();
      await page.clock.fastForward(9000);
      await expect.poll(() => writes).toEqual(DONE);
      await page.waitForLoadState("networkidle");
      expect(writes).toEqual(DONE);
      expect(await kept(page, "it_one")).toEqual({ signal: other, in_queue: false });
    });

    test(`an item that is not in the queue, ${act} pressed: the mark is the one write, and nothing is asked of the queue`, async ({ page, request }) => {
      const writes = await pressable(page, request);
      const these = ["sent PUT /v1/items/it_one/signal", "204 PUT /v1/items/it_one/signal"];
      await page.clock.install();
      await page.locator(`[data-open-item="it_one"] [data-act="${act}"]`).click();
      await expect.poll(() => writes).toEqual(these);
      await page.waitForLoadState("networkidle");
      expect(writes).toEqual(these);
      // Nor when the sentence about the mark has gone (web#717).
      await expect(undoOf(page)).toBeVisible();
      await page.clock.fastForward(9000);
      await expect(undoOf(page)).toHaveCount(0);
      await page.waitForLoadState("networkidle");
      expect(writes).toEqual(these);
      expect(await kept(page, "it_one")).toEqual({ signal, in_queue: false });
    });
  }

  test("the core refuses: the reason is said, and the button is \"Deep dive\" again, to be pressed", async ({ page, request }) => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }));
    const dive = page.locator('[data-act="deep_dive"]');
    await dive.click();
    await expect(page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first()).toBeVisible();
    await expect(dive).toHaveText("深挖");
    await expect(dive).toBeEnabled();
    expect((await state(request)).counts.queue).toBe(0);
  });

  test("on a phone, in the card that comes up for an item of Today: one press, the card closes, and the sentence with Undo is at the top", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "the card of a phone");
    await reset(request);
    await oneItem(page);
    await signIn(page, "/");
    await page.locator('li.today-row[data-item="it_one"] a.tcard').click();
    const sheet = page.getByTestId("item-sheet");
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-act="deep_dive"]').click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await expect(page.locator(".said button")).toHaveText(["撤销"]);
    await expect.poll(async () => (await state(request)).counts.queue).toBe(1);
  });
});

test.describe("web#286: the queue's entries are cards", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`one card an entry, the card Today has: nothing on it is pressed, the whole card leads to the entry's page, and its last line says when it was added and how far the deep read got (${lang})`, async ({ page, request }) => {
      await resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {});
      await answerQueue(page, FIVE);
      if (!wide(page)) await phone360(page);
      const threads: string[] = [];
      page.on("request", (r) => /\/v1\/items\/[^/]+\/thread$/.test(new URL(r.url()).pathname) && threads.push(r.url()));
      await signIn(page, "/notes/queue");
      const queue = page.getByTestId("queue-page");
      const cards = queue.locator("li.queue-item");
      await expect(cards).toHaveCount(5);
      expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-state")))).toEqual([...STATES]);
      // The card: the list card's four blocks, a link, and nothing to press on it or anywhere in the list.
      await expect(queue.locator("li.queue-item > a.tcard")).toHaveCount(5);
      await expect(queue.locator("li.queue-item").locator("button, input, select, [role=button]")).toHaveCount(0);
      await expect(queue.locator("ul.queue").locator("button")).toHaveCount(0);
      expect(await queue.locator("li.queue-item > a.tcard").evaluateAll((els) => els.map((e) => e.getAttribute("href")))).toEqual(FIVE.map((e) => `/notes/queue?read=${e.item_id}`));
      for (const part of [".tcard-title", ".tcard-about", ".tcard-foot .tcard-meta", '.tcard-foot [data-testid="mark"]']) await expect(queue.locator(`li.queue-item ${part}`)).toHaveCount(5);
      await expect(queue.locator('li.queue-item [data-testid="mark"]')).toHaveText(WORDS[lang].label);
      await expect(queue.locator("li.queue-item .tcard-when")).toHaveText(WORDS[lang].added);
      // What it is about is the item's own summary, once the item is read: when its card has been on the screen.
      for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
      await expect(cards.nth(0).locator(".tcard-about")).toHaveText("一个把工具调用记成「意图、效果、结果」三段的小库，崩溃后可以接着跑。");
      await expect(queue.locator('li.queue-item .tcard-about[data-second="wait"]')).toHaveCount(0);
      // The list reads no conversation: that is the entry's own page's to do.
      await page.waitForLoadState("networkidle");
      expect(threads).toEqual([]);
      // Every card is as high as every other, and as high as a card of the notes.
      const heights = await queue.locator("li.queue-item > a.tcard").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10));
      expect(new Set(heights).size, JSON.stringify(heights)).toBe(1);
      // Nothing is wider than the page.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      // The word "标签" is nowhere on the page.
      await expect(page.locator("body")).not.toContainText("标签");
      await page.unroute(/\/v1\/deep-read-queue$/);
      await page.goto("/notes");
      const note = await box(page, "li.note-item a.tcard");
      expect(Math.abs(note.height - heights[0]), `a note's card ${note.height}, a queue card ${heights[0]}`).toBeLessThan(0.6);
    });
  }

  test("at 360×600 the first card is whole on the first screen, under the page's name", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's layout");
    await resetAtNoon(request, page);
    await answerQueue(page, FIVE);
    await phone360(page);
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(5);
    const first = await box(page, "li.queue-item a.tcard");
    const dock = await box(page, "nav.nav");
    expect(first.x).toBeGreaterThanOrEqual(0);
    expect(first.x + first.width).toBeLessThanOrEqual(360);
    expect(first.y + first.height, "the first card ends above the bar at the foot").toBeLessThanOrEqual(dock.y);
  });

  test("until an item is read its card holds the place of the two lines with two faint bars, and is as high before as after; an item that cannot be read leaves the block empty, the card as high", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await answerQueue(page, FIVE.slice(0, 2));
    let let_go: () => void = () => {};
    const held = new Promise<void>((r) => (let_go = r));
    await page.route(/\/v1\/items\/it_queued$/, async (route) => (await held, route.fallback()));
    await page.route(/\/v1\/items\/it_worth$/, async (route) => (await held, route.fulfill({ status: 404, json: { error: { code: "not_found", message: "gone" } } })));
    await signIn(page, "/notes/queue");
    const about = page.locator("li.queue-item .tcard-about");
    await expect(about).toHaveCount(2);
    expect(await about.evaluateAll((els) => els.map((e) => e.getAttribute("data-second")))).toEqual(["wait", "wait"]);
    await expect(page.locator("li.queue-item .tcard-wait")).toHaveCount(2);
    // The title and the label do not wait for the item.
    await expect(page.locator("li.queue-item .tcard-title")).toHaveText(FIVE.slice(0, 2).map((e) => e.title));
    await expect(page.locator('li.queue-item [data-testid="mark"]')).toHaveText(["等着读", "正在读"]);
    const before = await page.locator("li.queue-item a.tcard").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    let_go();
    await expect(about.nth(0)).toHaveText("一个把工具调用记成「意图、效果、结果」三段的小库，崩溃后可以接着跑。");
    expect(await about.evaluateAll((els) => els.map((e) => e.getAttribute("data-second")))).toEqual(["summary", "none"]);
    await expect(about.nth(1)).toHaveText("");
    expect(await page.locator("li.queue-item a.tcard").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))).toEqual(before);
  });

  test("a picture that has no name of its own: the first sentence of its analysis is the title, its key fact is what it is about, and its file is on the card, 48 px, the card as high as the others", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await answerQueue(page, [{ item_id: "pic_1", title: "图片", added_at: ago(H), deep_read: "waiting" }, FIVE[0]]);
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await page.route(/\/v1\/items\/pic_1$/, (route) =>
      route.fulfill({ json: { id: "pic_1", kind: "image", title: "图片", created_at: ago(2 * H), stage: "analysed", asset_id: "as_pic", can_chat: true,
        analysis: { summary: "一张编的白板照片，画了三步流程。第二句不上标题。", key_fact: "照片 · 白板 · 三步", points: ["一"], verdict: "good_to_know", assistant: { id: "as_builtin", name: "内置助手" } } } }));
    await page.route(/\/v1\/assets\/as_pic$/, (route) => route.fulfill({ json: { download_url: "/__made-up/pic.png", content_type: "image/png", bytes: PNG.length } }));
    await page.route(/\/__made-up\/pic\.png$/, (route) => route.fulfill({ contentType: "image/png", body: PNG }));
    await signIn(page, "/notes/queue");
    const card = page.locator('li.queue-item[data-item="pic_1"]');
    await expect(card.locator(".tcard-title")).toHaveText("一张编的白板照片，画了三步流程。");
    await expect(card.locator(".tcard-about")).toHaveText("照片 · 白板 · 三步");
    const pic = card.getByTestId("card-picture");
    await expect(pic.locator("img")).toBeVisible();
    const p = (await pic.boundingBox())!;
    expect([Math.round(p.width), Math.round(p.height)]).toEqual([48, 48]);
    const heights = await page.locator("li.queue-item a.tcard").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(Math.abs(heights[0] - heights[1]), JSON.stringify(heights)).toBeLessThan(0.6);
    // The card of an entry that is no picture has none.
    await expect(page.locator('li.queue-item[data-item="it_queued"]').getByTestId("card-picture")).toHaveCount(0);
    // The picture is not pressed: the card is the link.
    await expect(card.locator("button")).toHaveCount(0);
  });

  test("while nobody has read any entry ahead the page's one line is over the cards, as before", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await answerQueue(page, [FIVE[0], FIVE[4]]);
    await signIn(page, "/notes/queue");
    await expect(page.getByTestId("queue-lead")).toHaveText("这几条还没人替你先读。点开一条，就能自己深挖。");
    await expect(page.locator("li.queue-item")).toHaveCount(2);
  });

  for (const [lang, days, said] of [
    ["zh", 7, "放在这里的条目，普通的到期清理会先放过。7 天没有动静，会自动移出队列。"],
    ["en", 7, "Items here are kept out of the usual clean-up. After 7 days with no activity, an item leaves the queue by itself."],
    ["en", 1, "Items here are kept out of the usual clean-up. After 1 day with no activity, an item leaves the queue by itself."],
    ["zh", 12, "放在这里的条目，普通的到期清理会先放过。12 天没有动静，会自动移出队列。"],
  ] as const) {
    test(`one small line at the foot of the page, after the last card, says what the queue does for an item and after how many idle days one leaves it: the core's limit, ${days} (${lang}); an empty queue does not say it`, async ({ page, request }) => {
      await page.route("**/v1/meta", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        body.limits.queue_idle_days = days;
        await route.fulfill({ response, json: body });
      });
      await resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {});
      await answerQueue(page, FIVE);
      if (!wide(page)) await phone360(page);
      await signIn(page, "/notes/queue");
      const line = page.getByTestId("queue-idle");
      await expect(line).toHaveText(said);
      // After the last card, and smaller than a card's title.
      const last = (await page.locator("li.queue-item").last().boundingBox())!;
      expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height);
      expect(await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(await page.locator("li.queue-item .tcard-title").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
      await expect(page.getByTestId("queue-lead")).toHaveCount(0);
      // It promises nothing: not "not deleted", not "kept for good".
      await expect(line).not.toContainText(/不会删除|留住|一定保留|not deleted|never deleted/i);
      await page.unroute(/\/v1\/deep-read-queue$/);
      await answerQueue(page, []);
      await page.reload();
      await expect(page.getByTestId("queue-empty")).toBeVisible();
      await expect(page.getByTestId("queue-idle")).toHaveCount(0);
    });
  }
});

test.describe("web#286: what a card opens", () => {
  test("each state has its page: the report, or one sentence; then what to press, in one order from the top; never an empty page", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await answerQueue(page, FIVE.map((e) => (e.item_id === "it_queued" ? { ...e, went_at: ago(3 * H) } : e)));
    if (!wide(page)) await phone360(page);
    await signIn(page, "/notes/queue");
    const entry = page.getByTestId("queue-entry");
    for (const [i, s] of STATES.entries()) {
      const e = FIVE[i];
      // The whole card is the way in: pressed on its title, on its second block, on its last line.
      const card = page.locator(`li.queue-item[data-item="${e.item_id}"] a.tcard`);
      await card.locator([".tcard-title", ".tcard-about", ".tcard-foot"][i % 3]).click();
      expect(await here(page)).toBe(`/notes/queue?read=${e.item_id}`);
      await expect(entry).toHaveAttribute("data-state", s);
      await expect(entry.locator("h1")).toHaveText(e.title);
      await expect(entry.getByTestId("mark")).toHaveText(WORDS.zh.label[i]);
      if (s === "ready") {
        await expect(entry.locator(".report")).toContainText("编的一份报告：读出来的。");
        await expect(entry.locator(".report h3")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
        await expect(entry.getByTestId("entry-said")).toHaveCount(0);
      } else {
        await expect(entry.getByTestId("entry-said")).toHaveText(SAID[s]);
        await expect(entry.locator(".report")).toHaveCount(0);
      }
      // The first button.
      if (s === "failed") {
        await expect(entry.getByTestId("entry-item")).toHaveClass(/\bbtn\b/);
        await expect(entry.getByTestId("entry-item")).not.toHaveClass(/quiet/);
        await expect(entry.getByTestId("entry-chat")).toHaveCount(0);
        // Nothing to hand to another assistant, nothing to paste back.
        await expect(entry.getByTestId("entry-elsewhere")).toHaveCount(0);
        await expect(entry.getByTestId("entry-paste")).toHaveCount(0);
      } else {
        await expect(entry.getByTestId("entry-chat")).toHaveText("聊聊这一条");
        await expect(entry.getByTestId("entry-chat")).toHaveAttribute("href", `/item/${e.item_id}/chat`);
        await expect(entry.getByTestId("entry-chat")).toHaveClass(/\bbtn\b/);
        await expect(entry.getByTestId("entry-chat")).not.toHaveClass(/quiet/);
        await expect(entry.getByTestId("entry-elsewhere")).toHaveText("复制开场白，去别的助手那边聊");
        await expect(entry.getByTestId("entry-elsewhere")).toHaveClass(/quiet/);
        // Under the conversation the item itself is the second one, as quiet as the opening line.
        await expect(entry.getByTestId("entry-item")).toHaveClass(/quiet/);
      }
      // "Open this item" is there in every state, once, and the item it opens has this entry for its way back.
      await expect(entry.getByTestId("entry-item")).toHaveText(["打开这一条"]);
      await expect(entry.getByTestId("entry-item")).toHaveAttribute("href", `/notes/queue?item=${e.item_id}&from=read`);
      // "Connect an assistant" is the second thing only where nobody reads ahead.
      await expect(entry.getByTestId("entry-connect")).toHaveCount(s === "none" ? 1 : 0);
      if (s === "none") await expect(entry.getByTestId("entry-connect")).toHaveText("接入一个助手");
      // Pasting back only once the user went somewhere.
      await expect(entry.getByTestId("entry-paste")).toHaveCount(e.item_id === "it_queued" ? 1 : 0);
      await expect(entry.getByTestId("entry-remove")).toHaveText("移出队列");
      // From the top: how it stands, the first button, (connect), the second way, (pasting back), leaving the queue.
      const order = [s === "ready" ? null : "entry-said", s === "failed" ? null : "entry-chat", "entry-item", s === "none" ? "entry-connect" : null, s === "failed" ? null : "entry-elsewhere", e.item_id === "it_queued" ? "entry-paste" : null, "entry-remove"].filter(Boolean) as string[];
      const tops: number[] = [];
      for (const id of order) tops.push(await top(page, id));
      expect(tops, `${s}: ${order.join(" < ")}`).toEqual([...tops].sort((a, b) => a - b));
      if (s === "ready") expect((await box(page, '[data-testid="queue-entry"] .report')).y).toBeLessThan(tops[0]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      // Back to the queue: the link at the top on a phone, "Close" in the column on a desk.
      if (wide(page)) {
        await expect(page.locator(`li.queue-item[data-item="${e.item_id}"] a.tcard`)).toHaveAttribute("aria-current", "true");
        await page.getByTestId("panel-close").click();
      } else {
        await expect(page.getByTestId("queue-page")).toHaveCount(0);
        await expect(page.getByTestId("entry-back")).toHaveText("‹ 在等深挖");
        await page.getByTestId("entry-back").click();
      }
      expect(await here(page)).toBe("/notes/queue");
      await expect(page.locator("li.queue-item")).toHaveCount(5);
    }
  });

  test("the words of an entry's page in English", async ({ page, request }) => {
    await resetAtNoon(request, page, { account_lang: "en" });
    await answerQueue(page, FIVE.map((e) => (e.item_id === "it_know" ? { ...e, went_at: ago(3 * H) } : e)));
    await signIn(page, "/notes/queue?read=it_queued");
    const entry = page.getByTestId("queue-entry");
    await expect(entry.getByTestId("entry-said")).toHaveText("Your assistant hasn’t got to this one yet. It reads it on its next visit, and the report shows up here. You don’t have to wait: you can chat about it now.");
    await expect(entry.getByTestId("entry-chat")).toHaveText("Chat about this item");
    await expect(entry.getByTestId("entry-elsewhere")).toHaveText("Copy an opening line for another assistant");
    await expect(entry.getByTestId("entry-remove")).toHaveText("Remove from the queue");
    await page.goto("/notes/queue?read=it_worth");
    await expect(entry.getByTestId("entry-said")).toHaveText("Your assistant is reading this one now. The report shows up here when it’s done. You don’t have to wait: you can chat about it now.");
    await page.goto("/notes/queue?read=it_unavail");
    await expect(entry.getByTestId("entry-said")).toHaveText("We couldn’t read what’s in this item, so it can’t be read ahead for you. Open the item to see what was saved.");
    await expect(entry.getByTestId("entry-item")).toHaveText("Open this item");
    await page.goto("/notes/queue?read=it_know");
    await expect(entry.getByTestId("entry-said")).toHaveText("No assistant is set to read this one ahead for you. You can chat about it yourself now.");
    await expect(entry.getByTestId("entry-connect")).toHaveText("Connect an assistant");
    await expect(entry.getByTestId("entry-paste")).toHaveText("Paste the result back");
    await page.goto("/notes/queue?read=d2_q1");
    await expect(entry.locator(".report h3")).toHaveText(["What it says", "What else was found", "Questions to go on with"]);
    await expect(entry.getByTestId("mark")).toHaveText("Ready");
  });

  test("a core that has no conversation about an item: the first button opens the item itself, whatever the state, and the sentence says nothing about chatting", async ({ page, request }) => {
    await resetAtNoon(request, page, { no_can_chat: true });
    await answerQueue(page, FIVE);
    await signIn(page, "/notes/queue?read=d2_q1");
    const entry = page.getByTestId("queue-entry");
    for (const [id, zh] of [
      ["it_queued", "助手还没读到这一条。它下次来时会先读，读好了这里就有一份报告。"],
      ["it_worth", "助手正在读这一条，读好了这里就有一份报告。"],
      ["it_unavail", SAID.failed],
      ["it_know", "还没有助手会替你先读这一条。打开这一条，自己看。"],
    ] as const) {
      await page.goto(`/notes/queue?read=${id}`);
      await expect(entry.getByTestId("entry-said")).toHaveText(zh);
      await expect(entry.getByTestId("entry-item")).toHaveText("打开这一条");
      await expect(entry.getByTestId("entry-chat")).toHaveCount(0);
    }
    await page.goto("/notes/queue?read=d2_q1");
    await expect(entry.getByTestId("entry-item")).toHaveText("打开这一条");
    await expect(entry.getByTestId("entry-item")).toHaveClass(/\bbtn\b/);
    await expect(entry.getByTestId("entry-chat")).toHaveCount(0);
    await entry.getByTestId("entry-item").click();
    expect(await here(page)).toBe("/notes/queue?item=d2_q1&from=read");
    await expect(page.locator('[data-open-item="d2_q1"]')).toContainText("认领过期之后");
  });

  test("nobody to go to either (no assistant can deep dive): the first button, \"Connect an assistant\" second, and no opening line is offered", async ({ page, request }) => {
    await resetAtNoon(request, page, { no_deep: true });
    await answerQueue(page, [{ ...FIVE[0], deep_read: "none" }]);
    await signIn(page, "/notes/queue?read=it_queued");
    const entry = page.getByTestId("queue-entry");
    await expect(entry).toHaveAttribute("data-state", "none");
    await expect(entry.getByTestId("entry-chat")).toHaveText("聊聊这一条");
    await expect(entry.getByTestId("entry-connect")).toHaveText("接入一个助手");
    await expect(entry.getByTestId("entry-connect")).toHaveAttribute("href", "/assistants/connect");
    await expect(entry.getByTestId("entry-elsewhere")).toHaveCount(0);
    expect(await top(page, "entry-chat")).toBeLessThan(await top(page, "entry-item"));
    expect(await top(page, "entry-item")).toBeLessThan(await top(page, "entry-connect"));
    expect(await top(page, "entry-connect")).toBeLessThan(await top(page, "entry-remove"));
  });

  test("an address of an entry that is not in the queue: one sentence and the way back, not an empty page", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue?read=it_know");
    const entry = page.getByTestId("queue-entry");
    await expect(entry).toHaveAttribute("data-state", "gone");
    await expect(entry).toContainText("这一条已经不在深挖队列里了。");
    await (wide(page) ? page.getByTestId("panel-close") : page.getByTestId("entry-back")).click();
    expect(await here(page)).toBe("/notes/queue");
  });
});

test.describe("web#286: from the queue to starting a deep dive is two presses, as before", () => {
  test("to the item's own conversation: the card, then the first button", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue");
    let presses = 0;
    await page.locator('li.queue-item[data-item="it_queued"] a.tcard').click(); presses++;
    await page.getByTestId("entry-chat").click(); presses++;
    await expect.poll(() => here(page)).toBe("/item/it_queued/chat");
    await expect(page.locator("textarea, [contenteditable]").first()).toBeVisible();
    expect(presses).toBe(2);
  });

  test("to the opening line for another assistant: the card, then the second button; the line is there with nothing more to choose, for the assistant set for deep dives, and the core has written down that the user went once the line is copied", async ({ page, request }) => {
    await reset(request);
    const asked: unknown[] = [];
    const shown: (string | null)[] = [];
    page.on("request", (r) => {
      if (/\/v1\/deep-dive-requests$/.test(r.url())) asked.push(r.postDataJSON());
      if (/\/v1\/deep-dive-requests\/preview\?/.test(r.url())) shown.push(new URL(r.url()).searchParams.get("assistant_id"));
    });
    await signIn(page, "/notes/queue");
    let presses = 0;
    await page.locator('li.queue-item[data-item="it_queued"] a.tcard').click(); presses++;
    // "Open this item" stands between the conversation and the opening line, and is not in the way: still two presses.
    expect(await top(page, "entry-chat")).toBeLessThan(await top(page, "entry-item"));
    expect(await top(page, "entry-item")).toBeLessThan(await top(page, "entry-elsewhere"));
    await page.getByTestId("entry-elsewhere").click(); presses++;
    const sheet = page.getByTestId("dive-elsewhere");
    await expect(sheet.getByTestId("opening-line")).toBeVisible();
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
    expect(presses).toBe(2);
    // The line was shown without the core being told that the user went (web#651).
    expect(shown).toEqual(["as_ashen"]);
    expect(asked).toEqual([]);
    await expect(sheet).toContainText("开场白");
    await expect(sheet).not.toContainText("开场话");
    await expect(sheet.getByTestId("opening-copy")).toHaveText("复制");
    // Another assistant that can: chosen there, and asked again, still without telling.
    await sheet.locator("label.option", { hasText: "阿读" }).getByRole("radio").check();
    await expect.poll(() => shown).toEqual(["as_ashen", "as_adu"]);
    await expect(sheet.getByTestId("opening-line")).toBeVisible();
    expect(asked).toEqual([]);
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => asked).toEqual([{ item_id: "it_queued", assistant_id: "as_adu" }]);
    // Closed: the entry's page says the user went, and pasting back is offered.
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId("entry-paste")).toHaveText("把结果贴回来");
  });

  test("to the report of an entry that was read: one press, the card", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue");
    await page.locator('li.queue-item[data-item="d2_q1"] a.tcard').click();
    await expect(page.getByTestId("queue-entry").locator(".report")).toContainText("文章比较了三种做法");
    // The first button goes on in the conversation; the opening line is the second, quieter one.
    await expect(page.getByTestId("entry-chat")).toHaveAttribute("href", "/item/d2_q1/chat");
    expect(await top(page, "entry-chat")).toBeLessThan(await top(page, "entry-item"));
    expect(await top(page, "entry-item")).toBeLessThan(await top(page, "entry-elsewhere"));
  });
});

// web#651. Looking at the opening line is not going. The dialog shows the core's preview (`previewDeepDive`), which
// writes nothing down; the core is told that the user went (`startDeepDive`) when the line is copied or the assistant
// is opened, with the assistant chosen at that moment, unless the last telling of this opening of the dialog was of
// that same one (web#715).
test.describe("web#651: the core is told that the user went when the line is copied or the assistant opened", () => {
  type Told = { item_id: string; assistant_id?: string };
  /** The entry of `it_queued` beside the queue with the dialog open and its line shown. `told`: every telling; `shown`: every preview, by assistant. */
  const opened = async (page: Page, request: APIRequestContext) => {
    await reset(request);
    const told: Told[] = [];
    const shown: (string | null)[] = [];
    page.on("request", (r) => {
      if (/\/v1\/deep-dive-requests$/.test(r.url())) told.push(r.postDataJSON());
      if (/\/v1\/deep-dive-requests\/preview\?/.test(r.url())) shown.push(new URL(r.url()).searchParams.get("assistant_id"));
    });
    await page.context().route("https://chat.example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-paste")).toHaveCount(0);
    await page.getByTestId("entry-elsewhere").click();
    const sheet = page.getByTestId("dive-elsewhere");
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
    return { sheet, told, shown };
  };
  /** Whether the core holds that the user went with the entry of `it_queued`. */
  const went = async (page: Page) =>
    page.evaluate(async () => {
      const got = await (await fetch("/v1/deep-read-queue", { headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json();
      return got.entries.find((e: { item_id: string }) => e.item_id === "it_queued").went_at !== null;
    });

  test("opened and closed with nothing pressed: the way to open the assistant is there at once, the core is not told, and the entry does not say that the user went", async ({ page, request }) => {
    const { sheet, told, shown } = await opened(page, request);
    await expect(sheet.getByTestId("opening-open")).toBeVisible();
    expect(shown).toEqual(["as_ashen"]);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([]);
    expect(await went(page)).toBe(false);
    await expect(page.getByTestId("entry-paste")).toHaveCount(0);
  });

  // "Copy pressed: the core is told one time, and no second time by a second press" reads the copied line back, and
  // has a file of its own for that, beside this one (web#714). This file does not say the word that would leave
  // the whole of it out of a run on a Mac (web#197), so the other file's name is not written here.

  test("the assistant opened by its button: the core is told one time", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    const [tab] = await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-open").click()]);
    await tab.close();
    await expect.poll(() => told).toEqual([{ item_id: "it_queued", assistant_id: "as_ashen" }]);
    await expect.poll(() => went(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    expect(told).toHaveLength(1);
  });

  test("the line copied and the assistant opened in one opening of the dialog: the core is told one time only", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told.length).toBe(1);
    const [tab] = await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-open").click()]);
    await tab.close();
    await sheet.getByTestId("opening-copy").click();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([{ item_id: "it_queued", assistant_id: "as_ashen" }]);
  });

  // What the assistant attached, where it is an address: following it is going too (排期中枢, web#651 c8122509556).
  for (const attached of ["https://made-up.example/attached", "编的：一段点不了的入口说明"]) {
    const link = attached.startsWith("https://");
    test(`what the assistant attached, ${link ? "an address: followed, the core is told one time, and no second time by Copy after it" : "words that cannot be pressed: nothing to follow, and the core is told nothing"}`, async ({ page, request }) => {
      await reset(request);
      const told: Told[] = [];
      page.on("request", (r) => /\/v1\/deep-dive-requests$/.test(r.url()) && told.push(r.postDataJSON()));
      await page.context().route("https://made-up.example/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
      // The core's own answer, with this as what the assistant attached.
      await page.route(/\/v1\/deep-dive-requests\/preview\?/, async (route) => {
        const answer = await route.fetch();
        await route.fulfill({ response: answer, json: { ...(await answer.json()), entry: attached } });
      });
      await signIn(page, "/notes/queue?read=it_queued");
      await page.getByTestId("entry-elsewhere").click();
      const sheet = page.getByTestId("dive-elsewhere");
      await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
      await expect(sheet).toContainText(attached);
      if (!link) {
        await expect(sheet.getByTestId("opening-entry")).toHaveCount(0);
        await sheet.getByText(attached).click();
        await page.waitForLoadState("networkidle");
        expect(told).toEqual([]);
        expect(await went(page)).toBe(false);
        return;
      }
      const [tab] = await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-entry").click()]);
      await tab.close();
      await expect.poll(() => told).toEqual([{ item_id: "it_queued", assistant_id: "as_ashen" }]);
      await expect.poll(() => went(page)).toBe(true);
      await sheet.getByTestId("opening-copy").click();
      await page.waitForLoadState("networkidle");
      expect(told).toHaveLength(1);
    });
  }

  test("another assistant chosen and then the line copied: choosing tells the core nothing, and it is told of the one chosen when Copy was pressed", async ({ page, request }) => {
    const { sheet, told, shown } = await opened(page, request);
    await sheet.locator("label.option", { hasText: "阿读" }).getByRole("radio").check();
    await expect.poll(() => shown).toEqual(["as_ashen", "as_adu"]);
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([]);
    expect(await went(page)).toBe(false);
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told).toEqual([{ item_id: "it_queued", assistant_id: "as_adu" }]);
    await page.waitForLoadState("networkidle");
    expect(told).toHaveLength(1);
  });

  test("the core refuses the telling because the item has left the user's lists: it says so, and a later press tells again", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    let refuse = true;
    await page.route(/\/v1\/deep-dive-requests$/, (route) => (refuse ? route.fulfill({ status: 404, json: { error: { code: "not_found", message: "编的：这一条不在了。" } } }) : route.fallback()));
    await sheet.getByTestId("opening-copy").click();
    await expect(page.getByText("编的：这一条不在了。")).toBeVisible();
    expect(told).toHaveLength(1);
    expect(await went(page)).toBe(false);
    refuse = false;
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told.length).toBe(2);
    await expect.poll(() => went(page)).toBe(true);
  });

  // web#714 (PR #698 c8131103970). Two things about the preview that no case held. Both are arranged on the fake
  // core's side, not with `page.route`.
  test("the core refuses the preview because the item is gone, 404: the dialog says the core's sentence, with no button to copy and none to open", async ({ page, request }) => {
    await reset(request);
    const told: Told[] = [];
    page.on("request", (r) => /\/v1\/deep-dive-requests$/.test(r.url()) && told.push(r.postDataJSON()));
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-elsewhere")).toBeVisible();
    await page.waitForLoadState("networkidle");
    // The item leaves the core while its entry's page is open.
    expect((await request.post("/__test/thread", { data: { delete_item: "it_queued" } })).ok()).toBe(true);
    const refused = page.waitForResponse((r) => /\/v1\/deep-dive-requests\/preview\?/.test(r.url()));
    await page.getByTestId("entry-elsewhere").click();
    expect((await refused).status()).toBe(404);
    const sheet = page.getByTestId("dive-elsewhere");
    await expect(sheet.getByRole("alert")).toHaveText("没有这个东西。");
    await expect(sheet.getByTestId("opening-line")).toHaveCount(0);
    await expect(sheet.getByTestId("opening-copy")).toHaveCount(0);
    await expect(sheet.getByTestId("opening-open")).toHaveCount(0);
    await expect(sheet.getByTestId("opening-entry")).toHaveCount(0);
    expect(told).toEqual([]);
  });

  test("the preview of the assistant chosen before comes late: it does not take the place of the one chosen after it", async ({ page, request }) => {
    const { sheet, shown } = await opened(page, request);
    const answered: (string | null)[] = [];
    page.on("response", (r) => /\/v1\/deep-dive-requests\/preview\?/.test(r.url()) && answered.push(new URL(r.url()).searchParams.get("assistant_id")));
    const hold = async (ms: number) => expect((await request.post("/__test/delay", { data: { ms } })).ok()).toBe(true);
    const late = page.waitForResponse((r) => /\/v1\/deep-dive-requests\/preview\?/.test(r.url()) && r.url().includes("assistant_id=as_adu"));
    // The fake core holds what comes to it now: the preview of 阿读 is a second and a half on its way.
    await hold(1500);
    await sheet.locator("label.option", { hasText: "阿读" }).getByRole("radio").check();
    await expect.poll(() => shown).toEqual(["as_ashen", "as_adu"]);
    // And what comes after is not held: 阿深, chosen again, is answered at once.
    await hold(0);
    await sheet.locator("label.option", { hasText: "阿深" }).getByRole("radio").check();
    await expect.poll(() => shown).toEqual(["as_ashen", "as_adu", "as_ashen"]);
    await expect(sheet.getByTestId("opening-open")).toHaveText("打开 阿深");
    // The held answer comes, after the one of 阿深, and the page has drawn since.
    await (await late).finished();
    expect(answered).toEqual(["as_ashen", "as_adu"]);
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    await expect(sheet.locator("label.option", { hasText: "阿深" }).getByRole("radio")).toBeChecked();
    await expect(sheet.getByTestId("opening-open")).toHaveText("打开 阿深");
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
  });

  // web#715 (user experience, web#651 c8131174869). Three things of the dialog: the middle button is going too; the
  // core is told again when the assistant chosen is not the one it was told of last, so what it holds is the one gone to;
  // and when the core refuses, "Copied." stays a second and a half before the notice turns to what was refused.
  const ASHEN = { item_id: "it_queued", assistant_id: "as_ashen" };
  const ADU = { item_id: "it_queued", assistant_id: "as_adu" };
  /** Chooses the other assistant and waits for its line: 阿读 has no way to be opened, 阿深 has one. */
  const choose = async (sheet: Locator, name: "阿读" | "阿深") => {
    await sheet.locator("label.option", { hasText: name }).getByRole("radio").check();
    await expect(sheet.getByTestId("opening-open")).toHaveCount(name === "阿深" ? 1 : 0);
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
  };

  test("the assistant opened with the middle button of a mouse: the core is told one time, as by the left button, and nothing by the right one", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a mouse's buttons");
    const { sheet, told } = await opened(page, request);
    const open = sheet.getByTestId("opening-open");
    await open.click({ button: "right" });
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([]);
    const [tab] = await Promise.all([page.context().waitForEvent("page"), open.click({ button: "middle" })]);
    await tab.close();
    await expect.poll(() => told).toEqual([ASHEN]);
    await expect.poll(() => went(page)).toBe(true);
    const [again] = await Promise.all([page.context().waitForEvent("page"), open.click({ button: "middle" })]);
    await again.close();
    await page.waitForLoadState("networkidle");
    expect(told).toHaveLength(1);
  });

  test("the address the assistant attached followed with the middle button of a mouse: the core is told one time", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a mouse's buttons");
    await reset(request);
    const told: Told[] = [];
    page.on("request", (r) => /\/v1\/deep-dive-requests$/.test(r.url()) && told.push(r.postDataJSON()));
    await page.context().route("https://made-up.example/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
    // The core's own answer, with an address as what the assistant attached (as in the case of the left button above).
    await page.route(/\/v1\/deep-dive-requests\/preview\?/, async (route) => {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, json: { ...(await answer.json()), entry: "https://made-up.example/attached" } });
    });
    await signIn(page, "/notes/queue?read=it_queued");
    await page.getByTestId("entry-elsewhere").click();
    const sheet = page.getByTestId("dive-elsewhere");
    const [tab] = await Promise.all([page.context().waitForEvent("page"), sheet.getByTestId("opening-entry").click({ button: "middle" })]);
    await tab.close();
    await expect.poll(() => told).toEqual([ASHEN]);
    await expect.poll(() => went(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    expect(told).toHaveLength(1);
  });

  test("the line copied, another assistant chosen and the line copied again: the core is told a second time, of the one chosen then; and a third time for the first one chosen again", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    const copy = sheet.getByTestId("opening-copy");
    await copy.click();
    await expect.poll(() => told).toEqual([ASHEN]);
    await choose(sheet, "阿读");
    await copy.click();
    await expect.poll(() => told).toEqual([ASHEN, ADU]);
    // The same one again: no telling.
    await copy.click();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU]);
    // Back to the first, which is not the one of the last telling: told again, so the core holds the one gone to last.
    await choose(sheet, "阿深");
    await copy.click();
    await expect.poll(() => told).toEqual([ASHEN, ADU, ASHEN]);
    await copy.click();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU, ASHEN]);
  });

  // The one the core holds is the one the user went to last (user experience, on the pull request of web#715): a
  // press tells when the assistant chosen is not the one of the last telling of this opening of the dialog.
  test("the button that opens the assistant pressed, another chosen and its line copied, the first chosen again and opened: three tellings, the last of the first; opened once more, no fourth", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    const open = async () => (await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-open").click()]))[0].close();
    await open();
    await expect.poll(() => told).toEqual([ASHEN]);
    await choose(sheet, "阿读");
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told).toEqual([ASHEN, ADU]);
    await choose(sheet, "阿深");
    await open();
    await expect.poll(() => told).toEqual([ASHEN, ADU, ASHEN]);
    await open();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU, ASHEN]);
  });

  test("the first assistant opened with the middle button of a mouse, another chosen and its line copied, the first chosen again and opened with the middle button: three tellings, the last of the first", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a mouse's buttons");
    const { sheet, told } = await opened(page, request);
    const middle = async () => (await Promise.all([page.context().waitForEvent("page"), sheet.getByTestId("opening-open").click({ button: "middle" })]))[0].close();
    await middle();
    await expect.poll(() => told).toEqual([ASHEN]);
    await choose(sheet, "阿读");
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told).toEqual([ASHEN, ADU]);
    await choose(sheet, "阿深");
    await middle();
    await expect.poll(() => told).toEqual([ASHEN, ADU, ASHEN]);
    await middle();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU, ASHEN]);
  });

  test("the address attached followed for one assistant, for another, and for the first chosen again: three tellings, the last of the first; followed once more and the line copied, no fourth", async ({ page, request }) => {
    await reset(request);
    const told: Told[] = [];
    page.on("request", (r) => /\/v1\/deep-dive-requests$/.test(r.url()) && told.push(r.postDataJSON()));
    await page.context().route("https://made-up.example/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
    // The core's own answer for each assistant, with an address as what it attached.
    await page.route(/\/v1\/deep-dive-requests\/preview\?/, async (route) => {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, json: { ...(await answer.json()), entry: "https://made-up.example/attached" } });
    });
    await signIn(page, "/notes/queue?read=it_queued");
    await page.getByTestId("entry-elsewhere").click();
    const sheet = page.getByTestId("dive-elsewhere");
    const follow = async () => (await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-entry").click()]))[0].close();
    await follow();
    await expect.poll(() => told).toEqual([ASHEN]);
    await choose(sheet, "阿读");
    await follow();
    await expect.poll(() => told).toEqual([ASHEN, ADU]);
    await choose(sheet, "阿深");
    await follow();
    await expect.poll(() => told).toEqual([ASHEN, ADU, ASHEN]);
    await follow();
    await sheet.getByTestId("opening-copy").click();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU, ASHEN]);
  });

  test("the telling of another assistant refused by the core: the last telling is the first one's still, so the first chosen again tells nothing, and the other, pressed again, is told of again", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    const copy = sheet.getByTestId("opening-copy");
    await copy.click();
    await expect.poll(() => told).toEqual([ASHEN]);
    let refuse = true;
    await page.route(/\/v1\/deep-dive-requests$/, (route) => (refuse ? route.fulfill({ status: 409, json: { error: { code: "conflict", message: "编的：这只助手现在不能深挖。" } } }) : route.fallback()));
    await choose(sheet, "阿读");
    const refused = page.waitForResponse((r) => /\/v1\/deep-dive-requests$/.test(r.url()));
    await copy.click();
    expect((await refused).status()).toBe(409);
    await expect(page.getByText("编的：这只助手现在不能深挖。")).toBeVisible();
    expect(told).toEqual([ASHEN, ADU]);
    refuse = false;
    // The core holds the first one still: gone to again, there is nothing to tell.
    await choose(sheet, "阿深");
    await copy.click();
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN, ADU]);
    await choose(sheet, "阿读");
    await copy.click();
    await expect.poll(() => told).toEqual([ASHEN, ADU, ADU]);
  });

  test("the line copied and another assistant chosen with nothing pressed after it: the core was told one time, of the first", async ({ page, request }) => {
    const { sheet, told } = await opened(page, request);
    await sheet.getByTestId("opening-copy").click();
    await expect.poll(() => told).toEqual([ASHEN]);
    await choose(sheet, "阿读");
    await choose(sheet, "阿深");
    await page.waitForLoadState("networkidle");
    expect(told).toEqual([ASHEN]);
  });

  /** From now on, every sentence the notice says, with the page's time when it came to stand there. */
  const watchSaid = (page: Page) =>
    page.evaluate(() => {
      const seen: { text: string; at: number }[] = ((window as unknown as { saidSeen: { text: string; at: number }[] }).saidSeen = []);
      const look = () => {
        const text = document.querySelector('[data-testid="said"]')?.textContent?.trim() ?? "";
        if (text && seen[seen.length - 1]?.text !== text) seen.push({ text, at: performance.now() });
      };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
      look();
    });
  /** What `watchSaid` saw, and when the core's answer to the telling had come whole, on the same clock. */
  const saidSeen = (page: Page) =>
    page.evaluate(() => ({
      seen: (window as unknown as { saidSeen: { text: string; at: number }[] }).saidSeen,
      answered: (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((e) => /\/v1\/deep-dive-requests$/.test(e.name)).map((e) => e.responseEnd),
    }));
  /** The dialog open on `it_queued`, the notice watched, and the item gone from the core: the telling will be refused, 404. */
  const openedOnGone = async (page: Page, request: APIRequestContext) => {
    const { sheet, told } = await opened(page, request);
    await page.waitForLoadState("networkidle");
    await watchSaid(page);
    expect((await request.post("/__test/thread", { data: { delete_item: "it_queued" } })).ok()).toBe(true);
    return { sheet, told };
  };

  test("the core refuses the telling at once: Copied. stays a second and a half, and then the notice says what the core refused", async ({ page, request }) => {
    const { sheet, told } = await openedOnGone(page, request);
    const refused = page.waitForResponse((r) => /\/v1\/deep-dive-requests$/.test(r.url()));
    await sheet.getByTestId("opening-copy").click();
    expect((await refused).status()).toBe(404);
    await expect(page.getByTestId("said")).toHaveText("没有这个东西。");
    const { seen, answered } = await saidSeen(page);
    expect(seen.map((s) => s.text)).toEqual(["已复制。", "没有这个东西。"]);
    expect(answered).toHaveLength(1);
    // The answer was there long before the second and a half was over.
    expect(answered[0] - seen[0].at, `the answer came ${answered[0] - seen[0].at} ms after Copied.`).toBeLessThan(1000);
    // A second and a half between the two sentences as they came to stand on the page (10 ms for the drawing of each).
    const stayed = seen[1].at - seen[0].at;
    expect(stayed, `Copied. stayed ${stayed} ms`).toBeGreaterThanOrEqual(1490);
    expect(stayed, `Copied. stayed ${stayed} ms`).toBeLessThan(2500);
    expect(told).toHaveLength(1);
  });

  test("the core refuses the telling after more than a second and a half: the notice says what it refused as the answer comes, with no more waiting", async ({ page, request }) => {
    const { sheet, told } = await openedOnGone(page, request);
    // The fake core holds what comes to it for two seconds.
    expect((await request.post("/__test/delay", { data: { ms: 2000 } })).ok()).toBe(true);
    const refused = page.waitForResponse((r) => /\/v1\/deep-dive-requests$/.test(r.url()));
    await sheet.getByTestId("opening-copy").click();
    await expect(page.getByTestId("said")).toHaveText("已复制。");
    expect((await refused).status()).toBe(404);
    await expect(page.getByTestId("said")).toHaveText("没有这个东西。");
    expect((await request.post("/__test/delay", { data: { ms: 0 } })).ok()).toBe(true);
    const { seen, answered } = await saidSeen(page);
    expect(seen.map((s) => s.text)).toEqual(["已复制。", "没有这个东西。"]);
    expect(answered).toHaveLength(1);
    expect(answered[0] - seen[0].at, `the answer came ${answered[0] - seen[0].at} ms after Copied.`).toBeGreaterThan(1500);
    const after = seen[1].at - answered[0];
    expect(after, `the refusal was said ${after} ms after the answer`).toBeLessThan(500);
    expect(told).toHaveLength(1);
  });

  // web#741 (from the look at web PR #734 afterwards). Three places of the second and a half that no case held. The
  // page's clock stands still in these and is put forward by hand, so no time of the machine's is in what is read.
  /** The dialog open on `it_queued` with the page's clock standing still. */
  const openedStill = async (page: Page, request: APIRequestContext) => {
    await page.clock.install();
    const got = await opened(page, request);
    await page.waitForLoadState("networkidle");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
    return got;
  };
  const gone = async (request: APIRequestContext) => expect((await request.post("/__test/thread", { data: { delete_item: "it_queued" } })).ok()).toBe(true);
  const refusals = (page: Page) => {
    const got: number[] = [];
    page.on("response", (r) => void (/\/v1\/deep-dive-requests$/.test(r.url()) && got.push(r.status())));
    return got;
  };

  test("Copy pressed, refused, and pressed again before the second and a half is over: the second and a half is counted from the second Copied., and what the core refused is said when that is over", async ({ page, request }) => {
    const { sheet } = await openedStill(page, request);
    await gone(request);
    const refused = refusals(page);
    const copy = sheet.getByTestId("opening-copy");
    const said = page.getByTestId("said");
    await copy.click();
    await expect.poll(() => refused).toEqual([404]);
    await expect(said).toHaveText("已复制。");
    await page.clock.runFor(1100);
    await expect(said).toHaveText("已复制。");
    await copy.click();
    await expect.poll(() => refused).toEqual([404, 404]);
    // 1.55 seconds after the first Copied., 0.45 after the second: the first one's time is over, the second one's is not.
    await page.clock.runFor(450);
    await expect(said).toHaveText("已复制。");
    // 1.45 seconds after the second.
    await page.clock.runFor(1000);
    await expect(said).toHaveText("已复制。");
    // 1.55 seconds after the second.
    await page.clock.runFor(100);
    await expect(said).toHaveText("没有这个东西。");
  });

  test("the assistant opened with Copy never pressed, and the core refuses the telling: what it refused is said at once, with no second and a half", async ({ page, request }) => {
    const { sheet } = await openedStill(page, request);
    await gone(request);
    const refused = refusals(page);
    const [tab] = await Promise.all([page.waitForEvent("popup"), sheet.getByTestId("opening-open").click()]);
    await tab.close();
    await expect.poll(() => refused).toEqual([404]);
    // The clock is put forward by what the page needs to draw, and by nothing like a second and a half.
    await page.clock.runFor(200);
    await expect(page.getByTestId("said")).toHaveText("没有这个东西。");
  });

  test("Copy pressed and the core takes the telling: the page shows that the user went at once, not a second and a half later", async ({ page, request }) => {
    const { sheet, told } = await openedStill(page, request);
    await expect(page.getByTestId("entry-paste")).toHaveCount(0);
    const taken = page.waitForResponse((r) => /\/v1\/deep-dive-requests$/.test(r.url()));
    await sheet.getByTestId("opening-copy").click();
    expect((await taken).status()).toBeLessThan(300);
    // The page reads the queue again and draws it: a fifth of a second of its clock at a time, three times at most.
    for (let i = 0; i < 3 && !(await page.getByTestId("entry-paste").count()); i++) {
      await page.clock.runFor(200);
      await page.waitForLoadState("networkidle");
    }
    await expect(page.getByTestId("entry-paste")).toHaveCount(1);
    expect(told).toHaveLength(1);
  });
});

// cto, web#286 c8105686554: three ways that must not get longer, counted here press by press.
test.describe("web#286: the item, its entry of the queue and another assistant are a press or two apart", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`from an item to the opening line for another assistant: two presses, and the item is not put in the queue (${lang})`, async ({ page, request }) => {
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      await oneItem(page);
      const asked: unknown[] = [];
      const queued: string[] = [];
      const answers: { opening_line: string; open_url: string | null }[] = [];
      // What is shown is the core's preview (web#651); the core is told that the user went by the press on "Copy", once.
      const shown: (string | null)[] = [];
      page.on("response", async (r) => /\/v1\/deep-dive-requests\/preview\?/.test(r.url()) && (shown.push(new URL(r.url()).searchParams.get("assistant_id")), answers.push(await r.json())));
      page.on("request", (r) => {
        if (/\/v1\/deep-dive-requests$/.test(r.url())) asked.push(r.postDataJSON());
        if (/\/v1\/deep-read-queue\/it_one$/.test(r.url())) queued.push(r.method());
      });
      await signIn(page, "/item/it_one");
      let presses = 0;
      const way = page.locator('[data-open-item="it_one"]').getByTestId("item-elsewhere");
      await expect(way).toHaveText(lang === "zh" ? "复制开场白，去别的助手那边聊" : "Copy an opening line for another assistant");
      await expect(way).toHaveClass(/quiet/);
      // Nothing was asked of the core before it is pressed.
      expect(asked).toEqual([]);
      await way.click(); presses++;
      const sheet = page.getByTestId("dive-elsewhere");
      await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
      await sheet.getByTestId("opening-copy").click(); presses++;
      expect(presses).toBe(2);
      // The way it went before (main's "Start a deep dive"): the assistant set for deep dives, to be changed there;
      // one that can be opened is opened with the line filled in, and for one that cannot the line is copied.
      expect(asked).toEqual([{ item_id: "it_one", assistant_id: "as_ashen" }]);
      const opens = sheet.locator('a.btn[target="_blank"]');
      for (const [i, name] of ["阿深", "阿读"].entries()) {
        if (i > 0) {
          await sheet.locator("label.option", { hasText: name }).getByRole("radio").check();
          await expect.poll(() => shown).toEqual(["as_ashen", "as_adu"]);
          expect(asked).toHaveLength(1);
        }
        await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
        await expect.poll(() => answers.length).toBe(i + 1);
        const got = answers[i];
        await expect(sheet.getByTestId("opening-line")).toHaveText(got.opening_line);
        const line = (await sheet.getByTestId("opening-line").textContent())!;
        expect(line).toBe(got.opening_line);
        if (got.open_url) {
          await expect(opens).toHaveCount(1);
          await expect(opens).toHaveAttribute("href", got.open_url);
          expect(got.open_url).toContain(encodeURIComponent(line));
        } else await expect(opens).toHaveCount(0);
      }
      // Both kinds were seen: one that is opened, one that is copied for.
      expect(answers.map((a) => !!a.open_url).sort()).toEqual([false, true]);
      // Not in the queue: nothing was put there, the button still says "Deep dive".
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      expect(queued).toEqual([]);
      expect((await state(request)).counts.queue).toBe(0);
      await expect(page.locator('[data-open-item="it_one"] [data-act="deep_dive"]')).toHaveText(lang === "zh" ? "深挖" : "Deep dive");
    });
  }

  test("on an item's own page the way to another assistant is under the way into its conversation", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "the item's own page");
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    await expect(page.getByTestId("chat-open")).toBeVisible();
    expect(await top(page, "chat-open")).toBeLessThan(await top(page, "item-elsewhere"));
    expect((await box(page, '[data-testid="item-elsewhere"]')).x).toBe((await box(page, '[data-testid="chat-open"]')).x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test("an account with no assistant that can deep dive has no way to another assistant on an item; \"Deep dive\" is there as ever", async ({ page, request }) => {
    await reset(request, { no_deep: true });
    await oneItem(page);
    await signIn(page, "/item/it_one");
    await expect(page.locator('[data-open-item="it_one"] [data-act="deep_dive"]')).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("item-elsewhere")).toHaveCount(0);
  });

  // On a desk every press is a real one (web#656): the card in Today's list, "Deep dive", the card once more (the
  // column beside the list goes on once the item is queued, web#650), then "In the deep-dive queue": four. On a phone
  // the press on a card brings up the card of the item, which closes when the item is queued, so the item's own page
  // is where the two presses are counted: it is come to by its address, which is counted as the press that opens it.
  test("from an item to its entry of the queue: Deep dive, then \"In the deep-dive queue\" — two presses on the item; on a desk four in all, each one pressed; on a phone three, the first one the item's address", async ({ page, request }) => {
    await reset(request);
    // Two items, the other one the newer: on a desk the column opens that one by itself, so the press on this
    // one's card is what opens it; and with another one left, the queued item's card stays where it was.
    expect((await page.request.post("/__test/today-items", { data: { items: [
      { id: "it_other", title: "编的另一条", url: "https://made-up.example/other", age_ms: 1 * H, analysis: { verdict: "good_to_know", summary: "编的另一句概述。" } },
      { id: "it_one", title: "编的一条：值得深挖的", url: "https://made-up.example/one", age_ms: 2 * H, analysis: { verdict: "worth_deep_dive", summary: "编的一句概述。" } },
    ] } })).ok()).toBe(true);
    if (wide(page)) {
      await signIn(page, "/");
      await expect(page.locator('[data-open-item="it_other"]')).toHaveCount(1);
      await page.locator('li.today-row[data-item="it_one"] a.tcard').click();
      await expect(page.locator('[data-open-item="it_one"]')).toHaveCount(1);
    } else await signIn(page, "/item/it_one");
    let presses = 1;
    const dive = page.locator('[data-open-item="it_one"] [data-act="deep_dive"]');
    await dive.click(); presses++;
    if (await openedAgain(page, "it_one", false)) presses++;
    await expect(dive).toHaveText("已在深挖队列");
    await dive.click(); presses++;
    expect(presses).toBe(wide(page) ? 4 : 3);
    expect(await here(page)).toBe("/notes/queue?read=it_one");
    const entry = page.getByTestId("queue-entry");
    await expect(entry).toHaveAttribute("data-read", "it_one");
    await expect(entry.locator("h1")).toHaveText("编的一条：值得深挖的");
  });

  test("\"In the deep-dive queue\" is the same wherever the three buttons stand: a link to the entry, on the faint ground, the same words", async ({ page, request }) => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    const before = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await openedAgain(page);
    const queued = page.locator('[data-act="deep_dive"][data-queued]');
    await expect(queued.first()).toHaveText("已在深挖队列");
    // The button says so before the core has it; the phone goes to another address next (web#664).
    await expect.poll(async () => (await state(request)).counts.queue).toBe(before + 1);
    if (!wide(page)) {
      // The card that comes up for it from Today.
      // (Its address: in the queue the item is under "handled" on Today, which is folded.)
      await page.goto("/?item=it_one");
      await expect(page.getByTestId("item-sheet")).toBeVisible();
    }
    for (const b of await queued.all()) {
      expect(await b.evaluate((n) => n.tagName)).toBe("A");
      await expect(b).toHaveAttribute("href", "/notes/queue?read=it_one");
      await expect(b).toHaveClass(/\bbtn\b/);
      await expect(b).toHaveClass(/\bquiet\b/);
      await expect(b).toHaveText("已在深挖队列");
    }
    expect(await queued.count()).toBeGreaterThanOrEqual(1);
    if (!wide(page)) {
      await page.getByTestId("item-sheet").locator('[data-act="deep_dive"]').click();
      expect(await here(page)).toBe("/notes/queue?read=it_one");
      await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-read", "it_one");
    }
  });

  test("from a card of the queue to the item and back: \"Open this item\", and the way back at the top of the item is the entry's page, not Today and not the list", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue");
    await page.locator('li.queue-item[data-item="it_queued"] a.tcard').click();
    const entry = page.getByTestId("queue-entry");
    // With a conversation the item is the second button; pressed, the item is open.
    await expect(entry.getByTestId("entry-chat")).toBeVisible();
    await entry.getByTestId("entry-item").click();
    expect(await here(page)).toBe("/notes/queue?item=it_queued&from=read");
    await expect(page.locator('[data-open-item="it_queued"]')).toBeVisible();
    if (wide(page)) {
      // Beside the queue: its card stays marked, and "Close" is back at the entry; Escape from the item too.
      await expect(page.locator('li.queue-item[data-item="it_queued"] a.tcard')).toHaveAttribute("aria-current", "true");
      await page.getByTestId("panel-close").click();
      expect(await here(page)).toBe("/notes/queue?read=it_queued");
      await expect(entry).toHaveAttribute("data-read", "it_queued");
      await entry.getByTestId("entry-item").click();
      await expect(page.locator('[data-open-item="it_queued"]')).toBeVisible();
      await page.keyboard.press("Escape");
      await expect.poll(() => here(page)).toBe("/notes/queue?read=it_queued");
    } else {
      const back = page.locator('[data-open-item="it_queued"] a.back');
      await expect(back).toHaveText("‹ 在等深挖");
      await back.click();
      expect(await here(page)).toBe("/notes/queue?read=it_queued");
      await expect(entry).toHaveAttribute("data-read", "it_queued");
      // And from the entry, back to the queue as before.
      await page.getByTestId("entry-back").click();
      expect(await here(page)).toBe("/notes/queue");
    }
  });

  test("an item opened from the queue's old address (no entry named) still goes back to the queue", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue?item=it_queued");
    await expect(page.locator('[data-open-item="it_queued"]')).toBeVisible();
    await (wide(page) ? page.getByTestId("panel-close") : page.locator('[data-open-item="it_queued"] a.back')).click();
    expect(await here(page)).toBe("/notes/queue");
  });
});

test.describe("web#286: leaving the queue, and pasting a result back, are on the entry's page", () => {
  test("\"Remove from the queue\" is the last thing on the page, also under a report: back at the queue without the entry, said with Undo, and Undo puts it back", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue?read=d2_q1");
    const remove = page.getByTestId("entry-remove");
    await expect(remove).toHaveText("移出队列");
    expect(await top(page, "entry-remove")).toBeGreaterThan((await box(page, '[data-testid="queue-entry"] .report')).y);
    await remove.click();
    await expect.poll(() => here(page)).toBe("/notes/queue");
    await expect(saidSentence(page)).toHaveText("已移出队列。");
    await expect(page.locator(".said button")).toHaveText(["撤销"]);
    await expect(page.locator("li.queue-item")).toHaveCount(2);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    expect((await state(request)).counts.queue).toBe(2);
    await page.locator(".said button").click();
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(1);
  });

  test("pasting a result back, once the user went: the form opens with the entry's title, and the note it saves is opened", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue?read=d2_q1");
    await page.getByTestId("entry-paste").click();
    const form = page.getByRole("dialog");
    await expect(form.locator('input[type="text"]')).toHaveValue("认领过期之后：重放安全的三种做法");
    await form.locator("textarea").fill("编的一段贴回来的结果。");
    await form.getByRole("button", { name: "保存" }).or(form.locator('button[type="submit"]')).first().click();
    await expect.poll(() => here(page)).toMatch(/^\/notes\/[^/?]+$/);
    await expect(page.locator("body")).toContainText("编的一段贴回来的结果。");
  });
});

// cto, web#286 c8104780700: what a card says besides its title is one `GET /v1/items/{id}` an entry. A long queue
// sends at most four of them at the same time, and only for the cards that are on the screen.
test.describe("web#286: a long queue reads its items a few at a time, and only those looked at", () => {
  const N = 12;
  const ids = Array.from({ length: N }, (_, n) => `q${n}`);
  /** Twelve made-up items, and the queue answered with one entry each. */
  const twelve = async (page: Page, request: Parameters<typeof reset>[0]) => {
    await resetAtNoon(request, page);
    const items = ids.map((id, n) => ({ id, title: `编的第 ${n + 1} 条`, url: `https://made-up.example/${id}`, age_ms: (n + 1) * H, analysis: { verdict: "worth_deep_dive", summary: `编的概述 ${n + 1}。` } }));
    expect((await page.request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
    await answerQueue(page, ids.map((id, n) => ({ item_id: id, title: `编的第 ${n + 1} 条`, added_at: ago((n + 1) * H), deep_read: "waiting" })));
  };
  const idOf = (url: string) => new URL(url).pathname.split("/").pop()!;

  test("at most four items are read at the same time, however many cards are on the screen; all of them are read in the end", async ({ page, request }) => {
    await twelve(page, request);
    // High enough for the twelve cards to be on the screen at once.
    await page.setViewportSize({ width: wide(page) ? 1280 : 360, height: 2600 });
    let under = 0, most = 0;
    const read: string[] = [];
    await page.route(/\/v1\/items\/q\d+$/, async (route) => {
      under++;
      most = Math.max(most, under);
      read.push(idOf(route.request().url()));
      // Slow enough for the ones behind to pile up, were they sent.
      await new Promise((r) => setTimeout(r, 250));
      const answer = await route.fetch();
      under--;
      await route.fulfill({ response: answer });
    });
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(N);
    await expect(page.locator('li.queue-item .tcard-about[data-second="summary"]')).toHaveCount(N);
    expect(most).toBe(4);
    expect([...read].sort()).toEqual([...ids].sort());
    // Each once.
    expect(new Set(read).size).toBe(N);
  });

  test("only the cards on the screen have their item read; one scrolled to is read then, and the others hold their place meanwhile", async ({ page, request }) => {
    await twelve(page, request);
    if (!wide(page)) await phone360(page);
    const read: string[] = [];
    page.on("request", (r) => /\/v1\/items\/q\d+$/.test(r.url()) && read.push(idOf(r.url())));
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(N);
    await page.waitForLoadState("networkidle");
    const onScreen = await page.locator("li.queue-item").evaluateAll((els) =>
      els.filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map((el) => (el as HTMLElement).dataset.item!));
    expect(onScreen.length).toBeGreaterThan(0);
    expect(onScreen.length).toBeLessThan(N);
    expect([...read].sort()).toEqual([...onScreen].sort());
    expect(read).not.toContain("q11");
    // A card that was not on the screen yet holds the place of its two lines.
    await expect(page.locator('li.queue-item[data-item="q11"] .tcard-about')).toHaveAttribute("data-second", "wait");
    await page.locator('li.queue-item[data-item="q11"]').scrollIntoViewIfNeeded();
    await expect(page.locator('li.queue-item[data-item="q11"] .tcard-about')).toHaveAttribute("data-second", "summary");
    expect(read).toContain("q11");
    expect(new Set(read).size).toBe(read.length);
  });
});

// User experience, web PR #644 c8104973953: on a desk the small line at the foot of the queue lay behind the row at the
// foot of the screen in the picture of the first screen. Scrolled to the end it is whole above that row.
test("scrolled to its end, the queue's last line is whole above the row at the foot of the screen", async ({ page, request }) => {
  await resetAtNoon(request, page);
  await answerQueue(page, FIVE);
  if (!wide(page)) await phone360(page);
  await signIn(page, "/notes/queue");
  const line = page.getByTestId("queue-idle");
  await expect(line).toBeVisible();
  await line.evaluate((el) => {
    // Whatever scrolls it: the page on a phone, the list's column on a desk.
    for (let up: Element | null = el; up; up = up.parentElement) up.scrollTop = up.scrollHeight;
    scrollTo(0, document.documentElement.scrollHeight);
  });
  const said = (await line.boundingBox())!;
  const row = (await page.locator("nav.nav").boundingBox())!;
  expect(said.y).toBeGreaterThanOrEqual(0);
  expect(said.y + said.height, "the line ends above the row").toBeLessThanOrEqual(row.y);
});

// cto, web#286 c8104780700: beside the queue the entry is not a dialog (the queue stays in use); it is a region with
// a name, and the keyboard goes into it when it is opened and back where it was when it is closed.
test.describe("web#286: on a wide screen the entry beside the queue is a named region, and the keyboard follows it", () => {
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await resetAtNoon(request, page);
    await answerQueue(page, FIVE);
  });
  const entry = (page: Page) => page.getByTestId("queue-entry");
  const cardOf = (page: Page, id: string) => page.locator(`li.queue-item[data-item="${id}"] a.tcard`);

  test("it is a region named by the entry's title, not a dialog", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(entry(page)).toHaveAttribute("role", "region");
    await expect(entry(page)).toHaveAttribute("aria-label", FIVE[0].title);
    await expect(page.getByRole("region", { name: FIVE[0].title })).toHaveCount(1);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("opened by a press on its card, the region has the keyboard; \"Close\" puts the keyboard back on that card", async ({ page }) => {
    await signIn(page, "/notes/queue");
    await cardOf(page, "it_worth").click();
    await expect(entry(page)).toHaveAttribute("data-read", "it_worth");
    await expect(entry(page)).toBeFocused();
    await page.getByTestId("panel-close").click();
    expect(await here(page)).toBe("/notes/queue");
    await expect(cardOf(page, "it_worth")).toBeFocused();
  });

  test("opened with Enter on its card, the region has the keyboard; Escape puts the keyboard back on that card", async ({ page }) => {
    await signIn(page, "/notes/queue");
    await cardOf(page, "d2_q1").focus();
    await page.keyboard.press("Enter");
    await expect(entry(page)).toHaveAttribute("data-read", "d2_q1");
    await expect(entry(page)).toBeFocused();
    await page.keyboard.press("Escape");
    expect(await here(page)).toBe("/notes/queue");
    await expect(cardOf(page, "d2_q1")).toBeFocused();
  });

  test("reached with the up and down keys, or by its address, the keyboard stays where it is: in the list, or nowhere", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(entry(page)).toHaveAttribute("data-read", "it_queued");
    await expect(entry(page).getByTestId("entry-remove")).toBeVisible();
    await expect(entry(page)).not.toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(entry(page)).toHaveAttribute("data-read", "it_worth");
    await expect(entry(page).getByTestId("entry-remove")).toBeVisible();
    await expect(cardOf(page, "it_worth")).toBeFocused();
  });
});

// web#655 (found in the review of web PR #644): closing an entry's page whose card is not in the list any more left
// the keyboard on `<body>`; the page of an entry that is not in the queue had neither a role nor a name; and an entry
// taken out somewhere else stood on the page until it was loaded again.
/** The page goes behind another app and comes back, as the browser tells it. */
async function comeBack(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }
}
const GONE = "这一条已经不在深挖队列里了。";
const onBody = (page: Page) => page.evaluate(() => document.activeElement === document.body || document.activeElement === null);

test.describe("web#655: on a wide screen, an entry's page closed with its card gone leaves the keyboard on the queue's title, not on <body>", () => {
  test.beforeEach(async ({ request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
  });
  const entry = (page: Page) => page.getByTestId("queue-entry");
  const title = (page: Page) => page.locator('[data-testid="queue-page"] .page-title h1');

  test("Remove from the queue, in the entry beside the queue: the card is gone, and the keyboard is on the queue's title", async ({ page }) => {
    await signIn(page, "/notes/queue");
    await page.locator('li.queue-item[data-item="d2_q1"] a.tcard').click();
    await expect(entry(page)).toBeFocused();
    await page.getByTestId("entry-remove").click();
    await expect.poll(() => here(page)).toBe("/notes/queue");
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(page.locator("li.queue-item")).toHaveCount(2);
    await expect(title(page)).toHaveText("在等深挖");
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
    // From the title, Tab goes on into the list: the first card that is left.
    await page.keyboard.press("Tab");
    await expect(page.locator("li.queue-item a.tcard").first()).toBeFocused();
  });

  // web#706. Since the list notes the card that holds the keyboard whichever read finds it gone, the case above holds
  // without the word the entry's page leaves as it goes ("this entry left"): the card would take the keyboard back,
  // the queue be read again, and the list give it to the title. What that word is for is the time in between, so it
  // is looked at here: the queue's read is held back, and the keyboard is on the title while the card still stands.
  test("Remove from the queue, in the entry beside the queue, while the queue is slow to be read again: the keyboard is on the queue's title before the card goes", async ({ page }) => {
    await signIn(page, "/notes/queue");
    await page.locator('li.queue-item[data-item="d2_q1"] a.tcard').click();
    await expect(entry(page)).toBeFocused();
    let begun = false;
    let through = () => {};
    const let_through = new Promise<void>((done) => (through = done));
    await page.route("**/v1/deep-read-queue", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      begun = true;
      await new Promise((done) => setTimeout(done, 1500));
      await route.fallback().catch(() => undefined);
      through();
    });
    await page.getByTestId("entry-remove").click();
    // Where the read is not put before this (web#723), the case says so in the time a sentence is given, and does not wait out its own.
    await expect.poll(() => begun, { message: "the queue's read after the press did not come to where this case holds it back" }).toBe(true);
    await expect.poll(() => here(page)).toBe("/notes/queue");
    await page.waitForTimeout(300);
    // Looked at once, not waited for: the card is on the page still, and the keyboard is not on it.
    expect(await page.locator('li.queue-item[data-item="d2_q1"]').count()).toBe(1);
    expect(await page.evaluate(() => document.activeElement?.matches('[data-testid="queue-page"] .page-title h1') === true)).toBe(true);
    await let_through;
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("the page of an entry that is not in the queue is a region named by its sentence, as an entry's page is one named by its title", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(entry(page)).toHaveAttribute("role", "region");
    await expect(page.getByRole("region", { name: GONE })).toHaveCount(1);
    await expect(page.getByRole("region", { name: GONE })).toHaveAttribute("data-testid", "queue-entry");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("Close, on the page of an entry that is not in the queue: the keyboard is on the queue's title", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await page.getByTestId("panel-close").click();
    expect(await here(page)).toBe("/notes/queue");
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("Escape, on the page of an entry that is not in the queue: the keyboard is on the queue's title", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await page.getByTestId("panel-close").focus();
    await page.keyboard.press("Escape");
    expect(await here(page)).toBe("/notes/queue");
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });
});

test.describe("web#655: an entry taken out of the queue somewhere else is gone from the page when the page comes back to the front", () => {
  /** The reads of the queue the page makes from here on. */
  const queueReads = (page: Page) => {
    const seen: string[] = [];
    page.on("request", (r) => r.method() === "GET" && new URL(r.url()).pathname === "/v1/deep-read-queue" && seen.push(r.url()));
    return seen;
  };

  test("the queue's page: the card is gone after the coming back, with one read of the queue; a coming back that finds nothing new changes nothing", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await request.post("/__test/thread", { data: { delete_item: "d2_q1" } });
    const reads = queueReads(page);
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(page.locator("li.queue-item")).toHaveCount(2);
    expect(reads).toHaveLength(1);
    await comeBack(page);
    await expect.poll(() => reads.length).toBe(2);
    await expect(page.locator("li.queue-item")).toHaveCount(2);
  });

  test("an entry's page: after the coming back it says that the entry is not in the queue any more, and beside the queue its card is gone too", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue?read=d2_q1");
    const entry = page.getByTestId("queue-entry");
    await expect(entry).toHaveAttribute("data-state", "ready");
    await request.post("/__test/thread", { data: { delete_item: "d2_q1" } });
    const reads = queueReads(page);
    await comeBack(page);
    await expect(entry).toHaveAttribute("data-state", "gone");
    await expect(entry).toContainText(GONE);
    if (wide(page)) await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    // One read for the page, and beside the queue one for the list: each asks for itself.
    await expect.poll(() => reads.length).toBe(wide(page) ? 2 : 1);
  });
});

// web#660 (found in the look at web PR #658 after it was merged): the quiet read of the queue at a coming back takes
// off the page whatever is not in the queue any more, and what was taken off may be what had the keyboard: a button of
// the entry's page (the usual way: the opening line was copied there, the other assistant saved its note, the item
// left the queue, and the person comes back to this tab), or the entry's card in the list. The keyboard was left on
// `<body>`. It goes to the page that says the entry is not in the queue any more, and from a card to the queue's
// title. What had the keyboard and is still there keeps it. And the coming back reads the queue, not every item.
test.describe("web#660: after a coming back that takes an entry off the page, the keyboard is not left on <body>", () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  const entry = (page: Page) => page.getByTestId("queue-entry");
  const title = (page: Page) => page.locator('[data-testid="queue-page"] .page-title h1');
  const card = (page: Page, id: string) => page.locator(`li.queue-item[data-item="${id}"] a.tcard`);
  const takenOut = async (request: APIRequestContext, id: string) => expect((await request.post("/__test/thread", { data: { delete_item: id } })).ok()).toBe(true);
  /** What gives the keyboard runs after the page is drawn: it has run by now. (Read at once, the keyboard was looked at before it could have been given: web#705.) */
  const drawn = (page: Page) => page.waitForTimeout(300);
  /** The queue as the page's own credential may change it: an entry out (the item stays), or in again. */
  const queueSays = (page: Page, method: "PUT" | "DELETE", id: string) =>
    page.evaluate(async ([method, id]) => (await fetch(`/v1/deep-read-queue/${id}`, { method, headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).status, [method, id] as const);

  test("the keyboard on a button of the entry's page, the entry taken out elsewhere: after the coming back it is on the page that says so", async ({ page, request }) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await entry(page).getByTestId("entry-remove").focus();
    await expect(entry(page).getByTestId("entry-remove")).toBeFocused();
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(entry(page)).toContainText(GONE);
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
    // The page has the keyboard and is no stop of Tab (web#705).
    await expect(entry(page)).toHaveAttribute("tabindex", "-1");
  });

  test("the opening line for another assistant open on the entry's page, the entry taken out elsewhere: after the coming back the keyboard is on the page that says so", async ({ page, request }) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    // No read of the queue is on its way when the entry leaves (web#705): one that was would bring the news itself,
    // and this case is about the read of the coming back. (When this case was written the sheet had the page read the
    // queue again as it opened; since web#651 it does so when the line is copied.)
    const open = new Set<unknown>();
    const isQueue = (r: { method(): string; url(): string }) => r.method() === "GET" && new URL(r.url()).pathname === "/v1/deep-read-queue";
    page.on("request", (r) => void (isQueue(r) && open.add(r)));
    page.on("requestfinished", (r) => void open.delete(r));
    page.on("requestfailed", (r) => void open.delete(r));
    await entry(page).getByTestId("entry-elsewhere").click();
    await expect(page.getByTestId("opening-copy")).toBeVisible();
    await drawn(page);
    await expect.poll(() => open.size).toBe(0);
    // A key was pressed last, as by a person who goes about with the keyboard: a frame would be drawn for them.
    await page.keyboard.press("Tab");
    await page.getByTestId("opening-copy").focus();
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(page.getByTestId("opening-copy")).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
    // No frame is drawn round the page that has the keyboard (web#705).
    expect(await entry(page).evaluate((el) => { const s = getComputedStyle(el); return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none"; })).toBe(false);
  });

  test("the keyboard on a card of the queue, that entry taken out elsewhere: after the coming back it is on the queue's title", async ({ page, request }) => {
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await card(page, "d2_q1").focus();
    await expect(card(page, "d2_q1")).toBeFocused();
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(title(page)).toHaveText("在等深挖");
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("the keyboard on another card than the one taken out: after the coming back it is on that card still", async ({ page, request }) => {
    await signIn(page, wide(page) ? "/notes/queue?read=d2_q1" : "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await card(page, "it_queued").focus();
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    if (wide(page)) await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(card(page, "it_queued")).toBeFocused();
  });

  test("nothing had the keyboard on the entry's page: after the coming back nothing has it, the page is not given it", async ({ page, request }) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    expect(await onBody(page)).toBe(true);
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await drawn(page);
    expect(await onBody(page)).toBe(true);
  });

  // web#705. The title takes the keyboard only from nowhere. Here the keyboard goes to another card at the very moment
  // the card that had it leaves the page (the page is told to do so, as a person's key would): it stays on that card.
  test("the card that had the keyboard is taken out and the keyboard is put on another card at that moment: the queue's title does not take it from there", async ({ page, request }) => {
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await card(page, "d2_q1").focus();
    await page.evaluate(() => {
      const list = document.querySelector('[data-testid="queue-page"]')!;
      // Once (web#723): the list changes again after the card is gone, and a keyboard put back on the other card
      // each time hid a title that had taken it.
      const gone = new MutationObserver(() => {
        if (list.querySelector('li.queue-item[data-item="d2_q1"]')) return;
        gone.disconnect();
        list.querySelector<HTMLElement>('li.queue-item[data-item="it_queued"] a.tcard')?.focus();
      });
      gone.observe(list, { childList: true, subtree: true });
    });
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await drawn(page);
    await expect(card(page, "it_queued")).toBeFocused();
  });

  // web#705. What the page remembers of a keyboard it gave is used once: an entry that leaves, comes into the queue
  // again and leaves a second time, with the keyboard nowhere the second time, is not given it.
  test("an entry that left with the keyboard in its page, came back into the queue and left again with the keyboard nowhere: the page is not given it the second time", async ({ page }) => {
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(entry(page)).toHaveAttribute("data-state", /^(?!gone)/);
    await entry(page).getByTestId("entry-remove").focus();
    expect(await queueSays(page, "DELETE", "it_queued")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(entry(page)).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    expect(await onBody(page)).toBe(true);
    expect(await queueSays(page, "PUT", "it_queued")).toBe(200);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", /^(?!gone)/);
    expect(await queueSays(page, "DELETE", "it_queued")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await drawn(page);
    expect(await onBody(page)).toBe(true);
  });

  // web#706. The entry may be found gone by another read than the one of a coming back: the page's own, once the
  // opening line was copied, or the one a notification asks for while the page is in front. The keyboard goes where
  // it goes at a coming back. (The notification is a `message` sent in the page as the service worker's, not a real push.)
  const notified = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));

  test("the entry left the queue elsewhere and the assistant is opened from the opening line: the page's own read finds it gone, and the keyboard is on the page that says so", async ({ page }) => {
    await page.context().route("https://chat.example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(entry(page)).toHaveAttribute("data-read", "it_queued");
    await entry(page).getByTestId("entry-elsewhere").click();
    await expect(page.getByTestId("opening-open")).toBeVisible();
    expect(await queueSays(page, "DELETE", "it_queued")).toBe(204);
    // The press tells the core that the user went (web#651), and the page reads the queue again for that: the
    // keyboard is on what was pressed, in the sheet, which goes with the entry.
    const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("opening-open").click()]);
    await tab.close();
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(page.getByTestId("opening-open")).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("a notification has the page read again with the keyboard on a button of an entry that was taken out: the keyboard is on the page that says so", async ({ page, request }) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await entry(page).getByTestId("entry-remove").focus();
    await takenOut(request, "d2_q1");
    await notified(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("a notification has the page read again with the keyboard on the card of an entry that was taken out: the keyboard is on the queue's title", async ({ page, request }) => {
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await card(page, "d2_q1").focus();
    await takenOut(request, "d2_q1");
    await notified(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(title(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("a notification has the page read again and the entry is gone, with the keyboard nowhere or on another card: it is left where it is", async ({ page, request }) => {
    await signIn(page, wide(page) ? "/notes/queue?read=d2_q1" : "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    expect(await onBody(page)).toBe(true);
    await takenOut(request, "d2_q1");
    await notified(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await drawn(page);
    expect(await onBody(page)).toBe(true);
    await card(page, "it_queued").focus();
    await takenOut(request, "d3_q1");
    await notified(page);
    await expect(page.locator("li.queue-item")).toHaveCount(1);
    await drawn(page);
    await expect(card(page, "it_queued")).toBeFocused();
  });

  test("a coming back reads the queue and no item: the cards that were read are not read again, with an entry taken out or with nothing new", async ({ page, request }) => {
    await signIn(page, wide(page) ? "/notes/queue?read=it_queued" : "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    // Every card on the screen has read its item, and the entry's page its own.
    await expect(page.locator("li.queue-item .tcard-wait")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const items: string[] = [];
    const queues: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (r.method() !== "GET") return;
      if (/^\/v1\/items\/[^/]+$/.test(path)) items.push(path);
      if (path === "/v1/deep-read-queue") queues.push(path);
    });
    const each = wide(page) ? 2 : 1;
    await comeBack(page);
    await expect.poll(() => queues.length).toBe(each);
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect.poll(() => queues.length).toBe(2 * each);
    // A real wait (web#705): what a coming back asks for after the card is gone is on its way by now.
    await page.waitForTimeout(500);
    expect(items).toEqual([]);
    expect(queues).toHaveLength(2 * each);
    if (wide(page)) return;
    // On a phone the list has no entry's page beside it: an entry's own page is opened, and a coming back there
    // reads the queue and not the entry's item again.
    await page.goto("/notes/queue?read=it_queued");
    await expect(entry(page)).toHaveAttribute("data-read", "it_queued");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    items.length = 0;
    queues.length = 0;
    await comeBack(page);
    await expect.poll(() => queues.length).toBe(1);
    await page.waitForTimeout(500);
    expect(items).toEqual([]);
    expect(queues).toHaveLength(1);
    // And with another entry taken out meanwhile (web#723): the queue's answer is a new one, which the page follows,
    // and the entry's item is not read again for that either.
    items.length = 0;
    queues.length = 0;
    await takenOut(request, "d3_q1");
    await comeBack(page);
    await expect.poll(() => queues.length).toBe(1);
    await page.waitForTimeout(500);
    expect(items).toEqual([]);
    expect(queues).toHaveLength(1);
  });

  // web#723 (from the look at web PR #713 afterwards). Three places that could be broken with every case green.
  test("the keyboard on a button of an entry that is taken out, and put on the way to another part of the app at the moment the button goes: the page that says so does not take it from there", async ({ page, request }) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await entry(page).getByTestId("entry-remove").focus();
    await page.evaluate(() => {
      const gone = new MutationObserver(() => {
        if (document.querySelector('[data-testid="entry-remove"]')) return;
        gone.disconnect();
        document.querySelector<HTMLElement>("nav.nav a.nav-entry")?.focus();
      });
      gone.observe(document.body, { childList: true, subtree: true });
    });
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await drawn(page);
    await expect(page.locator("nav.nav a.nav-entry").first()).toBeFocused();
  });

  test("a card that had the keyboard was taken out and the title given it; later, with the keyboard nowhere, another entry is taken out: the title is not given it a second time", async ({ page, request }) => {
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await card(page, "d2_q1").focus();
    await takenOut(request, "d2_q1");
    await comeBack(page);
    await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
    await expect(title(page)).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    expect(await onBody(page)).toBe(true);
    await takenOut(request, "d3_q1");
    await comeBack(page);
    await expect(page.locator("li.queue-item")).toHaveCount(1);
    await drawn(page);
    expect(await onBody(page)).toBe(true);
  });

  test("the keyboard on a card whose entry stays, a notification has the queue read again, and the keyboard leaves the card before the slow answer comes: the title does not take it", async ({ page }) => {
    await signIn(page, "/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    await expect(page.locator("li.queue-item .tcard-wait")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await card(page, "it_queued").focus();
    let asked = 0;
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route("**/v1/deep-read-queue", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      asked++;
      await held;
      await route.fallback().catch(() => undefined);
    });
    await notified(page);
    await expect.poll(() => asked, { message: "the notification did not have the queue read again" }).toBeGreaterThan(0);
    await expect(card(page, "it_queued")).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    const answered = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/deep-read-queue");
    answer();
    await answered;
    await drawn(page);
    await expect(page.locator("li.queue-item")).toHaveCount(3);
    expect(await onBody(page)).toBe(true);
  });
});

// web#707 (user experience, web#660 c8128116754). The sheet for pasting a result back is open and something is
// written in its box when a read finds that the entry has left the queue: the sheet stays, with what was written, to
// be selected and copied; it says, where it says that a save failed, that the item is not in the queue any more, and
// its button sends nothing. Closed by the person, the page that says so takes its place. With nothing written the
// page says so at once, as before. Whichever read finds the entry gone (web#706), not only the one of a coming back.
test.describe("web#707: what is being written to paste back stays when the entry leaves the queue", () => {
  const WORDS = "编的一段正在打的字，还没存。";
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  const entry = (page: Page) => page.getByTestId("queue-entry");
  const sheet = (page: Page) => page.getByRole("dialog");
  const box = (page: Page) => sheet(page).locator("textarea");
  const send = (page: Page) => sheet(page).locator('button[type="submit"]');
  const queueSays = (page: Page, method: "PUT" | "DELETE", id: string) =>
    page.evaluate(async ([method, id]) => (await fetch(`/v1/deep-read-queue/${id}`, { method, headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).status, [method, id] as const);
  const itemGone = async (request: APIRequestContext, id: string) => expect((await request.post("/__test/thread", { data: { delete_item: id } })).ok()).toBe(true);
  const notified = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
  /** Notes the page asked the core to save. */
  const savesOf = (page: Page) => {
    const saves: string[] = [];
    page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/v1/notes" && saves.push(r.url())));
    return saves;
  };
  /** The entry's page with the sheet open, and `words` typed into its box: the keyboard is in the box. */
  const writing = async (page: Page, words = WORDS) => {
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await page.getByTestId("entry-paste").click();
    await expect(box(page)).toBeVisible();
    await box(page).click();
    if (words) await page.keyboard.type(words);
    await expect(box(page)).toHaveValue(words);
    await expect(box(page)).toBeFocused();
  };
  /** The sheet as it stays: what was written, said in the sheet that the item is not in the queue, nothing to send, and the entry's page still under it. */
  const stayed = async (page: Page) => {
    await expect(sheet(page).getByRole("alert")).toHaveText(GONE);
    await expect(box(page)).toHaveValue(WORDS);
    await expect(box(page)).toBeEditable();
    await expect(send(page)).toBeDisabled();
    await expect(entry(page)).not.toHaveAttribute("data-state", "gone");
    await expect(page.getByText(GONE)).toHaveCount(1);
  };

  test("something is written in the box, the entry is taken out elsewhere, and the person comes back: the sheet stays with what was written and says the item is not in the queue; closed, the page says so and has the keyboard", async ({ page }) => {
    await writing(page);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayed(page);
    // The keyboard is where it was, and what was written can be selected whole.
    await expect(box(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    expect(await box(page).evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(WORDS);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(entry(page)).toContainText(GONE);
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
  });

  test("a notification has the page read again while something is written in the box, the entry taken out: the sheet stays with what was written and says so in the sheet", async ({ page }) => {
    await writing(page);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await notified(page);
    await stayed(page);
    await expect(box(page)).toBeFocused();
  });

  test("the item itself is deleted elsewhere while something is written in the box: the sheet stays as well, and its button is not to be pressed", async ({ page, request }) => {
    await writing(page);
    await itemGone(request, "d2_q1");
    await comeBack(page);
    await stayed(page);
  });

  test("the form of a sheet that stayed, sent with the keyboard: nothing is asked of the core, and what was written is still there", async ({ page }) => {
    const saves = savesOf(page);
    await writing(page);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayed(page);
    await sheet(page).locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit());
    await sheet(page).locator('input[type="text"]').press("Enter");
    await page.waitForLoadState("networkidle");
    expect(saves).toEqual([]);
    await stayed(page);
  });

  test("nothing is written in the box when the entry is taken out: the page says at once that it is not in the queue, and the sheet is gone, as before", async ({ page }) => {
    await writing(page, "");
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sheet(page)).toHaveCount(0);
    await expect(entry(page)).toContainText(GONE);
    await expect(entry(page)).toBeFocused();
  });

  test("what was written was taken out of the box again before the entry left: the page says at once that it is not in the queue", async ({ page }) => {
    await writing(page);
    await box(page).fill("");
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sheet(page)).toHaveCount(0);
  });

  test("the entry is put into the queue again while the sheet stays: the sheet no longer says it is gone, and its button can be pressed", async ({ page }) => {
    await writing(page);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayed(page);
    expect(await queueSays(page, "PUT", "d2_q1")).toBe(200);
    await comeBack(page);
    await expect(sheet(page).getByRole("alert")).toHaveCount(0);
    await expect(box(page)).toHaveValue(WORDS);
    await expect(send(page)).toBeEnabled();
  });

  // web#770 (user experience, web#707 c8151609581). The title is the person's own writing as well: a title that is
  // not the one the sheet opened with keeps the sheet as words in the box do, and both are left as they are. A title
  // changed and changed back is the one it opened with, and counts as not touched.
  const TITLE = "编的：人自己改过的标题";
  const titleBox = (page: Page) => sheet(page).locator('input[type="text"]');
  /** The sheet as it stays, with `title` in the title's box and `words` in the other: said in the sheet, nothing to send, the entry's page under it. */
  const stayedWith = async (page: Page, title: string, words: string) => {
    await expect(sheet(page).getByRole("alert")).toHaveText(GONE);
    await expect(titleBox(page)).toHaveValue(title);
    await expect(titleBox(page)).toBeEditable();
    await expect(box(page)).toHaveValue(words);
    await expect(send(page)).toBeDisabled();
    await expect(entry(page)).not.toHaveAttribute("data-state", "gone");
    await expect(page.getByText(GONE)).toHaveCount(1);
  };

  test("only the title was changed and nothing is written in the box, the entry is taken out elsewhere: the sheet stays, with the title as the person changed it and the box empty", async ({ page }) => {
    await writing(page, "");
    await titleBox(page).fill(TITLE);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayedWith(page, TITLE, "");
    await expect(titleBox(page)).toBeFocused();
  });

  test("the title was changed and words are written in the box as well, the entry is taken out elsewhere: the sheet stays with both as they were left", async ({ page }) => {
    await writing(page);
    await titleBox(page).fill(TITLE);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await notified(page);
    await stayedWith(page, TITLE, WORDS);
  });

  test("the title was changed and then made what it was when the sheet opened, nothing in the box: that is a sheet nobody touched, and the page says at once that the item is not in the queue", async ({ page }) => {
    await writing(page, "");
    const opened = await titleBox(page).inputValue();
    expect(opened).not.toBe("");
    await titleBox(page).fill(TITLE);
    await titleBox(page).fill(opened);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sheet(page)).toHaveCount(0);
  });

  // The title's box says what it holds and what the other box holds: a title that is what it was says nothing of
  // the words, and the words still count (web#786).
  test("words are written in the box, the title was changed and then made what it was when the sheet opened, and the entry is taken out elsewhere: the sheet stays, with the title as it opened and the words as they were left", async ({ page }) => {
    await writing(page);
    const opened = await titleBox(page).inputValue();
    expect(opened).not.toBe("");
    await titleBox(page).fill(TITLE);
    await titleBox(page).fill(opened);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayedWith(page, opened, WORDS);
  });

  test("the title was changed and the words in the box taken out again before the entry left: the sheet stays for the title alone", async ({ page }) => {
    await writing(page);
    await titleBox(page).fill(TITLE);
    await box(page).fill("");
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayedWith(page, TITLE, "");
  });

  test("while the sheet stays the keyboard is where the person was writing, at the same place in the words, and what is typed next goes in there", async ({ page }) => {
    await writing(page);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    const at = () => box(page).evaluate((el: HTMLTextAreaElement) => [document.activeElement === el, el.selectionStart, el.selectionEnd]);
    expect(await at()).toEqual([true, WORDS.length - 2, WORDS.length - 2]);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await stayed(page);
    expect(await at()).toEqual([true, WORDS.length - 2, WORDS.length - 2]);
    await page.keyboard.type("又");
    await expect(box(page)).toHaveValue(`${WORDS.slice(0, -2)}又${WORDS.slice(-2)}`);
  });
});

// web#650 (user experience, web PR #644 c8104973953, the fifth place): beside Today's list on a wide screen, "Deep
// dive" goes the way "seen" goes. The column moves on to the next item not dealt with, the sentence stands at the
// column's foot, and "Undo" there brings the column back to the item it was pressed on. At both addresses an item is
// open at: Today's own with no item named (`/`, the column opened the first item itself), and the item's
// (`/item/<id>`, a card was pressed).
test.describe("web#650: beside Today's list, Deep dive moves on as seen does, and Undo comes back to that item", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const row = (page: Page, id: string) => page.locator(`li.today-row[data-item="${id}"]`);
  const current = (page: Page) => page.locator('li.today-row:has(a.tcard[aria-current="true"])');
  const panel = (page: Page) => page.getByTestId("panel");
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  /** Deep dive on `id`, open in the column: on to `next`; then Undo: back to `id`, out of the queue. */
  const diveAndUndo = async (page: Page, request: Parameters<typeof state>[0], id: string, title: string, next: string) => {
    const queued = (await state(request)).counts.queue;
    await expect(current(page)).toHaveAttribute("data-item", id);
    await panel(page).locator('[data-act="deep_dive"]').click();
    await expect(current(page)).toHaveAttribute("data-item", next);
    expect(await here(page)).toBe(`/item/${next}`);
    await expect(page.locator(".scrim")).toHaveCount(0);
    await expect(row(page, id)).toHaveAttribute("data-handled", "");
    await expect(row(page, id).getByTestId("mark")).toHaveText("在深挖队列里");
    // The sentence: one, at the column's foot, with the way back.
    const said = page.locator(".said");
    await expect(said).toHaveCount(1);
    await expect(said).toHaveAttribute("data-at", "panel");
    await expect(said).toContainText("已加入深挖队列。");
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    await said.getByRole("button", { name: "撤销" }).click();
    await expect(current(page)).toHaveAttribute("data-item", id);
    expect(await here(page)).toBe(`/item/${id}`);
    await expect(panel(page).locator("h1")).toContainText(title);
    await expect(row(page, id)).not.toHaveAttribute("data-handled", "");
    await expect(panel(page).locator('button[data-act="deep_dive"]')).toHaveText("深挖");
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued);
  };

  test("at Today's own address, where the column opened the first item itself: Deep dive goes on to the second, and Undo comes back to the first", async ({ page, request }) => {
    await signIn(page, "/");
    await expect(current(page)).toHaveAttribute("data-item", "v_one");
    expect(await here(page)).toBe("/");
    await diveAndUndo(page, request, "v_one", "第一条", "v_two");
  });

  test("at the item's address, opened by a press on its card: Deep dive goes on to the next, and Undo comes back to the item", async ({ page, request }) => {
    await signIn(page, "/");
    await row(page, "v_two").locator("a.tcard").click();
    expect(await here(page)).toBe("/item/v_two");
    await diveAndUndo(page, request, "v_two", "第二条", "v_three");
  });
});

// web#656 (found in the review of web PR #644): since "Deep dive" opens no dialog, nothing held how often a press on
// it reads. It is a mark like "seen": the item is read again as after any mark, and nothing of its conversation is
// read. Held as that: what "Deep dive" reads is what "seen" reads, counted on two
// items of one page, each from its press until the page is still.
test("web#656: a press on Deep dive reads the item as often as a press on Seen does and no more, and nothing of its conversation", async ({ page, request }) => {
  await reset(request);
  const asked: string[] = [];
  page.on("request", (r) => r.method() === "GET" && asked.push(new URL(r.url()).pathname));
  /** What the page asked about `id` from the press on `act` until it was still: the item itself, and its conversation. */
  const pressed = async (id: string, act: "seen" | "deep_dive", said: string) => {
    await page.goto(`/item/${id}`);
    await expect(page.locator(`[data-open-item="${id}"] .actions [data-act="${act}"]`)).toBeVisible();
    await page.waitForLoadState("networkidle");
    const from = asked.length;
    await page.locator(`[data-open-item="${id}"] .actions [data-act="${act}"]`).click();
    await expect(saidSentence(page)).toContainText(said);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    const since = asked.slice(from);
    return { item: since.filter((p) => p === `/v1/items/${id}`).length, thread: since.filter((p) => p === `/v1/items/${id}/thread`).length };
  };
  await signIn(page);
  const seen = await pressed("it_know", "seen", "标了看过了");
  const dive = await pressed("it_worth", "deep_dive", "已加入深挖队列。");
  // As measured (2026-12-27): on a phone a mark reads the item twice (the page's own read again, and the one every
  // page makes when something changed); beside Today's list on a desk the column has gone on to the next item and
  // the marked one is not read at all. Neither reads the conversation.
  expect(seen).toEqual({ item: wide(page) ? 0 : 2, thread: 0 });
  expect(dive).toEqual(seen);
});

// web#652 (user experience, web PR #644 c8107486942, the small things of how the item's page and the entry's look).
test.describe("web#652: small things of how the item's page looks", () => {
  test("the button to another assistant has its small picture, as the one to the conversation above it has", async ({ page, request }) => {
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    const way = page.locator('[data-open-item="it_one"]').getByTestId("item-elsewhere");
    await expect(way).toHaveText("复制开场白，去别的助手那边聊");
    await expect(way.locator('svg.icon[data-icon="out"]')).toHaveCount(1);
    await expect(way.locator("svg.icon")).toBeVisible();
  });

  test("in English on a phone 320 wide the button to another assistant, with its picture, stays inside the page: its words take a second line", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a narrow phone");
    await reset(request, { account_lang: "en" });
    await oneItem(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await signIn(page, "/item/it_one");
    const way = page.locator('[data-open-item="it_one"]').getByTestId("item-elsewhere");
    await expect(way).toHaveText("Copy an opening line for another assistant");
    const box = (await way.boundingBox())!;
    expect(box.x + box.width, `the button ends at ${box.x + box.width}`).toBeLessThanOrEqual(320);
    expect(await way.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    // The words do take a second line (web#688): the button is higher than one line of it, and its picture stands
    // inside it, the button's own padding from its left edge. Words kept on one line stick out of the button at both
    // ends, which its width does not show.
    expect(box.height, `the button is ${box.height} high`).toBeGreaterThan(44);
    const inside = await way.evaluate((el) => {
      const icon = el.querySelector("svg.icon")!.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(el);
      const all = words.getBoundingClientRect();
      const me = el.getBoundingClientRect();
      const letters = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let first = Infinity;
      for (let n = letters.nextNode(); n; n = letters.nextNode()) {
        if (!(n.textContent ?? "").trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        first = Math.min(first, ...[...r.getClientRects()].map((b) => b.left));
      }
      return { iconLeft: icon.left - me.left, iconRight: icon.right, wordsLeft: first, pad: parseFloat(getComputedStyle(el).paddingLeft), left: all.left - me.left, right: me.right - all.right };
    });
    // The picture is before the words, not after them (web#708).
    expect(inside.iconRight, `the picture ends at ${inside.iconRight}, the words start at ${inside.wordsLeft}`).toBeLessThanOrEqual(inside.wordsLeft);
    expect(inside.iconLeft, `the picture is ${inside.iconLeft} from the button's left edge, its padding is ${inside.pad}`).toBeGreaterThanOrEqual(inside.pad - 1);
    expect(inside.left).toBeGreaterThanOrEqual(0);
    expect(inside.right).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  for (const lang of ["zh", "en"] as const) {
    test(`on a phone 360 wide, an item in the queue: the row at the foot shows that it is in the queue once, on the button, and the line over it is the way out (${lang})`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "phone", "the row at the foot of a phone");
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      await oneItem(page);
      await page.setViewportSize({ width: 360, height: 740 });
      await signIn(page, "/item/it_one");
      await page.locator('[data-act="deep_dive"]').click();
      const bar = page.locator(".actionbar");
      const queued = bar.locator('[data-act="deep_dive"][data-queued]');
      const words = lang === "zh" ? { state: "在深挖队列里", button: "已在深挖队列", out: "移出队列" } : { state: "In the deep-dive queue", button: "In the deep-dive queue", out: "Remove from the queue" };
      await expect(queued).toHaveText(words.button);
      const line = bar.getByTestId("item-state");
      await expect(line.getByRole("button", { name: words.out })).toBeVisible();
      // The state's words are in the line for a screen reader, and take no room on the screen.
      await expect(line).toContainText(words.state);
      const shown = await line.evaluate((el) => {
        const seen: string[] = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          // The box of what holds the words: words clipped to a point are not on the screen.
          const b = n.parentElement!.getBoundingClientRect();
          if (b.width > 2 && b.height > 2 && (n.textContent ?? "").trim()) seen.push((n.textContent ?? "").trim());
        }
        return seen;
      });
      expect(shown).toEqual([words.out]);
      await expect(line.locator(".dot")).toHaveCount(0);
      // The line is one line of words, and the whole row is under three tenths of the screen (it was near a half
      // with the notice over it, and four lines high in English).
      const lineBox = (await line.boundingBox())!;
      expect(lineBox.height).toBeLessThan(40);
      const box = (await bar.boundingBox())!;
      expect(box.height, `the row is ${box.height} high`).toBeLessThan(0.3 * 740);
      // Out of the queue the line is gone, and "Deep dive" is a button again.
      await line.getByRole("button", { name: words.out }).click();
      await expect(bar.locator('button[data-act="deep_dive"]')).toBeVisible();
      await expect(bar.getByTestId("item-state")).toHaveCount(0);
    });
  }

  test("an item that is marked seen: on a phone the line over the buttons still says so", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "the row at the foot of a phone");
    await reset(request);
    await oneItem(page);
    await signIn(page, "/item/it_one");
    await page.locator('[data-act="seen"]').click();
    const line = page.locator(".actionbar").getByTestId("item-state");
    await expect(line.locator(".state")).toHaveText("看过了");
    await expect(line.locator(".state")).toBeVisible();
  });

  test("beside the queue, the item opened from its entry: Close is the small button at the top right, where the entry's page has it, and goes back to the entry", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await oneItem(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, "/item/it_one");
    const queued = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    await page.goto("/notes/queue?read=it_one");
    const entryClose = page.getByTestId("queue-entry").getByTestId("panel-close");
    await expect(entryClose).toBeVisible();
    const before = (await entryClose.boundingBox())!;
    await page.getByTestId("entry-item").click();
    const item = page.locator('[data-open-item="it_one"]');
    const close = item.getByTestId("panel-close");
    await expect(close).toHaveText("关闭");
    await expect(close).toHaveClass(/\bbtn\b/);
    await expect(close).toHaveClass(/\bsmall\b/);
    await expect(item.getByTestId("panel-close")).toHaveCount(1);
    await expect(item.locator("a.link.back")).toHaveCount(0);
    // In the same place on the screen as the entry's: the right edge and the top.
    const after = (await close.boundingBox())!;
    expect(Math.abs(after.x + after.width - (before.x + before.width)), `right edges ${after.x + after.width} and ${before.x + before.width}`).toBeLessThan(1);
    expect(Math.abs(after.y - before.y), `tops ${after.y} and ${before.y}`).toBeLessThan(1);
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
    await close.click();
    expect(await here(page)).toBe("/notes/queue?read=it_one");
  });

  // web#688. The item is still being read (its read is held back here): "Close" is that same small button already,
  // in the place it has when the item is there, and it does not jump from the top left when the item arrives.
  test("beside the queue, the item opened from its entry and still being read: its Close is that small button already, in its place at the right, and stays there when the item arrives", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await oneItem(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, "/item/it_one");
    const queued = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    await page.goto("/notes/queue?read=it_one");
    const entryClose = page.getByTestId("queue-entry").getByTestId("panel-close");
    await expect(entryClose).toBeVisible();
    await expect(page.getByTestId("entry-item")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const entry = (await entryClose.boundingBox())!;
    let let_go = () => {};
    const gate = new Promise<void>((done) => (let_go = done));
    await page.route("**/v1/items/it_one", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await gate;
      await route.fallback();
    });
    await page.getByTestId("entry-item").click();
    await expect.poll(() => here(page)).toBe("/notes/queue?item=it_one&from=read");
    const item = page.locator('[data-open-item="it_one"]');
    await expect(item).toHaveCount(0);
    const close = page.getByTestId("panel-close");
    await expect(close).toHaveCount(1);
    await expect(close).toHaveText("关闭");
    await expect(close).toHaveClass(/\bbtn\b/);
    await expect(close).toHaveClass(/\bsmall\b/);
    // It leads back to the page of this entry already (web#708).
    await expect(close).toHaveAttribute("href", "/notes/queue?read=it_one");
    await expect(page.locator('[data-testid="panel"] a.link.back, .split-panel a.link.back')).toHaveCount(0);
    const waiting = (await close.boundingBox())!;
    expect(Math.abs(waiting.x + waiting.width - (entry.x + entry.width)), `right edges ${waiting.x + waiting.width} and ${entry.x + entry.width}`).toBeLessThan(1);
    expect(Math.abs(waiting.y - entry.y), `tops ${waiting.y} and ${entry.y}`).toBeLessThan(1);
    expect(Math.abs(waiting.height - entry.height)).toBeLessThan(1);
    let_go();
    await expect(item).toHaveCount(1);
    const there = (await item.getByTestId("panel-close").boundingBox())!;
    expect(Math.abs(there.x - waiting.x), `left edges ${there.x} and ${waiting.x}`).toBeLessThan(1);
    expect(Math.abs(there.y - waiting.y), `tops ${there.y} and ${waiting.y}`).toBeLessThan(1);
    await page.unrouteAll({ behavior: "wait" });
  });

  // web#688. On a desk the line at the foot of the column still says that the item is in the queue, with its dot:
  // only the bar of a phone left the words out (web#652).
  test("beside Today's list on a desk, an item in the queue: the line at the foot of the column says so, with its dot, as before", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    await oneItem(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, "/item/it_one");
    const queued = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
    await page.goto("/item/it_one");
    const line = page.locator('.panel-foot [data-testid="item-state"]');
    await expect(line.locator(".state")).toBeVisible();
    await expect(line.locator(".state")).toHaveText("在深挖队列里");
    await expect(line.locator(".visually-hidden")).toHaveCount(0);
    const dot = await line.locator(".state").evaluate((el) => getComputedStyle(el, "::before").content !== "none" || !!el.querySelector(".dot, [class*=dot]"));
    expect(dot).toBe(true);
    // The same in the column beside the queue, 1680 wide, where a narrow column stands beside the reading (web#708).
    await page.setViewportSize({ width: 1680, height: 860 });
    await page.goto("/notes/queue?item=it_one");
    await expect(page.locator('[data-open-item="it_one"] h1')).toBeVisible();
    await expect(line.locator(".state")).toBeVisible();
    await expect(line.locator(".state")).toHaveText("在深挖队列里");
    await expect(line.locator(".visually-hidden")).toHaveCount(0);
    expect(await line.locator(".state").evaluate((el) => getComputedStyle(el, "::before").content !== "none" || !!el.querySelector(".dot, [class*=dot]"))).toBe(true);
  });

  // web#708 (user experience, c8128480143). Beside the queue, the moment the item arrives "Close" does not move, across
  // or down: with a title of one line and one of three lines or more, at four widths, in Chinese and in English. From
  // 1680 wide the reading has a narrow column beside it, and "Close" is at the right end of the reading, not of both.
  for (const lang of ["zh", "en"] as const) {
    for (const w of [1280, 1440, 1680, 1920]) {
      for (const long of [false, true]) {
        test(`beside the queue ${w} wide, a title of ${long ? "three lines or more" : "one line"}, opened by the address a card of the queue has (${lang}): Close is in its place while the item is still being read, and does not move when the item arrives`, async ({ page, request }, info) => {
          test.skip(info.project.name !== "desktop", "the column beside the queue");
          await reset(request, lang === "en" ? { account_lang: "en" } : {});
          const title = long ? "编的一条标题很长的条目，".repeat(8) : "编的一条：值得深挖的";
          expect((await page.request.post("/__test/today-items", { data: { items: [{ id: "it_one", title, url: "https://made-up.example/one", age_ms: 2 * H, analysis: { verdict: "worth_deep_dive", summary: "编的一句概述。" } }] } })).ok()).toBe(true);
          await page.setViewportSize({ width: w, height: 860 });
          await signIn(page, "/item/it_one");
          const queued = (await state(request)).counts.queue;
          await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
          await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
          let let_go = () => {};
          const gate = new Promise<void>((done) => (let_go = done));
          await page.route("**/v1/items/it_one", async (route) => {
            if (route.request().method() !== "GET") return route.fallback();
            await gate;
            await route.fallback();
          });
          // The address has no `from`: the way in from the queue's card, not from the page of the entry.
          await page.goto("/notes/queue?item=it_one");
          const item = page.locator('[data-open-item="it_one"]');
          const close = page.getByTestId("panel-close");
          await expect(close).toHaveCount(1);
          await expect(item).toHaveCount(0);
          await expect(close).toHaveText(lang === "zh" ? "关闭" : "Close");
          await expect(close).toHaveClass(/\bbtn\b/);
          await expect(page.locator(".split-panel a.link.back")).toHaveCount(0);
          const href = await close.getAttribute("href");
          const waiting = (await close.boundingBox())!;
          let_go();
          await expect(item.locator("h1")).toBeVisible();
          const lines = await item.locator("h1").evaluate((h1) => Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)));
          if (long) expect(lines).toBeGreaterThanOrEqual(3);
          else expect(lines).toBe(1);
          const arrived = item.getByTestId("panel-close");
          const there = (await arrived.boundingBox())!;
          expect(Math.abs(there.x - waiting.x), `across: ${waiting.x} while it was read, ${there.x} when it arrived`).toBeLessThan(1);
          expect(Math.abs(there.y - waiting.y), `down: ${waiting.y} while it was read, ${there.y} when it arrived`).toBeLessThan(1);
          expect(Math.abs(there.width - waiting.width)).toBeLessThan(1);
          expect(Math.abs(there.height - waiting.height)).toBeLessThan(1);
          expect(there.y).toBe(32);
          // It ends where the reading ends, and leads where it led while the item was read.
          const readRight = await item.locator("section.read").evaluate((el) => el.getBoundingClientRect().right);
          expect(Math.abs(there.x + there.width - readRight), `Close ends at ${there.x + there.width}, the reading at ${readRight}`).toBeLessThan(1);
          expect(await arrived.getAttribute("href")).toBe(href);
          expect(href).toMatch(/^\/notes\/queue/);
          await page.unrouteAll({ behavior: "wait" });
        });
      }
    }
  }

  test("an item whose content could not be read, with a reading that says only that: no button to another assistant, as on its entry's page; an item that was read has it on the same page", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/item/it_worth");
    await expect(page.locator('[data-open-item="it_worth"]').getByTestId("item-elsewhere")).toBeVisible();
    await page.goto("/item/it_unavail");
    const item = page.locator('[data-open-item="it_unavail"]');
    await expect(item.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(item.getByTestId("item-elsewhere")).toHaveCount(0);
  });
});

// web#692 (user experience, web#652 c8120084652). Three things left of web#652:
// - the card that comes up over Today on a phone says that the item is in the queue once, as the item's page does;
// - beside the queue "Close" has one rule on the item's page and on the page of its entry: at the top right of what
//   is read, its top at the top of the page's first line (32 from the top), whatever the height of the title;
// - a long title takes no more lines because "Close" is there.
test.describe("web#692: the queue is said once on the card over Today, and Close has one place on both pages beside the queue", () => {
  const LONG3 = "编的一条标题很长的条目，".repeat(6);
  const LONG4 = "编的一条标题很长的条目，".repeat(8);
  const longItem = async (page: Page, title: string) =>
    expect((await page.request.post("/__test/today-items", { data: { items: [{ id: "it_one", title, url: "https://made-up.example/one", age_ms: 2 * H, analysis: { verdict: "worth_deep_dive", summary: "编的一句概述。" } }] } })).ok()).toBe(true);
  const putInQueue = async (page: Page, request: APIRequestContext) => {
    await signIn(page, "/item/it_one");
    const queued = (await state(request)).counts.queue;
    await page.locator('[data-open-item="it_one"] [data-act="deep_dive"]').click();
    await expect.poll(async () => (await state(request)).counts.queue).toBe(queued + 1);
  };
  /** Where "Close" and the title stand in the page `root`, and the edges of what is read there: `read` is a part of
   *  the page as wide as the reading (web#710: the title's own right edge moves with a head that is made shorter). */
  const placed = (page: Page, root: string, read: string) =>
    page.evaluate(([root, read]) => {
      const r = document.querySelector(root)!;
      const readRight = r.querySelector(read)!.getBoundingClientRect().right;
      const close = r.querySelector('[data-testid="panel-close"]') as HTMLElement;
      const h1 = r.querySelector("h1")!;
      const lh = parseFloat(getComputedStyle(h1).lineHeight);
      const c = close.getBoundingClientRect();
      const lines = () => Math.round(h1.getBoundingClientRect().height / lh);
      const withClose = lines();
      const title = h1.getBoundingClientRect();
      const was = close.style.display;
      close.style.display = "none";
      const without = lines();
      close.style.display = was;
      return { top: c.top, right: c.right, first: r.getBoundingClientRect().top + parseFloat(getComputedStyle(r).paddingTop), titleLeft: title.left, titleRight: title.right, titleTop: title.top, bottom: c.bottom, withClose, without, readRight };
    }, [root, read]);
  /** A part as wide as the reading: on the page of an entry, on the item's page. */
  const ENTRY_READ = ".entry-acts";
  const ITEM_READ = "section.read";

  for (const lang of ["zh", "en"] as const) {
    test(`on a phone 360 wide, the card over Today of an item in the queue: it is said once, on the button, and the line over the buttons is the way out (${lang})`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "phone", "the card that comes up over Today on a phone");
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      await oneItem(page);
      await page.setViewportSize({ width: 360, height: 740 });
      await putInQueue(page, request);
      await page.goto("/?item=it_one");
      const acts = page.locator(".sheet-acts");
      const words = lang === "zh" ? { state: "在深挖队列里", button: "已在深挖队列", out: "移出队列" } : { state: "In the deep-dive queue", button: "In the deep-dive queue", out: "Remove from the queue" };
      await expect(acts.locator('[data-act="deep_dive"][data-queued]')).toHaveText(words.button);
      const line = acts.getByTestId("item-state");
      await expect(line.getByRole("button", { name: words.out })).toBeVisible();
      // The state's words are in the line for a screen reader, and take no room on the screen.
      await expect(line).toContainText(words.state);
      // And a screen reader is given them, before the way out (web#710): in the tree it reads, not only in the page.
      const read = await line.ariaSnapshot();
      expect(read, read).toContain(`text: ${words.state}`);
      expect(read.indexOf(`text: ${words.state}`), read).toBeLessThan(read.indexOf(`button "${words.out}"`));
      const shown = await acts.evaluate((el) => {
        const seen: string[] = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const b = n.parentElement!.getBoundingClientRect();
          if (b.width > 2 && b.height > 2 && (n.textContent ?? "").trim()) seen.push((n.textContent ?? "").trim());
        }
        return seen;
      });
      expect(shown.filter((w) => w === words.state || w === words.button)).toEqual([words.button]);
      expect(shown[0]).toBe(words.out);
      await expect(line.locator(".dot")).toHaveCount(0);
      // The three buttons are all there.
      await expect(acts.locator("[data-act]")).toHaveCount(3);
    });
  }

  test("on a phone, the card over Today of an item that was only marked seen: the line says so with its dot, as before", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "the card that comes up over Today on a phone");
    await reset(request);
    await oneItem(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page, "/item/it_one");
    await page.locator('[data-open-item="it_one"] [data-act="seen"]').click();
    await page.goto("/?item=it_one");
    const line = page.locator(".sheet-acts").getByTestId("item-state");
    await expect(line.locator(".state")).toBeVisible();
    await expect(line.locator(".state .dot")).toHaveCount(1);
    await expect(line.locator(".visually-hidden")).toHaveCount(0);
  });

  test("beside the queue, an entry with a short title: Close has the line over the title, at its right end, and the title starts at the left under it", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await oneItem(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await putInQueue(page, request);
    await page.goto("/notes/queue?read=it_one");
    await expect(page.getByTestId("entry-item")).toBeVisible();
    const at = await placed(page, '[data-testid="queue-entry"]', ENTRY_READ);
    expect(at.withClose).toBe(1);
    expect(Math.abs(at.top - at.first), `Close's top ${at.top}, the first line's ${at.first}`).toBeLessThan(1);
    expect(at.titleTop, `the title starts at ${at.titleTop}, Close ends at ${at.bottom}`).toBeGreaterThanOrEqual(at.bottom);
    expect(Math.abs(at.right - at.titleRight)).toBeLessThan(1);
    // Both end where what is read ends (web#710).
    expect(Math.abs(at.right - at.readRight), `Close ends at ${at.right}, what is read at ${at.readRight}`).toBeLessThan(1);
    expect(Math.abs(at.titleRight - at.readRight), `the title ends at ${at.titleRight}, what is read at ${at.readRight}`).toBeLessThan(1);
  });

  for (const [w, title] of [[1280, LONG3], [1680, LONG4]] as const) {
    test(`beside the queue ${w} wide, a title of three lines: Close is at the top right of what is read, 32 from the top, on the entry's page and on the item's, and the title takes no more lines for it`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "desktop", "the column beside the queue");
      await reset(request);
      await longItem(page, title);
      await page.setViewportSize({ width: w, height: 860 });
      await putInQueue(page, request);
      await page.goto("/notes/queue?read=it_one");
      await expect(page.getByTestId("entry-item")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const entry = await placed(page, '[data-testid="queue-entry"]', ENTRY_READ);
      await page.getByTestId("entry-item").click();
      await expect(page.locator('[data-open-item="it_one"] h1')).toBeVisible();
      await page.waitForLoadState("networkidle");
      const item = await placed(page, '[data-open-item="it_one"]', ITEM_READ);
      for (const [name, at] of [["the entry's page", entry], ["the item's page", item]] as const) {
        expect(at.withClose, `${name}: the title's lines`).toBe(3);
        // Its top is the top of the page's first line, and it is not moved down with a taller title.
        expect(at.first, name).toBe(32);
        expect(Math.abs(at.top - at.first), `${name}: Close's top ${at.top}, the first line's ${at.first}`).toBeLessThan(1);
        // Its right edge is the right edge of what is read: the title reaches it too.
        expect(Math.abs(at.right - at.titleRight), `${name}: Close ends at ${at.right}, what is read at ${at.titleRight}`).toBeLessThan(1);
        // And that edge is measured on the reading itself, not only on the title (web#710).
        expect(Math.abs(at.right - at.readRight), `${name}: Close ends at ${at.right}, the reading at ${at.readRight}`).toBeLessThan(1);
        expect(Math.abs(at.titleRight - at.readRight), `${name}: the title ends at ${at.titleRight}, the reading at ${at.readRight}`).toBeLessThan(1);
        // The title is under it and gives it no room: as many lines as with no Close at all.
        expect(at.titleTop, name).toBeGreaterThanOrEqual(at.bottom);
        expect(at.withClose, `${name}: ${at.withClose} lines with Close, ${at.without} without`).toBe(at.without);
      }
      // One place on both pages: the same height, and the title under it starts at the same height.
      expect(Math.abs(item.top - entry.top)).toBeLessThan(1);
      expect(Math.abs(item.titleTop - entry.titleTop), `titles at ${item.titleTop} and ${entry.titleTop}`).toBeLessThan(1);
    });
  }
});

// web#666. Beside Today's list the column's content changes under the press: on to the next item after "seen", "not
// interested" or "Deep dive", back to the item after "Undo", and to "all done" after the day's last one. The button
// that was pressed is gone with the old content, and the keyboard was left on <body>. It goes to the title of what
// came up: the item's own title in the column; with the column empty, the title of the list's page. A title is not
// pressed, so no ring is drawn round it.
test.describe("web#666: beside Today's list the keyboard goes to the title of what the column turned to", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const panel = (page: Page) => page.getByTestId("panel");
  /** Where the keyboard is: the element's tag, its words, which column it is in, and whether a ring is drawn round it. */
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return {
        on: a.tagName.toLowerCase(),
        says: (a.textContent ?? "").replace(/\s+/g, " ").trim(),
        where: a.closest('[data-testid="panel"]') ? "column" : a.closest('[data-testid="split-list"]') ? "list" : "elsewhere",
        ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0,
      };
    });
  /** A press with the mouse, or with Enter on the button that has the keyboard. */
  const press = async (page: Page, button: Locator, how: "mouse" | "Enter") => {
    if (how === "mouse") return button.click();
    await button.focus();
    await page.keyboard.press("Enter");
  };
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  for (const how of ["mouse", "Enter"] as const)
    for (const act of ["seen", "not_interested", "deep_dive"] as const) {
      test(`after ${act} pressed with ${how} the keyboard is on the title of the item that came up, and after Undo on the title of the item that came back`, async ({ page, request }) => {
        expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
        await signIn(page, "/");
        await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(1);
        await press(page, panel(page).locator(`[data-act="${act}"]`), how);
        await expect(panel(page).locator('[data-open-item="v_two"]')).toHaveCount(1);
        await expect.poll(() => keyboard(page)).toEqual({ on: "h1", says: "网页 第二条：中间的", where: "column", ring: false });
        await press(page, page.locator(".said").getByRole("button", { name: "撤销" }), how);
        await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(1);
        await expect.poll(() => keyboard(page)).toEqual({ on: "h1", says: "网页 第一条：最新存入的", where: "column", ring: false });
      });
    }

  for (const how of ["mouse", "Enter"] as const) {
    test(`after the last item of the day is marked with ${how} the column is empty and the keyboard is on the title of Today, and after Undo on the title of the item`, async ({ page, request }) => {
      expect((await request.post("/__test/today-items", { data: { items: THREE.slice(0, 1) } })).ok()).toBe(true);
      await signIn(page, "/");
      await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(1);
      await press(page, panel(page).locator('[data-act="seen"]'), how);
      await expect(page.getByTestId("panel-none")).toHaveAttribute("data-why", "done");
      await expect.poll(() => keyboard(page)).toEqual({ on: "h1", says: "今天", where: "list", ring: false });
      await press(page, page.locator(".said").getByRole("button", { name: "撤销" }), how);
      await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(1);
      await expect.poll(() => keyboard(page)).toEqual({ on: "h1", says: "网页 第一条：最新存入的", where: "column", ring: false });
    });
  }
});

// web#684 (found in the look at web PR #678 after it was merged). The title takes the keyboard when what the column
// turned to is there, and that may be seconds after the press, when the core is slow. By then the person may have
// put the keyboard somewhere else: into the search box of Today, into the box that saves (that case is in
// e2e/web-684-save-box.spec.ts: it presses the "+"), onto a card. It is not
// taken from there, and what is typed after goes where it was being typed. One rule, and no clock in it (user
// experience, web PR #678 c8119873729): a keyboard that the person moved is left alone; one that was not moved goes
// to the title, however late the column turns. A turn to an address the page has left is nobody's. And "Undo"
// pressed while the column holds that very item already: the address does not change, and the title is given the
// keyboard all the same.
test.describe("web#684: the title does not take the keyboard from where the person put it while the core was slow", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const panel = (page: Page) => page.getByTestId("panel");
  const shown = (page: Page, id: string) => expect(panel(page).locator(`[data-open-item="${id}"]`)).toHaveCount(1);
  /** Where the keyboard is: on nothing, or the element's tag, its words, and whether Tab stops at it. */
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return { on: a.tagName.toLowerCase(), says: (a.textContent ?? "").replace(/\s+/g, " ").trim(), tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
    });
  const TWO = { on: "h1", says: "网页 第二条：中间的", tab: -1, ring: false };
  const ONE = { on: "h1", says: "网页 第一条：最新存入的", tab: -1, ring: false };
  /** The core answers the read of one item this much later. */
  const late = (page: Page, id: string, ms: number) =>
    page.route(`**/v1/items/${id}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await new Promise((done) => setTimeout(done, ms));
      await route.fallback();
    });
  /** The first item is open beside Today's three, and its "seen" is pressed. */
  const seenOnTheFirst = async (page: Page, request: APIRequestContext) => {
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/");
    await shown(page, "v_one");
    await panel(page).locator('[data-act="seen"]').click();
  };
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  // A read that was held is over before the page is closed.
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: "wait" }));

  test("the next item comes late and the person is typing in the search box of Today: the keyboard stays in the box, and what is typed after is in it", async ({ page, request }) => {
    await late(page, "v_two", 1500);
    await seenOnTheFirst(page, request);
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await expect(box).toBeFocused();
    await page.keyboard.type("ab");
    await shown(page, "v_two");
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });

  test("the next item comes late and the keyboard was put on a card of the list: it is on that card still", async ({ page, request }) => {
    await late(page, "v_two", 1500);
    await seenOnTheFirst(page, request);
    const card = page.locator('[data-testid="split-list"] [data-open="/item/v_three"]');
    await card.focus();
    await shown(page, "v_two");
    await page.waitForTimeout(300);
    await expect(card).toBeFocused();
  });

  test("the next item comes six seconds late and the person did nothing: the keyboard is on its title, however late", async ({ page, request }) => {
    test.setTimeout(30_000);
    await late(page, "v_two", 6000);
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
  });

  test("the next item comes six seconds late and the person is typing in the search box: the keyboard stays in the box, and what is typed after is in it", async ({ page, request }) => {
    test.setTimeout(30_000);
    await late(page, "v_two", 6000);
    await seenOnTheFirst(page, request);
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await page.keyboard.type("ab");
    await shown(page, "v_two");
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });

  test("the core refuses the mark late and the person is typing in the search box: the column goes back to the item, and the keyboard stays in the box", async ({ page, request }) => {
    await page.route("**/v1/items/v_one/signal", async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { code: "forbidden", message: "编的：不让标。" } }) });
    });
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await page.keyboard.type("ab");
    await shown(page, "v_one");
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });

  test("the page went to another item by the browser's Back while the next one was late: the turn is nobody's, and the item that is shown is not given the keyboard", async ({ page, request }) => {
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click();
    await shown(page, "v_three");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
    await shown(page, "v_one");
    // The late item is held back here, and the route says when its read has begun and when it was let through: the
    // case goes back only once the read has begun, and looks only once it was let through. (It went back as soon as
    // the address had changed, and waited for the answer with `waitForResponse`. On a fast machine the way back came
    // before the page had begun to read the item, so there was no answer to wait for and the case ran out of time:
    // seen on main, run 52119589201, and in the trace of run 52121609877.)
    let begin = () => {};
    let through = () => {};
    const begun = new Promise<void>((done) => (begin = done));
    const let_through = new Promise<void>((done) => (through = done));
    await page.route("**/v1/items/v_two", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      begin();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fallback().catch(() => undefined);
      through();
    });
    await panel(page).locator('[data-act="seen"]').click();
    await expect.poll(() => here(page)).toBe("/item/v_two");
    await begun;
    await page.goBack();
    await expect.poll(() => here(page)).toBe("/item/v_three");
    await shown(page, "v_three");
    await let_through;
    await page.waitForTimeout(300);
    expect(await keyboard(page)).toEqual({ on: "body" });
  });

  test("Undo pressed while the column holds that item already: the keyboard is on its title, not on <body>", async ({ page, request }) => {
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
    await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
    await shown(page, "v_one");
    // Pressed with the keyboard (web#709): a ring that is drawn only for somebody who goes about with keys would be
    // drawn now, and there is none.
    await page.locator(".said").getByRole("button", { name: "撤销" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toHaveCount(0);
    await expect.poll(() => keyboard(page)).toEqual(ONE);
  });

  // web#709. The same, with that item still being read when "Undo" is pressed (it was opened again from the list and
  // the core is slow): there is no title in the column yet. The keyboard is not put on the title of the list's page;
  // it goes to the item's title when the item is there.
  test("Undo pressed while the column holds that item and it is still being read: the keyboard is not put on the list's title, and is on the item's title once it is there", async ({ page, request }) => {
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
    let begin = () => {};
    let through = () => {};
    const begun = new Promise<void>((done) => (begin = done));
    const let_through = new Promise<void>((done) => (through = done));
    await page.route("**/v1/items/v_one", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      begin();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fallback().catch(() => undefined);
      through();
    });
    await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
    await begun;
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(0);
    await page.locator(".said").getByRole("button", { name: "撤销" }).click();
    await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toHaveCount(0);
    // A moment after the press, the item not there yet: the keyboard is on nothing.
    await page.waitForTimeout(300);
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(0);
    expect(await keyboard(page)).toEqual({ on: "body" });
    await let_through;
    await shown(page, "v_one");
    await expect.poll(() => keyboard(page)).toEqual(ONE);
  });

  // web#726. The same, with the core slow to read that item (the fake holds each read of it, for itself, from the
  // moment it comes; a route of the page would not do: it holds a read before the browser has sent it). "Undo" has
  // the item read again, and the answer of the read from before is not used. The second read does not wait for the
  // first one's answer: the item is there in the time of one read, not of two (Chromium answered two reads of one
  // address one after the other: 5.8 s for a read that takes 3 s). And the keyboard goes where it went.
  test("Undo pressed while that item is still being read and the core is slow to read it: the item is there in the time of one read, not of two", async ({ page, request }) => {
    const HELD = 2000;
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
    const reads: string[] = [];
    page.on("request", (r) => void (r.method() === "GET" && new URL(r.url()).pathname === "/v1/items/v_one" && reads.push(r.url())));
    expect((await request.post("/__test/delay", { data: { ms: HELD, method: "GET", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    const begun = page.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === "/v1/items/v_one");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
    await begun;
    await page.locator(".said").getByRole("button", { name: "撤销" }).click();
    const pressed = Date.now();
    await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toHaveCount(0);
    await shown(page, "v_one");
    const took = Date.now() - pressed;
    // One read and what the page does round it; two reads, one after the other, are 4 s and more.
    expect(took).toBeGreaterThanOrEqual(HELD - 100);
    expect(took).toBeLessThan(HELD + 1000);
    // What is shown is the item after "Undo": its mark is gone, so "seen" can be pressed again.
    await expect(panel(page).locator('[data-act="seen"]')).toHaveCount(1);
    await expect.poll(() => keyboard(page)).toEqual(ONE);
    // As many reads as before: the one from before "Undo" and the one "Undo" asks for.
    expect(reads).toHaveLength(2);
  });

  // web#725 (from the look at web PR #718 afterwards). The same again, and the person puts the keyboard somewhere
  // else while the item is still being read: the item, once it is there, does not take it from there.
  /** "Undo" pressed with the first item, opened again from the list, still being read; `through()` lets the read answer. */
  const undoneWhileRead = async (page: Page, request: APIRequestContext) => {
    await seenOnTheFirst(page, request);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
    let asked = false;
    let through = () => {};
    const held = new Promise<void>((done) => (through = done));
    await page.route("**/v1/items/v_one", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      asked = true;
      await held;
      await route.fallback().catch(() => undefined);
    });
    await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
    await expect.poll(() => asked, { message: "the item opened from the list was not read" }).toBe(true);
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(0);
    await page.locator(".said").getByRole("button", { name: "撤销" }).click();
    await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toHaveCount(0);
    return through;
  };

  test("Undo pressed while the column holds that item and it is still being read, and the person types in the search box of Today meanwhile: the keyboard stays in the box when the item is there, and what is typed after is in it", async ({ page, request }) => {
    const through = await undoneWhileRead(page, request);
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await expect(box).toBeFocused();
    await page.keyboard.type("ab");
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(0);
    through();
    await shown(page, "v_one");
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });

  test("Undo pressed while the column holds that item and it is still being read, and the keyboard is put on a card of the list meanwhile: it is on that card still when the item is there", async ({ page, request }) => {
    const through = await undoneWhileRead(page, request);
    const card = page.locator('[data-testid="split-list"] [data-open="/item/v_three"]');
    await card.focus();
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(0);
    through();
    await shown(page, "v_one");
    await page.waitForTimeout(300);
    await expect(card).toBeFocused();
  });

  // web#727 (user experience, web#709 c8135551233). The item the column turned to cannot be read: the column holds
  // one sentence that says so and no title. The keyboard goes to that sentence, in the block that holds it (no stop
  // of Tab, no ring), not to `<body>` and not to the title of the list's page; and on to the item's title when the
  // item is read after all, unless the person put the keyboard elsewhere meanwhile.
  const failedBox = (page: Page) => panel(page).locator("[data-read-failed]");
  /** The core answers the read of one item with this failure, `ms` later; `mend()` lets the read through again. */
  const failing = async (page: Page, id: string, status: 500 | 404, ms = 0) => {
    let broken = true;
    await page.route(`**/v1/items/${id}`, async (route) => {
      if (route.request().method() !== "GET" || !broken) return route.fallback();
      if (ms) await new Promise((done) => setTimeout(done, ms));
      await route.fulfill({ status, json: { error: status === 404 ? { code: "not_found", message: "编的：没有。" } : { code: "internal", message: "编的：这一次没成。" } } }).catch(() => undefined);
    });
    return () => void (broken = false);
  };
  /** The keyboard is on the block that holds the column's one sentence: no stop of Tab, no ring, and what it says is the sentence. */
  const onTheSentence = async (page: Page) => {
    await expect(failedBox(page)).toBeFocused();
    const says = ((await failedBox(page).textContent()) ?? "").trim();
    expect(says).not.toBe("");
    expect(await keyboard(page)).toEqual({ on: "div", says, tab: -1, ring: false });
    await expect(panel(page).locator("h1")).toHaveCount(0);
  };
  const readAgain = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));

  for (const status of [500, 404] as const) {
    test(`seen pressed and the next item cannot be read (${status}): the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await failing(page, "v_two", status);
      await seenOnTheFirst(page, request);
      await onTheSentence(page);
    });

    test(`Undo pressed and the item it comes back to cannot be read (${status}): the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await seenOnTheFirst(page, request);
      await shown(page, "v_two");
      await expect.poll(() => keyboard(page)).toEqual(TWO);
      await failing(page, "v_one", status);
      await page.locator(".said").getByRole("button", { name: "撤销" }).click();
      await onTheSentence(page);
    });

    test(`Undo pressed while the column says already that this item cannot be read (${status}): the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await seenOnTheFirst(page, request);
      await shown(page, "v_two");
      await expect.poll(() => keyboard(page)).toEqual(TWO);
      await failing(page, "v_one", status);
      await page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click();
      await expect(panel(page).getByRole("alert")).toHaveCount(1);
      await page.locator(".said").getByRole("button", { name: "撤销" }).click();
      await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toHaveCount(0);
      await onTheSentence(page);
    });
  }

  test("the next item cannot be read, and the failure comes late: the keyboard is on the sentence once it is there", async ({ page, request }) => {
    await failing(page, "v_two", 500, 1500);
    await seenOnTheFirst(page, request);
    await onTheSentence(page);
  });

  test("seen pressed with the Enter key and the next item cannot be read: the sentence takes the keyboard, and no ring is drawn round it for somebody who goes about with keys", async ({ page, request }) => {
    await failing(page, "v_two", 500);
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/");
    await shown(page, "v_one");
    await panel(page).locator('[data-act="seen"]').press("Enter");
    await onTheSentence(page);
  });

  test("the next item cannot be read, the failure comes late, and the person is writing in Today's search box: the keyboard stays in the box, and what is typed after is in it", async ({ page, request }) => {
    await failing(page, "v_two", 500, 1500);
    await seenOnTheFirst(page, request);
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await expect(box).toBeFocused();
    await page.keyboard.type("ab");
    await expect(panel(page).getByRole("alert")).toHaveCount(1);
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });

  test("the next item cannot be read and the keyboard is on the sentence; the page reads again and the item is there: the keyboard is on its title", async ({ page, request }) => {
    const mend = await failing(page, "v_two", 500);
    await seenOnTheFirst(page, request);
    await onTheSentence(page);
    mend();
    await readAgain(page);
    await shown(page, "v_two");
    await expect.poll(() => keyboard(page)).toEqual(TWO);
  });

  test("the next item cannot be read and the keyboard is on the sentence; the person puts it on a card of the list, the page reads again and the item is there: the keyboard is on that card still", async ({ page, request }) => {
    const mend = await failing(page, "v_two", 500);
    await seenOnTheFirst(page, request);
    await onTheSentence(page);
    const card = page.locator('[data-testid="split-list"] [data-open="/item/v_three"]');
    await card.focus();
    mend();
    await readAgain(page);
    await shown(page, "v_two");
    await page.waitForTimeout(300);
    await expect(card).toBeFocused();
  });
});

// web#771 (user experience, web#727 c8151610100). Beside a daily digest's rows the column moves on after a mark as it
// does beside Today's list, by the same way: an item that cannot be read there takes the keyboard on its own sentence,
// gives it on to the title when the item is read after all, and takes it from nobody who put it elsewhere.
test.describe("web#771: beside a daily digest's rows, the item that cannot be read takes the keyboard on its own sentence", () => {
  const panel = (page: Page) => page.getByTestId("panel");
  const rows = (page: Page) => page.getByTestId("digest-rows");
  const failedBox = (page: Page) => panel(page).locator("[data-read-failed]");
  /** Where the keyboard is: on nothing, or the element's tag, the item of the column it is in, whether Tab stops at it and whether a ring is drawn round it. */
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return { on: a.tagName.toLowerCase(), item: a.closest("[data-open-item]")?.getAttribute("data-open-item") ?? null, tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
    });
  const readAgain = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside a daily digest's rows");
    await reset(request);
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  /**
   * The digest's first item is open beside the rows and "seen" is pressed on it; the item under it, which the column
   * goes on to, cannot be read. The ids of the digest's items, and `mend()`, which lets the read through again.
   */
  const seenAndTheNextFails = async (page: Page, status: 500 | 404) => {
    await signIn(page, "/digest");
    const items = await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!));
    expect(items.length).toBeGreaterThan(2);
    await rows(page).locator(`a.drow[data-item="${items[0]}"]`).click();
    await expect(panel(page).locator(`[data-open-item="${items[0]}"]`)).toHaveCount(1);
    let broken = true;
    await page.route(`**/v1/items/${items[1]}`, (route) =>
      route.request().method() === "GET" && broken ? route.fulfill({ status, json: { error: status === 404 ? { code: "not_found", message: "编的：没有。" } : { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback(),
    );
    await page.getByTestId("panel-foot").getByRole("button", { name: "看过了" }).click();
    await expect(page).toHaveURL(new RegExp(`/digest\\?item=${items[1]}$`));
    return { items, mend: () => void (broken = false) };
  };
  /** The keyboard is on the block that holds the column's one sentence, and not on <body>: no stop of Tab, no ring. */
  const onTheSentence = async (page: Page) => {
    await expect(failedBox(page)).toBeFocused();
    expect(((await failedBox(page).textContent()) ?? "").trim()).not.toBe("");
    expect(await keyboard(page)).toEqual({ on: "div", item: null, tab: -1, ring: false });
    await expect(panel(page).locator("h1")).toHaveCount(0);
  };

  for (const status of [500, 404] as const) {
    test(`seen pressed beside the digest's rows and the item under it cannot be read (${status}): the keyboard is on the sentence that says so, not on <body>`, async ({ page }) => {
      await seenAndTheNextFails(page, status);
      await onTheSentence(page);
    });
  }

  // web#773 (user experience, web#769 c8154441776): the taking out of the queue that the core refuses seconds after
  // the mark goes the same way beside the digest's rows as beside Today's list (web#769). The clock stands still while
  // the seconds are counted.
  test("beside the digest's rows, the core refuses to take the marked item out of the queue when the sentence has gone: it is said, the column stays on the row it went on to with the keyboard on that item's title, and the marked item's row says in the queue again", async ({ page }) => {
    await page.clock.install();
    await signIn(page, "/digest");
    const items = await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!));
    expect(items.length).toBeGreaterThan(2);
    const [marked] = items;
    const put = await page.evaluate(async (id) => (await fetch(`/v1/deep-read-queue/${id}`, { method: "PUT", headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).status, marked);
    expect(put).toBe(200);
    await page.goto(`/digest?item=${marked}`);
    await expect(panel(page).locator(`[data-open-item="${marked}"]`)).toHaveCount(1);
    await expect(page.getByTestId("item-state")).toContainText("在深挖队列里");
    await page.waitForLoadState("networkidle");
    const under = await rows(page).locator("a.drow[data-item]").evaluateAll((all, id) => (all[all.findIndex((a) => (a as HTMLElement).dataset.item === id) + 1] as HTMLElement).dataset.item!, marked);
    const asked: string[] = [];
    await page.route(`**/v1/deep-read-queue/${marked}`, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      asked.push("DELETE");
      return route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } });
    });
    await page.getByTestId("panel-foot").getByRole("button", { name: "看过了" }).click();
    await expect(page).toHaveURL(new RegExp(`/digest\\?item=${under}$`));
    await expect(panel(page).locator(`[data-open-item="${under}"]`)).toHaveCount(1);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", item: under, tab: -1, ring: false });
    await expect(page.locator(".said").getByRole("button", { name: "撤销" })).toBeVisible();
    await expect(rows(page).locator(`a.drow[data-item="${marked}"]`).getByTestId("rest-state")).toHaveText("你标的：看过了");
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 250));
    await page.clock.fastForward(7000);
    expect(asked).toEqual([]);
    await page.clock.fastForward(2000);
    await page.clock.resume();
    await expect.poll(() => asked).toEqual(["DELETE"]);
    await expect(page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(rows(page).locator(`a.drow[data-item="${marked}"]`).getByTestId("rest-state")).toHaveText("在深挖队列里");
    expect(await here(page)).toBe(`/digest?item=${under}`);
    await expect(panel(page).locator(`[data-open-item="${under}"]`)).toHaveCount(1);
    await expect(panel(page).locator(`[data-open-item="${marked}"]`)).toHaveCount(0);
    expect(await keyboard(page)).toEqual({ on: "h1", item: under, tab: -1, ring: false });
  });

  test("beside the digest's rows the keyboard is on the sentence; the page reads again and the item is there: the keyboard is on that item's title", async ({ page }) => {
    const { items, mend } = await seenAndTheNextFails(page, 500);
    await onTheSentence(page);
    mend();
    await readAgain(page);
    await expect(panel(page).locator(`[data-open-item="${items[1]}"]`)).toHaveCount(1);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", item: items[1], tab: -1, ring: false });
  });

  test("beside the digest's rows the keyboard is on the sentence; the person puts it on a row of the digest, the page reads again and the item is there: the keyboard is on that row still", async ({ page }) => {
    const { items, mend } = await seenAndTheNextFails(page, 500);
    await onTheSentence(page);
    const row = rows(page).locator(`a.drow[data-item="${items[2]}"]`);
    await row.focus();
    mend();
    await readAgain(page);
    await expect(panel(page).locator(`[data-open-item="${items[1]}"]`)).toHaveCount(1);
    await expect(panel(page).locator("h1")).toHaveCount(1);
    await expect(row).toBeFocused();
  });
});

// web#774 (measured on web#771, c8152823253). Beside the queue a mark does not turn the column: the item is read again
// where it stands. When that read fails the column holds the one sentence that says so and the button that was pressed
// is gone with the rest: the keyboard goes to the sentence, as it does beside Today's list (web#727), and not to
// <body>; on to the title when the item is read after all; and from nobody who put it elsewhere.
test.describe("web#774: beside the queue, an item that cannot be read again after a mark takes the keyboard on its own sentence", () => {
  const ID = "it_queued";
  const panel = (page: Page) => page.getByTestId("panel");
  const failedBox = (page: Page) => panel(page).locator("[data-read-failed]");
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return { on: a.tagName.toLowerCase(), column: !!a.closest('[data-testid="panel"]'), tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
    });
  const readAgain = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: "wait" }));
  /** The item is open beside the queue and read; from here on its read fails, `ms` later. `mend()` lets it through again. */
  const openThenFailing = async (page: Page, status: 500 | 404, ms = 0) => {
    await signIn(page, `/notes/queue?item=${ID}&from=read`);
    await expect(panel(page).locator(`[data-open-item="${ID}"]`)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    let broken = true;
    await page.route(`**/v1/items/${ID}`, async (route) => {
      if (route.request().method() !== "GET" || !broken) return route.fallback();
      if (ms) await new Promise((done) => setTimeout(done, ms));
      await route.fulfill({ status, json: { error: status === 404 ? { code: "not_found", message: "编的：没有。" } : { code: "internal", message: "编的：这一次没成。" } } }).catch(() => undefined);
    });
    return () => void (broken = false);
  };
  /** The keyboard is on the block that holds the column's one sentence: in the column, no stop of Tab, no ring; and the column was not turned. */
  const onTheSentence = async (page: Page) => {
    await expect(failedBox(page)).toBeFocused();
    expect(((await failedBox(page).textContent()) ?? "").trim()).not.toBe("");
    expect(await keyboard(page)).toEqual({ on: "div", column: true, tab: -1, ring: false });
    await expect(panel(page).locator("h1")).toHaveCount(0);
    expect(await here(page)).toBe(`/notes/queue?item=${ID}&from=read`);
  };

  for (const [act, status] of [["seen", 500], ["not_interested", 500], ["seen", 404]] as const) {
    test(`${act} pressed beside the queue and the item cannot be read again (${status}): the keyboard is on the sentence that says so, not on <body>`, async ({ page }) => {
      await openThenFailing(page, status);
      await panel(page).locator(`[data-act="${act}"]`).click();
      await onTheSentence(page);
    });
  }

  test("beside the queue the keyboard is on the sentence after a mark; the item is read after all: the keyboard goes to its title", async ({ page }) => {
    const mend = await openThenFailing(page, 500);
    await panel(page).locator('[data-act="seen"]').click();
    await onTheSentence(page);
    mend();
    await readAgain(page);
    await expect(panel(page).locator(`[data-open-item="${ID}"]`)).toHaveCount(1);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
  });

  test("beside the queue the keyboard is on the sentence after a mark; the person puts it on a card of the queue and the item is read after all: the keyboard is on that card still", async ({ page }) => {
    const mend = await openThenFailing(page, 500);
    await panel(page).locator('[data-act="seen"]').click();
    await onTheSentence(page);
    const card = page.locator("li.queue-item a.tcard").first();
    await card.focus();
    mend();
    await readAgain(page);
    await expect(panel(page).locator(`[data-open-item="${ID}"]`)).toHaveCount(1);
    await expect(panel(page).locator("h1")).toHaveCount(1);
    await expect(card).toBeFocused();
  });

  test("seen pressed beside the queue, the read that follows fails late and the person has put the keyboard on a card of the queue meanwhile: it is on that card still when the column says the item cannot be read", async ({ page }) => {
    await openThenFailing(page, 500, 1500);
    await panel(page).locator('[data-act="seen"]').click();
    const card = page.locator("li.queue-item a.tcard").first();
    await card.focus();
    await expect(failedBox(page)).toHaveCount(1);
    await expect(card).toBeFocused();
  });

  test("seen pressed beside the queue, the read that follows fails late and the person has pressed on words of the page that take no keyboard meanwhile: the keyboard is on nothing still, as they left it", async ({ page }) => {
    await openThenFailing(page, 500, 1500);
    await panel(page).locator('[data-act="seen"]').click();
    // The heading over the queue is words only: a press there gives the keyboard to nothing.
    await page.getByTestId("queue-page").getByRole("heading").first().click();
    expect(await keyboard(page)).toEqual({ on: "body" });
    await expect(failedBox(page)).toHaveCount(1);
    await expect(panel(page).locator("h1")).toHaveCount(0);
    expect(await keyboard(page)).toEqual({ on: "body" });
  });

  test("seen pressed beside the queue and the item is read again as it should be: the column holds the item still, and the keyboard is on the item's title", async ({ page }) => {
    await signIn(page, `/notes/queue?item=${ID}&from=read`);
    await expect(panel(page).locator(`[data-open-item="${ID}"]`)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${ID}`);
    await panel(page).locator('[data-act="seen"]').click();
    expect((await read).ok()).toBe(true);
    await expect(page.getByTestId("item-state")).toContainText("看过了");
    await expect(failedBox(page)).toHaveCount(0);
    // The button that was pressed is there no more: the title has the keyboard, not the button drawn in its place (web#793).
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    expect(await here(page)).toBe(`/notes/queue?item=${ID}&from=read`);
  });
});

// web#680 (from the look at PR #678 afterwards, web#666 c8118760035). The notice with "Undo" goes by itself after
// eight seconds. Somebody on their way to "Undo" with the Tab key (six presses) or with the mouse must find it still
// there: it does not go while the keyboard is in it or the mouse is on it, in either way alone and when one of the
// two leaves while the other stays. Left alone, it counts six seconds again and goes, as a notice let go of always
// did. The page's clock is put forward here; nothing is waited out.
test.describe("web#680: the notice with Undo does not go while the keyboard is in it or the mouse is on it", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const panel = (page: Page) => page.getByTestId("panel");
  const shown = (page: Page, id: string) => expect(panel(page).locator(`[data-open-item="${id}"]`)).toHaveCount(1);
  const notice = (page: Page) => page.locator(".said");
  const undo = (page: Page) => notice(page).getByRole("button", { name: "撤销" });
  /**
   * The page's clock stands still from here on, and goes on only as it is put forward (web#742): the seconds a case
   * counts are the page's, with none of the machine's among them. The page does nothing of its own meanwhile (it
   * reads and draws by the clock), so a step that needs it to lets the clock go first (`goes`).
   */
  const still = async (page: Page) => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 250));
  const goes = (page: Page) => page.clock.resume();
  /** The first item is marked "seen" beside Today's list: the notice with "Undo" stands, the mouse is nowhere near it, and the clock stands still. */
  const marked = async (page: Page, request: APIRequestContext) => {
    await page.clock.install();
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/");
    await shown(page, "v_one");
    await panel(page).locator('[data-act="seen"]').click();
    await shown(page, "v_two");
    await expect(undo(page)).toBeVisible();
    await page.mouse.move(2, 2);
    await still(page);
  };
  /** The mouse on the notice's words, not on what is pressed in it. */
  const mouseOn = async (page: Page) => {
    const at = (await notice(page).locator("span").first().boundingBox())!;
    await page.mouse.move(at.x + 4, at.y + at.height / 2, { steps: 4 });
  };
  /** The keyboard on "Undo", by the Tab key and nothing else. */
  const tabbedTo = async (page: Page) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if (await undo(page).evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error("Tab did not reach Undo in twenty presses");
  };
  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  test("left alone it goes after its eight seconds", async ({ page, request }) => {
    await marked(page, request);
    // The clock runs on by itself as well: what the case's own steps took is on top of what it is put forward by.
    await page.clock.fastForward(6000);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2500);
    await expect(notice(page)).toHaveCount(0);
  });

  test("the keyboard on Undo, reached with Tab: long past the eight seconds the notice is there, and Enter undoes", async ({ page, request }) => {
    await marked(page, request);
    await tabbedTo(page);
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeFocused();
    await goes(page);
    await page.keyboard.press("Enter");
    await shown(page, "v_one");
    await expect(undo(page)).toHaveCount(0);
  });

  test("the mouse resting on the notice: long past the eight seconds it is there, and a click on Undo undoes", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeVisible();
    await goes(page);
    await undo(page).click();
    await shown(page, "v_one");
    await expect(undo(page)).toHaveCount(0);
  });

  test("the keyboard on Undo while the mouse passes over the notice and leaves: the notice is there still", async ({ page, request }) => {
    await marked(page, request);
    await tabbedTo(page);
    await mouseOn(page);
    await page.mouse.move(2, 2, { steps: 4 });
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeFocused();
  });

  test("the mouse resting on the notice while the keyboard comes into it and leaves it: the notice is there still", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await tabbedTo(page);
    await undo(page).evaluate((el: HTMLElement) => el.blur());
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeVisible();
  });

  test("the mouse leaves the notice it rested on: six seconds later the notice goes", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await page.clock.fastForward(30_000);
    await expect(notice(page)).toHaveCount(1);
    await page.mouse.move(2, 2, { steps: 4 });
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  test("the keyboard leaves the notice it was in: six seconds later the notice goes", async ({ page, request }) => {
    await marked(page, request);
    await tabbedTo(page);
    await page.clock.fastForward(30_000);
    await expect(notice(page)).toHaveCount(1);
    await page.keyboard.press("Tab");
    await expect(undo(page)).not.toBeFocused();
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  // web#743 (user experience, web#680 c8140317574). The column beside the list is drawn anew when it turns to the
  // next item, and the notice's place with it. The mouse that rested on the notice before lies on the new one's
  // place: the new notice is kept as one that takes another's place at the top is, and has its own eight seconds
  // when no mouse was there. The next item is marked with the keyboard, so that the mouse is not moved.
  /** The item in the column marked "seen" with the Enter key: the column turns to `next`, and a new notice with "Undo" stands. */
  const markedNext = async (page: Page, next: string) => {
    await goes(page);
    await panel(page).locator('[data-act="seen"]').press("Enter");
    await shown(page, next);
    await expect(undo(page)).toBeVisible();
    await still(page);
  };

  test("the mouse resting on the notice while the column turns to the next item: the new notice is kept, its Undo undoes the newer mark, and six seconds after the mouse leaves it goes", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await markedNext(page, "v_three");
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeVisible();
    await page.mouse.move(2, 2, { steps: 4 });
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
    // It was the new notice that stood: the second item is marked still, and the first too.
    await shown(page, "v_three");
  });

  test("the mouse resting on the notice while the column turns to the next item, and Undo clicked long after: the newer mark is the one undone", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await markedNext(page, "v_three");
    await page.clock.fastForward(30_000);
    await goes(page);
    await undo(page).click();
    await shown(page, "v_two");
  });

  test("the mouse nowhere near the notice while the column turns to the next item: the new notice has its eight seconds, not six", async ({ page, request }) => {
    await marked(page, request);
    await markedNext(page, "v_three");
    await page.clock.fastForward(6500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  test("the mouse resting on a notice with nothing to press while the column turns to the next item: the new notice with Undo is kept, and six seconds after the mouse leaves it goes", async ({ page, request }) => {
    await marked(page, request);
    await goes(page);
    await undo(page).click();
    await shown(page, "v_one");
    await expect(notice(page)).toHaveText("已撤销。");
    await mouseOn(page);
    await markedNext(page, "v_two");
    await page.clock.fastForward(30_000);
    await expect(undo(page)).toBeVisible();
    await page.mouse.move(2, 2, { steps: 4 });
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  test("the notice's place taken off the page from under the mouse that kept it, and the notice drawn elsewhere: six seconds later it goes", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await page.clock.fastForward(30_000);
    await expect(notice(page)).toHaveAttribute("data-at", "panel");
    // Another page of the app, without loading it again: the column is gone, and the notice stands at the top.
    await goes(page);
    await page.evaluate(() => {
      history.pushState(null, "", "/feedback");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(notice(page)).toHaveAttribute("data-at", "top");
    await still(page);
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  // web#742 (from the look at web PR #728 afterwards). Four places that could be broken with every case green.
  test("a notice with nothing to press, and the mouse moved onto it: it is not kept, and goes six seconds after the keyboard left the notice before it", async ({ page, request }) => {
    await marked(page, request);
    // "Undo" by the keyboard, so that no mouse was on the notice it stood in.
    await tabbedTo(page);
    await goes(page);
    await page.keyboard.press("Enter");
    await shown(page, "v_one");
    await expect(notice(page)).toHaveText("已撤销。");
    await still(page);
    await mouseOn(page);
    // The keyboard was in the notice with "Undo" and left it as that went: six seconds from then (not the five of a
    // notice nobody touched), and no longer for the mouse.
    await page.clock.fastForward(4500);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(2000);
    await expect(notice(page)).toHaveCount(0);
  });

  test("the mouse resting on the notice's words, pressed and let go there: long past the eight seconds the notice is there", async ({ page, request }) => {
    await marked(page, request);
    await mouseOn(page);
    await page.mouse.down();
    await page.mouse.up();
    await page.clock.fastForward(14_000);
    await expect(undo(page)).toBeVisible();
  });

  test("on an item's own page, where the notice stands at the top, a notice with Undo takes the place of another under a mouse that rested there and has not moved: long past the eight seconds it is there", async ({ page, request }) => {
    await page.setViewportSize({ width: 900, height: 860 });
    await page.clock.install();
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/item/v_one");
    const seen = (id: string) => page.locator(`[data-open-item="${id}"] [data-act="seen"]`);
    // Marked on its own page, the item gives way to Today's list, and the notice stands at the top of that.
    await seen("v_one").click();
    await expect(page.locator('a[href="/item/v_two"]')).toBeVisible();
    await expect(undo(page)).toBeVisible();
    await expect(notice(page)).toHaveAttribute("data-at", "top");
    await mouseOn(page);
    // The next item is opened and marked with the keyboard: the mouse does not move, and the notice's place is the same one.
    await page.locator('a[href="/item/v_two"]').press("Enter");
    await seen("v_two").press("Enter");
    await expect(page.locator('a[href="/item/v_three"]')).toBeVisible();
    await expect(undo(page)).toBeVisible();
    await still(page);
    await page.clock.fastForward(14_000);
    await expect(undo(page)).toBeVisible();
    // It is the newer notice that stands: its Undo brings back the second item's mark, not the first one's.
    await goes(page);
    await undo(page).click();
    await expect(page.locator('a[href="/item/v_two"]')).not.toContainText("看过了");
    await expect(page.locator('a[href="/item/v_one"]')).toContainText("看过了");
  });

  test("the notice drawn under a mouse that lies still where it comes to stand: it is not kept for that, and goes after its eight seconds", async ({ page, request }) => {
    await marked(page, request);
    // Where the notice stands, learnt from the first one; then that one is let go by itself.
    const at = (await notice(page).locator("span").first().boundingBox())!;
    await page.clock.fastForward(9000);
    await expect(notice(page)).toHaveCount(0);
    await page.mouse.move(at.x + 4, at.y + at.height / 2, { steps: 4 });
    await markedNext(page, "v_three");
    const now = (await notice(page).locator("span").first().boundingBox())!;
    expect(Math.abs(now.y - at.y), "the second notice stands where the first stood").toBeLessThan(at.height / 2);
    await page.clock.fastForward(7000);
    await expect(notice(page)).toHaveCount(1);
    await page.clock.fastForward(1500);
    await expect(notice(page)).toHaveCount(0);
  });
});

// web#717, the way back. An item in the queue that is marked seen or not interested is marked at once, and is asked out
// of the queue when the sentence about the mark, the one with "Undo", goes: by itself after its eight seconds, later
// when the mouse or the keyboard keeps it, at once when a newer sentence takes its place or the page goes behind
// something or away. Until then every page shows the item as marked and out of the queue, whatever the core says when
// it is read meanwhile; "Undo" takes back the mark and nothing else, and the item's row in the queue was never touched.
test.describe("web#717: an item in the queue that is marked leaves the queue when the sentence about the mark goes", () => {
  const SIGNAL = "/v1/items/it_one/signal";
  const QUEUE = "/v1/deep-read-queue/it_one";
  const MARKED = [`sent PUT ${SIGNAL}`, `204 PUT ${SIGNAL}`];
  const LEFT = [`sent DELETE ${QUEUE}`, `204 DELETE ${QUEUE}`];
  const UNMARKED = [`sent DELETE ${SIGNAL}`, `204 DELETE ${SIGNAL}`];
  const WORD = { seen: "看过了", not_interested: "不感兴趣" } as const;
  type Act = keyof typeof WORD;
  const undoOf = (page: Page) => page.locator(".said").getByRole("button", { name: "撤销" });
  const button = (page: Page, act: string, id = "it_one") => page.locator(`[data-open-item="${id}"] [data-act="${act}"]`);
  const stateLine = (page: Page) => page.getByTestId("item-state");
  /** Another address of the app, without loading the page again: a page loaded again is a page that went away. */
  const goIn = (page: Page, address: string) =>
    page.evaluate((address) => {
      history.pushState(null, "", address);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, address);
  /** What the page wrote about the one item, in the order it was sent and answered. */
  const writesOf = (page: Page) => {
    const writes: string[] = [];
    const ours = (url: string) => /\/it_one(\/|$)/.test(new URL(url).pathname);
    page.on("request", (r) => void (r.method() !== "GET" && ours(r.url()) && writes.push(`sent ${r.method()} ${new URL(r.url()).pathname}`)));
    page.on("response", (r) => void (r.request().method() !== "GET" && ours(r.url()) && writes.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)));
    return writes;
  };
  /** When the core put the item into the queue: the same for as long as its row there is the same row. */
  const rowOf = (page: Page) =>
    page.evaluate(async () => {
      const q = await (await fetch("/v1/deep-read-queue", { headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json();
      return (q.entries as { item_id: string; added_at: string }[]).find((e) => e.item_id === "it_one")?.added_at ?? null;
    });
  /** The one item of Today, in the queue, on its own page; no sentence stands. `more`: a second item, not in the queue. */
  const queued = async (page: Page, request: APIRequestContext, more = false) => {
    await reset(request);
    await page.clock.install();
    const one = { id: "it_one", title: "编的一条：值得深挖的", url: "https://made-up.example/one", age_ms: 2 * H, analysis: { verdict: "worth_deep_dive", summary: "编的一句概述。" } };
    const two = { id: "it_two", title: "编的第二条", url: "https://made-up.example/two", age_ms: 3 * H, analysis: { verdict: "worth_deep_dive", summary: "编的第二句概述。" } };
    expect((await page.request.post("/__test/today-items", { data: { items: more ? [one, two] : [one] } })).ok()).toBe(true);
    await signIn(page, "/");
    const put = await page.evaluate(async (path) => (await fetch(path, { method: "PUT", headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).status, QUEUE);
    expect(put).toBe(200);
    await page.goto("/item/it_one");
    await expect(stateLine(page)).toContainText("在深挖队列里");
    await page.waitForLoadState("networkidle");
    const added = await rowOf(page);
    expect(added).not.toBeNull();
    return { writes: writesOf(page), added };
  };
  /** The mark is pressed and the core has answered it: its sentence stands, with "Undo". */
  const mark = async (page: Page, writes: string[], act: Act = "seen") => {
    await button(page, act).click();
    await expect.poll(() => writes).toEqual(MARKED);
    await expect(undoOf(page)).toBeVisible();
  };
  /**
   * As long as a hand takes to press another mark where it pressed one: a mark that comes to the place of the one
   * pressed is not pressed for half a second (web#824), and these cases press at once what a person would aim at first.
   */
  const aHandLater = (page: Page) => page.waitForTimeout(600);
  /** The item's page again. Beside Today's list the column has moved on from the item that was marked. */
  const itemAgain = async (page: Page) => {
    if (wide(page)) await goIn(page, "/item/it_one");
    await expect(page.locator('[data-open-item="it_one"]')).toHaveCount(1);
  };
  /** The item's page shows it as marked and not in the queue: the mark with its way back, and the buttons of an item that carries that mark. */
  const shownOut = async (page: Page, act: Act = "seen") => {
    await expect(stateLine(page)).toContainText(WORD[act]);
    await expect(stateLine(page)).not.toContainText("在深挖队列里");
    await expect(stateLine(page).getByRole("button")).toHaveText("撤销");
    await expect(button(page, act)).toHaveCount(0);
    await expect(button(page, act === "seen" ? "not_interested" : "seen")).toBeVisible();
    await expect(button(page, "deep_dive")).toHaveText("深挖");
  };
  /** The item's page shows it in the queue with no mark: as it was before anything was pressed. */
  const shownQueued = async (page: Page) => {
    await expect(stateLine(page)).toContainText("在深挖队列里");
    for (const word of Object.values(WORD)) await expect(stateLine(page)).not.toContainText(word);
    for (const act of ["seen", "not_interested"]) await expect(button(page, act)).toBeVisible();
    await expect(button(page, "deep_dive")).toHaveText("已在深挖队列");
  };
  /** Every list is told to read again, as a notification that arrives does, and `path` has been read anew. */
  const readAgain = async (page: Page, path: string) => {
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === path);
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
    expect((await read).ok()).toBe(true);
    await page.waitForLoadState("networkidle");
  };
  /** The page is put behind something (another tab, another app), as the browser tells it; or brought back. */
  const behind = (page: Page, hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  /** Which requests the page asked the browser to see through without it, by method and path. */
  const seenThrough = async (page: Page) => {
    await page.addInitScript(() => {
      const kept: string[] = ((window as unknown as { keptAlive: string[] }).keptAlive = []);
      const ask = window.fetch;
      window.fetch = (input, init) => {
        if (init?.keepalive) kept.push(`${init.method} ${typeof input === "string" ? input : ""}`);
        return ask(input, init);
      };
    });
    return () => page.evaluate(() => (window as unknown as { keptAlive: string[] }).keptAlive);
  };

  for (const act of ["seen", "not_interested"] as const) {
    test(`${act} pressed: while its sentence stands the mark is all that was sent and the item's row in the queue is the same row; the sentence gone by itself, the item is asked out of the queue, once`, async ({ page, request }) => {
      const { writes, added } = await queued(page, request);
      await mark(page, writes, act);
      await page.clock.fastForward(6000);
      await expect(undoOf(page)).toBeVisible();
      expect(writes).toEqual(MARKED);
      expect(await kept(page, "it_one")).toEqual({ signal: act, in_queue: true });
      expect(await rowOf(page)).toBe(added);
      await page.clock.fastForward(3000);
      await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
      await expect(undoOf(page)).toHaveCount(0);
      await page.clock.fastForward(30_000);
      await page.waitForLoadState("networkidle");
      expect(writes).toEqual([...MARKED, ...LEFT]);
      expect(await kept(page, "it_one")).toEqual({ signal: act, in_queue: false });
    });
  }

  test("a newer sentence takes the place of the one about the mark: the item is asked out of the queue at that moment, not eight seconds on", async ({ page, request }) => {
    const { writes } = await queued(page, request, true);
    await mark(page, writes);
    // Another item is marked: beside Today's list the column has moved on to it, on a phone it is gone to.
    if (!wide(page)) await goIn(page, "/item/it_two");
    await expect(button(page, "seen", "it_two")).toBeVisible();
    expect(writes).toEqual(MARKED);
    await aHandLater(page);
    await button(page, "seen", "it_two").click();
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    await page.waitForLoadState("networkidle");
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: false });
    expect(await kept(page, "it_two")).toEqual({ signal: "seen", in_queue: false });
  });

  test("the mouse on the sentence keeps it: long past the eight seconds nothing is asked of the queue, and with the mouse off it the item is asked out when the sentence goes", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a mouse");
    const { writes } = await queued(page, request);
    await mark(page, writes);
    const at = (await page.locator(".said span").first().boundingBox())!;
    await page.mouse.move(at.x + 4, at.y + at.height / 2, { steps: 4 });
    await page.clock.fastForward(30_000);
    await expect(undoOf(page)).toBeVisible();
    expect(writes).toEqual(MARKED);
    await page.mouse.move(2, 2, { steps: 4 });
    await page.clock.fastForward(4500);
    expect(writes).toEqual(MARKED);
    await page.clock.fastForward(2000);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
  });

  test("the keyboard on Undo keeps the sentence: long past the eight seconds nothing is asked of the queue, and with the keyboard off it the item is asked out when the sentence goes", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await undoOf(page).focus();
    await page.clock.fastForward(30_000);
    await expect(undoOf(page)).toBeVisible();
    expect(writes).toEqual(MARKED);
    await undoOf(page).evaluate((el: HTMLElement) => el.blur());
    await page.clock.fastForward(4500);
    expect(writes).toEqual(MARKED);
    await page.clock.fastForward(2000);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
  });

  test("the page goes behind something: the item is asked out of the queue at that moment, by a request the browser sees through, and the sentence with Undo goes with it; back in front nothing more is sent", async ({ page, request }) => {
    const keptAlive = await seenThrough(page);
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await behind(page, true);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    expect(await keptAlive()).toEqual([`DELETE ${QUEUE}`]);
    await expect(undoOf(page)).toHaveCount(0);
    await behind(page, false);
    await page.clock.fastForward(30_000);
    await page.waitForLoadState("networkidle");
    expect(writes).toEqual([...MARKED, ...LEFT]);
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: false });
  });

  test("the keyboard is on Undo and the page goes behind something: the item is asked out of the queue and the sentence goes all the same, kept by nothing", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await undoOf(page).focus();
    await page.clock.fastForward(30_000);
    await expect(undoOf(page)).toBeVisible();
    expect(writes).toEqual(MARKED);
    await behind(page, true);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    await expect(undoOf(page)).toHaveCount(0);
  });

  test("what is sent as the page is put away is a request the browser sees through without the page", async ({ page, request }) => {
    const keptAlive = await seenThrough(page);
    const { writes } = await queued(page, request);
    await mark(page, writes);
    expect(await keptAlive()).toEqual([]);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    expect(await keptAlive()).toEqual([`DELETE ${QUEUE}`]);
  });

  test("the page is told it is being put away: the item is asked out of the queue at that moment, and once, and the sentence with Undo goes with it", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    await expect(undoOf(page)).toHaveCount(0);
    await behind(page, true);
    await page.clock.fastForward(30_000);
    expect(writes).toEqual([...MARKED, ...LEFT]);
  });

  test("the page is left for another site while the sentence stands: the core has the item out of the queue all the same", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await page.goto("about:blank");
    await page.goto("/item/it_one");
    await expect.poll(() => kept(page, "it_one")).toEqual({ signal: "seen", in_queue: false });
  });

  test("the page goes behind something before the core has answered the mark: nothing is asked of the queue then, the sentence stays, and the item is asked out when it goes", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    let answer = () => {};
    await page.route(/\/v1\/items\/it_one\/signal$/, (route) => (route.request().method() === "PUT" ? void (answer = () => void route.continue()) : route.fallback()));
    await button(page, "seen").click();
    await expect.poll(() => writes).toEqual([MARKED[0]]);
    await expect(undoOf(page)).toBeVisible();
    await behind(page, true);
    await behind(page, false);
    await expect(undoOf(page)).toBeVisible();
    expect(writes).toEqual([MARKED[0]]);
    answer();
    await expect.poll(() => writes).toEqual(MARKED);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.clock.fastForward(9000);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
  });

  test("while the sentence stands the item's page is read again and the core says in the queue: the page shows it marked and out of the queue still", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await itemAgain(page);
    await shownOut(page);
    await readAgain(page, "/v1/items/it_one");
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
    await shownOut(page);
    expect(writes).toEqual(MARKED);
  });

  test("while the sentence stands the queue's page has no card for the item, read again or not, and the item's entry opened by its address says it is not in the queue", async ({ page, request }) => {
    const { writes, added } = await queued(page, request);
    await mark(page, writes);
    await goIn(page, "/notes/queue");
    await expect(page.getByTestId("queue-empty")).toBeVisible();
    await expect(page.locator('li.queue-item[data-item="it_one"]')).toHaveCount(0);
    await readAgain(page, "/v1/deep-read-queue");
    expect(await rowOf(page)).toBe(added);
    await expect(page.getByTestId("queue-empty")).toBeVisible();
    await expect(page.locator('li.queue-item[data-item="it_one"]')).toHaveCount(0);
    await goIn(page, "/notes/queue?read=it_one");
    await expect(page.getByText("这一条已经不在深挖队列里了。")).toBeVisible();
    expect(writes).toEqual(MARKED);
  });

  test("while the sentence stands Today has the item among what is handled, with its mark and not as queued, read again or not", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await goIn(page, "/");
    const row = page.locator('li.today-row[data-item="it_one"]');
    await expect(row).toHaveAttribute("data-mark", "seen");
    await expect(row).toHaveAttribute("data-handled", "");
    await readAgain(page, "/v1/items");
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
    await expect(row).toHaveAttribute("data-mark", "seen");
    await expect(row).toHaveAttribute("data-handled", "");
    expect(writes).toEqual(MARKED);
  });

  test("Undo pressed in the sentence: the mark is taken back and nothing was ever asked of the queue; the item is in the queue as it was, in the same row", async ({ page, request }) => {
    const { writes, added } = await queued(page, request);
    await mark(page, writes);
    await undoOf(page).click();
    await expect.poll(() => writes).toEqual([...MARKED, ...UNMARKED]);
    await itemAgain(page);
    await shownQueued(page);
    await page.clock.fastForward(30_000);
    await page.waitForLoadState("networkidle");
    expect(writes).toEqual([...MARKED, ...UNMARKED]);
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
    expect(await rowOf(page)).toBe(added);
    await shownQueued(page);
  });

  test("while the sentence stands, the way back beside the item's mark does what Undo does: the mark is taken back, nothing is asked of the queue, the same row", async ({ page, request }) => {
    const { writes, added } = await queued(page, request);
    await mark(page, writes);
    await itemAgain(page);
    await stateLine(page).getByRole("button", { name: "撤销" }).click();
    await expect.poll(() => writes).toEqual([...MARKED, ...UNMARKED]);
    await shownQueued(page);
    await page.clock.fastForward(30_000);
    await page.waitForLoadState("networkidle");
    expect(writes).toEqual([...MARKED, ...UNMARKED]);
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
    expect(await rowOf(page)).toBe(added);
  });

  test("the core refuses to take the item out, and of the two reads of the item that follow, the one asked first answers last: the item's own page shows it in the queue with its mark all the same", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "the item's own page reads the item twice then; beside a list it is read once");
    const { writes } = await queued(page, request);
    await page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
    await mark(page, writes);
    await page.waitForLoadState("networkidle");
    // From here on: the first read of the item is held back until the second has its answer.
    let reads = 0;
    let first = () => {};
    const held = new Promise<void>((done) => (first = done));
    await page.route(/\/v1\/items\/it_one$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      reads += 1;
      if (reads === 1) {
        await held;
        return route.fallback();
      }
      const answer = await route.fetch();
      await route.fulfill({ response: answer });
      if (reads === 2) first();
    });
    await page.clock.fastForward(9000);
    await expect(page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first()).toBeVisible();
    await expect.poll(() => reads).toBe(2);
    await page.waitForLoadState("networkidle");
    await expect(stateLine(page)).toContainText("在深挖队列里");
    for (const act of ["seen", "not_interested"]) await expect(button(page, act)).toBeVisible();
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
  });

  // "Deep dive" pressed on the item ends the same way whether its sentence still stood or had gone: in the queue, no
  // mark, said in the same words. What differs is what was asked of the queue: nothing, or out and in again.
  const dived = async (page: Page) => {
    await expect(saidSentence(page)).toHaveText("已加入深挖队列。");
    await expect(undoOf(page)).toBeVisible();
    await itemAgain(page);
    await shownQueued(page);
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: true });
  };
  test("while the sentence stands, Deep dive pressed on the item: nothing is asked of the queue, the mark is taken away, and the item is in the queue in the same row", async ({ page, request }) => {
    const { writes, added } = await queued(page, request);
    await mark(page, writes);
    await itemAgain(page);
    await button(page, "deep_dive").click();
    await expect.poll(() => writes).toEqual([...MARKED, ...UNMARKED]);
    await dived(page);
    await page.clock.fastForward(30_000);
    await page.waitForLoadState("networkidle");
    expect(writes).toEqual([...MARKED, ...UNMARKED]);
    expect(await rowOf(page)).toBe(added);
  });
  test("the sentence gone, Deep dive pressed on the item: it is put into the queue anew and the mark is taken away, and it looks as it does when pressed while the sentence stood", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await page.clock.fastForward(9000);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    await itemAgain(page);
    await shownOut(page);
    await button(page, "deep_dive").click();
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT, `sent PUT ${QUEUE}`, `200 PUT ${QUEUE}`, ...UNMARKED]);
    await dived(page);
  });

  test("the sentence gone, the way back beside the item's mark takes back the mark and does not put the item into the queue again", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await page.clock.fastForward(9000);
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT]);
    await itemAgain(page);
    await shownOut(page);
    await stateLine(page).getByRole("button", { name: "撤销" }).click();
    await expect.poll(() => writes).toEqual([...MARKED, ...LEFT, ...UNMARKED]);
    await page.waitForLoadState("networkidle");
    expect(writes).toEqual([...MARKED, ...LEFT, ...UNMARKED]);
    expect(await kept(page, "it_one")).toEqual({ signal: null, in_queue: false });
    await expect(stateLine(page)).toHaveCount(0);
  });

  test("while the sentence stands the other mark is pressed on the item: nothing is asked of the queue for that, and the item is asked out once, when the sentence about the second mark goes", async ({ page, request }) => {
    const { writes } = await queued(page, request);
    await mark(page, writes);
    await itemAgain(page);
    await aHandLater(page);
    await button(page, "not_interested").click();
    await expect.poll(() => writes).toEqual([...MARKED, ...MARKED]);
    await expect(undoOf(page)).toBeVisible();
    await page.clock.fastForward(6000);
    expect(writes).toEqual([...MARKED, ...MARKED]);
    await page.clock.fastForward(3000);
    await expect.poll(() => writes).toEqual([...MARKED, ...MARKED, ...LEFT]);
    await page.waitForLoadState("networkidle");
    expect(await kept(page, "it_one")).toEqual({ signal: "not_interested", in_queue: false });
  });

  // web#769 (user experience, web#717 c8151608422). Beside Today's list the column has gone on to the next item by
  // the time the core refuses to take the marked one out of the queue, eight seconds after the press: it is said, and
  // the column stays on what the person is looking at, with the keyboard where it is. A mark the core refuses is
  // known at the press, and brings the column back as before. The page's clock stands still while the seconds are
  // counted.
  const column = (page: Page) => page.getByTestId("panel");
  const inColumn = (page: Page, id: string) => column(page).locator(`[data-open-item="${id}"]`);
  const card = (page: Page, id: string) => page.locator(`[data-testid="split-list"] [data-open="/item/${id}"]`);
  const badSaid = (page: Page) => page.locator(".said.bad, .said[data-bad]").or(page.getByRole("alert")).first();
  const REFUSED = [`sent DELETE ${QUEUE}`, `500 DELETE ${QUEUE}`];
  const refusesToLetGo = (page: Page) =>
    page.route(/\/v1\/deep-read-queue\/it_one$/, (route) => (route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
  /** Where the keyboard is: the item of the column it is in, and the element. */
  const keyboardAt = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      return { on: a.tagName.toLowerCase(), item: a.closest("[data-open-item]")?.getAttribute("data-open-item") ?? null, testid: a.getAttribute("data-testid") };
    });
  /** The sentence about the mark goes while the clock stands still, and the core refuses to take the item out of the queue. */
  const refusedLate = async (page: Page, writes: string[]) => {
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 250));
    await page.clock.fastForward(7000);
    expect(writes).toEqual(MARKED);
    await page.clock.fastForward(2000);
    await page.clock.resume();
    await expect.poll(() => writes).toEqual([...MARKED, ...REFUSED]);
    await page.waitForLoadState("networkidle");
  };
  /** Beside Today's list: the item in the queue is marked seen, and the column has gone on to the second item, the keyboard on its title. */
  const markedAndOn = async (page: Page, request: APIRequestContext) => {
    const { writes } = await queued(page, request, true);
    await refusesToLetGo(page);
    await mark(page, writes);
    await expect(inColumn(page, "it_two")).toHaveCount(1);
    await expect.poll(() => keyboardAt(page)).toEqual({ on: "h1", item: "it_two", testid: null });
    return writes;
  };

  test("beside Today's list, the core refuses to take the item out of the queue when the sentence has gone: the column stays on the item it went on to, and the keyboard on that item's title", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const writes = await markedAndOn(page, request);
    await refusedLate(page, writes);
    await expect(badSaid(page)).toBeVisible();
    await expect(inColumn(page, "it_two")).toHaveCount(1);
    await expect(inColumn(page, "it_one")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/item/it_two");
    expect(await keyboardAt(page)).toEqual({ on: "h1", item: "it_two", testid: null });
  });

  test("beside Today's list, the taking out refused late is said in the sentence for what went wrong, and the sentence with Undo is no longer there", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const writes = await markedAndOn(page, request);
    await expect(badSaid(page)).toHaveCount(0);
    await refusedLate(page, writes);
    await expect(badSaid(page)).toBeVisible();
    await expect(undoOf(page)).toHaveCount(0);
    expect(await kept(page, "it_one")).toEqual({ signal: "seen", in_queue: true });
  });

  test("beside Today's list, the taking out refused late while the person writes in Today's search box: the keyboard stays in the box, what is typed after is in it, and the column stays", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const writes = await markedAndOn(page, request);
    await page.getByTestId("today-search-open").click();
    const box = page.getByTestId("today-search");
    await page.keyboard.type("ab");
    await refusedLate(page, writes);
    await expect(badSaid(page)).toBeVisible();
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
    await expect(inColumn(page, "it_one")).toHaveCount(0);
  });

  test("beside Today's list, after the taking out was refused late the list has the item as one in the queue again, and opened by its card it says in the queue and has both marks", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const writes = await markedAndOn(page, request);
    const row = page.locator('li.today-row[data-item="it_one"]');
    await expect(row).toHaveAttribute("data-mark", "seen");
    await refusedLate(page, writes);
    await expect(row).toHaveAttribute("data-mark", "queued");
    // The address first, as above: the column is still on the item it went on to (web#784).
    expect(new URL(page.url()).pathname).toBe("/item/it_two");
    await expect(inColumn(page, "it_one")).toHaveCount(0);
    // It was in the queue when Today was opened, so its line is among what is handled, which is folded.
    await page.getByTestId("today-handled").locator("button").click();
    await card(page, "it_one").click();
    await expect(inColumn(page, "it_one")).toHaveCount(1);
    await expect(stateLine(page)).toContainText("在深挖队列里");
    for (const act of ["seen", "not_interested"]) await expect(button(page, act)).toBeVisible();
  });

  test("beside Today's list with no other item left, the taking out refused late: the column goes on saying that today is done, and does not open the item again", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const { writes } = await queued(page, request);
    await refusesToLetGo(page);
    await mark(page, writes);
    await expect(inColumn(page, "it_one")).toHaveCount(0);
    await refusedLate(page, writes);
    await expect(badSaid(page)).toBeVisible();
    // The address first, as above (web#784).
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(inColumn(page, "it_one")).toHaveCount(0);
  });

  test("beside Today's list, a mark of an item in the queue that the core refuses at the press brings the column back to that item, as before", async ({ page, request }) => {
    test.skip(!wide(page), "the column beside Today's list is there on a wide screen");
    const { writes } = await queued(page, request, true);
    await page.route(/\/v1\/items\/it_one\/signal$/, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.fallback()));
    await button(page, "seen").click();
    await expect.poll(() => writes).toEqual([`sent PUT ${SIGNAL}`, `500 PUT ${SIGNAL}`]);
    await expect(badSaid(page)).toBeVisible();
    await expect(inColumn(page, "it_one")).toHaveCount(1);
    await expect(inColumn(page, "it_two")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/item/it_one");
    await shownQueued(page);
  });
});

// web#661. The page that says an entry is not in the queue. When a note came out of the item after the page saw it in
// the queue (the other assistant saved its note, and the person comes back), it says the note is saved; in every other
// case it says what it always said, since a note from before, or one this page cannot place, is no news (cto,
// c8112588965). Under either sentence: "See the note", to the newest note of the item, and "Open this item" while the
// item is there (user experience, c8112596044; the one ruling, c8112608338). An entry that is in the queue asks nothing more.
test.describe("web#661: the page of an entry that is not in the queue says a note was saved, and leads to the note and to the item", () => {
  const SAVED = { zh: "笔记存好了，这一条已经离开深挖队列。", en: "Your note is saved, and this item has left the deep-dive queue." };
  const NOTE = { zh: "看这份笔记", en: "See the note" };
  const ITEM = { zh: "打开这一条", en: "Open this item" };
  const entry = (page: Page) => page.getByTestId("queue-entry");
  const sentence = (page: Page) => entry(page).locator("p.sentence");
  const toNote = (page: Page) => entry(page).getByTestId("gone-note");
  const toItem = (page: Page) => entry(page).getByTestId("gone-item");
  /** A note that comes out of the item, saved somewhere else under this account: the core takes the item out of the queue with it. */
  const noteSaved = (page: Page, itemId: string, title: string) =>
    page.evaluate(
      async ([itemId, title]) => {
        const answer = await fetch("/v1/notes", {
          method: "POST",
          headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({ title, body: "编的正文。", item_id: itemId }),
        });
        return ((await answer.json()) as { id: string }).id;
      },
      [itemId, title] as const,
    );
  const queueSays = (page: Page, method: "PUT" | "DELETE", id: string) =>
    page.evaluate(async ([method, id]) => (await fetch(`/v1/deep-read-queue/${id}`, { method, headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).status, [method, id] as const);
  /** The core's clock goes on a minute: what is saved next is later than what was saved before, to the core as well. */
  const aMinuteOn = async (request: APIRequestContext) => expect((await request.post("/__test/clock", { data: { ms: 60_000 } })).ok()).toBe(true);
  const itemGone = async (request: APIRequestContext, id: string) => expect((await request.post("/__test/thread", { data: { delete_item: id } })).ok()).toBe(true);
  /** How often the notes of an item were asked for. */
  const notesAsked = (page: Page) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (r.method() === "GET" && url.pathname === "/v1/notes" && url.searchParams.has("item_id")) asked.push(url.searchParams.get("item_id")!);
    });
    return asked;
  };
  /** The page comes back to the front, the queue it reads again for that has its answer, and what it asks for with it has had the time to be sent (a real wait, as in web#705). */
  const cameBack = async (page: Page) => {
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/deep-read-queue");
    await comeBack(page);
    expect((await read).ok()).toBe(true);
    await page.waitForTimeout(500);
  };
  /** How often one item was asked for, and its notes: `[item, notes]`. */
  const askedOf = (page: Page, id: string) => {
    const asked = { item: 0, notes: 0 };
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (r.method() !== "GET") return;
      if (url.pathname === `/v1/items/${id}`) asked.item += 1;
      if (url.pathname === "/v1/notes" && url.searchParams.get("item_id") === id) asked.notes += 1;
    });
    return () => [asked.item, asked.notes];
  };
  /** The entry's page of an item that has an older note already and is in the queue again since. */
  const openWithOlderNote = async (page: Page, request: APIRequestContext) => {
    await signIn(page, "/notes/queue");
    const older = await noteSaved(page, "d2_q1", "编的旧笔记");
    await aMinuteOn(request);
    expect(await queueSays(page, "PUT", "d2_q1")).toBe(200);
    await aMinuteOn(request);
    await page.goto("/notes/queue?read=d2_q1");
    await expect(entry(page)).not.toHaveAttribute("data-state", "gone");
    await expect(entry(page).getByTestId("entry-remove")).toBeVisible();
    return older;
  };

  for (const lang of ["zh", "en"] as const) {
    test(`the entry's page is open, a note of the item is saved elsewhere, the person comes back (${lang}): the page says the note is saved, and See the note leads to the newest note`, async ({ page, request }) => {
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      const older = await openWithOlderNote(page, request);
      const newest = await noteSaved(page, "d2_q1", "编的新笔记");
      expect(newest).not.toBe(older);
      await comeBack(page);
      await expect(entry(page)).toHaveAttribute("data-state", "gone");
      await expect(sentence(page)).toHaveText(SAVED[lang]);
      if (wide(page)) await expect(page.getByRole("region", { name: SAVED[lang] })).toHaveAttribute("data-testid", "queue-entry");
      await expect(toNote(page)).toHaveText(NOTE[lang]);
      await expect(toItem(page)).toHaveText(ITEM[lang]);
      await expect(toNote(page)).toHaveAttribute("href", `/notes/${newest}`);
      await toNote(page).click();
      await expect.poll(() => here(page)).toBe(`/notes/${newest}`);
      await expect(page.getByRole("heading", { name: "编的新笔记" })).toBeVisible();
    });
  }

  test("under the sentence See the note is the first button and the full one, Open this item the second and the quieter one; it opens the item with this page as its way back", async ({ page, request }) => {
    await reset(request);
    await openWithOlderNote(page, request);
    await noteSaved(page, "d2_q1", "编的新笔记");
    await comeBack(page);
    await expect(sentence(page)).toHaveText(SAVED.zh);
    const acts = entry(page).locator(".entry-acts > *");
    await expect(acts).toHaveCount(2);
    await expect(acts.nth(0)).toHaveAttribute("data-testid", "gone-note");
    await expect(acts.nth(1)).toHaveAttribute("data-testid", "gone-item");
    await expect(toNote(page)).toHaveClass("btn");
    await expect(toItem(page)).toHaveClass("btn quiet");
    const said = (await sentence(page).boundingBox())!;
    const first = (await toNote(page).boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual(said.y + said.height);
    await toItem(page).click();
    await expect.poll(() => here(page)).toBe("/notes/queue?item=d2_q1&from=read");
    await expect(page.locator('[data-open-item="d2_q1"]')).toHaveCount(1);
  });

  test("a button of the entry's page has the keyboard when the note is saved elsewhere: after the coming back it is on the page that says the note is saved, not on <body>", async ({ page, request }) => {
    await reset(request);
    await openWithOlderNote(page, request);
    await entry(page).getByTestId("entry-remove").focus();
    await expect(entry(page).getByTestId("entry-remove")).toBeFocused();
    await noteSaved(page, "d2_q1", "编的新笔记");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(SAVED.zh);
    await expect(entry(page)).toBeFocused();
    expect(await onBody(page)).toBe(false);
    await expect(entry(page)).toHaveAttribute("tabindex", "-1");
  });

  test("the item has a note from before it was queued, and its entry is taken out elsewhere: the page says only that it is not in the queue, and has See the note and Open this item", async ({ page, request }) => {
    await reset(request);
    const older = await openWithOlderNote(page, request);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(GONE);
    await expect(toNote(page)).toHaveAttribute("href", `/notes/${older}`);
    await expect(toItem(page)).toHaveText(ITEM.zh);
  });

  test("opened by its address when the entry has left already, the item with a note: no telling when the note came, so the page says only that it is not in the queue, and has both buttons", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes/queue");
    const note = await noteSaved(page, "d2_q1", "编的新笔记");
    await page.goto("/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(GONE);
    await expect(toNote(page)).toHaveAttribute("href", `/notes/${note}`);
    await expect(toNote(page)).toHaveClass("btn");
    await expect(toItem(page)).toHaveClass("btn quiet");
  });

  test("no note and the item still there: the sentence is the one it was, and Open this item is the one button, the full one", async ({ page, request }) => {
    await reset(request, { no_notes: true });
    const asked = notesAsked(page);
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(GONE);
    await expect(toNote(page)).toHaveCount(0);
    await expect(toItem(page)).toHaveText(ITEM.zh);
    await expect(toItem(page)).toHaveClass("btn");
    expect(asked).toEqual(["it_know"]);
    await toItem(page).click();
    await expect.poll(() => here(page)).toBe("/notes/queue?item=it_know&from=read");
  });

  test("no note and the item gone as well: the sentence alone, as it was, with nothing under it", async ({ page, request }) => {
    await reset(request, { no_notes: true });
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await itemGone(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(GONE);
    await expect(entry(page).locator(".entry-acts")).toHaveCount(0);
    await expect(entry(page).locator("a.btn")).toHaveCount(0);
  });

  test("the item gone and a note of it there: See the note alone", async ({ page, request }) => {
    await reset(request);
    await openWithOlderNote(page, request);
    const newest = await noteSaved(page, "d2_q1", "编的新笔记");
    await itemGone(request, "d2_q1");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(SAVED.zh);
    await expect(toNote(page)).toHaveAttribute("href", `/notes/${newest}`);
    await expect(toItem(page)).toHaveCount(0);
  });

  test("an entry that is in the queue asks for no notes, at its opening or at a coming back; out of the queue, the notes are asked for once a read", async ({ page, request }) => {
    await reset(request);
    const asked = notesAsked(page);
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await page.waitForLoadState("networkidle");
    // The coming back reads the queue again: that read has its answer, and what it would ask for with it is on its
    // way, before anything is counted (web#773: counted at once, the read had not been sent yet).
    await cameBack(page);
    expect(asked).toEqual([]);
    await noteSaved(page, "d2_q1", "编的新笔记");
    await comeBack(page);
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual(["d2_q1"]);
  });

  test("a core that does not know which item a note came out of: no note is offered for the item", async ({ page, request }) => {
    await reset(request, { no_item_filter: true });
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(sentence(page)).toHaveText(GONE);
    await expect(toItem(page)).toBeVisible();
    await expect(toNote(page)).toHaveCount(0);
  });

  // web#773 (the review of web PR #766). What the cases above did not hold: the coming back of a page whose entry is
  // in the queue, counted when its read is over; the notes that cannot be read; how often the item and its notes are
  // asked for on either page; and a note as old to the millisecond as the item's place in the queue.
  test("the page of an entry in the queue comes back to the front twice: each time the queue is read again, and no notes are asked for with it", async ({ page, request }) => {
    await reset(request);
    const asked = notesAsked(page);
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
    await cameBack(page);
    expect(asked).toEqual([]);
    await cameBack(page);
    expect(asked).toEqual([]);
  });

  for (const how of ["answered with 500", "not answered at all"] as const) {
    test(`the notes of the item cannot be read, ${how}: the page says only that the item is not in the queue, and has Open this item alone`, async ({ page, request }) => {
      await reset(request);
      await openWithOlderNote(page, request);
      await noteSaved(page, "d2_q1", "编的新笔记");
      let failed = 0;
      await page.route("**/v1/notes?*", (route) => {
        if (route.request().method() !== "GET" || !new URL(route.request().url()).searchParams.has("item_id")) return route.fallback();
        failed += 1;
        return how === "answered with 500" ? route.fulfill({ status: 500, json: { error: { code: "internal", message: "编的：这一次没成。" } } }) : route.abort();
      });
      await comeBack(page);
      await expect(entry(page)).toHaveAttribute("data-state", "gone");
      expect(failed).toBe(1);
      await expect(sentence(page)).toHaveText(GONE);
      await expect(toNote(page)).toHaveCount(0);
      await expect(toItem(page)).toHaveText(ITEM.zh);
      await expect(toItem(page)).toHaveClass("btn");
      await expect(entry(page).getByRole("alert")).toHaveCount(0);
    });
  }

  test("the page of an item out of the queue, opened by its address: the item is asked for twice and its notes once; each coming back asks once more for the item and once for its notes", async ({ page, request }) => {
    await reset(request);
    const asked = askedOf(page, "it_know");
    await signIn(page, "/notes/queue?read=it_know");
    await expect(entry(page)).toHaveAttribute("data-state", "gone");
    await expect(toItem(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    expect(asked()).toEqual([2, 1]);
    await cameBack(page);
    expect(asked()).toEqual([3, 2]);
    await cameBack(page);
    expect(asked()).toEqual([4, 3]);
  });

  test("the page of an entry that is in the queue: at a coming back the item is not asked for again, nor its notes ever", async ({ page, request }) => {
    await reset(request);
    const asked = askedOf(page, "d2_q1");
    await signIn(page, "/notes/queue?read=d2_q1");
    await expect(entry(page)).toHaveAttribute("data-state", "ready");
    await expect(page.locator("li.queue-item .tcard-wait")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    // The entry's page reads its item once; beside the queue the item's card reads it once as well.
    const opened = wide(page) ? 2 : 1;
    expect(asked()).toEqual([opened, 0]);
    await cameBack(page);
    expect(asked()).toEqual([opened, 0]);
    await cameBack(page);
    expect(asked()).toEqual([opened, 0]);
  });

  for (const [ms, says] of [[0, "the note is saved"], [-1, "only that the item is not in the queue"]] as const) {
    test(`the newest note is of ${ms === 0 ? "the very millisecond the item was queued in" : "the millisecond before the item was queued"}: the page says ${says}`, async ({ page, request }) => {
      await reset(request);
      await openWithOlderNote(page, request);
      const queuedAt = await page.evaluate(async () => {
        const q = await (await fetch("/v1/deep-read-queue", { headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json();
        return (q.entries as { item_id: string; added_at: string }[]).find((e) => e.item_id === "d2_q1")!.added_at;
      });
      const newest = await noteSaved(page, "d2_q1", "编的新笔记");
      // What the core says of the newest note's time is put at the edge: the page has only that to go by.
      const at = new Date(Date.parse(queuedAt) + ms).toISOString();
      expect(Date.parse(at) - Date.parse(queuedAt)).toBe(ms);
      await page.route("**/v1/notes?*", async (route) => {
        if (route.request().method() !== "GET" || !new URL(route.request().url()).searchParams.has("item_id")) return route.fallback();
        const answer = await route.fetch();
        const body = (await answer.json()) as { notes: { id: string; created_at: string }[] };
        expect(body.notes[0].id).toBe(newest);
        await route.fulfill({ response: answer, json: { ...body, notes: body.notes.map((n, i) => (i === 0 ? { ...n, created_at: at } : n)) } });
      });
      await comeBack(page);
      await expect(entry(page)).toHaveAttribute("data-state", "gone");
      await expect(sentence(page)).toHaveText(ms === 0 ? SAVED.zh : GONE);
      await expect(toNote(page)).toHaveAttribute("href", `/notes/${newest}`);
    });
  }

  // web#768 (user experience, web PR #766 c8151607739). Beside the queue the page of an entry that is not in the queue
  // has "Close" where the other pages of the column have it (web#692): at the top right of what is read, 32 from the
  // top, its right edge at the right edge of what is read. It stood at the top left. Whichever sentence the page says.
  /** Where "Close" stands on the entry's page, and the edges of what is read there (`read`: a part as wide as the reading). */
  const closeAt = (page: Page, read: string) =>
    page.evaluate((read) => {
      const r = document.querySelector('[data-testid="queue-entry"]')!;
      const c = r.querySelector('[data-testid="panel-close"]')!.getBoundingClientRect();
      const what = r.querySelector(read)!.getBoundingClientRect();
      return { top: c.top, right: c.right, bottom: c.bottom, first: r.getBoundingClientRect().top + parseFloat(getComputedStyle(r).paddingTop), readLeft: what.left, readRight: what.right, readTop: what.top };
    }, read);
  for (const [w, which] of [[1280, "saved"], [1280, "gone"], [1680, "saved"], [1680, "gone"]] as const) {
    test(`beside the queue ${w} wide, the page that says ${which === "saved" ? "the note is saved" : "the item is not in the queue"}: Close is at the top right of what is read, 32 from the top, where the entry's page had it`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "desktop", "the column beside the queue");
      await reset(request);
      await page.setViewportSize({ width: w, height: 860 });
      await openWithOlderNote(page, request);
      await page.waitForLoadState("networkidle");
      const before = await closeAt(page, ".entry-acts");
      if (which === "saved") await noteSaved(page, "d2_q1", "编的新笔记");
      else expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
      await comeBack(page);
      await expect(entry(page)).toHaveAttribute("data-state", "gone");
      await expect(sentence(page)).toHaveText(which === "saved" ? SAVED.zh : GONE);
      await expect(toNote(page)).toBeVisible();
      const at = await closeAt(page, "p.sentence");
      expect(at.first).toBe(32);
      expect(Math.abs(at.top - at.first), `Close's top ${at.top}, the first line's ${at.first}`).toBeLessThan(1);
      expect(Math.abs(at.right - at.readRight), `Close ends at ${at.right}, what is read at ${at.readRight}`).toBeLessThan(1);
      // The same place as on the page of the entry that was there a moment ago.
      expect(Math.abs(at.top - before.top), `Close's top ${at.top}, on the entry's page ${before.top}`).toBeLessThan(1);
      expect(Math.abs(at.right - before.right), `Close ends at ${at.right}, on the entry's page at ${before.right}`).toBeLessThan(1);
      // And the buttons under the sentence end there too, or before it.
      expect((await closeAt(page, ".entry-acts")).readRight).toBeLessThanOrEqual(at.right + 1);
      // The sentence is under it, from the left edge of what is read.
      expect(at.readTop, `the sentence starts at ${at.readTop}, Close ends at ${at.bottom}`).toBeGreaterThanOrEqual(at.bottom);
      expect(Math.abs(at.readLeft - before.readLeft)).toBeLessThan(1);
    });
  }

  test("on a phone the page that says the item is not in the queue is as it was: the way back to the queue at the top left, over the sentence, and no Close", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's page");
    await reset(request);
    await openWithOlderNote(page, request);
    expect(await queueSays(page, "DELETE", "d2_q1")).toBe(204);
    await comeBack(page);
    await expect(sentence(page)).toHaveText(GONE);
    await expect(entry(page).getByTestId("panel-close")).toHaveCount(0);
    const back = (await entry(page).getByTestId("entry-back").boundingBox())!;
    const said = (await sentence(page).boundingBox())!;
    expect(Math.abs(back.x - said.x)).toBeLessThan(1);
    expect(said.y).toBeGreaterThanOrEqual(back.y + back.height);
  });
});

// web#805 (user experience, web#795 c8171571012). Beside Today's list and beside a daily digest's rows the one
// control of an item's state line ("Undo" on a mark, the way out of the queue) leaves the column on the item, and
// the whole line goes with what it said: the control that was pressed is there no more. The keyboard it had is not
// left on `<body>`: it goes to the item's title, as beside the queue (web#798). The column is not turned and does
// not move; the title has no ring; no word is added. A person who has put the keyboard on a line of the list
// meanwhile keeps it there. Chromium, the wide screen; the places and the way an item is put there are those of
// e2e/column-keyboard.spec.ts.
test.describe("web#805: beside Today's list and a digest's rows, the control of the state line pressed and gone: the keyboard is on the item's title", () => {
  type Place = { where: string; was: string; control: string; url: string; id: string; prep: "" | "queue" | "seen"; line: string };
  const PLACES: Place[] = [
    { where: "Today's list", was: "marked seen", control: "撤销", url: "/?item=it_worth", id: "it_worth", prep: "seen", line: '[data-testid="split-list"] a.tcard' },
    { where: "Today's list", was: "in the queue", control: "移出队列", url: "/?item=it_queued", id: "it_queued", prep: "", line: '[data-testid="split-list"] a.tcard' },
    { where: "a daily digest's rows", was: "marked seen", control: "撤销", url: "/digest?item=d1_w2", id: "d1_w2", prep: "seen", line: "a.drow[data-item]" },
    { where: "a daily digest's rows", was: "in the queue", control: "移出队列", url: "/digest?item=d1_w1", id: "d1_w1", prep: "queue", line: "a.drow[data-item]" },
  ];
  const panel = (page: Page) => page.getByTestId("panel");
  const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
  const stateControl = (page: Page) => panel(page).getByTestId("item-state").locator("button");
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return { on: a.tagName.toLowerCase(), column: !!a.closest('[data-testid="panel"]'), tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
    });
  /** How far the column and the page are scrolled. */
  const stands = (page: Page) => page.evaluate(() => ({ column: document.querySelector('[data-testid="panel"]')!.scrollTop, page: window.scrollY }));
  /** The item is open in the column, as it `was`, with the control of its state line there. */
  const open = async (page: Page, { url, id, prep, control }: Place) => {
    await signIn(page, url);
    if (prep) {
      const status = await page.evaluate(async ([prep, id]) => {
        const headers = { authorization: `Bearer ${localStorage.getItem("ke.credential")}`, "content-type": "application/json" };
        return prep === "queue" ? (await fetch(`/v1/deep-read-queue/${id}`, { method: "PUT", headers })).status : (await fetch(`/v1/items/${id}/signal`, { method: "PUT", headers, body: JSON.stringify({ signal: "seen" }) })).status;
      }, [prep, id] as const);
      expect(status).toBeLessThan(300);
      await page.goto(url);
    }
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await expect(stateControl(page)).toHaveText(control);
  };
  /** The line is gone, the keyboard is on the item's title, and nothing turned or moved. */
  const onTheTitle = async (page: Page, { url, id }: Place, before: { column: number; page: number }, readAgain: () => Promise<void>) => {
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toBeFocused();
    expect(await keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    // And it is there still when the item has been read again.
    await readAgain();
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toBeFocused();
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    expect(await here(page)).toBe(url);
    expect(await stands(page)).toEqual(before);
  };

  test.beforeEach(async ({ page, request }, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the column beside a list");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  for (const place of PLACES) {
    test(`beside ${place.where} an item ${place.was}, the control of its state line pressed with the pointer: the keyboard is on the item's title, not on <body>`, async ({ page }) => {
      await open(page, place);
      const before = await stands(page);
      const read = readAgainAfterPress(page, place.id);
      await stateControl(page).click();
      await onTheTitle(page, place, before, read);
    });

    test(`beside ${place.where} an item ${place.was}, the control of its state line pressed with the Enter key: the keyboard is on the item's title, not on <body>`, async ({ page }) => {
      await open(page, place);
      const before = await stands(page);
      await stateControl(page).focus();
      const read = readAgainAfterPress(page, place.id);
      await page.keyboard.press("Enter");
      await onTheTitle(page, place, before, read);
    });

    test(`beside ${place.where} an item ${place.was}, the control of its state line pressed and the person puts the keyboard on a line of the list before the item is read again: it is on that line still`, async ({ page, request }) => {
      await open(page, place);
      expect((await request.post("/__test/delay", { data: { ms: 800 } })).ok()).toBe(true);
      const read = readAgainAfterPress(page, place.id);
      await stateControl(page).click();
      await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
      // The last line of the list: not the line of the item itself.
      const line = page.locator(place.line).last();
      await line.focus();
      await read();
      await expect(line).toBeFocused();
      expect(await here(page)).toBe(place.url);
    });
  }
});

// web#807 (the reviewer's after-look, web#795 c8171913159). The question that Delete asks, beside the queue, when
// its own Delete is pressed and the core does not delete the item, or has not answered yet: the question is open
// still, and the keyboard is not to be outside it. Chromium lets the keyboard go from a button that can be pressed
// no more while it has it, which is what the question's Delete was while the item was being deleted: the keyboard
// was on `<body>`, Escape closed the item in the column, and Shift+Tab went to the control before the question.
// WebKit keeps the keyboard on such a button and did not have this, so these cases are in this file, which runs in
// Chromium, and not in e2e/column-keyboard.spec.ts beside the question's other cases (web#799), which runs in
// WebKit too.
test.describe("web#807: the question that Delete asks keeps the keyboard when its Delete is pressed and the item is not deleted, or not yet", () => {
  const URL_ = "/notes/queue?item=it_queued&from=read";
  const panel = (page: Page) => page.getByTestId("panel");
  const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
  const remove = (page: Page) => panel(page).locator("button.btn.quiet.danger");
  const question = (page: Page) => panel(page).getByRole("alertdialog");
  const title = (page: Page) => panel(page).locator('[data-open-item="it_queued"] h1');
  const [removes, cancels] = [(page: Page) => question(page).locator("button").first(), (page: Page) => question(page).locator("button").last()];
  /** Where the keyboard is: in the question, and on which of its two; or where else. */
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return "body";
      const q = a.closest('[role="alertdialog"]');
      return q ? `the question's ${[...q.querySelectorAll("button")].indexOf(a as HTMLButtonElement) === 0 ? "Delete" : "Cancel"}` : `outside: ${a.tagName.toLowerCase()}`;
    });
  /** The item is open beside the queue, Delete is pressed with the Enter key, and the keyboard is on the question's Delete. */
  const asked = async (page: Page) => {
    await signIn(page, URL_);
    await expect(title(page)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await remove(page).focus();
    await page.keyboard.press("Enter");
    await expect(cancels(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(removes(page)).toBeFocused();
  };

  test.beforeEach(async ({ page, request }, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  test("the question's Delete pressed and the core does not delete the item: the keyboard is in the question still, Tab and Shift+Tab go round its two, and Escape takes the question alone away", async ({ page, request }) => {
    await asked(page);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/it_queued$" } })).ok()).toBe(true);
    const answered = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_queued");
    await page.keyboard.press("Enter");
    expect((await answered).status()).toBe(500);
    // The question's Delete can be pressed again: the core has answered, and the page has drawn that.
    await expect(removes(page)).not.toHaveAttribute("aria-busy", "true");
    await expect(question(page)).toHaveCount(1);
    expect(await keyboard(page)).toBe("the question's Delete");
    await page.keyboard.press("Shift+Tab");
    expect(await keyboard(page)).toBe("the question's Cancel");
    await page.keyboard.press("Shift+Tab");
    expect(await keyboard(page)).toBe("the question's Delete");
    await page.keyboard.press("Tab");
    expect(await keyboard(page)).toBe("the question's Cancel");
    await page.keyboard.press("Tab");
    expect(await keyboard(page)).toBe("the question's Delete");
    await page.keyboard.press("Escape");
    await expect(question(page)).toHaveCount(0);
    await expect(remove(page)).toBeFocused();
    await expect(title(page)).toHaveCount(1);
    expect(await here(page)).toBe(URL_);
  });

  test("the question's Delete pressed and the core is slow to answer: while it has not answered the keyboard is in the question, and Shift+Tab does not go out of it", async ({ page, request }) => {
    await asked(page);
    expect((await request.post("/__test/delay", { data: { ms: 1500, method: "DELETE", path: "^/v1/items/it_queued$" } })).ok()).toBe(true);
    const sends: string[] = [];
    page.on("request", (r) => void (r.method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_queued" && sends.push(r.url())));
    const sent = page.waitForRequest((r) => r.method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_queued");
    const answered = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_queued");
    await page.keyboard.press("Enter");
    await sent;
    await expect(removes(page)).toHaveAttribute("aria-busy", "true");
    expect(await keyboard(page)).toBe("the question's Delete");
    await page.keyboard.press("Shift+Tab");
    expect(await keyboard(page)).toBe("the question's Cancel");
    await page.keyboard.press("Shift+Tab");
    expect(await keyboard(page)).toBe("the question's Delete");
    // A second press while the first is on its way deletes nothing more: one request in all.
    await page.keyboard.press("Enter");
    await expect(question(page)).toHaveCount(1);
    expect(await here(page)).toBe(URL_);
    // And the item is deleted when the core answers: the column leaves it, as before.
    expect((await answered).status()).toBeLessThan(300);
    await expect(title(page)).toHaveCount(0);
    await expect.poll(() => here(page)).toBe("/notes/queue");
    expect(sends).toHaveLength(1);
  });
});

// web#814 (user experience, web#681 c8180069883). The square web#807 left: the question's Delete was pressed, the
// core has not answered yet, and the person presses Cancel or Escape. The question went, and the item was deleted
// all the same when the core answered: "Cancel" had said what was not so (and the keyboard was on `<body>`, the
// Delete that asked being one that could not be pressed then). So while the item is being deleted the question
// stays: Cancel does nothing when it is pressed, says so (`aria-disabled`), is as faint as a button that cannot be
// pressed and keeps the keyboard, and Escape does nothing either, to the question or to the item in the column.
// When the item is deleted it goes as before; when it is not, the question is there still and Cancel takes it
// away as ever. No word added. Chromium, beside the queue; WebKit is owed in CI (the count of `webkit-desktop` is
// held until 12-31, web#814 c8180104785) and was read once by hand.
test.describe("web#814: while the item is being deleted the question that Delete asks stays, whatever is pressed", () => {
  const URL_ = "/notes/queue?item=it_queued&from=read";
  const panel = (page: Page) => page.getByTestId("panel");
  const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
  const remove = (page: Page) => panel(page).locator("button.btn.quiet.danger");
  const question = (page: Page) => panel(page).getByRole("alertdialog");
  const title = (page: Page) => panel(page).locator('[data-open-item="it_queued"] h1');
  const [removes, cancels] = [(page: Page) => question(page).locator("button").first(), (page: Page) => question(page).locator("button").last()];
  const isDelete = (r: { method(): string; url(): string }) => r.method() === "DELETE" && new URL(r.url()).pathname === "/v1/items/it_queued";
  /** Where the keyboard is: in the question, and on which of its two; or where else. */
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return "body";
      const q = a.closest('[role="alertdialog"]');
      return q ? `the question's ${[...q.querySelectorAll("button")].indexOf(a as HTMLButtonElement) === 0 ? "Delete" : "Cancel"}` : `outside: ${a.tagName.toLowerCase()}`;
    });
  /** How the question's Cancel looks: what it says, how faint it is, the pointer over it, and its fill under the pointer. */
  const look = (page: Page) =>
    cancels(page).evaluate((b) => {
      const style = getComputedStyle(b);
      return { says: (b.textContent ?? "").trim(), after: getComputedStyle(b, "::after").content, opacity: style.opacity, cursor: style.cursor, fill: style.backgroundImage };
    });
  /** The item is open beside the queue, the core is slow to delete (and refuses, when asked), and the question's Delete has just been pressed with the Enter key. */
  const deleting = async (page: Page, request: APIRequestContext, ms: number, refused = false) => {
    await signIn(page, URL_);
    await expect(title(page)).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await remove(page).focus();
    await page.keyboard.press("Enter");
    await expect(cancels(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(removes(page)).toBeFocused();
    expect((await request.post("/__test/delay", { data: { ms, method: "DELETE", path: "^/v1/items/it_queued$" } })).ok()).toBe(true);
    if (refused) expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/it_queued$" } })).ok()).toBe(true);
    const sent = page.waitForRequest(isDelete);
    await page.keyboard.press("Enter");
    await sent;
    await expect(removes(page)).toHaveAttribute("aria-busy", "true");
  };
  /** The question is there, the item is in the column, and the address is the item's. */
  const stays = async (page: Page) => {
    await expect(question(page)).toHaveCount(1);
    await expect(title(page)).toHaveCount(1);
    expect(await here(page)).toBe(URL_);
  };

  test.beforeEach(async ({ page, request }, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the column beside the queue");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  test("Cancel pressed while the item is being deleted, with the Enter key and with the pointer: the question stays, the keyboard is on Cancel, which is faint and says it is not to be pressed, and the item goes when the core answers", async ({ page, request }) => {
    const sends: string[] = [];
    page.on("request", (r) => void (isDelete(r) && sends.push(r.url())));
    await deleting(page, request, 3000);
    const answered = page.waitForResponse((r) => isDelete(r.request()));
    await page.keyboard.press("Shift+Tab");
    expect(await keyboard(page)).toBe("the question's Cancel");
    // It says that it is not to be pressed, is not taken out of the keyboard's way, and looks as a button that cannot be pressed.
    await expect(cancels(page)).toHaveAttribute("aria-disabled", "true");
    await expect(cancels(page)).toHaveJSProperty("disabled", false);
    await page.keyboard.press("Enter");
    await stays(page);
    expect(await keyboard(page)).toBe("the question's Cancel");
    await page.keyboard.press("Space");
    await stays(page);
    await cancels(page).click({ force: true });
    await stays(page);
    expect(await keyboard(page)).toBe("the question's Cancel");
    expect(await look(page)).toEqual({ says: "取消", after: "none", opacity: "0.45", cursor: "default", fill: "none" });
    // The item is deleted when the core answers, and the column leaves it, as before.
    expect((await answered).status()).toBeLessThan(300);
    await expect(title(page)).toHaveCount(0);
    await expect.poll(() => here(page)).toBe("/notes/queue");
    expect(sends).toHaveLength(1);
  });

  test("Escape pressed while the item is being deleted, on the question's Delete and on its Cancel: the question stays, the item is in the column still, and the keyboard is where it was", async ({ page, request }) => {
    await deleting(page, request, 3000);
    const answered = page.waitForResponse((r) => isDelete(r.request()));
    await page.keyboard.press("Escape");
    await stays(page);
    expect(await keyboard(page)).toBe("the question's Delete");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Escape");
    await stays(page);
    expect(await keyboard(page)).toBe("the question's Cancel");
    expect((await answered).status()).toBeLessThan(300);
    await expect(title(page)).toHaveCount(0);
    await expect.poll(() => here(page)).toBe("/notes/queue");
  });

  test("Cancel and Escape pressed while the item is being deleted, and the core does not delete it: the question is there still with the keyboard in it, Cancel can be pressed again, and takes the question away", async ({ page, request }) => {
    await deleting(page, request, 2000, true);
    const answered = page.waitForResponse((r) => isDelete(r.request()));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await stays(page);
    expect((await answered).status()).toBe(500);
    // The core has answered, and the page has drawn that: Cancel can be pressed again, and looks it.
    await expect(cancels(page)).not.toHaveAttribute("aria-disabled", "true");
    await stays(page);
    expect(await keyboard(page)).toBe("the question's Cancel");
    expect((await look(page)).opacity).toBe("1");
    await page.keyboard.press("Enter");
    await expect(question(page)).toHaveCount(0);
    await expect(remove(page)).toBeFocused();
    await expect(title(page)).toHaveCount(1);
    expect(await here(page)).toBe(URL_);
  });
});

// web#820 (user experience, web#814 c8182003574; measured by the review, web#814 c8182429717). While the item is
// being deleted Escape did nothing in the question, and closed the item all the same when the keyboard was not in
// the question: a press of the pointer on words of the item puts it on `<body>`, and there the column beside the
// queue and the layer that slid in heard the key. The question went with the item, and the item was deleted behind
// a page that showed nothing of it. So while the item is being deleted Escape closes nothing, wherever the keyboard
// is: the item stays where it is shown, the question stays, the address is the same. When the core has answered,
// all is as before. No word added. Chromium; WebKit is read by hand (the count of `webkit-desktop` is held).
test.describe("web#820: while the item is being deleted Escape closes neither the item nor the layer it is in, wherever the keyboard is", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  type Place = { name: string; width: number; start: string; open: string | null; id: string; within: string; closed: string; escaped: string; seed: boolean };
  const PLACES: Place[] = [
    { name: "beside the queue", width: 1280, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: '[data-testid="panel"]', closed: "/notes/queue", escaped: "/notes/queue?read=it_queued", seed: false },
    { name: "in the layer that slid in over Today, 900 wide", width: 900, start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: '[data-testid="slide"]', closed: "/", escaped: "/", seed: true },
  ];
  const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
  /** Whether the keyboard is in the question: on `<body>` beside the queue after such a press, on the layer itself in the layer. */
  const keyboard = (page: Page) => page.evaluate(() => (document.activeElement?.closest('[role="alertdialog"]') ? "in the question" : "outside the question"));

  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the column beside a list and the layer that slides in, in the project of the desk");
  });

  for (const place of PLACES) {
    for (const refused of [false, true]) {
      test(`${place.name}, the question's Delete pressed, the pointer pressed on the item's title and then Escape while the item is being deleted, and the core ${refused ? "does not delete it" : "deletes it"}: the item and the question stay until the core answers`, async ({ page, request }) => {
        await reset(request);
        if (place.seed) expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
        await page.setViewportSize({ width: place.width, height: 860 });
        await signIn(page, place.start);
        await page.waitForLoadState("networkidle");
        if (place.open) await page.locator(place.open).filter({ visible: true }).first().click();
        const within = page.locator(place.within);
        const title = within.locator(`[data-open-item="${place.id}"] h1`);
        const question = within.getByRole("alertdialog");
        await expect(title).toHaveCount(1);
        const at = await here(page);
        expect(at).not.toBe(place.closed);
        const isDelete = (r: { method(): string; url(): string }) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${place.id}`;
        const sends: string[] = [];
        page.on("request", (r) => void (isDelete(r) && sends.push(r.url())));
        await within.locator("button.btn.quiet.danger").click();
        await expect(question).toHaveCount(1);
        expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: `^/v1/items/${place.id}$` } })).ok()).toBe(true);
        if (refused) expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${place.id}$` } })).ok()).toBe(true);
        const sent = page.waitForRequest(isDelete);
        const answered = page.waitForResponse((r) => isDelete(r.request()));
        await question.locator("button").first().click();
        await sent;
        await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
        // Words of the item take no keyboard: it is outside the question now.
        await title.click();
        expect(await keyboard(page)).toBe("outside the question");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await expect(question).toHaveCount(1);
        await expect(title).toHaveCount(1);
        expect(await here(page)).toBe(at);
        if (refused) {
          expect((await answered).status()).toBe(500);
          // Not deleted: the question is there still, and its Cancel can be pressed again.
          await expect(question.locator("button").last()).not.toHaveAttribute("aria-disabled", "true");
          await expect(question).toHaveCount(1);
          await expect(title).toHaveCount(1);
          expect(await here(page)).toBe(at);
          // And Escape is what it was before again: the keyboard is outside the question, and the item closes.
          await page.keyboard.press("Escape");
          await expect(title).toHaveCount(0);
          await expect.poll(() => here(page)).toBe(place.escaped);
        } else {
          expect((await answered).status()).toBeLessThan(300);
          await expect(title).toHaveCount(0);
          await expect.poll(() => here(page)).toBe(place.closed);
        }
        expect(sends).toHaveLength(1);
      });
    }
  }
});

// web#821 (user experience, web#814 c8182505647; measured by the review, web#814 c8182429717). The question that
// Delete asks comes where the Delete was, which is the last thing of the item, and is taller than it: where the
// item is in a layer or a column that scrolls, the question's two buttons came up under the row that stays at
// the foot ("Open original", "Talk about this", the marks), and a pointer on Cancel pressed that row. The layer
// or the column goes as far down as shows the whole question over the foot, and no farther; a question that is
// whole already moves nothing; when it goes nothing is put back. No word and no look changed, and the keyboard is
// on Cancel as before (web#799). Chromium; WebKit is read by hand (the count of `webkit-desktop` is held).
test.describe("web#821: the question that Delete asks is whole over the row at the foot of the layer or the column it is in", () => {
  type Place = { name: string; width: number; height: number; start: string; open: string | null; within: string };
  const LAYER: Place = { name: "in the layer that slid in over the daily digest, 900 by 860", width: 900, height: 860, start: "/digest", open: "a.drow[data-item]", within: '[data-testid="slide"]' };
  const COLUMN: Place = { name: "in the column beside Today's list, 1280 by 700", width: 1280, height: 700, start: "/?item=it_worth", open: null, within: '[data-testid="panel"]' };
  const WHOLE: Place = { name: "in the layer that slid in over Today, 900 by 860", width: 900, height: 860, start: "/", open: '[data-open^="/item/"]', within: '[data-testid="slide"]' };
  const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
  /** The item is open in its place, and its Delete is on the screen: the place is as far down as that takes. */
  const open = async (page: Page, request: APIRequestContext, place: Place) => {
    await reset(request);
    await page.setViewportSize({ width: place.width, height: place.height });
    await signIn(page, place.start);
    await page.waitForLoadState("networkidle");
    if (place.open) await page.locator(place.open).filter({ visible: true }).first().click();
    const within = page.locator(place.within);
    await expect(within.locator("[data-open-item] h1")).toHaveCount(1);
    await within.locator("button.btn.quiet.danger").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    return within;
  };
  /**
   * What is on top at five points of each of the question's two buttons, its middle and its four corners (as far in
   * as the round of a corner is): "itself", or what covers it. And where the question ends, where the row at the foot
   * begins, how far down the place is and how far it can go, and what has the keyboard.
   */
  const question = (within: Locator) =>
    within.evaluate((root) => {
      const q = root.querySelector('[role="alertdialog"]') as HTMLElement;
      const five = (b: Element) => {
        const r = b.getBoundingClientRect();
        const round = Math.min(parseFloat(getComputedStyle(b).borderTopLeftRadius) || 0, r.height / 2);
        const d = Math.ceil(round * 0.3) + 2;
        const at = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + d, r.top + d], [r.right - d, r.top + d], [r.left + d, r.bottom - d], [r.right - d, r.bottom - d]];
        return at.map(([x, y]) => {
          const top = document.elementFromPoint(x, y);
          return top && (top === b || b.contains(top)) ? "itself" : top ? `${top.tagName.toLowerCase()}.${String((top as HTMLElement).className?.toString?.() ?? "").split(" ")[0]}` : "off the screen";
        });
      };
      let scroller: HTMLElement | null = q;
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 1)) scroller = scroller.parentElement;
      const foot = root.querySelector(".panel-foot");
      const [removes, cancels] = [...q.querySelectorAll("button")];
      return {
        delete: five(removes),
        cancel: five(cancels),
        ends: Math.round(q.getBoundingClientRect().bottom),
        foot: foot ? Math.round(foot.getBoundingClientRect().top) : null,
        down: scroller ? Math.round(scroller.scrollTop) : 0,
        most: scroller ? Math.round(scroller.scrollHeight - scroller.clientHeight) : 0,
        keyboard: (document.activeElement?.textContent ?? "").trim(),
      };
    });
  const down = (within: Locator) =>
    within.evaluate((root) => {
      let scroller: HTMLElement | null = root.querySelector("[data-open-item] h1");
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 1)) scroller = scroller.parentElement;
      return scroller ? { down: Math.round(scroller.scrollTop), most: Math.round(scroller.scrollHeight - scroller.clientHeight) } : { down: 0, most: 0 };
    });
  const ITSELF = ["itself", "itself", "itself", "itself", "itself"];

  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed");
    test.skip(info.project.name !== "desktop", "the layer that slides in and the column beside a list, in the project of the desk");
  });

  for (const place of [LAYER, COLUMN]) {
    test(`${place.name}, Delete pressed: the question's Cancel and Delete are on top at their middle and their four corners, the pointer on Cancel presses Cancel, and nothing is put back when the question goes`, async ({ page, request }) => {
      const within = await open(page, request, place);
      const at = await here(page);
      await within.locator("button.btn.quiet.danger").click();
      await expect(within.getByRole("alertdialog")).toHaveCount(1);
      await expect.poll(async () => (await question(within)).cancel).toEqual(ITSELF);
      const q = await question(within);
      expect(q.delete).toEqual(ITSELF);
      expect(q.keyboard).toBe("取消");
      // The whole of it is over the row at the foot, and the place went no farther than that takes.
      expect(q.foot).not.toBeNull();
      expect(q.ends).toBeLessThanOrEqual(q.foot!);
      // The pointer where Cancel is, with nothing scrolled for it: it is Cancel that is pressed.
      const box = (await within.getByRole("alertdialog").locator("button").last().boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(within.getByRole("alertdialog")).toHaveCount(0);
      await expect(within.locator("button.btn.quiet.danger")).toBeFocused();
      expect(await here(page)).toBe(at);
      // Nothing is put back: the place is where it was, or as far down as it can be now that it is shorter.
      await page.waitForTimeout(400);
      const after = await down(within);
      expect(after.down).toBe(Math.min(q.down, after.most));
    });
  }

  test(`${WHOLE.name}, Delete pressed where the question is whole as it comes: nothing moves`, async ({ page, request }) => {
    const within = await open(page, request, WHOLE);
    const before = await down(within);
    const scrolled = await page.evaluate(() => Math.round(window.scrollY));
    await within.locator("button.btn.quiet.danger").click();
    await expect(within.getByRole("alertdialog")).toHaveCount(1);
    await page.waitForTimeout(400);
    const q = await question(within);
    expect([q.cancel, q.delete]).toEqual([ITSELF, ITSELF]);
    expect(q.keyboard).toBe("取消");
    expect(q.down).toBe(before.down);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(scrolled);
  });
});

// web#681 (user experience, web#666 c8118760035 (c)). Narrower than the two columns (a phone, and 761 to 1023 px
// wide), a mark and the "Undo" of the sentence about it left the keyboard on `<body>`: the button that was pressed
// is there no more. It goes to the title of what is in front then, as beside a list on a wide screen (web#666):
// the list's page when the card or the layer the item was in has closed, the item itself where it stays (its own
// page, the layer that "Deep dive" leaves open). No ring on the title, nothing scrolled, no word added. What was in
// front after each press was measured first (web#681 c8177905479). Chromium, a window made narrow: not a touch
// screen.
test.describe("web#681: narrower than two columns, after a mark and after its Undo the keyboard is on the title of what is in front", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const TODAY = "今天";
  const DIGEST = "每日摘要";
  const ONE = "网页 第一条：最新存入的";
  type Cell = { name: string; width: number; start: string; open: string | null; act: string; front: string | null; after: string; seed: boolean };
  // `front`: the title that is in front after the press; `null` is the title of the item the layer holds, read before the press.
  const CELLS: Cell[] = [
    { name: "on a phone, seen pressed in the card that came up from a card of Today: the card has closed, and Today is in front", width: 390, start: "/", open: '[data-open="/item/v_one"]', act: "seen", front: TODAY, after: "/", seed: true },
    { name: "on a phone, not_interested pressed on a card of the daily digest: the digest's page is in front still", width: 390, start: "/digest", open: null, act: "not_interested", front: DIGEST, after: "/digest", seed: false },
    { name: "on a phone, seen pressed on the item's own page: the item is in front still", width: 390, start: "/item/v_one", open: null, act: "seen", front: ONE, after: "/item/v_one", seed: true },
    { name: "800 wide, seen pressed in the layer that slid in over Today: the layer has closed, and Today is in front", width: 800, start: "/", open: '[data-open="/item/v_one"]', act: "seen", front: TODAY, after: "/", seed: true },
    { name: "800 wide, deep_dive pressed in the layer that slid in over Today: the layer stays, and the item is in front still", width: 800, start: "/", open: '[data-open="/item/v_one"]', act: "deep_dive", front: ONE, after: "/item/v_one", seed: true },
    { name: "800 wide, not_interested pressed in the layer that slid in over the daily digest: the layer has closed, and the digest is in front", width: 800, start: "/digest", open: "a.drow[data-item]", act: "not_interested", front: DIGEST, after: "/digest", seed: false },
  ];
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return { on: "body" };
      const style = getComputedStyle(a);
      return { on: a.tagName.toLowerCase(), says: (a.textContent ?? "").trim(), tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
    });
  const undo = (page: Page) => page.locator(".said").getByRole("button", { name: "撤销" });
  const there = async (page: Page, cell: Cell) => {
    await reset(request_);
    if (cell.seed) expect((await request_.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await page.setViewportSize({ width: cell.width, height: 860 });
    await signIn(page, cell.start);
    await page.waitForLoadState("networkidle");
    if (cell.open) await page.locator(cell.open).filter({ visible: true }).first().click();
    const button = page.locator(`button[data-act="${cell.act}"]`).filter({ visible: true }).first();
    await expect(button).toHaveCount(1);
    return button;
  };
  let request_: APIRequestContext;
  test.beforeEach(async ({ request }, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "a window made narrow, in the project of the desk");
    request_ = request;
  });

  for (const cell of CELLS) {
    for (const how of ["the pointer", "the Enter key"]) {
      test(`${cell.name}; pressed with ${how}, and then Undo: the keyboard is on that title both times`, async ({ page }) => {
        const button = await there(page, cell);
        const expected = { on: "h1", says: cell.front, tab: -1, ring: false };
        if (how === "the pointer") await button.click();
        else {
          await button.focus();
          await page.keyboard.press("Enter");
        }
        await expect(undo(page)).toHaveCount(1);
        await expect.poll(() => keyboard(page)).toEqual(expected);
        expect(await page.evaluate(() => location.pathname + location.search)).toBe(cell.after);
        // Nothing takes it away from there while the core answers and the lists are read again.
        await page.waitForTimeout(600);
        expect(await keyboard(page)).toEqual(expected);
        const down = await page.evaluate(() => Math.round(window.scrollY));
        if (how === "the pointer") await undo(page).click();
        else {
          await undo(page).focus();
          await page.keyboard.press("Enter");
        }
        await expect(undo(page)).toHaveCount(0);
        await expect.poll(() => keyboard(page)).toEqual(expected);
        await page.waitForTimeout(600);
        expect(await keyboard(page)).toEqual(expected);
        expect(await page.evaluate(() => location.pathname + location.search)).toBe(cell.after);
        expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(down);
      });
    }
  }

  test("800 wide, seen pressed in the layer that slid in over Today, and the person puts the keyboard on a card of Today at once: it is on that card still", async ({ page }) => {
    const cell = CELLS[3];
    const button = await there(page, cell);
    expect((await request_.post("/__test/delay", { data: { ms: 500 } })).ok()).toBe(true);
    await button.click();
    await expect(page.getByTestId("slide")).toHaveCount(0);
    const card = page.locator('[data-open="/item/v_three"]').filter({ visible: true }).first();
    await card.focus();
    await page.waitForTimeout(1500);
    await expect(card).toBeFocused();
  });

  // web#816 (Ke review, web#681 c8179917765). The item on its page of the queue, narrower than the two columns:
  // "Seen" takes it out of the queue, and the button that was pressed is drawn anew, in its place, as "Deep dive".
  // The keyboard was left on it, with the ring a key gives, and the next press of a hand that goes on was "Deep
  // dive". It goes to the item's title, as beside the queue on a wide screen (web#793).
  for (const width of [390, 800]) {
    for (const how of ["the pointer", "the Enter key", "the Space key"]) {
      test(`${width} wide, seen pressed on the item's page of the queue, where Deep dive is drawn in its place; pressed with ${how}, and then Undo: the keyboard is on the item's title both times`, async ({ page }) => {
        const URL_ = "/notes/queue?item=it_queued&from=read";
        await reset(request_);
        await page.setViewportSize({ width, height: 860 });
        await signIn(page, URL_);
        await page.waitForLoadState("networkidle");
        const button = page.locator('button[data-act="seen"]').filter({ visible: true }).first();
        await expect(button).toHaveCount(1);
        const title = ((await page.locator("[data-open-item] h1").filter({ visible: true }).first().textContent()) ?? "").trim();
        expect(title).not.toBe("");
        const expected = { on: "h1", says: title, tab: -1, ring: false };
        const key = how === "the Enter key" ? "Enter" : "Space";
        if (how === "the pointer") await button.click();
        else {
          await button.focus();
          await page.keyboard.press(key);
        }
        await expect(undo(page)).toHaveCount(1);
        // What is in the pressed button's place is the button of "Deep dive", and the keyboard is not on it.
        await expect(page.locator('button[data-act="deep_dive"]').filter({ visible: true })).toHaveCount(1);
        await expect.poll(() => keyboard(page)).toEqual(expected);
        expect(await page.evaluate(() => location.pathname + location.search)).toBe(URL_);
        // Nothing takes it away from there while the core answers and the item is read again.
        await page.waitForTimeout(600);
        expect(await keyboard(page)).toEqual(expected);
        const down = await page.evaluate(() => Math.round(window.scrollY));
        if (how === "the pointer") await undo(page).click();
        else {
          await undo(page).focus();
          await page.keyboard.press(key);
        }
        await expect(undo(page)).toHaveCount(0);
        await expect.poll(() => keyboard(page)).toEqual(expected);
        await page.waitForTimeout(600);
        expect(await keyboard(page)).toEqual(expected);
        expect(await page.evaluate(() => location.pathname + location.search)).toBe(URL_);
        expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(down);
      });
    }
  }
});

// web#824 (user experience, web#816 c8184817356). A mark that is pressed is there no more, and what is left of the
// row closes up or the place turns to the next item: a hand that pressed twice (a double click, a finger that tapped
// twice) pressed, the second time, a control that was not there when it aimed. "Seen" twice marked the item "Not
// interested"; beside a list the same mark went to the next item too. For half a second after a mark is pressed with
// the pointer or a finger, another mark at that place is not pressed. The keyboard, the sentence's "Undo" and a
// press after that while are as they were.
test.describe("web#824: a mark pressed twice with the pointer or a finger marks one item once, as the first press said", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the widths are set here"));
  const QUEUE = "/notes/queue?item=it_queued&from=read";
  const SEEN = "标了看过了。撤销";
  const NOT = "标了不感兴趣。撤销";
  /** Opens `start` at `width`, and tells what the page sends from then on: "PUT items/it_queued/signal seen". */
  const open = async (page: Page, request: APIRequestContext, width: number, start: string) => {
    await reset(request);
    await page.setViewportSize({ width, height: 860 });
    await signIn(page, start);
    await page.waitForLoadState("networkidle");
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET") return;
      const signal = (r.postDataJSON() as { signal?: string } | null)?.signal;
      sent.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/v1\//, "")}${signal ? ` ${signal}` : ""}`);
    });
    return sent;
  };
  /** The middle of the first button of this mark that shows, once the page is still. */
  const middleOf = async (page: Page, act: string) => {
    const button = page.locator(`button[data-act="${act}"]`).filter({ visible: true }).first();
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = (await button.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** What a press at that point would press now: the mark it is, or the words on it. */
  const under = (page: Page, at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const control = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-act], button, a");
      return control ? (control.dataset.act ?? (control.textContent ?? "").trim()) : null;
    }, at);
  const said = (page: Page) => page.locator(".said").filter({ visible: true }).first();
  const onTitle = (page: Page) => page.evaluate(() => document.activeElement?.tagName === "H1" && !!document.activeElement.closest("[data-open-item]"));

  for (const how of ["the pointer", "a finger"]) {
    test.describe(`with ${how}`, () => {
      test.use({ hasTouch: how === "a finger" });
      const press = (page: Page, at: { x: number; y: number }) => (how === "a finger" ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      for (const width of [390, 800]) {
        for (const gap of [100, 300]) {
          test(`${width} wide, on the item's page of the queue, "Seen" pressed twice ${gap} ms apart: the item is marked seen, once, and nothing else is pressed`, async ({ page, request }) => {
            const sent = await open(page, request, width, QUEUE);
            const at = await middleOf(page, "seen");
            await press(page, at);
            await page.waitForTimeout(gap);
            // The case holds only while another mark has come to where the hand is.
            expect(await under(page, at)).toBe("not_interested");
            await press(page, at);
            await page.waitForTimeout(1200);
            expect(sent).toEqual(["PUT items/it_queued/signal seen"]);
            await expect(said(page)).toHaveText(SEEN);
            // Where the keyboard is after the mark is as it was (web#816): on the item's title.
            expect(await onTitle(page)).toBe(true);
            expect(await here(page)).toBe(QUEUE);
          });

          test(`${width} wide, on the item's page of the queue, "Not interested" pressed twice ${gap} ms apart: the item is marked not interested, once`, async ({ page, request }) => {
            const sent = await open(page, request, width, QUEUE);
            const at = await middleOf(page, "not_interested");
            await press(page, at);
            await page.waitForTimeout(gap);
            await press(page, at);
            await page.waitForTimeout(1200);
            expect(sent).toEqual(["PUT items/it_queued/signal not_interested"]);
            await expect(said(page)).toHaveText(NOT);
            // The second press is on bare ground here, where nothing came: the keyboard goes where a press on bare
            // ground sends it, as before.
          });
        }

        test(`${width} wide, on the item's page of the queue, "Seen" pressed and the same place pressed again after more than a second: the second press counts`, async ({ page, request }) => {
          const sent = await open(page, request, width, QUEUE);
          const at = await middleOf(page, "seen");
          await press(page, at);
          await page.waitForTimeout(1100);
          expect(await under(page, at)).toBe("not_interested");
          await press(page, at);
          await expect.poll(() => sent).toEqual(["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"]);
          await expect(said(page)).toHaveText(NOT);
        });

        test(`${width} wide, on the item's page of the queue, "Seen" pressed and the sentence's "Undo" pressed at once: the mark is taken back`, async ({ page, request }) => {
          const sent = await open(page, request, width, QUEUE);
          await press(page, await middleOf(page, "seen"));
          const undo = said(page).getByRole("button", { name: "撤销" });
          await expect(undo).toBeVisible();
          const box = (await undo.boundingBox())!;
          await press(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
          await expect(page.locator('button[data-act="seen"]').filter({ visible: true })).toHaveCount(1);
          expect(sent.filter((s) => s.startsWith("PUT"))).toEqual(["PUT items/it_queued/signal seen"]);
          expect(sent.length).toBeGreaterThan(1);
        });
      }

      test(`on a phone, on the daily digest's page, "Not interested" pressed twice 100 ms apart on the first card: the card that came to that place is not marked`, async ({ page, request }) => {
        const sent = await open(page, request, 390, "/digest");
        const at = await middleOf(page, "not_interested");
        await press(page, at);
        await page.waitForTimeout(100);
        await press(page, at);
        await page.waitForTimeout(1200);
        expect(sent).toEqual(["PUT items/d1_w1/signal not_interested"]);
      });
    });
  }

  test(`390 wide, on the item's page of the queue, "Seen" pressed with the pointer and "Not interested" pressed with the Enter key at once: the key counts`, async ({ page, request }) => {
    const sent = await open(page, request, 390, QUEUE);
    const at = await middleOf(page, "seen");
    await page.mouse.click(at.x, at.y);
    await page.locator('button[data-act="not_interested"]').filter({ visible: true }).first().focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => sent).toEqual(["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"]);
    await expect(said(page)).toHaveText(NOT);
  });

  // Beside a list the column turns to the next item, and the same mark of that item is where the hand is.
  const BESIDE = [
    { name: "beside the queue, \"Seen\"", start: QUEUE, act: "seen", sent: ["PUT items/it_queued/signal seen"] },
    { name: "beside Today's list, \"Seen\"", start: "/?item=it_worth", act: "seen", sent: ["PUT items/it_worth/signal seen"] },
    { name: "beside Today's list, \"Not interested\"", start: "/?item=it_worth", act: "not_interested", sent: ["PUT items/it_worth/signal not_interested"] },
    { name: "beside the daily digest's rows, \"Seen\"", start: "/digest?item=d1_w2", act: "seen", sent: ["PUT items/d1_w2/signal seen"] },
    { name: "on the item's own page, \"Seen\"", start: "/item/it_worth", act: "seen", sent: ["PUT items/it_worth/signal seen"] },
  ];
  for (const cell of BESIDE) {
    test(`1280 wide, ${cell.name} pressed twice with the pointer 100 ms apart: that item is marked, once, and no other`, async ({ page, request }) => {
      const sent = await open(page, request, 1280, cell.start);
      const at = await middleOf(page, cell.act);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(100);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(1200);
      expect(sent).toEqual(cell.sent);
    });
  }
});
