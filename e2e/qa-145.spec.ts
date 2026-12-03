// internal-qa#145, part A (Project's ruling: comment 7373661264): after an item is added to the deep-dive queue, the
// user could not tell where it went, nor whether an assistant was working on it.
// - The row of a queue entry says what the core says about that very entry: nobody is set to do deep reads ("无人精读"),
//   somebody is and this entry has no claim that holds ("等精读"), its own claim holds ("精读中"), it has its deep read
//   ("精读好了"). The busy sign is there for "精读中" only. That the assistant holds a claim on another entry, or came
//   lately, changes nothing on this row.
// - While a row says "等精读" or "精读中" and the page is in front, the page reads the queue again every quarter of a
//   minute (rulings 7375064739, 7375124652): a claim made elsewhere shows within 20 seconds with no reload, also when
//   every row only waits; when the claim has expired or was handed back the row says "等精读" again, when the assistant
//   is disconnected "无人精读". It is one request for the list an interval, on a wide screen too, where the list and
//   the panel beside it show the same answer. In the background the page does not ask, back in front it asks at once,
//   and with no row in either state it does not ask at all. When an ask fails, the row says no more than that the item
//   is in the queue, until the core answers.
// - The sentence "Added to the deep-dive queue." carries a link that lands on the item's row on the Notes page; the
//   item's own page has the same link. Pressed before the core has answered, the link waits for the answer; when the
//   user has gone somewhere else by then, they stay where they went (ruling on web#88, comment 7376904591).
// - The sentence about a mark has something to press too: the name of the group the item is in now, which shows the
//   item's row on the page the user is on. The two share one "latest" (ruling 7379202868): the group's name pressed
//   after the link, before the core has answered, keeps the user at that row; the link pressed after a group's name
//   that has not been met yet voids that one. Marking an item without pressing the name voids nothing.
// Synthetic items only. The assistant's side (claim, release, hand in) is the fake's hooks: the web never calls it.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, swipe } from "./helpers";

test.skip(!FAKE, "relies on the fake's hooks");

const ZH = {
  none: "在队列里。无人精读",
  waiting: "在队列里。等精读",
  reading: "在队列里。精读中",
  ready: "精读好了",
  inQueue: "在深挖队列里",
  queued: "已加入深挖队列。",
  seeRow: "在笔记页看",
  rowGone: "这一条已经不在深挖队列里了。",
  dive: "深挖",
  add: "加入深挖队列",
  report: "看精读",
};
const EN: typeof ZH = {
  none: "Queued. No deep-read assistant",
  waiting: "Queued. Waiting for a deep read",
  reading: "Queued. Being read",
  ready: "Deep read ready",
  inQueue: "In the deep-dive queue",
  queued: "Added to the deep-dive queue.",
  seeRow: "See it in Notes",
  rowGone: "This item is no longer in the deep-dive queue.",
  dive: "Deep dive",
  add: "Add to the deep-dive queue",
  report: "See the deep read",
};

const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
/** The row of an entry in the queue on the Notes page. */
const row = (page: Page, id: string) => page.locator(`li.queue-row[data-item="${id}"]`);
/** The same entry in the panel beside Notes, when nothing is open (wide screens). */
const line = (page: Page, id: string) => page.getByTestId("panel").locator(`li.queue-line[data-item="${id}"]`);
/** The page comes back to the front: with a row that waits or is being read, it asks the core again at once. */
const askAgain = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
/** The page goes to the background, as the browser says it when another tab is in front, and comes back. */
const toBack = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
const toFront = (page: Page) =>
  page.evaluate(() => {
    delete (document as unknown as Record<string, unknown>).visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  });
/** The page's reads of the whole queue from here on: when each `GET /v1/deep-read-queue` was sent. */
function queueReads(page: Page) {
  const sent: number[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === "/v1/deep-read-queue") sent.push(Date.now());
  });
  return sent;
}
/**
 * Signs in on Notes and waits until that page has read the queue and shows it. The reads counted afterwards
 * (`queueReads`) are then those of what follows, and not this first one: left alone, the page's first read can go out
 * after the calls a test makes next, and was counted as a second read of the page loaded after it.
 */
async function signInOnNotes(page: Page) {
  await signIn(page, "/notes");
  await expect(page.locator("ul.queue")).toBeVisible();
}
/** A quarter of a minute passes on the page's clock (`page.clock.install()` first). */
const interval = (page: Page) => page.clock.fastForward(15500);
/** Long enough for a request the page would have sent to be seen. */
const quiet = (page: Page) => page.waitForTimeout(400);

/** What one row shows: its words, what it is marked with, and whether the busy sign is there. */
async function shows(page: Page, id: string, words: string, state: string, busy: boolean, isMobile: boolean) {
  const rows = isMobile ? [row(page, id)] : [row(page, id), line(page, id)];
  for (const r of rows) {
    await expect(r.locator(".state")).toHaveText(words);
    await expect(r).toHaveAttribute("data-state", state);
    await expect(r.locator(".dot.busy")).toHaveCount(busy ? 1 : 0);
    if (busy) await expect(r).toHaveAttribute("data-busy", "true");
    else await expect(r).not.toHaveAttribute("data-busy");
  }
}

