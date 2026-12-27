// web#281, part 2: the notes' first screen, and the deep-dive queue on a page of its own (`/notes/queue`, cto on
// web#281 c7672075120).
// From the top: the box that finds, one line "waiting for a deep dive · N ›" that leads to the queue, and the notes as
// cards (title, two lines of excerpt, the moment at the left and "Deep dive" at the right), those of this week and the
// earlier ones. No month at the foot. With no note: one sentence, no box. Not read: the red "!", one sentence, "try
// again", no box. What the list says is decided in `src/notes-list.ts` (cases in `tests/notes-list.test.ts`).
// Chromium with the fake core; what the fake does not have (no note at all, a note written a certain way) is answered
// in the page's place. Not a real phone. Synthetic data only.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** The notes' list is answered here: `notes` for the whole list, nothing for a search. */
const answerNotes = (page: Page, notes: Record<string, unknown>[]) =>
  page.route(/\/v1\/notes(\?[^/]*)?$/, (route) => {
    const asked = new URL(route.request().url()).searchParams.get("q");
    return route.request().method() === "GET" ? route.fulfill({ json: { notes: asked ? [] : notes } }) : route.fallback();
  });
const answerQueue = (page: Page, n: number, deep_read = "waiting") =>
  page.route(/\/v1\/deep-read-queue$/, (route) =>
    route.fulfill({ json: { entries: Array.from({ length: n }, (_, i) => ({ item_id: `q_${i}`, title: `在等的第 ${i + 1} 条`, added_at: ago(i * DAY), deep_read, report: null })) } }),
  );
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const phoneOnly = () => test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));

