// The internal QA issue #34 as the web app sees it: the deep-dive queue of Notes. Every entry is
// a row with the item's title and, under it, its state; the state cannot be read as "the queue
// is empty"; every row opens something; and the count in the heading is the number of rows.
// Since web#281 the queue's rows are on a page of their own (`/notes/queue`); the queue in short is
// still in the panel beside the notes (`/notes`), and one line of the notes' page leads to the queue.
// Since web#285 that panel has the newest note open whenever there is a note, and the queue in short only with no
// note at all: the account of these cases has kept no note (`no_notes`), so that the panel is the one they are about.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset as seed, signIn } from "./helpers";

const reset = (request: APIRequestContext, body: Record<string, unknown> = {}) => seed(request, { no_notes: true, ...body });

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const list = (page: Page) => page.getByTestId("split-list");
const panel = (page: Page) => page.getByTestId("panel");
const summary = (page: Page) => panel(page).getByTestId("queue-summary");
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const enqueue = async (page: Page, request: APIRequestContext, id: string) => request.put(`/v1/deep-read-queue/${id}`, { headers: await auth(page) });
const dequeue = async (page: Page, request: APIRequestContext, id: string) => request.delete(`/v1/deep-read-queue/${id}`, { headers: await auth(page) });
const path = (page: Page) => page.evaluate(() => location.pathname + location.search);
const QUEUE = "/notes/queue";

// The seed: one entry waiting, one being read, one with its deep read ready (newest first). The words are the
// card's label since web#286 (user experience's, c8102169417); the short list beside the notes says the same ones.
const SEED = [
  { id: "it_queued", state: "等着读" },
  { id: "d3_q1", state: "正在读" },
  { id: "d2_q1", state: "读好了" },
];
const NONE = "还没人读";
/** An entry on the queue's own page: a card (web#286). Its title, and the label that says its state. */
const card = (where: ReturnType<typeof list>, id: string) => where.locator(`li.queue-item[data-item="${id}"]`);