let made = 0;
/** A synthetic item, saved through the interface's own call and added to the queue. Returns its id. */
async function queued(page: Page, request: APIRequestContext): Promise<string> {
  const headers = await auth(page);
  const saved = await request.post("/v1/items", { headers: { ...headers, "Idempotency-Key": `qa-145-${Date.now()}-${++made}` }, data: { kind: "text", text: `合成样本 ${made}，只为 #145 这一条测试而存。`, entry: "box" } });
  expect(saved.ok()).toBe(true);
  const id: string = (await saved.json()).item_id;
  expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);
  return id;
}
const hook = async (request: APIRequestContext, name: string, data: Record<string, unknown>) => {
  const res = await request.post(`/__test/${name}`, { data });
  expect(res.ok(), name).toBe(true);
  return res.json();
};
const setReader = async (page: Page, request: APIRequestContext, id: string | null) =>
  expect((await request.patch("/v1/settings", { headers: await auth(page), data: { roles: { deep_read: id } } })).ok()).toBe(true);
const leaveQueue = async (page: Page, request: APIRequestContext, ...ids: string[]) => {
  for (const id of ids) expect((await request.delete(`/v1/deep-read-queue/${id}`, { headers: await auth(page) })).status()).toBe(204);
};

for (const [lang, w] of [["zh", ZH], ["en", EN]] as const) {
  const seed = lang === "en" ? { account_lang: "en" } : {};

  test.describe(`${lang}: the state of one queue entry, from what the core says about that entry (internal-qa#145)`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("nobody set, somebody set, its own claim, its deep read: each is said on the row, and only 'being read' is busy", async ({ page, request, isMobile }) => {
      await reset(request, seed);
      await signIn(page, "/notes");
      const id = await queued(page, request);

      // 2. Nobody is set to do deep reads.
      await setReader(page, request, null);
      await page.reload();
      await shows(page, id, w.none, "none", false, isMobile);
      // The entry the seed had "being read" has nobody to read it either: the core says so of every entry.
      await shows(page, "d3_q1", w.none, "none", false, isMobile);
      // The assistant's side cannot claim it: there is no deep-read assistant.
      expect((await hook(request, "queue-claim", { item_id: id })).claimed).toBe(false);

      // 3. Somebody is set; this entry has no claim. The same assistant holds a claim on another entry (the seed's
      //    "d3_q1") at this very moment, and that says nothing about this one.
      await setReader(page, request, "as_adu");
      await page.reload();
      await shows(page, id, w.waiting, "waiting", false, isMobile);
      await shows(page, "d3_q1", w.reading, "reading", true, isMobile);

      // 4. This entry's own claim holds.
      expect((await hook(request, "queue-claim", { item_id: id })).claimed).toBe(true);
      await page.reload();
      await shows(page, id, w.reading, "reading", true, isMobile);
      // The busy sign is on the rows that are being read and nowhere else on the page.
      await expect(page.locator(".dot.busy")).toHaveCount(await page.locator('[data-busy="true"]').count());
      await shows(page, "it_queued", w.waiting, "waiting", false, isMobile);

      // 5. The deep read is handed in: the row follows without a reload.
      await hook(request, "queue-report", { item_id: id });
      await askAgain(page);
      await shows(page, id, w.ready, "ready", false, isMobile);
      await expect(row(page, id).getByRole("button", { name: w.report })).toBeVisible();
      expect(await fits(page)).toBe(true);
    });
  });
}

test.describe("a row that says 'being read' follows the core (internal-qa#145)", () => {
  test.beforeEach(async ({ request }) => reset(request));

  test("a claim that expires goes back to 'waiting for a deep read', with no reload", async ({ page, request, isMobile }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    expect((await hook(request, "queue-claim", { item_id: id, ms: 1500 })).claimed).toBe(true);
    await page.reload();
    await shows(page, id, ZH.reading, "reading", true, isMobile);
    await page.waitForTimeout(1600);
    await askAgain(page);
    await shows(page, id, ZH.waiting, "waiting", false, isMobile);
  });

  test("a claim that is handed back goes back to 'waiting for a deep read'", async ({ page, request, isMobile }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    await hook(request, "queue-claim", { item_id: id });
    await page.reload();
    await shows(page, id, ZH.reading, "reading", true, isMobile);
    await hook(request, "queue-release", { item_id: id });
    await askAgain(page);
    await shows(page, id, ZH.waiting, "waiting", false, isMobile);
  });

  test("disconnecting the deep-read assistant while it reads: every entry without a deep read says nobody reads it", async ({ page, request, isMobile }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    await hook(request, "queue-claim", { item_id: id });
    await page.reload();
    await shows(page, id, ZH.reading, "reading", true, isMobile);
    expect((await request.delete("/v1/assistants/as_adu", { headers: await auth(page) })).status()).toBe(204);
    await askAgain(page);
    for (const each of [id, "d3_q1", "it_queued"]) await shows(page, each, ZH.none, "none", false, isMobile);
    // The one that has its deep read keeps it.
    await shows(page, "d2_q1", ZH.ready, "ready", false, isMobile);
    await expect(page.locator(".dot.busy")).toHaveCount(0);
  });

  test("taking the deep-read step from the assistant says the same", async ({ page, request, isMobile }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    await hook(request, "queue-claim", { item_id: id });
    await page.reload();
    await shows(page, id, ZH.reading, "reading", true, isMobile);
    expect((await request.patch("/v1/assistants/as_adu", { headers: await auth(page), data: { steps: ["analysis", "digest", "deep_dive"] } })).ok()).toBe(true);
    await askAgain(page);
    await shows(page, id, ZH.none, "none", false, isMobile);
  });

  test("an ask that fails: the row says no more than that the item is in the queue, with no busy sign, until the core answers", async ({ page, request, isMobile }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    await hook(request, "queue-claim", { item_id: id });
    await page.reload();
    await shows(page, id, ZH.reading, "reading", true, isMobile);
    // The queue cannot be read from this page for a while (every reader of it on the page, the list and the panel beside it).
    await page.route("**/v1/deep-read-queue", (route) => route.abort());
    await askAgain(page);
    await shows(page, id, ZH.inQueue, "queued", false, isMobile);
    await expect(page.locator(".dot.busy")).toHaveCount(0);
    // The rows that made no claim about work going on are as they were.
    await expect(row(page, "it_queued").locator(".state")).toHaveText(ZH.waiting);
    await expect(row(page, "d2_q1").locator(".state")).toHaveText(ZH.ready);
    // The core answers again: the claim still holds, and the row says so.
    await page.unroute("**/v1/deep-read-queue");
    await askAgain(page);
    await shows(page, id, ZH.reading, "reading", true, isMobile);
  });

  test("with reduced motion the busy sign stands still", async ({ page, request }) => {
    await signIn(page, "/notes");
    const dot = row(page, "d3_q1").locator(".dot.busy");
    await expect(dot).toHaveCSS("animation-name", "ke-busy");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(dot).toHaveCSS("animation-name", "none");
    // The words beside it are there either way.
    await expect(row(page, "d3_q1").locator(".state")).toHaveText(ZH.reading);
    void request;
  });
});

