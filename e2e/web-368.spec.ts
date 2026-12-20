// web#368: on Today, what was dealt with (seen, not interested, in the deep-dive queue) is not among the cards any
// more. It is under one line at the foot of the list ("已处理 · 3 条" and an arrow down, a picture since web#427: the line
// opens where it stands), shut until it is pressed; open, each item
// is one short line. A card marked a moment ago stays where it was pressed while the sentence about it stands at the
// top, and goes under the line when that sentence has gone; taken back, it is where it was. With nothing left to deal
// with, the place of the cards is a drawing of a desk put in order, "都清空了。", a small sentence that counts the day, and the way to an unread
// daily digest. The words and the look are KE v2 用户体验's (Cheney, 2026-12-15); the drawing, picked by Cheney the
// same day, took the place of a gold tick, with the title and the count as they are now (project design/all-clear-1215).
// After their look at the pictures (PR web#369, c7716735767):
// - that block has the button to the unread digest, so the line under Today's title does not say the same a second
//   time while the block is on the page; the other two lines (the assistants in trouble, no digest today) stay;
// - from 1024 px the block is in the column beside the list, in its middle both ways, in place of that column's one
//   small sentence; the list's column has the line right under the title, open unless it was pressed shut;
// - an item in the deep-dive queue with fewer than three days left says so after what it was marked (" · 还剩 2 天").
// web#374: the head ("还有 n 条") counts what is left the moment a card is marked and again the moment the mark is
// taken back, while the card stays for its sentence; at none it says nothing and keeps its place.
// Synthetic data only: the fake core's `/__test/today-items` makes the list.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { allAnswered, cameIn, FAKE, reset, signIn, wide } from "./helpers";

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
  zh: { head: (n: number) => `新的在前 · 还有 ${n} 条`, line: (n: number) => `已处理 · ${n} 条`, marks: ["你标的：在深挖队列里", "你标的：不感兴趣", "你标的：看过了"], title: "都清空了。", sum: (n: number, d: number) => (d ? `存进来 ${n} 条，${d} 条去深挖。` : `存进来 ${n} 条。`), digest: "去看每日摘要", seen: "标了看过了。", restore: "挽回", found: (n: number, of: number) => `筛出 ${n} 条 · 共 ${of} 条` },
  en: { head: (n: number) => `Newest first · ${n} left`, line: (n: number) => `Handled · ${n}`, marks: ["You marked it: In the deep-dive queue", "You marked it: Not interested", "You marked it: Seen"], title: "All clear.", sum: (n: number, d: number) => (d ? `${n} saved, ${d} for a deep dive.` : `${n} saved.`), digest: "Read the daily digest", seen: "Marked seen.", restore: "Restore", found: (n: number, of: number) => `${n} of ${of}` },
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
/** The line under Today's title: the row that is pressed (trouble, an unread digest), or the sentence about no digest. */
const topLine = (page: Page) => page.getByTestId("today-line");
const middle = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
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
    await expect(line(page)).toHaveText(`${W.line(3)}`);
    await expect(line(page)).toHaveAttribute("aria-expanded", "false");
    await expect(lines(page)).toHaveCount(3);
    for (const row of await lines(page).all()) await expect(row).toBeHidden();
    // The line is below the last card.
    const last = (await cards(page).last().boundingBox())!;
    expect((await line(page).boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height);
  });

  test(`${lang}: pressed, the line opens where it is into one short line for each item; pressed again, it shuts`, async ({ page, request }) => {
    await open(page, request, five, lang);
    // The row under the title comes after the list, whether or not anything is pressed, and is 64 px with the room
    // under it: the line's place read before it has come is 64 px above where the line then stands (web#524).
    await allAnswered(page);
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

  test(`${lang}: with nothing left, the page says so, counts the day and leads to the unread digest; the line under the title does not say it twice`, async ({ page, request }) => {
    await open(page, request, allDone(2), lang);
    await expect(caught(page)).toBeVisible();
    await expect(caught(page)).toHaveCount(1);
    await expect(caught(page).locator("h2")).toHaveText(W.title);
    await expect(page.getByTestId("today-caught-up-sum")).toHaveText(W.sum(5, 2));
    // The drawing: one, hidden from a reader, 240 px high on a phone and 300 in the column beside the list, no wider
    // than its place. Under it 8 px the title, 4 px the small grey count, 24 px the button.
    const art = caught(page).locator("svg");
    await expect(art).toHaveCount(1);
    await expect(art).toHaveAttribute("aria-hidden", "true");
    await expect(caught(page).locator(".tcaught-art")).toHaveAttribute("aria-hidden", "true");
    const [drawn, name, sum, button] = await Promise.all([art, caught(page).locator("h2"), page.getByTestId("today-caught-up-sum"), page.getByTestId("today-caught-up-digest")].map(async (l) => (await l.boundingBox())!));
    expect(drawn.height).toBeCloseTo(wide(page) ? 300 : 240, 0);
    expect(drawn.width).toBeCloseTo((drawn.height * 280) / 240, 0);
    expect(name.y - (drawn.y + drawn.height)).toBeCloseTo(8, 0);
    expect(sum.y - (name.y + name.height)).toBeCloseTo(4, 0);
    expect(button.y - (sum.y + sum.height)).toBeCloseTo(24, 0);
    // The count is one line of the small size, in the third grey.
    expect(sum.height).toBeLessThanOrEqual(20);
    expect(await page.getByTestId("today-caught-up-sum").evaluate((el) => { const c = getComputedStyle(el); const probe = document.createElement("i"); probe.style.color = "var(--ke-text-3)"; el.append(probe); const grey = getComputedStyle(probe).color; probe.remove(); return c.color === grey && parseFloat(c.fontSize) <= 14; })).toBe(true);
    await expect(page.getByTestId("today-caught-up-digest")).toHaveText(W.digest);
    await expect(page.getByTestId("today-caught-up-digest")).toHaveAttribute("href", "/digest");
    await expect(cards(page)).toHaveCount(0);
    await expect(head(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(`${W.line(5)}`);
    // The unread digest is said once, by the button: the row under the title is not there, now or once the digest's
    // number of items has been read.
    await page.waitForLoadState("networkidle");
    await expect(topLine(page)).toHaveCount(0);
    expect(await caught(page).locator("h2").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(26);
    // No emoji anywhere in it.
    expect(await caught(page).innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
    const block = (await caught(page).boundingBox())!;
    const title = (await caught(page).locator("h2").boundingBox())!;
    if (wide(page)) {
      // From 1024 px: in the column beside the list, in its middle both ways, and that column's small sentence is gone.
      const panel = page.getByTestId("panel");
      await expect(panel.getByTestId("today-caught-up")).toBeVisible();
      await expect(page.getByTestId("split-list").getByTestId("today-caught-up")).toHaveCount(0);
      await expect(page.getByTestId("panel-none")).toHaveAttribute("data-why", "done");
      await expect(page.getByTestId("panel-none").locator(".sentence")).toHaveCount(0);
      const column = (await panel.boundingBox())!;
      expect(Math.abs(middle(block).x - middle(column).x)).toBeLessThanOrEqual(1);
      expect(Math.abs(middle(block).y - middle(column).y)).toBeLessThanOrEqual(1);
      // The list's column: the line right under the title, open, a line for each item.
      await expect(line(page)).toHaveAttribute("aria-expanded", "true");
      await expect(lines(page)).toHaveCount(5);
      for (const row of await lines(page).all()) await expect(row).toBeVisible();
      const name = (await page.getByTestId("split-list").locator("h1").boundingBox())!;
      const top = (await line(page).boundingBox())!.y;
      expect(top).toBeGreaterThanOrEqual(name.y + name.height);
      expect(top - (name.y + name.height)).toBeLessThanOrEqual(48);
    } else {
      // A phone: where the cards were, in the first screen and in the middle; the line is below it, shut.
      expect((await line(page).boundingBox())!.y).toBeGreaterThanOrEqual(block.y + block.height);
      await expect(line(page)).toHaveAttribute("aria-expanded", "false");
      // 40 px clear under the page's head and 40 above the line; all of it in the first screen.
      const headEnd = await page.locator('[data-part="list"]').evaluate((el) => el.getBoundingClientRect().top);
      expect(drawn.y - headEnd).toBeCloseTo(40, 0);
      expect((await line(page).boundingBox())!.y - (button.y + button.height)).toBeCloseTo(40, 0);
      expect(button.y + button.height).toBeLessThan(page.viewportSize()!.height);
      const column = (await page.locator('[data-part="list"]').boundingBox())!;
      expect(Math.abs(middle(title).x - middle(column).x)).toBeLessThanOrEqual(1);
    }
  });

  test(`${lang}: an item in the deep-dive queue with fewer than three days left says so after what it was marked`, async ({ page, request }) => {
    const few = (id: string, days: number, more: Record<string, unknown> = {}): Seed => ({ id, title: `剩 ${days} 天的一条`, url: `https://days.example/${id}`, age_ms: 2 * H, analysis: A("worth_deep_dive"), queued: true, expiry_days: days, ...more });
    // Two days and one day left in the queue; three days; two days left but only marked seen, not in the queue.
    await open(page, request, [five[0], few("h_2", 2), few("h_1", 1), few("h_3", 3), few("h_s", 2, { queued: false, signal: "seen" })], lang);
    await line(page).click();
    const note = (id: string) => fold(page).locator(`li[data-item="${id}"] .tdone-note`);
    const days = (n: number) => (lang === "zh" ? ` · 还剩 ${n} 天` : ` · ${n} day${n === 1 ? "" : "s"} left`);
    await expect(note("h_2")).toHaveText(`${W.marks[0]}${days(2)}`, { useInnerText: true });
    await expect(note("h_1")).toHaveText(`${W.marks[0]}${days(1)}`, { useInnerText: true });
    await expect(note("h_3")).toHaveText(W.marks[0]);
    await expect(note("h_s")).toHaveText(W.marks[2]);
    // The days are never the part that is cut, and the line is as high as the others.
    const left = fold(page).locator('li[data-item="h_2"] [data-testid="left"]');
    expect(await left.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const row = (await fold(page).locator('li[data-item="h_2"]').boundingBox())!;
    const edge = (await left.boundingBox())!;
    expect(edge.x + edge.width).toBeLessThanOrEqual(row.x + row.width);
    expect(row.height).toBe((await fold(page).locator('li[data-item="h_3"]').boundingBox())!.height);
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
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}`);
  // The head counts one fewer already (web#374).
  await expect(head(page)).toHaveText(WORDS.zh.head(2));
  // The sentence goes by itself (eight seconds): only then the card is under the line; the head says the same.
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  await expect(cards(page)).toHaveCount(2);
  expect(await cardIds(page)).toEqual(["h_a", "h_n"]);
  await expect(line(page)).toHaveText(`${WORDS.zh.line(4)}`);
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
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}`);
});

test("the last card marked: a phone says the day is done only once its sentence has gone; from 1024 px both columns say so at once", async ({ page, request }) => {
  await open(page, request, [five[0], ...five.slice(2)]);
  await markSeen(page, "h_a");
  await expect(said(page)).toContainText(WORDS.zh.seen);
  if (wide(page)) {
    // Nothing is left for the card to jump away from: it is under the line, which is open, and the column beside the
    // list says the day is done, with the way back still at its foot.
    await expect(caught(page)).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(line(page)).toHaveAttribute("aria-expanded", "true");
    await expect(fold(page).locator('li[data-item="h_a"]')).toBeVisible();
    await expect(said(page).getByRole("button", { name: WORDS.zh.restore })).toBeVisible();
  } else {
    expect(await cardIds(page)).toEqual(["h_a"]);
    await expect(caught(page)).toHaveCount(0);
  }
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  await expect(caught(page)).toBeVisible();
  await expect(page.getByTestId("today-caught-up-sum")).toHaveText(WORDS.zh.sum(4, 1));
  await expect(line(page)).toHaveText(`${WORDS.zh.line(4)}`);
});

// web#374: the head counts what is left the moment a card is marked, not when its sentence has gone.
for (const lang of ["zh", "en"] as const) {
  const W = WORDS[lang];

  test(`${lang}: two left and one marked: the head says one left while the sentence still stands, and two again once it is taken back`, async ({ page, request }) => {
    await open(page, request, five, lang);
    await expect(head(page)).toHaveText(W.head(2));
    // The card's place is read once the row under the title has come: it comes after the list and is 64 px (web#524).
    await allAnswered(page);
    await cameIn(page);
    const top = (await page.locator('ul.today-list > li[data-item="h_a"]').boundingBox())!.y;
    await markSeen(page, "h_a");
    await expect(head(page)).toHaveText(W.head(1));
    // The sentence is still there, and so is the card, where it was.
    await expect(said(page)).toContainText(W.seen);
    expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
    expect(Math.abs((await page.locator('ul.today-list > li[data-item="h_a"]').boundingBox())!.y - top)).toBeLessThanOrEqual(1);
    await expect(line(page)).toHaveText(`${W.line(3)}`);
    await said(page).getByRole("button", { name: W.restore }).click();
    await expect(head(page)).toHaveText(W.head(2));
    expect(await cardIds(page)).toEqual(["h_a", "h_b"]);
  });

  test(`${lang}: the last one marked: while the sentence stands the page says neither "1 left" nor "0 left", and the card has not moved`, async ({ page, request }) => {
    await open(page, request, [five[0], ...five.slice(2)], lang);
    await expect(head(page)).toHaveText(W.head(1));
    const count = (n: number) => W.head(n).split(" · ")[1];
    const row = page.locator('ul.today-list > li[data-item="h_a"]');
    // As above: the row under the title first (web#524).
    await allAnswered(page);
    await cameIn(page);
    const top = (await row.boundingBox())!.y;
    await markSeen(page, "h_a");
    await expect(said(page)).toContainText(W.seen);
    await expect(page.getByText(count(1))).toHaveCount(0);
    await expect(page.getByText(count(0))).toHaveCount(0);
    if (wide(page)) {
      // From 1024 px the last card does not stay (web#368): it is under the line at once and both columns say the day
      // is done, so no head is left to count anything.
      await expect(cards(page)).toHaveCount(0);
      await expect(head(page)).toHaveCount(0);
      await expect(caught(page)).toBeVisible();
    } else {
      // A phone: the card stays under a head that says nothing and is as high as before.
      await expect(row).toHaveAttribute("data-mark", "seen");
      await expect(head(page)).toHaveText("");
      expect((await head(page).boundingBox())!.height).toBeGreaterThan(0);
      expect(Math.abs((await row.boundingBox())!.y - top)).toBeLessThanOrEqual(1);
      await expect(caught(page)).toHaveCount(0);
    }
    // Still no number once the sentence has gone: the block that says the day is done.
    await expect(said(page)).toHaveCount(0, { timeout: 15000 });
    await expect(caught(page).locator("h2")).toHaveText(W.title);
    await expect(page.getByText(count(0))).toHaveCount(0);
  });
}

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
  await expect(line(page)).toHaveText(`${WORDS.zh.line(1)}`);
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
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}`);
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

test("nothing saved today: the page is as it was, with no line and no drawing", async ({ page, request }) => {
  await open(page, request, []).catch(() => undefined);
  await expect(page.getByTestId("today-empty")).toBeVisible();
  await expect(caught(page)).toHaveCount(0);
  await expect(fold(page)).toHaveCount(0);
});

test("the block comes in with one light fade, and with less motion asked for the fade is a short one (120ms)", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, request, allDone(1));
  const came = () => caught(page).evaluate((el) => `${getComputedStyle(el).animationName} ${getComputedStyle(el).animationDuration} ${getComputedStyle(el).animationIterationCount}`);
  expect(await came()).toBe("ke-fade 0.42s 1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await came()).toBe("ke-fade 0.12s 1");
});

test("from 1024 px the last card marked and taken back: the card is on the list again and open beside it", async ({ page, request }) => {
  test.skip(!wide(page), "two columns");
  await open(page, request, [five[0], ...five.slice(2)]);
  await markSeen(page, "h_a");
  await expect(caught(page)).toBeVisible();
  await said(page).getByRole("button", { name: WORDS.zh.restore }).click();
  await expect(caught(page)).toHaveCount(0);
  expect(await cardIds(page)).toEqual(["h_a"]);
  await expect(head(page)).toHaveText(WORDS.zh.head(1));
  await expect(line(page)).toHaveText(`${WORDS.zh.line(3)}`);
});

test("from 1024 px with the day done: pressed shut, the line stays shut after a reload; a handled item opened beside the list takes the block's place", async ({ page, request }) => {
  test.skip(!wide(page), "two columns");
  await open(page, request, allDone(2));
  await expect(line(page)).toHaveAttribute("aria-expanded", "true");
  // A line pressed opens the item in the column beside the list; the block is not on the page, and the row under the
  // title says that a digest is unread, since no button does.
  await fold(page).locator('li[data-item="h_e"] a').click();
  await expect(page).toHaveURL(/h_e/);
  await expect(caught(page)).toHaveCount(0);
  await expect(topLine(page)).toHaveAttribute("data-line", "digest");
  await expect(line(page)).toHaveAttribute("aria-expanded", "true");
  await page.goto("/");
  await expect(caught(page)).toBeVisible();
  await expect(topLine(page)).toHaveCount(0);
  await line(page).click();
  await expect(line(page)).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(caught(page)).toBeVisible();
  await expect(line(page)).toHaveAttribute("aria-expanded", "false");
});

test("with cards left the row under the title says a digest is unread, as before", async ({ page, request }) => {
  await open(page, request, five);
  await expect(topLine(page)).toHaveAttribute("data-line", "digest");
  await expect(caught(page)).toHaveCount(0);
});

test("the day done and today's digest due and not there: the sentence that says why stays under the title", async ({ page, request }) => {
  await open(page, request, allDone(1), "zh", { no_digest_reason: "waiting_for_assistant" });
  await expect(caught(page)).toBeVisible();
  await expect(page.getByTestId("today-no-digest")).toBeVisible();
});

test("the day done and the assistants in trouble: the row that says so stays under the title", async ({ page, request }) => {
  // One of the handled items has no analysis: it waits, and nobody has come for a day.
  await open(page, request, allDone(1).map((s, n) => (n === 4 ? { ...s, analysis: null } : s)), "zh", { all_quiet: true });
  await expect(caught(page)).toBeVisible();
  await expect(topLine(page)).toHaveAttribute("data-line", "trouble");
});

// web#376: from 1024 px the sentence about the last card marked lies over the foot of the column beside the list and
// takes none of its height, so the drawing in the column's middle is where it was when the sentence has gone (it used
// to come down 39 px).
test("from 1024 px the last card marked: the drawing does not move when the sentence at the column's foot has gone", async ({ page, request }) => {
  test.skip(!wide(page), "two columns");
  await open(page, request, [five[0], ...five.slice(2)]);
  await markSeen(page, "h_a");
  await expect(said(page)).toContainText(WORDS.zh.seen);
  await expect(caught(page)).toBeVisible();
  const tick = page.locator(".tcaught-art .kac");
  const withSentence = (await tick.boundingBox())!;
  // The sentence is at the column's foot, inside it, and under the block: it covers none of it.
  const sentence = (await said(page).boundingBox())!;
  const column = (await page.getByTestId("panel").boundingBox())!;
  const block = (await caught(page).boundingBox())!;
  expect(sentence.y).toBeGreaterThan(block.y + block.height);
  expect(sentence.y + sentence.height).toBeLessThanOrEqual(column.y + column.height);
  expect(sentence.x).toBeGreaterThanOrEqual(column.x);
  // In the column's middle already, while the sentence stands.
  expect(Math.abs(middle(block).y - middle(column).y)).toBeLessThanOrEqual(1);
  await expect(said(page)).toHaveCount(0, { timeout: 15000 });
  const after = (await tick.boundingBox())!;
  expect(Math.abs(after.y - withSentence.y)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(after.x - withSentence.x)).toBeLessThanOrEqual(0.5);
});

// web#377, web#379: the title and what it was marked share the row. When both are long each has half of it; what one
// does not need of its half goes to the other, so nothing is cut while there is room. The days are never cut.
// (Before web#377 what it was marked took the width it wanted and the title kept four letters' worth.)
for (const lang of ["zh", "en"] as const) {
  for (const width of [360, 390]) {
    test(`${lang} ${width}: under the line a long title keeps half of its row, and what it was marked is cut first`, async ({ page, request }) => {
      test.skip(wide(page), "a phone's width");
      await page.setViewportSize({ width, height: 780 });
      const long = lang === "zh" ? "一条标题很长很长的、在窄屏上一定放不下一整行的存下来的文章" : "A saved article whose title is far too long to stand whole on one line of a narrow phone";
      const few = (id: string, title: string): Seed => ({ id, title, url: `https://days.example/${id}`, age_ms: 2 * H, analysis: A("worth_deep_dive"), queued: true, expiry_days: 2 });
      await open(page, request, [five[0], few("h_long", long), few("h_short", lang === "zh" ? "短的" : "Short"), { ...five[4], title: long }], lang);
      await line(page).click();
      const measure = (id: string) =>
        fold(page)
          .locator(`li[data-item="${id}"]`)
          .evaluate((li) => {
            const box = (sel: string) => li.querySelector(sel)!.getBoundingClientRect();
            const cut = (sel: string) => ((el) => el.scrollWidth > el.clientWidth)(li.querySelector(sel)!);
            const [row, title, note, mark] = [li.getBoundingClientRect(), box(".tdone-title"), box(".tdone-note"), box(".tdone-mark")];
            const days = li.querySelector('[data-testid="left"]');
            return { row: row.width, title: title.width, titleCut: cut(".tdone-title"), note: note.width, mark: mark.width, markCut: cut(".tdone-mark"), between: note.left - title.right, end: row.right - note.right, daysCut: days ? days.scrollWidth > days.clientWidth : null, height: row.height };
          });
      // A long title, in the queue with two days left (the longest words there are at the right).
      const a = await measure("h_long");
      console.log(`[web#377] ${lang} ${width}: row ${a.row}, title ${a.title}, what it was marked ${a.mark}${a.markCut ? " (cut)" : ""}, with the days ${a.note}`);
      expect(a.titleCut).toBe(true);
      expect(a.title).toBeGreaterThanOrEqual(a.row / 2 - 0.5);
      expect(a.daysCut).toBe(false);
      expect(a.between).toBeGreaterThanOrEqual(-0.5);
      expect(a.end).toBeGreaterThanOrEqual(0);
      // Nothing that fits is cut: what was marked is only cut once the title has its half and no more.
      if (a.markCut) expect(a.title).toBeLessThanOrEqual(a.row / 2 + 0.5);
      else expect(a.title).toBeGreaterThanOrEqual(a.row - a.note - 0.5);
      if (lang === "en") expect(a.markCut).toBe(true);
      // A short title is whole, and what it was marked has the rest of the row.
      const b = await measure("h_short");
      expect(b.titleCut).toBe(false);
      expect(b.daysCut).toBe(false);
      // (Where the font lets the long title's row hold all of what it was marked, there is nothing more to give.)
      if (a.markCut) expect(b.note).toBeGreaterThan(a.note);
      else expect(b.markCut).toBe(false);
      if (b.markCut) expect(b.title + b.note).toBeGreaterThanOrEqual(b.row - 8.5);
      // A long title with short words at the right: the title has what they leave.
      const c = await measure("h_e");
      expect(c.markCut).toBe(false);
      expect(c.title).toBeGreaterThan(a.title);
      expect(c.title + c.note).toBeGreaterThanOrEqual(c.row - 8.5);
      expect(new Set([a.height, b.height, c.height]).size).toBe(1);
    });
  }
}
