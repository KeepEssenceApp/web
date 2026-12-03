// internal-qa#145, part A (Project's ruling: comment 7373661264): after an item is added to the deep-dive queue, the
// user could not tell where it went, nor whether an assistant was working on it.
// - The row of a queue entry says what the core says about that very entry: nobody is set to do deep reads ("无人精读"),
//   somebody is and this entry has no claim that holds ("等精读"), its own claim holds ("精读中"), it has its deep read
//   ("精读好了"). The busy sign is there for "精读中" only. That the assistant holds a claim on another entry, or came
//   lately, changes nothing on this row.
// - A row that says "精读中" asks the core again while it does: when the claim has expired or was handed back it says
//   "等精读" again, when the assistant is disconnected "无人精读", with no reload. When an ask fails, the row says no
//   more than that the item is in the queue, until the core answers.
// - The sentence "Added to the deep-dive queue." carries a link that lands on the item's row on the Notes page; the
//   item's own page has the same link.
// Synthetic items only. The assistant's side (claim, release, hand in) is the fake's hooks: the web never calls it.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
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
/** The page comes back to the front: a row that says "being read" asks the core again at once. */
const askAgain = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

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
});