test.describe("a page with rows that wait or are being read reads the queue again by itself (internal-qa#145)", () => {
  test.beforeEach(async ({ request }) => reset(request));

  test("every row only waits and an assistant claims one elsewhere: within 20 seconds the row says it is being read, the other is as it was, and the page has read the queue once an interval", async ({ page, request, isMobile }) => {
    // The browser's own clock: two intervals are waited for.
    test.setTimeout(75000);
    await signInOnNotes(page);
    const a = await queued(page, request);
    const b = "it_queued";
    await leaveQueue(page, request, "d2_q1", "d3_q1");
    const reads = queueReads(page);
    await page.reload();
    await shows(page, a, ZH.waiting, "waiting", false, isMobile);
    await shows(page, b, ZH.waiting, "waiting", false, isMobile);
    await expect(page.locator("li.queue-row")).toHaveCount(2);
    await expect(page.locator(".dot.busy")).toHaveCount(0);
    // One read for the page: on a wide screen the list and the panel beside it show the same answer.
    await quiet(page);
    expect(reads).toHaveLength(1);

    // The assistant's side claims A. Nobody touches the page.
    expect((await hook(request, "queue-claim", { item_id: a })).claimed).toBe(true);
    const claimed = Date.now();
    await expect(row(page, a)).toHaveAttribute("data-busy", "true", { timeout: 20000 });
    expect(Date.now() - claimed).toBeLessThanOrEqual(20000);
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    await shows(page, b, ZH.waiting, "waiting", false, isMobile);
    await expect(page.locator(".dot.busy")).toHaveCount(isMobile ? 1 : 2);
    expect(reads).toHaveLength(2);

    // The next interval: one read again, and neither interval has a second one.
    await expect.poll(() => reads.length, { timeout: 17000 }).toBe(3);
    await quiet(page);
    expect(reads).toHaveLength(3);
    for (const gap of [reads[1] - reads[0], reads[2] - reads[1]]) {
      expect(gap).toBeGreaterThanOrEqual(14000);
      expect(gap).toBeLessThanOrEqual(16000);
    }
  });

  test("no row waits or is being read: the page does not read the queue again, however long it is open", async ({ page, request, isMobile }) => {
    await page.clock.install();
    await signInOnNotes(page);
    const a = await queued(page, request);
    // Nobody is set to do deep reads: every entry without a deep read says so, and the one that has its deep read keeps it.
    await setReader(page, request, null);
    const reads = queueReads(page);
    await page.reload();
    await shows(page, a, ZH.none, "none", false, isMobile);
    await shows(page, "d2_q1", ZH.ready, "ready", false, isMobile);
    await quiet(page);
    expect(reads).toHaveLength(1);
    for (let i = 0; i < 4; i++) await interval(page);
    await askAgain(page);
    await quiet(page);
    expect(reads).toHaveLength(1);
  });

  test("in the background the page does not read the queue; back in front it reads at once, and again a quarter of a minute later", async ({ page, request, isMobile }) => {
    await page.clock.install();
    await signInOnNotes(page);
    const a = await queued(page, request);
    const reads = queueReads(page);
    await page.reload();
    await shows(page, a, ZH.waiting, "waiting", false, isMobile);
    await quiet(page);
    expect(reads).toHaveLength(1);

    await toBack(page);
    expect((await hook(request, "queue-claim", { item_id: a })).claimed).toBe(true);
    for (let i = 0; i < 4; i++) await interval(page);
    await quiet(page);
    expect(reads).toHaveLength(1);
    await shows(page, a, ZH.waiting, "waiting", false, isMobile);

    await toFront(page);
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    expect(reads).toHaveLength(2);
    await interval(page);
    await expect.poll(() => reads.length).toBe(3);
    await quiet(page);
    expect(reads).toHaveLength(3);
  });

  test("the timed read sees a claim that has expired, and goes on while the row waits", async ({ page, request, isMobile }) => {
    await page.clock.install();
    await signInOnNotes(page);
    const a = await queued(page, request);
    await leaveQueue(page, request, "d3_q1", "it_queued");
    expect((await hook(request, "queue-claim", { item_id: a, ms: 1500 })).claimed).toBe(true);
    const reads = queueReads(page);
    await page.reload();
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    await page.waitForTimeout(1600);
    await interval(page);
    await shows(page, a, ZH.waiting, "waiting", false, isMobile);
    await expect(page.locator(".dot.busy")).toHaveCount(0);
    // The row waits now, and that keeps the page asking: the next claim is seen too.
    expect((await hook(request, "queue-claim", { item_id: a })).claimed).toBe(true);
    await interval(page);
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    await quiet(page);
    expect(reads).toHaveLength(3);
  });

  test("one timed read is answered with a 500: the busy sign stops, the rows stay, and the next timed read puts it back", async ({ page, request, isMobile }) => {
    await page.clock.install();
    await signInOnNotes(page);
    const a = await queued(page, request);
    await hook(request, "queue-claim", { item_id: a });
    const reads = queueReads(page);
    await page.reload();
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    await quiet(page);
    await page.route("**/v1/deep-read-queue", (route) => route.fulfill({ status: 500, json: { error: { code: "server_error", message: "服务暂不可用。" } } }), { times: 1 });
    await interval(page);
    await shows(page, a, ZH.inQueue, "queued", false, isMobile);
    await expect(page.locator(".dot.busy")).toHaveCount(0);
    await expect(row(page, "it_queued").locator(".state")).toHaveText(ZH.waiting);
    await expect(row(page, "d2_q1").locator(".state")).toHaveText(ZH.ready);
    // Nothing is said about it: the rows are still there, and the page asks again by itself.
    await expect(page.locator(".said")).toHaveCount(0);
    await interval(page);
    await shows(page, a, ZH.reading, "reading", true, isMobile);
    await shows(page, "it_queued", ZH.waiting, "waiting", false, isMobile);
    await quiet(page);
    expect(reads).toHaveLength(3);
  });

  test("wide screen, something open beside the list: still one read of the queue, and the read made every quarter of a minute does not replace what is open", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "the panel beside the list is the wide layout");
    await signInOnNotes(page);
    const a = await queued(page, request);
    const reads = queueReads(page);
    const panel = page.getByTestId("panel");

    // The row's address, for an entry with no deep read yet: the item is beside the list.
    await page.goto(`/notes?row=${a}`);
    await expect(row(page, a)).toHaveAttribute("data-landed", "true");
    await expect(panel.locator(`[data-open-item="${a}"]`)).toBeVisible();
    await quiet(page);
    expect(reads).toHaveLength(1);
    // Its deep read is handed in. The row says so with the next read; the item stays open beside it.
    await hook(request, "queue-claim", { item_id: a });
    await hook(request, "queue-report", { item_id: a });
    await askAgain(page);
    await expect(row(page, a).locator(".state")).toHaveText(ZH.ready);
    await expect(panel.locator(`[data-open-item="${a}"]`)).toBeVisible();
    await expect(panel.locator(`[data-read="${a}"]`)).toHaveCount(0);
    // The user opens the deep read from the row: it is shown from the answer the list has, with no further request.
    const before = reads.length;
    await row(page, a).getByRole("button", { name: ZH.report }).click();
    await expect(panel.locator(`[data-read="${a}"]`)).toBeVisible();
    await quiet(page);
    expect(reads).toHaveLength(before);

    // An address that opens a deep read: one read as well.
    reads.length = 0;
    await page.goto("/notes?read=d2_q1");
    await expect(panel.locator('[data-read="d2_q1"]')).toBeVisible();
    await quiet(page);
    expect(reads).toHaveLength(1);
  });
});

