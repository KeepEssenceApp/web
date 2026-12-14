// web#368: on Today, what was dealt with (seen, not interested, in the deep-dive queue) is not among the cards any
// more. It is under one line at the foot of the list ("已处理 · 3 条 ›"), shut until it is pressed; open, each item
// is one short line. A card marked a moment ago stays where it was pressed while the sentence about it stands at the
// top, and goes under the line when that sentence has gone; taken back, it is where it was. With nothing left to deal
// with, the place of the cards is a tick, "今天的都看过了。", a sentence that counts the day, and the way to an unread
// daily digest. The words and the look are KE v2 用户体验's (Cheney, 2026-12-15).
// Synthetic data only: the fake core's `/__test/today-items` makes the list.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const H = 3600e3;
type Lang = "zh" | "en";
type Seed = Record<string, unknown> & { id: string };
const A = (verdict: string) => ({ verdict, summary: "编的一句概述。" });
/** Five of today, newest first: `a` and `b` are not dealt with; `c` is in the queue, `d` not interested, `e` seen. */
const five: Seed[] = [
  { id: "h_a", title: "第一条没处理的", url: "https://one.example/a", age_ms: 0.5 * H, analysis: A("worth_deep_dive") },
  { id: "h_b", title: "第二条没处理的", url: "https://two.example/b", age_ms: 1 * H, analysis: A("good_to_know") },
  { id: "h_c", title: "进了深挖的一条", url: "https://three.example/c", age_ms: 2 * H, analysis: A("worth_deep_dive"), queued: true },
  { id: "h_d", title: "不感兴趣的一条数据库", url: "https://four.example/d", age_ms: 3 * H, analysis: A("skippable"), signal: "not_interested" },
  { id: "h_e", title: "看过了的一条", url: "https://five.example/e", age_ms: 4 * H, analysis: A("good_to_know"), signal: "seen" },
];
const allDone = (dives: number): Seed[] => five.map((s, n) => ({ ...s, queued: n < dives, signal: n < dives ? undefined : "seen" }));

const WORDS = {
  zh: { head: (n: number) => `新的在前 · 还有 ${n} 条`, line: (n: number) => `已处理 · ${n} 条`, marks: ["你标的：在深挖队列里", "你标的：不感兴趣", "你标的：看过了"], title: "今天的都看过了。", sum: (n: number, d: number) => (d ? `存进来 ${n} 条，${d} 条去深挖，其余的放下了。` : `存进来 ${n} 条，都放下了。`), digest: "去看每日摘要", seen: "标了看过了。", restore: "挽回", found: (n: number, of: number) => `筛出 ${n} 条 · 共 ${of} 条` },
  en: { head: (n: number) => `Newest first · ${n} left`, line: (n: number) => `Handled · ${n}`, marks: ["You marked it: In the deep-dive queue", "You marked it: Not interested", "You marked it: Seen"], title: "All caught up for today.", sum: (n: number, d: number) => (d ? `${n} saved, ${d} set aside for a deep dive, the rest let go.` : `${n} saved, all let go.`), digest: "Read the daily digest", seen: "Marked seen.", restore: "Restore", found: (n: number, of: number) => `${n} of ${of}` },
} as const;

async function open(page: Page, request: APIRequestContext, items: Seed[], lang: Lang = "zh", more: Record<string, unknown> = {}) {
  await reset(request, { no_digest_reason: "not_yet_time", ...more });
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
  await page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
  await signIn(page);
  await expect(page.locator('[data-part="list"]')).toBeVisible();
}

const cards = (page: Page) => page.locator("ul.today-list > li.today-row");
const cardIds = (page: Page) => cards(page).evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.item));
const fold = (page: Page) => page.getByTestId("today-handled");
const line = (page: Page) => fold(page).locator("button");
const lines = (page: Page) => fold(page).locator("li.today-row");
const head = (page: Page) => page.getByTestId("today-list-head");
const caught = (page: Page) => page.getByTestId("today-caught-up");
/** The sentence about what was just done: at the top of a phone, at the foot of the column beside the list. */
const said = (page: Page) => page.locator('[data-testid="said"]:visible');

/** Opens the item (the card that comes up on a phone, the column beside the list on a desktop) and presses "seen" in it. */
async function markSeen(page: Page, id: string) {
  await page.locator(`li[data-item="${id}"] a`).click();
  await page.locator('[data-act="seen"]:visible').click();
}