test.describe("web#281: the notes' first screen on a phone", () => {
  phoneOnly();

  test("from the top: the box, the line to the queue with how many wait, the notes as cards in their groups; the first note is whole on the first screen at 360×600; no month at the foot, no queue on the page", async ({ page, request }) => {
    await reset(request);
    await page.setViewportSize({ width: 360, height: 600 });
    await signIn(page, "/notes");
    const find = page.locator(".page.notes input.find");
    const row = page.getByTestId("notes-queue-row");
    const cards = page.locator(".page.notes li.note-item");
    await expect(cards).toHaveCount(4);
    await expect(page.getByTestId("notes-count")).toHaveText("4 篇");
    await expect(row).toHaveText("在等深挖3 条 ›");
    await expect(row).toHaveAttribute("href", "/notes/queue");
    // The order down the page.
    const [f, r, c] = [(await find.boundingBox())!, (await row.boundingBox())!, (await cards.first().boundingBox())!];
    expect(r.y).toBeGreaterThanOrEqual(f.y + f.height);
    expect(c.y).toBeGreaterThanOrEqual(r.y + r.height);
    expect(r.height).toBeGreaterThanOrEqual(48);
    // The first note is whole above the bar at the foot, with nothing scrolled.
    const bar = (await page.locator(".nav").boundingBox())!;
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(c.y + c.height).toBeLessThanOrEqual(bar.y);
    // A card: the four blocks, the same height each, the label "Deep dive" at the right end of the last line.
    const heights = await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    for (const sel of [".tcard-title", ".tcard-about", ".tcard-when"]) expect((await cards.first().locator(sel).innerText()).trim()).not.toBe("");
    await expect(cards.first().getByTestId("mark")).toHaveText("深挖");
    await expect(cards.first().locator("a.tcard")).toHaveAttribute("href", /^\/notes\/n/);
    // The groups have names, and what is gone is gone.
    await expect(page.locator(".page.notes .note-group > h2").first()).toHaveText(/^(本周|更早)$/);
    await expect(page.locator(".page.notes .month-card, .page.notes .queue, .page.notes .queue-row, .page.notes li.queue-item")).toHaveCount(0);
    await expect(page.locator(".page.notes")).not.toContainText("精读");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // A card opens its note.
    await cards.first().locator("a.tcard").click();
    await expect(page.locator("article.note")).toBeVisible();
  });

  test("a note's card: the title without “深挖笔记：” before it, the excerpt as plain words with no # in it, the question in the excerpt's place when the core names one; notes of this week and earlier ones are under their own names", async ({ page, request }) => {
    await reset(request);
    await answerNotes(page, [
      { id: "w1", title: "深挖笔记：Orca 爆火背后", excerpt: "# Orca 是什么 ## 背景 微信公众号文章，介绍开源工具 **Orca** 如何让一个人同时指挥多个 AI 编程代理。 - 第一条 - 第二条", created_at: ago(60_000), item_id: null },
      { id: "w2", title: "Deep-dive note: A scheduler from scratch", excerpt: "见 [这篇](https://example.com/a) 和 `cron`。", created_at: ago(120_000), item_id: "it_1", question: "它和 cron 有什么不同？" },
      { id: "e1", title: "很早的一篇", excerpt: "很早写的。", created_at: ago(40 * DAY), item_id: null },
    ]);
    await signIn(page, "/notes");
    const card = (id: string) => page.locator(`.page.notes li.note-item[data-note="${id}"]`);
    await expect(card("w1").locator(".tcard-title")).toHaveText("Orca 爆火背后");
    await expect(card("w1").locator(".tcard-about")).toHaveText("Orca 是什么 背景 微信公众号文章，介绍开源工具 Orca 如何让一个人同时指挥多个 AI 编程代理。 第一条 第二条");
    await expect(card("w1").locator(".tcard-about")).toHaveAttribute("data-second", "excerpt");
    await expect(card("w2").locator(".tcard-title")).toHaveText("A scheduler from scratch");
    await expect(card("w2").locator(".tcard-about")).toHaveText("它和 cron 有什么不同？");
    await expect(card("w2").locator(".tcard-about")).toHaveAttribute("data-second", "question");
    for (const about of await page.locator(".page.notes .tcard-about").allInnerTexts()) expect(about).not.toMatch(/#|\*\*|`|\]\(/);
    // A note of forty days ago is never of this week; one of a minute ago is of this week unless the week began since
    // (Monday's first minutes), and then both groups still say which they are.
    await expect(page.locator('.note-group[data-group="earlier"] li.note-item[data-note="e1"]')).toHaveCount(1);
    await expect(page.locator('.note-group[data-group="earlier"] > h2')).toHaveText("更早");
    await expect(page.locator(".note-group li.note-item")).toHaveCount(3);
    await expect(page.getByTestId("notes-count")).toHaveText("3 篇");
  });

  test("no note and something in the queue: the line to the queue, the sentence “还没有笔记。” alone, and no box; no note and an empty queue: the sentence that says how a note comes about, no line, no box", async ({ page, request }) => {
    await reset(request);
    await answerNotes(page, []);
    await answerQueue(page, 6);
    await signIn(page, "/notes");
    await expect(page.getByTestId("notes-empty")).toHaveText("还没有笔记。");
    await expect(page.getByTestId("notes-queue-row")).toHaveText("在等深挖6 条 ›");
    await expect(page.locator(".page.notes input.find")).toHaveCount(0);
    await expect(page.getByTestId("notes-count")).toHaveCount(0);
    // Nothing is promised about who writes what: the queue's page says nobody has read these ahead.
    await expect(page.locator(".page.notes")).not.toContainText("写好后");
    await page.unroute(/\/v1\/deep-read-queue$/);
    await answerQueue(page, 0);
    await page.reload();
    await expect(page.getByTestId("notes-empty")).toHaveText("还没有笔记。在任意一条里点「深挖」，助手写好后会出现在这里。");
    await expect(page.getByTestId("notes-queue-row")).toHaveCount(0);
    await expect(page.locator(".page.notes input.find")).toHaveCount(0);
  });

  test("the notes could not be read: the red “!” with the sentence, “再试一次”, no box and no technical words; pressed, the notes are read again and the page is as ever", async ({ page, request }) => {
    await reset(request);
    await signIn(page);
    expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/notes" } })).ok()).toBe(true);
    await page.goto("/notes");
    const failed = page.getByTestId("notes-failed");
    await expect(failed.locator(".load-failed-said")).toHaveText("这次没读出笔记。笔记都还在，不会丢。");
    await expect(failed).toHaveAttribute("role", "alert");
    expect(await failed.locator(".load-failed-said").evaluate((el) => { const s = getComputedStyle(el, "::before"); return [s.content, s.borderRadius]; })).toEqual(['"!"', "50%"]);
    await expect(page.locator(".page.notes input.find")).toHaveCount(0);
    await expect(page.locator(".page.notes .note-item")).toHaveCount(0);
    // The line to the queue is still there: the queue was read.
    await expect(page.getByTestId("notes-queue-row")).toBeVisible();
    await failed.getByRole("button", { name: "再试一次" }).click();
    await expect(page.locator(".page.notes li.note-item")).toHaveCount(4);
    await expect(page.locator(".page.notes input.find")).toBeVisible();
    await expect(failed).toHaveCount(0);
  });

  test("something typed in the box: the line to the queue and the count leave at once, a search that finds nothing says so and keeps its box; emptied, the notes are back", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes");
    await expect(page.locator(".page.notes li.note-item")).toHaveCount(4);
    const find = page.locator(".page.notes input.find");
    await find.fill("没有这样的词 zzz");
    await expect(page.getByTestId("notes-queue-row")).toHaveCount(0);
    await expect(page.getByTestId("notes-count")).toHaveCount(0);
    await expect(page.getByTestId("notes-empty")).toHaveText("没有找到笔记。");
    await expect(find).toBeVisible();
    await find.fill("");
    await expect(page.locator(".page.notes li.note-item")).toHaveCount(4);
    await expect(page.getByTestId("notes-queue-row")).toBeVisible();
  });

  test("in English: “Waiting for a deep dive”, “N ›”, the count, the groups, and the sentences for no note and for notes not read", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, "/notes");
    await expect(page.getByTestId("notes-queue-row")).toHaveText("Waiting for a deep dive3 ›");
    await expect(page.getByTestId("notes-count")).toHaveText("4 notes");
    await expect(page.locator(".page.notes .note-group > h2").first()).toHaveText(/^(This week|Earlier)$/);
    await expect(page.locator(".page.notes li.note-item").first().getByTestId("mark")).toHaveText("Deep dive");
    expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/notes" } })).ok()).toBe(true);
    await page.reload();
    await expect(page.getByTestId("notes-failed").locator(".load-failed-said")).toHaveText("Your notes couldn’t be loaded this time. They’re all still saved.");
    await expect(page.getByTestId("notes-failed").getByRole("button", { name: "Try again" })).toBeVisible();
    await answerNotes(page, []);
    await answerQueue(page, 0);
    await page.reload();
    await expect(page.getByTestId("notes-empty")).toHaveText("No notes yet. Tap “Deep dive” on any item, and the note shows up here once the assistant has written it.");
    // From 1024 px the word is a desktop's; the rest of the sentence is the same.
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.getByTestId("notes-empty")).toHaveText("No notes yet. Click “Deep dive” on any item, and the note shows up here once the assistant has written it.");
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(page.getByTestId("notes-empty")).toHaveText(/^No notes yet\. Tap /);
  });
});