for (const [lang, w] of [["zh", ZH], ["en", EN]] as const) {
  const seed = lang === "en" ? { account_lang: "en" } : {};

  test.describe(`${lang}: from "added to the queue" to the item's row on Notes (internal-qa#145)`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("the sentence carries a link that lands on the row, with its state", async ({ page, request, isMobile }) => {
      await reset(request, seed);
      await signIn(page);
      await page.locator('[data-item="it_worth"] .actions').getByRole("button", { name: w.dive, exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: w.add, exact: true }).click();
      const said = page.locator(".said");
      await expect(said).toContainText(w.queued);
      expect(await fits(page)).toBe(true);
      const link = said.getByTestId("said-link");
      await expect(link).toHaveText(w.seeRow);
      await expect(link).toHaveAttribute("href", "/notes?row=it_worth");
      await link.click();

      await expect.poll(() => here(page)).toBe("/notes?row=it_worth");
      const landed = row(page, "it_worth");
      await expect(landed).toHaveAttribute("data-landed", "true");
      await expect(landed).toBeInViewport();
      await expect(landed.locator("a.queue-title")).toBeFocused();
      await expect(landed.locator(".state")).toHaveText(w.waiting);
      // Only that row is marked, and the sentence is gone with the press: nothing says the item is not in the queue.
      await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(1);
      await expect(said).toHaveCount(0);
      if (!isMobile) {
        // On a wide screen the row is the open one, and what it opens is beside the list: the item.
        await expect(landed).toHaveAttribute("aria-current", "true");
        await expect(page.getByTestId("panel").locator('[data-open-item="it_worth"]')).toBeVisible();
      }
      expect(await fits(page)).toBe(true);
    });

    test("the item's own page leads to its row too, and only while the item is in the queue", async ({ page, request, isMobile }) => {
      await reset(request, seed);
      await signIn(page, "/item/it_queued");
      const state = page.getByTestId("item-state");
      await expect(state).toContainText(w.inQueue);
      const link = state.getByTestId("queue-row-link");
      await expect(link).toHaveText(w.seeRow);
      await link.click();
      await expect.poll(() => here(page)).toBe("/notes?row=it_queued");
      await expect(row(page, "it_queued")).toHaveAttribute("data-landed", "true");
      await expect(row(page, "it_queued").locator(".state")).toHaveText(w.waiting);
      // Beside Notes the row is already on the screen: the item in the panel does not repeat the link.
      if (!isMobile) await expect(page.getByTestId("panel").getByTestId("queue-row-link")).toHaveCount(0);

      // An item that is not in the queue has no such link.
      await page.goto("/item/it_know");
      await expect(page.locator("article .actions")).toBeVisible();
      await expect(page.getByTestId("queue-row-link")).toHaveCount(0);
    });
  });
}