test.describe("QA #34 on a wide screen", () => {
  test.skip(({ isMobile }) => isMobile, "the panel beside the list exists on wide screens");

  test("QA #34: every state is a row with the item's title first and its state under it, in the panel and in the list", async ({ page, request }) => {
    await reset(request, { no_deep: true });
    await signIn(page, "/notes");
    // No assistant is set to do deep reads: an entry added now has the state "none".
    await enqueue(page, request, "it_worth");
    await page.reload();
    const all = [{ id: "it_worth", state: NONE }, ...SEED];
    // The panel is beside the notes, the list is the queue's own page: there an entry is a card, its title the first
    // line and its state the label at the end of the last one.
    for (const [at, where, titleIs, stateIs, weight] of [["/notes", summary(page), ".title-clip", ".state", 600], [QUEUE, list(page), ".tcard-title", '[data-testid="mark"]', 500]] as const) {
      await page.goto(at);
      for (const { id, state } of all) {
        const row = where.locator(`[data-item="${id}"]`);
        const title = row.locator(titleIs);
        await expect(title).not.toBeEmpty();
        await expect(title).toBeVisible();
        await expect(row.locator(stateIs)).toHaveText(state);
        // The title stands above the state, and it is the heavier of the two.
        const [a, b] = [(await title.boundingBox())!, (await row.locator(stateIs).boundingBox())!];
        expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
        expect(Number(await title.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(weight);
      }
    }
    await expect(card(list(page), "d2_q1").locator(".tcard-title")).toHaveText("认领过期之后：重放安全的三种做法");
    await page.goto("/notes");
    await expect(summary(page).locator('[data-item="d2_q1"] .title-clip')).toHaveText("认领过期之后：重放安全的三种做法");
    // No row reads as if the queue were empty.
    await expect(page.getByText("没做精读")).toHaveCount(0);
  });

  test("QA #34: the count in the heading is the number of rows, and an empty queue has its sentence and no count", async ({ page, request }) => {
    await signIn(page, "/notes");
    // Beside the notes: the heading, the panel's rows, and the line of the notes' page that leads to the queue.
    const line = list(page).getByTestId("notes-queue-row");
    const back = list(page).getByRole("link", { name: "‹ 笔记" });
    await expect(summary(page).locator("h2")).toHaveText("深挖队列 · 3 条");
    await expect(summary(page).locator("li")).toHaveCount(3);
    await expect(line).toHaveText("在等深挖3 条 ›");
    await line.click();
    await expect(list(page).locator("li.queue-item")).toHaveCount(3);
    // One leaves, from its own page beside the list (web#286: a card has nothing to press): the list's cards follow,
    // and back at the notes (no reload) the heading, the panel's rows and the line.
    await card(list(page), "it_queued").locator("a.tcard").click();
    await panel(page).getByTestId("entry-remove").click();
    await expect(list(page).locator("li.queue-item")).toHaveCount(2);
    await back.click();
    await expect(summary(page).locator("h2")).toHaveText("深挖队列 · 2 条");
    await expect(summary(page).locator("li")).toHaveCount(2);
    await expect(line).toHaveText("在等深挖2 条 ›");
    // An item that is deleted takes its entry with it.
    await request.delete("/v1/items/d3_q1", { headers: await auth(page) });
    await page.reload();
    await expect(summary(page).locator("h2")).toHaveText("深挖队列 · 1 条");
    await expect(summary(page).locator("li")).toHaveCount(1);
    await expect(line).toHaveText("在等深挖1 条 ›");
    await line.click();
    await expect(list(page).locator("li.queue-item")).toHaveCount(1);

    await dequeue(page, request, "d2_q1");
    await page.goto("/notes");
    await expect(summary(page).locator("h2")).toHaveText("深挖队列");
    await expect(summary(page)).toContainText("深挖队列里现在没有条目。");
    await expect(summary(page).locator("li")).toHaveCount(0);
    await expect(line).toHaveCount(0);
    await page.goto(QUEUE);
    await expect(page.getByTestId("queue-empty")).toHaveText("深挖队列里现在没有条目。");
    await expect(list(page).locator("li.queue-item")).toHaveCount(0);
  });

  // web#286: an entry without a deep read used to open its item. It opens its own page now, as every entry does: one
  // sentence about how it stands and what to do next; the item is one press further where the page leads to it.
  test("QA #34: a row with no deep read opens the entry's page beside the queue, never nothing — from the panel, from the list, and with the keyboard", async ({ page, request }) => {
    await reset(request, { no_deep: true });
    await signIn(page, "/notes");
    await enqueue(page, request, "it_worth");
    await page.reload();
    const open = panel(page).locator('[data-testid="queue-entry"][data-read="it_worth"]');
    const row = card(list(page), "it_worth").locator("a.tcard");

    // The panel's row: anywhere on it, not only on the words.
    const line = summary(page).locator('[data-item="it_worth"]');
    const box = (await line.boundingBox())!;
    await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
    expect(await path(page)).toBe(`${QUEUE}?read=it_worth`);
    await expect(open.locator("h1")).toContainText("租约与认领");
    await expect(open.getByTestId("entry-said")).toHaveText("还没有助手会替你先读这一条。现在就可以自己聊。");
    await expect(row).toHaveAttribute("aria-current", "true");
    // The queue's page now: its list is beside the entry, and Close leads back to it.
    await expect(list(page).locator("li.queue-item")).toHaveCount(4);
    await panel(page).getByTestId("panel-close").click();
    expect(await path(page)).toBe(QUEUE);

    // The list's card: its own edge, away from the words.
    await row.click({ position: { x: 4, y: 4 } });
    expect(await path(page)).toBe(`${QUEUE}?read=it_worth`);
    await expect(open).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await path(page)).toBe(QUEUE);

    // The keyboard: the card is the link; Enter opens it.
    await row.focus();
    await page.keyboard.press("Enter");
    expect(await path(page)).toBe(`${QUEUE}?read=it_worth`);
    await expect(open).toBeVisible();
    // And the entries that wait or are being read open their pages the same way.
    for (const id of ["it_queued", "d3_q1"]) {
      await card(list(page), id).locator("a.tcard").click({ position: { x: 4, y: 4 } });
      expect(await path(page)).toBe(`${QUEUE}?read=${id}`);
      await expect(panel(page).locator(`[data-testid="queue-entry"][data-read="${id}"]`).getByTestId("entry-said")).toBeVisible();
    }
  });

  test("QA #34: a row whose deep read is ready opens the deep read — from the panel, from the list, and with the keyboard", async ({ page }) => {
    await signIn(page, "/notes");
    const read = panel(page).locator('[data-read="d2_q1"]');
    await summary(page).locator('[data-item="d2_q1"] a').click();
    expect(await path(page)).toBe(`${QUEUE}?read=d2_q1`);
    await expect(read.locator(".report .label")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
    await panel(page).getByTestId("panel-close").click();
    expect(await path(page)).toBe(QUEUE);

    const row = card(list(page), "d2_q1").locator("a.tcard");
    await row.click({ position: { x: 4, y: 4 } });
    expect(await path(page)).toBe(`${QUEUE}?read=d2_q1`);
    await expect(read).toBeVisible();
    await expect(row).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Escape");

    await row.focus();
    await page.keyboard.press("Enter");
    expect(await path(page)).toBe(`${QUEUE}?read=d2_q1`);
    await expect(read).toBeVisible();
    await expect(page.locator(".scrim")).toHaveCount(0);
  });

  test("QA #34: an entry whose item has no title is still a row with a name, and still opens", async ({ page }) => {
    await signIn(page, "/notes");
    await page.route("**/v1/deep-read-queue", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      for (const e of body.entries) if (e.item_id === "it_queued") e.title = "  ";
      await route.fulfill({ response: res, json: body });
    });
    await page.reload();
    await expect(summary(page).locator('[data-item="it_queued"] .title-clip')).toHaveText("没有标题的条目");
    await expect(summary(page).locator("h2")).toHaveText("深挖队列 · 3 条");
    await summary(page).locator('[data-item="it_queued"] a').click();
    expect(await path(page)).toBe(`${QUEUE}?read=it_queued`);
    await expect(card(list(page), "it_queued").locator(".tcard-title")).toHaveText("没有标题的条目");
    await expect(panel(page).locator('[data-testid="queue-entry"][data-read="it_queued"] h1')).toHaveText("没有标题的条目");
  });
});

test.describe("QA #34 on a narrow screen", () => {
  test.beforeEach(async ({ page, isMobile }) => {
    if (!isMobile) await page.setViewportSize({ width: 1000, height: 800 });
  });

  test("QA #34: every state is a card with its title and state; a card with no deep read opens the entry's page, which says how it stands and has something to press", async ({ page, request }) => {
    await reset(request, { no_deep: true });
    await signIn(page, QUEUE);
    await enqueue(page, request, "it_worth");
    await page.reload();
    await expect(page.getByTestId("panel")).toHaveCount(0);
    for (const { id, state } of [{ id: "it_worth", state: NONE }, ...SEED]) {
      const row = page.locator(`li.queue-item[data-item="${id}"]`);
      await expect(row.locator(".tcard-title")).not.toBeEmpty();
      await expect(row.getByTestId("mark")).toHaveText(state);
    }
    const row = page.locator('li.queue-item[data-item="it_worth"] a.tcard');
    // Anywhere on the card.
    await row.click({ position: { x: 4, y: 4 } });
    // The entry's page under the queue's address: its way back is the queue.
    await expect(page).toHaveURL(/\/notes\/queue\?read=it_worth$/);
    const entry = page.getByTestId("queue-entry");
    await expect(entry.locator("h1")).toContainText("租约与认领");
    await expect(entry.getByTestId("entry-said")).toHaveText("还没有助手会替你先读这一条。现在就可以自己聊。");
    await expect(page.locator("a.back")).toHaveText("‹ 在等深挖");
    await page.goBack();
    // The keyboard.
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/notes\/queue\?read=it_worth$/);
    // Leaving the queue is on the entry's page (the card has nothing to press), and leads back to the queue.
    await entry.getByTestId("entry-remove").click();
    await expect(page.locator(".said")).toContainText("已移出队列。");
    await expect(page).toHaveURL(/\/notes\/queue$/);
    await expect(page.locator('li.queue-item[data-item="it_worth"]')).toHaveCount(0);
  });

  // web#286: on a narrow screen the deep read was a dialog over the queue. It is the entry's page now, at an address
  // of its own, with the queue as the way back.
  test("QA #34: a card whose deep read is ready opens the deep read as a page, by a press anywhere on it or by the keyboard", async ({ page }) => {
    await signIn(page, QUEUE);
    const row = page.locator('li.queue-item[data-item="d2_q1"] a.tcard');
    const entry = page.getByTestId("queue-entry");
    await row.click({ position: { x: 4, y: 4 } });
    await expect(entry.locator(".report .label")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
    await expect(page).toHaveURL(/\/notes\/queue\?read=d2_q1$/);
    await expect(page.locator(".scrim")).toHaveCount(0);
    await page.locator("a.back").click();
    await expect(page).toHaveURL(/\/notes\/queue$/);
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(entry.locator(".report .label")).toHaveCount(3);
    await expect(page).toHaveURL(/\/notes\/queue\?read=d2_q1$/);
  });

  test("QA #34: the address of an item opened beside the queue shows the item as its page here", async ({ page }) => {
    await signIn(page, `${QUEUE}?item=it_queued`);
    await expect(page.locator('[data-open-item="it_queued"]')).toBeVisible();
    await expect(page.locator("a.back")).toHaveAttribute("href", QUEUE);
    await expect(page.locator("a.back")).toContainText("在等深挖");
  });
});

// In English, and a wide screen's case: it reads the list beside the panel and the panel's summary of the queue,
// which a narrow screen does not have. So it writes its own size, and it is not run in the phone project (web#528).
// A context a case opens takes every setting of its project that the call does not name: with only the size named,
// the phone project gave this case a page 1280 wide with a phone's pixel ratio, touch and user agent, which is
// neither a phone nor a desktop, and it passed there under the phone's name.
const EN_STATES = ["Not read yet", "Waiting", "Being read", "Ready"];
test("QA #34: in English no state reads as an empty queue", async ({ browser, baseURL, request, isMobile }) => {
  test.skip(isMobile, "the panel beside the list exists on wide screens");
  await reset(request, { no_deep: true });
  const ctx = await browser.newContext({ locale: "en-US", baseURL, viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  await signIn(page, QUEUE);
  await enqueue(page, request, "it_worth");
  await page.reload();
  await expect(list(page).locator('li.queue-item [data-testid="mark"]')).toHaveText(EN_STATES);
  await expect(page.getByText("No deep read", { exact: true })).toHaveCount(0);
  await page.goto("/notes");
  await expect(summary(page).locator("h2")).toHaveText("Deep-dive queue · 4");
  await expect(summary(page).locator("li")).toHaveCount(4);
  await expect(summary(page).locator("li .state")).toHaveText(EN_STATES);
  await expect(page.getByText("No deep read", { exact: true })).toHaveCount(0);
  await ctx.close();
});

// The same on a phone, in English (web#539): there the queue is a page of its own, with neither the list beside a
// panel nor the panel, so the four states are the cards of that page, and on Notes one line leads to it and says how
// many wait. The project's own phone page, in English; no size is written here. The case above is the wide screen's.
test.describe("QA #34 on a phone, in English", () => {
  test.skip(({ isMobile }) => !isMobile, "the queue as a page of its own, at a phone's size; the wide screen's case is the one before this");
  test.use({ locale: "en-US" });

  test("QA #34: in English on a phone no state reads as an empty queue", async ({ page, request }) => {
    await reset(request, { no_deep: true });
    await signIn(page, QUEUE);
    await enqueue(page, request, "it_worth");
    await page.reload();
    await expect(page.getByTestId("split-list")).toHaveCount(0);
    await expect(page.getByTestId("panel")).toHaveCount(0);
    await expect(page.locator('li.queue-item [data-testid="mark"]')).toHaveText(EN_STATES);
    await expect(page.getByText("No deep read", { exact: true })).toHaveCount(0);
    await page.goto("/notes");
    const line = page.locator(".page.notes").getByTestId("notes-queue-row");
    await expect(line.locator("span").first()).toHaveText("Waiting for a deep dive");
    await expect(line.locator(".go-row-n")).toHaveText("4 ›");
    await expect(page.getByText("No deep read", { exact: true })).toHaveCount(0);
  });
});

test("QA #41: while something is typed in quick find the line to the queue is not on the page, whatever the word", async ({ page, request }) => {
  // Quick find is there when there are notes: the seeded account, with its notes.
  await seed(request);
  await signIn(page, "/notes");
  const queue = page.locator(".page.notes").getByTestId("notes-queue-row");
  await expect(queue).toHaveCount(1);
  const find = page.locator(".page.notes input.find");
  for (const word of ["milk", "test", "q"]) {
    await find.fill(word);
    // Checked at once, before the request for the notes goes out.
    await expect(queue).toHaveCount(0, { timeout: 150 });
    await page.waitForTimeout(400);
    await expect(queue).toHaveCount(0);
    await find.fill("");
    await expect(queue).toHaveCount(1);
  }
});