test.describe("web#281: the deep-dive queue on a page of its own", () => {
  test("on a phone the line leads to `/notes/queue`: the queue's entries as cards (web#286), under “在等深挖”, with the way back to the notes; an entry without a deep read opens its own page, whose way back is the queue", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's layout");
    await reset(request);
    await signIn(page, "/notes");
    await page.getByTestId("notes-queue-row").click();
    expect(await here(page)).toBe("/notes/queue");
    const queue = page.getByTestId("queue-page");
    await expect(queue.locator("h1")).toHaveText("在等深挖");
    await expect(queue.locator("li.queue-item")).toHaveCount(3);
    // Since web#286 an entry is a card: each has its state in its label, and nothing to press.
    await expect(queue.locator('li.queue-item [data-testid="mark"]')).toHaveText(["等着读", "正在读", "读好了"]);
    await expect(queue.locator("li.queue-item button")).toHaveCount(0);
    // The fake's queue has a deep read done and one being done: nobody is told that nothing was read ahead.
    await expect(page.getByTestId("queue-lead")).toHaveCount(0);
    await queue.locator('li.queue-item[data-state="waiting"] a.tcard').click();
    await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-state", "waiting");
    await expect(page.getByTestId("entry-said")).toBeVisible();
    await page.getByRole("link", { name: "‹ 在等深挖" }).click();
    expect(await here(page)).toBe("/notes/queue");
    await page.getByRole("link", { name: "‹ 笔记" }).click();
    expect(await here(page)).toBe("/notes");
    await expect(page.locator(".page.notes li.note-item")).toHaveCount(4);
  });

  test("while nobody has read any entry ahead the queue's page says so in one line; an empty queue says it is empty", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's layout");
    await reset(request);
    await answerQueue(page, 2);
    await signIn(page, "/notes/queue");
    await expect(page.getByTestId("queue-lead")).toHaveText("这几条还没人替你先读。点开一条，就能自己深挖。");
    await expect(page.getByTestId("queue-page").locator("li.queue-item")).toHaveCount(2);
    await page.unroute(/\/v1\/deep-read-queue$/);
    await answerQueue(page, 0);
    await page.reload();
    await expect(page.getByTestId("queue-empty")).toHaveText("深挖队列里现在没有条目。");
    await expect(page.getByTestId("queue-lead")).toHaveCount(0);
  });

  test("the addresses a queue entry used to open at, `/notes?read=…` and `/notes?item=…`, lead to the same thing at the queue's address, and the address follows without a new entry in the browser's history", async ({ page, request }) => {
    await reset(request);
    await signIn(page);
    const wide = page.viewportSize()!.width >= 1100;
    const entries = (await (await request.get("/__test/state")).json()) as { counts: { queue: number } };
    expect(entries.counts.queue).toBe(3);
    const ids = await page.evaluate(async () => {
      const r = await fetch("/v1/deep-read-queue", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } });
      const { entries } = (await r.json()) as { entries: { item_id: string; report?: unknown }[] };
      return { read: entries.find((e) => e.report)!.item_id, item: entries.find((e) => !e.report)!.item_id };
    });
    const length = await page.evaluate(() => history.length);
    await page.goto(`/notes?item=${ids.item}`);
    await expect.poll(() => here(page)).toBe(`/notes/queue?item=${ids.item}`);
    await expect(page.locator(`[data-open-item="${ids.item}"]`)).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(length + 1);
    await page.goto(`/notes?read=${ids.read}`);
    await expect.poll(() => here(page)).toBe(`/notes/queue?read=${ids.read}`);
    if (wide) {
      // Beside the queue: the deep read in the panel, its entry marked in the list, and "close" leads to the queue.
      await expect(page.getByTestId("panel").locator(`[data-read="${ids.read}"]`)).toBeVisible();
      await expect(page.getByTestId("queue-page").locator(`li.queue-item[data-item="${ids.read}"] a.tcard`)).toHaveAttribute("aria-current", "true");
      await page.getByTestId("panel-close").click();
      expect(await here(page)).toBe("/notes/queue");
      await expect(page.getByTestId("queue-page").locator("li.queue-item")).toHaveCount(3);
    } else {
      // On a narrow screen the entry is its own page since web#286 (it was the queue's page, the deep read a dialog over it).
      await expect(page.locator(`[data-testid="queue-entry"][data-read="${ids.read}"] .report`)).toBeVisible();
      await page.getByTestId("entry-back").click();
      expect(await here(page)).toBe("/notes/queue");
      await expect(page.getByTestId("queue-page").locator("li.queue-item")).toHaveCount(3);
    }
  });

  test("on a wide screen the notes' list has the line to the queue and no queue of its own; the queue's page has its entries in the list and, beside it, what an entry opens", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a wide screen");
    await reset(request);
    await signIn(page, "/notes");
    const list = page.getByTestId("split-list");
    await expect(list.locator("li.note-item")).toHaveCount(4);
    await expect(list.locator("li.queue-item, .queue-row")).toHaveCount(0);
    // A note opens beside the list, and its card has the dark frame's mark.
    await list.locator("li.note-item a.tcard").first().click();
    await expect(page.getByTestId("panel").locator("article.note")).toBeVisible();
    await expect(list.locator("li.note-item a.tcard").first()).toHaveAttribute("aria-current", "true");
    await list.getByTestId("notes-queue-row").click();
    expect(await here(page)).toBe("/notes/queue");
    await expect(list.locator("li.queue-item")).toHaveCount(3);
    // The queue is not listed a second time beside its own page.
    await expect(page.getByTestId("panel").getByTestId("queue-summary")).toHaveCount(0);
    await list.locator('li.queue-item[data-state="ready"] a.tcard').click();
    await expect.poll(() => here(page)).toMatch(/^\/notes\/queue\?read=/);
    await expect(page.getByTestId("panel").locator("[data-read]")).toBeVisible();
  });
});