test.describe("the row's address (internal-qa#145)", () => {
  test.beforeEach(async ({ request }) => reset(request));

  test("an entry that has its deep read: the row, and on a wide screen the deep read beside it", async ({ page, isMobile }) => {
    await signIn(page, "/notes?row=d2_q1");
    const landed = row(page, "d2_q1");
    await expect(landed).toHaveAttribute("data-landed", "true");
    await expect(landed.locator(".state")).toHaveText(ZH.ready);
    await expect(landed.getByRole("button", { name: ZH.report })).toBeVisible();
    if (!isMobile) await expect(page.getByTestId("panel").locator('[data-read="d2_q1"]')).toBeVisible();
  });

  test("an item that has left the queue with a note handed back: Notes says the item is no longer in the queue, and the note is in the list", async ({ page, request }) => {
    await signIn(page, "/notes");
    const id = await queued(page, request);
    const note = await request.post("/v1/notes", { headers: { ...(await auth(page)), "Idempotency-Key": `qa-145-note-${Date.now()}` }, data: { title: "合成笔记：#145 交回", body: "只为这一条测试而写。", item_id: id } });
    expect(note.status()).toBe(201);
    const noteId: string = (await note.json()).id;
    await page.goto(`/notes?row=${id}`);
    await expect(page.locator(".said")).toHaveText(ZH.rowGone);
    await expect(row(page, id)).toHaveCount(0);
    await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(0);
    await expect(page.locator(`a.note-row[href="/notes/${noteId}"]`)).toBeVisible();
  });

  test("an item that was never queued, and one that does not exist: the same sentence; the page is Notes", async ({ page }) => {
    await signIn(page, "/notes?row=it_know");
    await expect(page.locator(".said")).toHaveText(ZH.rowGone);
    await expect(page.locator("ul.queue")).toBeVisible();
    await page.goto("/notes?row=no_such_item");
    await expect(page.locator(".said")).toHaveText(ZH.rowGone);
  });

  test("Notes opened without a row marks none and says nothing", async ({ page }) => {
    await signIn(page, "/notes");
    await expect(page.locator("ul.queue")).toBeVisible();
    await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(0);
    await expect(page.locator(".said")).toHaveCount(0);
  });
});