for (const lang of ["zh", "en"] as const) {
  const W = WORDS[lang];

  test(`${lang}: what was dealt with is under one line, shut; the head counts what is left`, async ({ page, request }) => {
    await open(page, request, five, lang);
    expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
    await expect(head(page)).toHaveText(W.head(2));
    await expect(line(page)).toHaveText(`${W.line(3)}›`);
    await expect(line(page)).toHaveAttribute("aria-expanded", "false");
    await expect(lines(page)).toHaveCount(3);
    for (const row of await lines(page).all()) await expect(row).toBeHidden();
    // The line is below the last card.
    const last = (await cards(page).last().boundingBox())!;
    expect((await line(page).boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height);
  });

  test(`${lang}: pressed, the line opens where it is into one short line for each item; pressed again, it shuts`, async ({ page, request }) => {
    await open(page, request, five, lang);
    const before = (await line(page).boundingBox())!;
    await line(page).click();
    await expect(line(page)).toHaveAttribute("aria-expanded", "true");
    expect((await line(page).boundingBox())!.y).toBe(before.y);
    await expect(lines(page)).toHaveCount(3);
    expect(await lines(page).evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.item))).toEqual(["h_c", "h_d", "h_e"]);
    expect(await lines(page).locator('[data-testid="mark"]').allTextContents()).toEqual([...W.marks]);
    await expect(lines(page).first().locator(".tdone-title")).toHaveText("进了深挖的一条");
    // Lower than a card, and each of one height.
    const card = (await cards(page).first().boundingBox())!.height;
    for (const row of await lines(page).all()) {
      const h = (await row.boundingBox())!.height;
      expect(h).toBeLessThan(card / 2);
      expect(h).toBeGreaterThanOrEqual(44);
    }
    // The cards did not move.
    expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
    await line(page).click();
    await expect(line(page)).toHaveAttribute("aria-expanded", "false");
    await expect(lines(page).first()).toBeHidden();
  });

  test(`${lang}: with nothing left, the place of the cards says so, counts the day and leads to the unread digest; the line is below it`, async ({ page, request }) => {
    await open(page, request, allDone(2), lang);
    await expect(caught(page)).toBeVisible();
    await expect(caught(page).locator("h2")).toHaveText(W.title);
    await expect(page.getByTestId("today-caught-up-sum")).toHaveText(W.sum(5, 2));
    await expect(caught(page).locator("svg")).toHaveCount(1);
    await expect(page.getByTestId("today-caught-up-digest")).toHaveText(W.digest);
    await expect(page.getByTestId("today-caught-up-digest")).toHaveAttribute("href", "/digest");
    await expect(cards(page)).toHaveCount(0);
    await expect(head(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(`${W.line(5)}›`);
    const block = (await caught(page).boundingBox())!;
    expect((await line(page).boundingBox())!.y).toBeGreaterThanOrEqual(block.y + block.height);
    // In the first screen, and not a line of small words: the sentence is the size of a page's title, in the middle.
    const title = (await caught(page).locator("h2").boundingBox())!;
    const view = page.viewportSize()!;
    expect(title.y + title.height).toBeLessThan(view.height / 2);
    expect(await caught(page).locator("h2").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(26);
    const column = (await page.locator('[data-part="list"]').boundingBox())!;
    expect(Math.abs(title.x + title.width / 2 - (column.x + column.width / 2))).toBeLessThanOrEqual(1);
    // No emoji anywhere in it.
    expect(await caught(page).innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  test(`${lang}: nothing went to a deep dive: the sentence leaves that half out`, async ({ page, request }) => {
    await open(page, request, allDone(0), lang);
    await expect(page.getByTestId("today-caught-up-sum")).toHaveText(W.sum(5, 0));
  });
}

test("the line is as it was left for this session: open after a reload, shut in a new one", async ({ page, request, context }) => {
  await open(page, request, five);
  await line(page).click();
  await expect(lines(page).first()).toBeVisible();
  await page.reload();
  await expect(line(page)).toHaveAttribute("aria-expanded", "true");
  await expect(lines(page).first()).toBeVisible();
  // Another tab is another session.
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByTestId("today-handled").locator("button")).toHaveAttribute("aria-expanded", "false");
  await other.close();
});

test("a card marked stays where it was while its sentence stands, and goes under the line when the sentence has gone", async ({ page, request }) => {
  await open(page, request, [...five.slice(0, 2), { id: "h_n", title: "第三条没处理的", url: "https://six.example/n", age_ms: 1.5 * H, analysis: A("good_to_know") }, ...five.slice(2)]);
  expect(await cardIds(page)).toEqual(["h_a", "h_b", "h_n"]);
  await markSeen(page, "h_b");
  await expect(said(page)).toContainText(WORDS.zh.seen);
  await expect(said(page).getByRole("button", { name: WORDS.zh.restore })).toBeVisible();
  // Marked, fainter, and still the second card; the line still holds three.
  await expect(page.locator('ul.today-list > li[data-item="h_b"]')).toHaveAttribute("data-mark", "seen");
  expect(await cardIds(page)).toEqual(["h_a", "h_b", "h_n"]);
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}›`);
  // The sentence goes by itself (eight seconds): only then the card is under the line, and the head counts one fewer.
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  await expect(cards(page)).toHaveCount(2);
  expect(await cardIds(page)).toEqual(["h_a", "h_n"]);
  await expect(line(page)).toHaveText(`${WORDS.zh.line(4)}›`);
  await expect(head(page)).toHaveText(WORDS.zh.head(2));
  await line(page).click();
  expect(await lines(page).evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.item))).toEqual(["h_b", "h_c", "h_d", "h_e"]);
});

test("taken back from the sentence, the card is where it was and is not dealt with", async ({ page, request }) => {
  await open(page, request, five);
  await markSeen(page, "h_a");
  await expect(said(page)).toContainText(WORDS.zh.seen);
  await said(page).getByRole("button", { name: WORDS.zh.restore }).click();
  await expect(page.locator('ul.today-list > li[data-item="h_a"]')).not.toHaveAttribute("data-handled", "");
  expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}›`);
});

test("the last card marked: the day is said to be done only once its sentence has gone", async ({ page, request }) => {
  await open(page, request, [five[0], ...five.slice(2)]);
  await markSeen(page, "h_a");
  await expect(said(page)).toContainText(WORDS.zh.seen);
  expect(await cardIds(page)).toEqual(["h_a"]);
  await expect(caught(page)).toHaveCount(0);
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  await expect(caught(page)).toBeVisible();
  await expect(page.getByTestId("today-caught-up-sum")).toHaveText(WORDS.zh.sum(4, 1));
  await expect(line(page)).toHaveText(`${WORDS.zh.line(4)}›`);
});

test("no daily digest is unread: no button under the sentence", async ({ page, request }) => {
  await open(page, request, allDone(1));
  await expect(page.getByTestId("today-caught-up-digest")).toBeVisible();
  // Every digest read, and the page loaded again.
  await page.evaluate(async () => {
    const headers = { authorization: `Bearer ${localStorage.getItem("ke.credential")}` };
    const all = await (await fetch("/v1/digests?limit=50", { headers })).json();
    for (const d of all.digests) if (!d.read) await fetch(`/v1/digests/${d.day}/read`, { method: "POST", headers });
  });
  await page.reload();
  await expect(caught(page)).toBeVisible();
  await expect(page.getByTestId("today-caught-up-digest")).toHaveCount(0);
});

test("the search's words find what is under the shut line", async ({ page, request }) => {
  await open(page, request, five);
  await page.getByTestId("today-search-open").click();
  await page.getByTestId("today-search").fill("数据库");
  await expect(head(page)).toHaveText(WORDS.zh.found(1, 5));
  await expect(line(page)).toHaveText(`${WORDS.zh.line(1)}›`);
  await expect(lines(page).locator(":scope:visible")).toHaveCount(1);
  await expect(fold(page).locator('li[data-item="h_d"]')).toBeVisible();
  for (const card of await cards(page).all()) await expect(card).toHaveAttribute("data-out", "");
  // Words that are in a card and in nothing under the line: the line is not there.
  await page.getByTestId("today-search").fill("第一条");
  await expect(fold(page)).toBeHidden();
  await expect(page.locator('ul.today-list > li[data-item="h_a"]')).toBeVisible();
  // The words gone: as before, the line shut.
  await page.getByTestId("today-search-clear").click();
  await expect(line(page)).toHaveAttribute("aria-expanded", "false");
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}›`);
  expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
});

test("a line under \"handled\" opens the item, as a card does", async ({ page, request }) => {
  await open(page, request, five);
  await line(page).click();
  await fold(page).locator('li[data-item="h_e"] a').click();
  // The item's own way back from "seen" is there: on a phone in the card that comes up, on a desktop beside the list.
  await expect(page.getByText("看过了的一条").last()).toBeVisible();
  await expect(page).toHaveURL(/h_e/);
});

test("nothing saved today: the page is as it was, with no line and no tick", async ({ page, request }) => {
  await open(page, request, []).catch(() => undefined);
  await expect(page.getByTestId("today-empty")).toBeVisible();
  await expect(caught(page)).toHaveCount(0);
  await expect(fold(page)).toHaveCount(0);
});

test("the block comes in with one light fade, and with less motion asked for it does not move", async ({ page, request }) => {
  await open(page, request, allDone(1));
  expect(await caught(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("ke-fade");
  expect(await caught(page).evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe("1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await caught(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

test("a desktop: the column beside the list says the day is done in its own sentence, the list's column has the block", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "two columns");
  await open(page, request, allDone(2));
  await expect(caught(page)).toBeVisible();
  await expect(page.getByTestId("panel-none")).toHaveAttribute("data-why", "done");
  await expect(page.getByTestId("panel-none")).toHaveText(WORDS.zh.title);
  expect(await page.getByTestId("split-list").evaluate((el, block) => el.contains(document.querySelector(block)), '[data-testid="today-caught-up"]')).toBe(true);
});