test.describe("the link waits for the core (internal-qa#145)", () => {
  test.beforeEach(async ({ request }) => reset(request));
  test.afterEach(async ({ request }) => void (await request.post("/__test/delay", { data: { ms: 0 } })));

  test("pressed before the core has answered, it goes to Notes once the item is in the queue, and the row is there", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    await signIn(page);
    await expect(page.locator('[data-item="it_know"]')).toBeVisible();
    await hook(request, "delay", { ms: 1200 });
    await swipe(page, '[data-item="it_know"]', 220);
    await page.getByTestId("said-link").click();
    // The core has not answered yet: the page has not left Today.
    expect(await here(page)).toBe("/");
    await expect.poll(() => here(page), { timeout: 10000 }).toBe("/notes?row=it_know");
    await hook(request, "delay", { ms: 0 });
    await expect(row(page, "it_know")).toHaveAttribute("data-landed", "true");
    await expect(page.locator(".said")).toHaveCount(0);
  });

  test("when the core refuses, the link leads nowhere and the reason is said", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    await signIn(page);
    await expect(page.locator('[data-item="it_know"]')).toBeVisible();
    await hook(request, "delay", { ms: 800 });
    await hook(request, "fail-next", { method: "PUT", path: "^/v1/deep-read-queue/it_know$" });
    await swipe(page, '[data-item="it_know"]', 220);
    await page.getByTestId("said-link").click();
    await expect(page.locator(".said.bad")).toBeVisible({ timeout: 10000 });
    await hook(request, "delay", { ms: 0 });
    expect(await here(page)).toBe("/");
    // The card is back: the item is not in the queue.
    await expect(page.locator('[data-item="it_know"]')).toBeVisible();
  });

  /** Swipes "it_know" into the queue with the core's answer held back, presses the link, and gives the answer when it comes. */
  async function pressedWhileWaiting(page: Page, request: APIRequestContext, refused = false) {
    await signIn(page);
    await expect(page.locator('[data-item="it_know"]')).toBeVisible();
    await hook(request, "delay", { ms: 1500 });
    if (refused) await hook(request, "fail-next", { method: "PUT", path: "^/v1/deep-read-queue/it_know$" });
    const sent = { answered: false };
    const answer = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/deep-read-queue/it_know").then((r) => {
      sent.answered = true;
      return r.status();
    });
    await swipe(page, '[data-item="it_know"]', 220);
    await page.getByTestId("said-link").click();
    return { sent, answer };
  }
  const entry = (page: Page, name: "today" | "digest" | "notes") => page.locator(`nav.nav .nav-entry[data-entry="${name}"]`);

  test("pressed, and the user opens the Daily digest before the core answers: the answer does not take them from it, and the item is in the queue all the same", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    const { sent, answer } = await pressedWhileWaiting(page, request);
    await entry(page, "digest").click();
    // The core has not answered yet, and the page is the digest.
    expect(await here(page)).toBe("/digest");
    expect(sent.answered).toBe(false);
    expect(await answer).toBe(200);
    await hook(request, "delay", { ms: 0 });
    await quiet(page);
    expect(await here(page)).toBe("/digest");
    await expect(page.locator(".said")).toHaveCount(0);
    // The user goes to Notes themselves: the row is in the queue, and none is marked as the one the page was opened at.
    await entry(page, "notes").click();
    expect(await here(page)).toBe("/notes");
    await expect(row(page, "it_know").locator(".state")).toHaveText(ZH.waiting);
    await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(0);
  });

  test("the same, and the core refuses: the page is still the digest, the reason is said there, and the item is not in the queue", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    const { sent, answer } = await pressedWhileWaiting(page, request, true);
    await entry(page, "digest").click();
    expect(await here(page)).toBe("/digest");
    expect(sent.answered).toBe(false);
    expect(await answer).toBe(500);
    await hook(request, "delay", { ms: 0 });
    await expect(page.locator(".said.bad")).toBeVisible();
    expect(await here(page)).toBe("/digest");
    await entry(page, "notes").click();
    await expect(page.locator("ul.queue")).toBeVisible();
    await expect(row(page, "it_know")).toHaveCount(0);
  });

  test("gone to the digest and back to Today before the core answers: the user has chosen since, and stays on Today", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    const { sent, answer } = await pressedWhileWaiting(page, request);
    await entry(page, "digest").click();
    expect(await here(page)).toBe("/digest");
    await page.goBack();
    // The address is the one the link was pressed at, and the answer has not come yet.
    expect(await here(page)).toBe("/");
    expect(sent.answered).toBe(false);
    expect(await answer).toBe(200);
    await hook(request, "delay", { ms: 0 });
    await quiet(page);
    expect(await here(page)).toBe("/");
    // The item is in the queue all the same.
    const inQueue = await (await request.get("/v1/deep-read-queue", { headers: await auth(page) })).json();
    expect(inQueue.entries.map((e: { item_id: string }) => e.item_id)).toContain("it_know");
  });

  test("pressing the entry of the page the user is on counts as choosing it: the answer does not take them from Today", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    const { sent, answer } = await pressedWhileWaiting(page, request);
    await entry(page, "today").click();
    expect(sent.answered).toBe(false);
    expect(await answer).toBe(200);
    await hook(request, "delay", { ms: 0 });
    await quiet(page);
    expect(await here(page)).toBe("/");
  });

  // ---- The link and a group's name share one "latest" (Project's ruling on internal-qa#145, comment 7379202868).
  // What can be pressed, and where:
  // - The link while the core has not answered: on a narrow screen after the swipe, whose answer is the queue's own.
  //   On a wide screen the item is added by the dialog, which waits for the core itself; a link that still waits
  //   there is the one of an item that had been marked before, and what it waits for is that mark being cleared.
  // - A group's name that is not met at once: on a wide screen, for a mark made in the column beside the list (the
  //   list hears of it with the core's answer). On a card the row is in the group from the press on.
  const card = (page: Page, id: string) => page.locator(`.card[data-item="${id}"]`);
  const panel = (page: Page) => page.getByTestId("panel");
  const place = (page: Page) => page.getByTestId("said-place");
  const handledBox = (page: Page) => page.locator('[data-part="handled"] details');
  const handledRow = (page: Page, id: string) => page.locator(`[data-handled="${id}"]`);
  const pressIn = (within: Locator, name: string) => within.locator(".actions button", { hasText: name }).click();
  const isOpen = (box: Locator) => box.evaluate((el) => (el as HTMLDetailsElement).open);
  /** The row a group's name led to: on the screen, marked, and holding the keyboard. */
  async function expectFound(found: Locator) {
    await expect(found).toBeVisible();
    await expect(found).toBeInViewport();
    await expect(found).toHaveAttribute("data-found", "");
    expect(await found.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))).toBe(true);
  }
  /** Holds one request of the page until `release()`; everything else is as fast as ever. `status` is the core's answer, once it has come. */
  async function hold(page: Page, method: string, path: string) {
    let release!: () => void;
    const open = new Promise<void>((done) => (release = done));
    const seen = { status: null as number | null };
    await page.route(`**${path}`, async (route) => {
      if (route.request().method() === method) await open;
      await route.continue();
    });
    page.on("response", (res) => {
      if (res.request().method() === method && new URL(res.url()).pathname === path) seen.status = res.status();
    });
    return { release, seen };
  }
  const inQueue = async (page: Page, request: APIRequestContext) =>
    ((await (await request.get("/v1/deep-read-queue", { headers: await auth(page) })).json()).entries as { item_id: string }[]).map((e) => e.item_id);
  /** Marks "it_skip" on its card and presses the group's name in the sentence: its row is found at once. */
  async function markOtherAndPressName(page: Page) {
    await pressIn(card(page, "it_skip"), "不感兴趣");
    await expect(page.locator(".said > span")).toHaveText("标了不感兴趣，已移到「今天处理过的」。");
    await place(page).click();
    await expectFound(handledRow(page, "it_skip"));
    expect(await isOpen(handledBox(page))).toBe(true);
  }

  test("the link pressed, then another item's group name pressed on the same page, and then the item is taken: the user stays at that row, nothing more is said, and the item is in the queue", async ({ page, request, isMobile }) => {
    await signIn(page, isMobile ? "/" : "/item/it_know");
    let waits: Awaited<ReturnType<typeof hold>>;
    if (isMobile) {
      await expect(card(page, "it_know")).toBeVisible();
      waits = await hold(page, "PUT", "/v1/deep-read-queue/it_know");
      await swipe(page, '[data-item="it_know"]', 220);
    } else {
      // Wide: the item was marked before, and is added from the column beside the list. The dialog adds it; the link
      // waits for the earlier mark being cleared.
      await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
      await pressIn(panel(page), "看过了");
      await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
      waits = await hold(page, "DELETE", "/v1/items/it_know/signal");
      await pressIn(panel(page), ZH.dive);
      await page.getByRole("dialog").getByRole("button", { name: ZH.add, exact: true }).click();
    }
    await expect(page.locator(".said")).toContainText(ZH.queued);
    const at = await here(page);
    await page.getByTestId("said-link").click();

    await markOtherAndPressName(page);
    // The core has not answered the first item yet, and the page is where it was.
    expect(waits.seen.status).toBeNull();
    expect(await here(page)).toBe(at);

    waits.release();
    await expect.poll(() => waits.seen.status).not.toBeNull();
    expect(waits.seen.status).toBeLessThan(300);
    await quiet(page);
    // The late answer takes the user nowhere: the address is the same and the row they asked for is still the one found.
    expect(await here(page)).toBe(at);
    await expectFound(handledRow(page, "it_skip"));
    expect(await isOpen(handledBox(page))).toBe(true);
    // Nothing more is said about the queue, and nothing went wrong.
    await expect(page.locator(".said.bad")).toHaveCount(0);
    await expect(page.getByTestId("said-link")).toHaveCount(0);
    await expect(page.locator(".said", { hasText: ZH.queued })).toHaveCount(0);
    // The item is in the queue all the same; the user finds it on Notes themselves, and no row is marked as landed on.
    expect(await inQueue(page, request)).toContain("it_know");
    await entry(page, "notes").click();
    await expect(row(page, "it_know")).toBeVisible();
    await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(0);
  });

  test("the same, and the core refuses the item: the user stays at that row, the reason is said on that page, and the item is not in the queue", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "on a wide screen the item is added by the dialog, which waits for the core itself: a refusal is said in the dialog, and there is no sentence and no link yet");
    await signIn(page);
    await expect(card(page, "it_know")).toBeVisible();
    await hook(request, "fail-next", { method: "PUT", path: "^/v1/deep-read-queue/it_know$" });
    const waits = await hold(page, "PUT", "/v1/deep-read-queue/it_know");
    await swipe(page, '[data-item="it_know"]', 220);
    await expect(page.locator(".said")).toContainText(ZH.queued);
    await page.getByTestId("said-link").click();

    await markOtherAndPressName(page);
    expect(waits.seen.status).toBeNull();
    expect(await here(page)).toBe("/");

    waits.release();
    await expect.poll(() => waits.seen.status).toBe(500);
    // The reason is said on the page the user is on, which is the same page; the row they asked for is as it was.
    await expect(page.locator(".said.bad")).toBeVisible();
    expect(await here(page)).toBe("/");
    await quiet(page);
    await expectFound(handledRow(page, "it_skip"));
    expect(await isOpen(handledBox(page))).toBe(true);
    // The card is back and the item is not in the queue: not in what the core gives, and not on Notes.
    await expect(card(page, "it_know")).toBeVisible();
    expect(await inQueue(page, request)).not.toContain("it_know");
    await entry(page, "notes").click();
    await expect(page.locator("ul.queue")).toBeVisible();
    await expect(row(page, "it_know")).toHaveCount(0);
  });

  test("a group's name pressed first, then the link of another item: the later press is the one that counts, the link is followed, and the earlier name opens nothing afterwards", async ({ page, isMobile }) => {
    if (isMobile) {
      // Narrow: the name is met at once (the row is in the group from the press on). The link pressed after it is followed.
      await signIn(page);
      await expect(card(page, "it_know")).toBeVisible();
      await markOtherAndPressName(page);
      const waits = await hold(page, "PUT", "/v1/deep-read-queue/it_know");
      await swipe(page, '[data-item="it_know"]', 220);
      await expect(page.locator(".said")).toContainText(ZH.queued);
      await page.getByTestId("said-link").click();
      expect(waits.seen.status).toBeNull();
      expect(await here(page)).toBe("/");
      waits.release();
      await expect.poll(() => here(page), { timeout: 10000 }).toBe("/notes?row=it_know");
      await expect(row(page, "it_know")).toHaveAttribute("data-landed", "true");
      return;
    }
    // Wide: the mark is made in the column beside the list and held, so the name pressed for it is not met yet.
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await hold(page, "PUT", "/v1/items/it_know/signal");
    await pressIn(panel(page), "看过了");
    await expect(page.locator(".said > span")).toHaveText("标了看过了，已移到「今天处理过的」。");
    await place(page).click();
    // Not met: the list has not heard of the mark, the card is where it was and the group is shut.
    await expect(card(page, "it_know")).toBeVisible();
    expect(await isOpen(handledBox(page))).toBe(false);

    // Another item goes into the queue and its link is pressed: that is the user's latest choice.
    await page.locator('[data-item="it_worth"] .actions').getByRole("button", { name: ZH.dive, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: ZH.add, exact: true }).click();
    await expect(page.locator(".said")).toContainText(ZH.queued);
    await page.getByTestId("said-link").click();
    await expect.poll(() => here(page)).toBe("/notes?row=it_worth");
    await expect(row(page, "it_worth")).toHaveAttribute("data-landed", "true");

    // The mark is answered now. Back on Today the item is in its group, and the group was not opened for it.
    expect(mark.seen.status).toBeNull();
    mark.release();
    await expect.poll(() => mark.seen.status).not.toBeNull();
    expect(mark.seen.status).toBeLessThan(300);
    await page.goBack();
    expect(await here(page)).toBe("/item/it_know");
    await expect(handledRow(page, "it_know")).toHaveCount(1);
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  // Wide, and what the link waits for is refused (Project's ruling, comment 7379722046). The dialog has added the item
  // already; the request that is refused is the clearing of the earlier mark. So the item stays in the queue, the
  // reason is said on the page, and the link is not followed. This is not the dialog's own refusal: there the reason is
  // said in the dialog, the item is not in the queue, and no sentence or link has appeared yet.
  /** "it_know", marked before, is added from the column beside the list; the clearing of its mark is held, and refused when let go. */
  async function addedWhileMarkClears(page: Page, request: APIRequestContext) {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await pressIn(panel(page), "看过了");
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
    await hook(request, "fail-next", { method: "DELETE", path: "^/v1/items/it_know/signal$" });
    const waits = await hold(page, "DELETE", "/v1/items/it_know/signal");
    await pressIn(panel(page), ZH.dive);
    await page.getByRole("dialog").getByRole("button", { name: ZH.add, exact: true }).click();
    await expect(page.locator(".said")).toContainText(ZH.queued);
    // The dialog has added the item: it is in the queue before the link is pressed.
    expect(await inQueue(page, request)).toContain("it_know");
    return waits;
  }
  /** After the refusal: the reason is said on the page, with no link and no word of the queue, and the item is still in the queue. */
  async function refusedOnThePage(page: Page, request: APIRequestContext, at: string) {
    await expect(page.locator(".said.bad")).toBeVisible();
    expect((await page.locator(".said.bad").innerText()).trim()).not.toBe("");
    await expect(page.getByTestId("said-link")).toHaveCount(0);
    await expect(page.locator(".said", { hasText: ZH.queued })).toHaveCount(0);
    // The list has been read again by now; the address is the one the link was pressed at.
    await quiet(page);
    expect(await here(page)).toBe(at);
    expect(await inQueue(page, request)).toContain("it_know");
  }
  const NARROW_HAS_NO_MARK_TO_CLEAR = "on a narrow screen an item goes straight into the queue with the swipe: no earlier mark is cleared, so the link never waits for that";

  test("wide: the link waits for the earlier mark being cleared, another item's group name is pressed, and the clearing is refused: the user stays at that row, the reason is said on that page, and the item stays in the queue", async ({ page, request, isMobile }) => {
    test.skip(isMobile, NARROW_HAS_NO_MARK_TO_CLEAR);
    const waits = await addedWhileMarkClears(page, request);
    const at = await here(page);
    await page.getByTestId("said-link").click();

    await markOtherAndPressName(page);
    expect(waits.seen.status).toBeNull();
    expect(await here(page)).toBe(at);

    waits.release();
    await expect.poll(() => waits.seen.status).toBe(500);
    await refusedOnThePage(page, request, at);
    // The list was read again after the refusal: the row the user asked for is still found and holds the keyboard, and its group is open.
    await expectFound(handledRow(page, "it_skip"));
    expect(await isOpen(handledBox(page))).toBe(true);
    // The user goes to Notes themselves: the item is in the queue there, and no row is marked as landed on.
    await entry(page, "notes").click();
    await expect(row(page, "it_know")).toBeVisible();
    await expect(page.locator('li.queue-row[data-landed="true"]')).toHaveCount(0);
  });

  test("wide: the same with nothing pressed after the link: the clearing is refused, the link is not followed, and the item stays in the queue", async ({ page, request, isMobile }) => {
    test.skip(isMobile, NARROW_HAS_NO_MARK_TO_CLEAR);
    const waits = await addedWhileMarkClears(page, request);
    const at = await here(page);
    await page.getByTestId("said-link").click();
    expect(waits.seen.status).toBeNull();

    waits.release();
    await expect.poll(() => waits.seen.status).toBe(500);
    await refusedOnThePage(page, request, at);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("an item marked without its group's name being pressed is no choice of a place: the link pressed before is still followed", async ({ page, isMobile }) => {
    test.skip(!isMobile, "adding straight to the queue, with no dialog, is the swipe");
    await signIn(page);
    await expect(card(page, "it_know")).toBeVisible();
    const waits = await hold(page, "PUT", "/v1/deep-read-queue/it_know");
    await swipe(page, '[data-item="it_know"]', 220);
    await expect(page.locator(".said")).toContainText(ZH.queued);
    await page.getByTestId("said-link").click();
    await pressIn(card(page, "it_skip"), "不感兴趣");
    await expect(place(page)).toBeVisible();
    expect(waits.seen.status).toBeNull();
    waits.release();
    await expect.poll(() => here(page), { timeout: 10000 }).toBe("/notes?row=it_know");
    await expect(row(page, "it_know")).toHaveAttribute("data-landed", "true");
  });
});
