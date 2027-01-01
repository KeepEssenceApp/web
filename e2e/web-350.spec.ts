// web#350: the daily digest from 761 px wide. The list's column, top to bottom: the page's name, a month in which a
// day with a digest has a dot, the day between the ways to the days beside it, and the day's digest as rows (its
// summary, what is worth a deep dive, the rest, its question). Beside the rows from 1024 is what the chosen row holds;
// from 761 to 1023 the rows are the page and a row's content slides in from the right.
// Chromium with a desktop's viewport and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, NOON, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

/** Where the pictures go, when they are asked for (`KE_SHOTS=<folder>`); none are taken otherwise. */
const SHOTS = process.env.KE_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  // What slides in has come to rest.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
async function start(page: Page, request: APIRequestContext, opts: { size: [number, number]; path?: string; seed?: Record<string, unknown>; more?: number; history?: Record<string, unknown> }) {
  // The fake's clock at noon on 16 December 2026 where the seeded user lives, for every case here (web#892). The fake
  // lays its digests out from yesterday back: on the real clock sixty days of them reached back one month only on
  // 31 December (and on 30 and 31 August), and the case that turns the month back twice was red all that day,
  // whatever the tree.
  await reset(request, { now: NOON, ...opts.seed });
  // The page's clock at the same minute: which day is today decides how far the way to the next day goes and which
  // days of the month can be pressed (ticket 904).
  await page.clock.setFixedTime(new Date(NOON));
  if (opts.history) expect((await request.post("/__test/digest-history", { data: opts.history })).ok()).toBe(true);
  if (opts.more) expect((await request.post("/__test/digest-more", { data: { count: opts.more } })).ok()).toBe(true);
  await page.setViewportSize({ width: opts.size[0], height: opts.size[1] });
  await signIn(page, opts.path ?? "/digest");
}
const month = (page: Page) => page.getByTestId("digest-month");
const rows = (page: Page) => page.getByTestId("digest-rows");
const openRow = (page: Page) => rows(page).locator('a.drow[aria-current="true"]');
const beside = (page: Page) => page.getByTestId("digest-beside");
/** The days of the seed that have a digest, oldest first: the five before today. */
const seeded = (page: Page) => month(page).locator("a.dcal-day[data-read]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.day!));
const box = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
  });

test.describe("web#350: the daily digest's list and what is beside it", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "a desktop's layout"));

  for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    test(`${width} x ${height}: the month, the day, the rows; the summary is open beside them, then an item`, async ({ page, request }) => {
      await start(page, request, { size: [width, height] });
      const list = page.getByTestId("split-list");
      await expect(list.locator("h1")).toHaveText("每日摘要");
      // The month: the seed's five digests are five days that can be pressed, each with a dot; the newest is not read
      // and is the chosen one. Every other day of the month is there, grey, and is not a link.
      const days = await seeded(page);
      expect(days.length).toBeGreaterThan(0);
      const newest = days.at(-1)!;
      const chosen = month(page).locator('a.dcal-day[aria-current="true"]');
      await expect(chosen).toHaveCount(1);
      await expect(chosen).toHaveAttribute("data-day", newest);
      await expect(chosen).toHaveAttribute("data-read", "false");
      await expect(chosen).toHaveAccessibleName(/有每日摘要，还没读/);
      expect(await month(page).locator("a.dcal-day .dcal-dot").count()).toBe(days.length);
      // A day with no digest has no dot and can be pressed all the same (ticket 904); a day that has not come cannot.
      expect(await month(page).locator("a.dcal-day.is-none").count()).toBeGreaterThan(5);
      await expect(month(page).locator("a.dcal-day.is-none .dcal-dot")).toHaveCount(0);
      await expect(month(page).locator("a.dcal-day.is-none").first()).toHaveAccessibleName(/没有每日摘要/);
      expect(await month(page).locator("span.dcal-day.is-future").count()).toBeGreaterThan(5);
      // Today has a ring, when today is in the month on the page (the newest digest is yesterday's).
      expect(await month(page).locator(".dcal-day.is-today").count()).toBeLessThanOrEqual(1);
      // The day between the two ways: from the newest digest, yesterday's, the later one goes on to today.
      await expect(page.getByTestId("day-prev")).toHaveText("上一天");
      await expect(page.getByTestId("day-next")).toHaveText("下一天");
      await expect(page.getByTestId("day-next")).toHaveAttribute("href", "/digest/2026-12-16");
      // The rows, in their order; the summary's is the open one, and the address names no row.
      const words = await rows(page).locator(".drow .drow-title").allTextContents();
      expect(words[0]).toBe("总结");
      expect(words.at(-1)).toBe("睡前一问");
      expect(words).toHaveLength(8);
      await expect(rows(page).locator("h2")).toHaveText(["值得深挖的", "其余的"]);
      await expect(openRow(page)).toHaveAttribute("data-row", "summary");
      expect(await here(page)).toBe("/digest");
      // Beside them: the summary whole, the question, "Read. Good night". No list of dates.
      await expect(beside(page)).toHaveAttribute("data-shows", "summary");
      await expect(beside(page).locator(".digest-summary")).toContainText("这一天存入了");
      await expect(beside(page).locator(".digest-question")).toBeVisible();
      await expect(beside(page).getByRole("button", { name: "读了，晚安" })).toBeVisible();
      await expect(page.locator(".digest-dates")).toHaveCount(0);
      await expect(page.getByTestId("digest-counts")).toHaveCount(0);
      // Nothing reaches past the screen's right edge, and no row's words are on two lines.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      expect(await rows(page).locator(".drow").evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().height > 46).length)).toBe(0);
      await shot(page, `summary-zh-${width}x${height}`);

      // An item: its row is the open one, the address names it, and beside the rows is the item as beside Today.
      const first = rows(page).locator("a.drow[data-item]").first();
      const id = (await first.getAttribute("data-item"))!;
      await first.click();
      expect(await here(page)).toBe(`/digest?item=${id}`);
      await expect(openRow(page)).toHaveAttribute("data-item", id);
      const item = page.locator(`[data-testid="panel"] [data-open-item="${id}"]`);
      await expect(item.locator("h1")).toContainText(await first.locator(".drow-title").innerText());
      await expect(item.getByTestId("panel-foot").getByRole("button", { name: "看过了" })).toBeVisible();
      await expect(item.getByTestId("panel-foot").getByRole("button", { name: "不感兴趣" })).toBeVisible();
      await expect(item.getByTestId("panel-foot").getByRole("button", { name: "深挖" })).toBeVisible();
      await shot(page, `item-zh-${width}x${height}`);
      // Loaded again, it is the same day and the same row; back is the summary again, forward the item.
      await page.reload();
      await expect(openRow(page)).toHaveAttribute("data-item", id);
      await expect(page.locator(`[data-open-item="${id}"]`)).toBeVisible();
      await page.goBack();
      await expect(openRow(page)).toHaveAttribute("data-row", "summary");
      await expect(beside(page)).toHaveAttribute("data-shows", "summary");
      await page.goForward();
      await expect(openRow(page)).toHaveAttribute("data-item", id);
    });
  }

  test("the question's row: the question alone is beside the rows, under an address of its own", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900] });
    await rows(page).locator('a.drow[data-row="question"]').click();
    expect(await here(page)).toBe("/digest?part=question");
    await expect(openRow(page)).toHaveAttribute("data-row", "question");
    await expect(beside(page)).toHaveAttribute("data-shows", "question");
    await expect(beside(page).locator(".digest-question")).toBeVisible();
    await expect(beside(page).locator(".digest-summary")).toHaveCount(0);
    await expect(beside(page).getByRole("button", { name: "读了，晚安" })).toHaveCount(0);
    await shot(page, "question-zh-1440x900");
    await page.reload();
    await expect(openRow(page)).toHaveAttribute("data-row", "question");
  });

  // web#352: what the digest says of an item worth a deep dive (`worth[].line`) is over the item, above its title.
  test("an item worth a deep dive: the digest's sentence about it is over its title, under a small heading; an item of the rest has no such block, nor has the question", async ({ page, request }) => {
    const answered = page.waitForResponse((r) => /\/v1\/digests\/[^/?]+$/.test(new URL(r.url()).pathname) && r.request().method() === "GET" && r.ok());
    await start(page, request, { size: [1440, 900] });
    const digest = (await (await answered).json()) as { worth: { item_id: string; line: string }[]; rest: { item_id: string }[] };
    expect(digest.worth.length).toBeGreaterThan(0);
    expect(digest.rest.length).toBeGreaterThan(0);
    const said = page.getByTestId("digest-said");
    // The summary is open: no block.
    await expect(beside(page)).toHaveAttribute("data-shows", "summary");
    await expect(said).toHaveCount(0);
    const { item_id: id, line } = digest.worth[0];
    expect(line.trim()).not.toBe("");
    await rows(page).locator(`a.drow[data-item="${id}"]`).click();
    const open = page.locator(`[data-open-item="${id}"]`);
    await expect(open.locator("h1.item-title")).toBeVisible();
    await expect(said).toHaveCount(1);
    await expect(said.locator("h2.label")).toHaveText("每日摘要里这样说");
    await expect(said.locator("p")).toHaveText(line.trim());
    // Inside the item's column, and over the title.
    expect(await said.evaluate((el, id) => !!el.closest(`[data-open-item="${id}"]`), id)).toBe(true);
    const block = await box(page, '[data-testid="digest-said"]');
    const title = await box(page, `[data-open-item="${id}"] h1.item-title`);
    expect(block.bottom).toBeLessThanOrEqual(title.top);
    expect(block.top).toBeGreaterThanOrEqual(0);
    await shot(page, "said-zh-1440x900");
    // An item of the rest: the digest has no sentence for it.
    const other = digest.rest[0].item_id;
    await rows(page).locator(`a.drow[data-item="${other}"]`).click();
    await expect(page.locator(`[data-open-item="${other}"] h1.item-title`)).toBeVisible();
    await expect(said).toHaveCount(0);
    await rows(page).locator('a.drow[data-row="question"]').click();
    await expect(beside(page)).toHaveAttribute("data-shows", "question");
    await expect(said).toHaveCount(0);
    // Marked, the item is one of the rest: back on its row the block is gone, here and after a reload.
    await rows(page).locator(`a.drow[data-item="${id}"]`).click();
    await expect(said).toHaveCount(1);
    await page.getByTestId("panel-foot").getByRole("button", { name: "看过了" }).click();
    await expect(rows(page).locator(`[data-part="rest"] a.drow[data-item="${id}"]`)).toBeVisible();
    await rows(page).locator(`a.drow[data-item="${id}"]`).click();
    await expect(page.locator(`[data-open-item="${id}"] h1.item-title`)).toBeVisible();
    await expect(said).toHaveCount(0);
    await page.reload();
    await expect(page.locator(`[data-open-item="${id}"] h1.item-title`)).toBeVisible();
    await expect(said).toHaveCount(0);
  });

  test("the digest's sentence in English, and at 900 wide in what slides in: under the way to close it, over the title", async ({ page, request }) => {
    const answered = page.waitForResponse((r) => /\/v1\/digests\/[^/?]+$/.test(new URL(r.url()).pathname) && r.request().method() === "GET" && r.ok());
    await start(page, request, { size: [900, 800], seed: { account_lang: "en" } });
    const digest = (await (await answered).json()) as { worth: { item_id: string; line: string }[] };
    const { item_id: id, line } = digest.worth[0];
    await rows(page).locator(`a.drow[data-item="${id}"]`).click();
    const said = page.getByTestId("slide").getByTestId("digest-said");
    await expect(said.locator("h2.label")).toHaveText("From the daily digest");
    await expect(said.locator("p")).toHaveText(line.trim());
    await expect(page.locator(`[data-open-item="${id}"] h1.item-title`)).toBeVisible();
    const shut = await box(page, '[data-testid="slide"] [data-testid="panel-close"]');
    const block = await box(page, '[data-testid="slide"] [data-testid="digest-said"]');
    const title = await box(page, `[data-open-item="${id}"] h1.item-title`);
    expect(shut.bottom).toBeLessThanOrEqual(block.top);
    expect(block.bottom).toBeLessThanOrEqual(title.top);
    await shot(page, "said-en-900x800");
  });

  test("a mark made beside the rows: the row goes to the rest and says the mark, and the row under it is the open one; after the last item, the question", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900] });
    // The rows are read once they are on the page: `start` ends when the sign-in is over, which may be before the
    // digest has answered, and `evaluateAll` waits for nothing (web#498: no row read, with motion and in a batch).
    await expect(rows(page).locator("a.drow[data-item]")).toHaveCount(6);
    const items = await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!));
    expect(items).toHaveLength(6);
    // "Seen" on the first item worth a deep dive: it is the last line of the rest now, and the second is open.
    await rows(page).locator(`a.drow[data-item="${items[0]}"]`).click();
    await page.getByTestId("panel-foot").getByRole("button", { name: "看过了" }).click();
    await expect(openRow(page)).toHaveAttribute("data-item", items[1]);
    expect(await here(page)).toBe(`/digest?item=${items[1]}`);
    const moved = rows(page).locator(`[data-part="rest"] a.drow[data-item="${items[0]}"]`);
    await expect(moved).toBeVisible();
    await expect(moved.getByTestId("rest-state")).toHaveText("你标的：看过了");
    await expect(rows(page).locator('[data-part="worth"] a.drow')).toHaveCount(1);
    // "Deep dive", added to the queue, moves on too, to the row that stands under the item now (the rows are in the
    // core's order once it has answered), and "worth a deep dive" has no row left.
    await expect(page.locator(`[data-open-item="${items[1]}"]`)).toBeVisible();
    const under = await rows(page).locator("a.drow").evaluateAll((all, id) => (all[all.findIndex((a) => (a as HTMLElement).dataset.item === id) + 1] as HTMLElement).dataset.item, items[1]);
    expect(under).toBeTruthy();
    // One press (web#286; it opened a dialog with "Add to the deep-dive queue" in it).
    await page.getByTestId("panel-foot").getByRole("button", { name: "深挖" }).click();
    await expect(openRow(page)).toHaveAttribute("data-item", under!);
    await expect(rows(page).locator(`a.drow[data-item="${items[1]}"]`).getByTestId("rest-state")).toHaveText("在深挖队列里");
    await expect(rows(page).locator('[data-part="worth"] a.drow')).toHaveCount(0);
    await expect(rows(page).locator('[data-part="worth"] > p')).toContainText("值得深挖的都处理过了。");
    // The core has it the same way after a reload.
    await page.reload();
    await expect(rows(page).locator(`[data-part="rest"] a.drow[data-item="${items[0]}"]`).getByTestId("rest-state")).toHaveText("你标的：看过了");
    // "Not interested" on the last line of the list: the question is next.
    const last = (await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!))).at(-1)!;
    await rows(page).locator(`a.drow[data-item="${last}"]`).click();
    await expect(page.locator(`[data-open-item="${last}"]`)).toBeVisible();
    await page.getByTestId("panel-foot").getByRole("button", { name: "不感兴趣" }).click();
    await expect(openRow(page)).toHaveAttribute("data-row", "question");
    expect(await here(page)).toBe("/digest?part=question");
  });

  test("the day before and the day after, grey at the ends, and beside the rows it is the summary again", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900] });
    const days = await seeded(page);
    await rows(page).locator("a.drow[data-item]").first().click();
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await page.getByTestId("day-prev").click();
    expect(await here(page)).toBe(`/digest/${days.at(-2)}`);
    await expect(month(page).locator('a.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", days.at(-2)!);
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await expect(beside(page)).toHaveAttribute("data-day", days.at(-2)!);
    await expect(beside(page)).toHaveAttribute("data-shows", "summary");
    // Read already: its dot is the faint one, and the foot says so in place of the button.
    await expect(month(page).locator('a.dcal-day[aria-current="true"]')).toHaveAttribute("data-read", "true");
    await expect(beside(page).getByTestId("digest-read-done")).toBeVisible();
    await expect(page.getByTestId("day-next")).toHaveAttribute("href", `/digest/${days.at(-1)}`);
    // A day pressed in the month: the oldest one, from which there is no earlier day.
    await month(page).locator(`a.dcal-day[data-day="${days[0]}"]`).click();
    expect(await here(page)).toBe(`/digest/${days[0]}`);
    await expect(page.getByTestId("day-prev")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("day-next")).toHaveAttribute("href", `/digest/${days[1]}`);
    await page.getByTestId("day-next").click();
    expect(await here(page)).toBe(`/digest/${days[1]}`);
    // The browser's back and forward go through the days that were opened.
    await page.goBack();
    expect(await here(page)).toBe(`/digest/${days[0]}`);
    await expect(rows(page)).toHaveAttribute("data-day", days[0]);
  });

  test("\"Read. Good night\": the day's dot turns faint at once, and the summary's row says it is read", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900] });
    const chosen = month(page).locator('a.dcal-day[aria-current="true"]');
    await expect(chosen).toHaveAttribute("data-read", "false");
    await expect(rows(page).getByTestId("digest-read-state")).toHaveText("还没读");
    await beside(page).getByRole("button", { name: "读了，晚安" }).click();
    await expect(beside(page).getByTestId("digest-read-done")).toBeVisible();
    await expect(chosen).toHaveAttribute("data-read", "true");
    await expect(chosen).toHaveAccessibleName(/每日摘要读了/);
    await expect(rows(page).getByTestId("digest-read-state")).toHaveText("读了");
  });

  test("the keys: up and down move through the rows, left and right through the days; in a field they are the field's", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900] });
    const days = await seeded(page);
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await page.keyboard.press("ArrowDown");
    const first = (await rows(page).locator("a.drow[data-item]").first().getAttribute("data-item"))!;
    await expect(openRow(page)).toHaveAttribute("data-item", first);
    expect(await here(page)).toBe(`/digest?item=${first}`);
    // The open row has the keyboard, and says it is the open one.
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-current"))).toBe("true");
    await page.keyboard.press("ArrowUp");
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await page.keyboard.press("ArrowUp");
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await page.keyboard.press("End");
    // Left: the day before. Right: back to the newest, then on to today, and no farther.
    await page.keyboard.press("ArrowLeft");
    expect(await here(page)).toBe(`/digest/${days.at(-2)}`);
    await expect(page.getByTestId("day-now")).toHaveAttribute("aria-live", "polite");
    await expect(rows(page)).toHaveAttribute("data-day", days.at(-2)!);
    await page.keyboard.press("ArrowRight");
    expect(await here(page)).toBe(`/digest/${days.at(-1)}`);
    await page.keyboard.press("ArrowRight");
    expect(await here(page)).toBe("/digest/2026-12-16");
    await page.keyboard.press("ArrowRight");
    expect(await here(page)).toBe("/digest/2026-12-16");
    await page.keyboard.press("ArrowLeft");
    expect(await here(page)).toBe(`/digest/${days.at(-1)}`);
    await expect(rows(page)).toHaveAttribute("data-day", days.at(-1)!);
    // In a field the keys are the field's: they move in its words, and no day and no row is left. (A field put on
    // the page for this: the page has none of its own beside the rows.)
    await page.keyboard.press("ArrowLeft");
    expect(await here(page)).toBe(`/digest/${days.at(-2)}`);
    await page.evaluate(() => {
      const field = document.createElement("input");
      field.id = "a-field";
      field.value = "一句话";
      document.querySelector('[data-testid="panel"]')!.prepend(field);
      field.focus();
    });
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    expect(await here(page)).toBe(`/digest/${days.at(-2)}`);
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
  });

  test("the month is turned: back as far as the first digest's month, forward no farther than this month; a day pressed brings its own month back", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900], history: { total: 60, unread: "newest" } });
    const at = (await month(page).getAttribute("data-month"))!;
    const [prev, next] = [month(page).getByRole("button", { name: "上个月" }), month(page).getByRole("button", { name: "下个月" })];
    await prev.click();
    await expect(month(page)).not.toHaveAttribute("data-month", at);
    // Turned away from the chosen day's month, no day of the month on the page is the chosen one; the rows stay.
    await expect(month(page).locator('a.dcal-day[aria-current="true"]')).toHaveCount(0);
    await expect(rows(page).locator(".drow").first()).toBeVisible();
    // Sixty days of digests end two or three months back: there the way farther back is off, and the month has digests.
    let turns = 1;
    while (await prev.isEnabled()) {
      await prev.click();
      expect(++turns).toBeLessThanOrEqual(3);
    }
    expect(turns).toBeGreaterThanOrEqual(2);
    await expect(month(page).locator("a.dcal-day[data-read]")).not.toHaveCount(0);
    const day = (await month(page).locator("a.dcal-day[data-read]").last().getAttribute("data-day"))!;
    await month(page).locator(`a.dcal-day[data-day="${day}"]`).click();
    expect(await here(page)).toBe(`/digest/${day}`);
    await expect(month(page)).toHaveAttribute("data-month", day.slice(0, 7));
    await expect(month(page).locator('a.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", day);
    await expect(next).toBeEnabled();
  });

  test("a day with many lines: the rows scroll by themselves, and the month and the day's line stay where they are", async ({ page, request }) => {
    await start(page, request, { size: [1024, 768], more: 40 });
    await expect(rows(page).locator("a.drow[data-item]")).toHaveCount(46);
    const before = { month: await box(page, '[data-testid="digest-month"]'), pager: await box(page, ".day-pager") };
    const scroller = await rows(page).evaluate((el) => ({ own: el.scrollHeight > el.clientHeight + 100, column: el.parentElement!.parentElement!.scrollHeight - el.parentElement!.parentElement!.clientHeight }));
    expect(scroller.own).toBe(true);
    expect(scroller.column).toBe(0);
    // A long title is cut on its one line.
    expect(await rows(page).locator("a.drow[data-item] .drow-title").last().evaluate((el) => el.scrollWidth > el.clientWidth && el.getBoundingClientRect().height < 30)).toBe(true);
    await rows(page).locator('a.drow[data-row="question"]').scrollIntoViewIfNeeded();
    expect(await rows(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
    expect({ month: await box(page, '[data-testid="digest-month"]'), pager: await box(page, ".day-pager") }).toEqual(before);
    // The last row ends above the row of four at the column's foot.
    const [last, dock] = [await box(page, 'a.drow[data-row="question"]'), await box(page, "nav.nav")];
    expect(last.bottom).toBeLessThanOrEqual(dock.top);
    await shot(page, "many-zh-1024x768");
    // The row reached with the keys is brought into view inside the rows.
    await rows(page).evaluate((el) => (el.scrollTop = 0));
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowDown");
    const open = await box(page, 'a.drow[aria-current="true"]');
    expect(open.bottom).toBeLessThanOrEqual(dock.top);
    expect(open.top).toBeGreaterThanOrEqual(before.pager.bottom);
  });

  test("no daily digest at all: the month is there, under it the one sentence, and beside it the sentence with what a digest will be", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900], history: { total: 0 } });
    await expect(month(page).locator(".dcal-day")).not.toHaveCount(0);
    await expect(month(page).locator("a.dcal-day[data-read]")).toHaveCount(0);
    await expect(page.getByTestId("day-prev")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("day-next")).toHaveAttribute("aria-disabled", "true");
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("还没有每日摘要。");
    await expect(rows(page).locator(".drow")).toHaveCount(0);
    const none = page.getByTestId("panel").getByTestId("panel-none");
    await expect(none).toHaveAttribute("data-why", "all");
    await expect(none.getByTestId("digest-none")).toHaveText("还没有每日摘要。");
    await shot(page, "none-zh-1440x900");
  });

  test("a day that has no digest, by its address: the rows say so, beside them one sentence, and the days beside it can be gone to", async ({ page, request }) => {
    await start(page, request, { size: [1440, 900], path: "/digest/2020-01-01" });
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("这一天没有每日摘要。");
    await expect(page.getByTestId("panel").getByTestId("panel-none").getByTestId("digest-none")).toHaveText("这一天没有每日摘要。");
    await expect(page.getByTestId("day-prev")).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("day-next")).toHaveAttribute("href", /^\/digest\/\d{4}-\d{2}-\d{2}$/);
  });

  test("English: \"Previous day\" and \"Next day\", each on one line with the day between them at 1024", async ({ page, request }) => {
    await start(page, request, { size: [1024, 768], seed: { account_lang: "en" }, path: "/digest" });
    await page.getByTestId("day-prev").click();
    await expect(page.getByTestId("day-prev")).toHaveText("Previous day");
    await expect(page.getByTestId("day-next")).toHaveText("Next day");
    const pager = await page.locator(".day-pager > *").evaluateAll((all) => all.map((el) => ({ h: el.getBoundingClientRect().height, cut: el.scrollWidth > el.clientWidth + 1, left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right })));
    // Each on one line (a way to another day is as high as the row, 44 px, to press) and none cut.
    expect(pager.every((p) => p.h <= 44 && !p.cut)).toBe(true);
    // The day stands at least 8 px from the way at either side, and on one line (ticket 904, c8238773691).
    expect(pager[1].left - pager[0].right).toBeGreaterThanOrEqual(8);
    expect(pager[2].left - pager[1].right).toBeGreaterThanOrEqual(8);
    expect(await page.getByTestId("day-now").evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length; })).toBe(1);
    await expect(rows(page).locator(".drow .drow-title").first()).toHaveText("Summary");
    await shot(page, "summary-en-1024x768");
    // The same on a day whose name is long, with no way on at its end: today.
    await page.goto("/digest/2026-12-16");
    await expect(page.getByTestId("day-now")).toHaveText("Wed 16 December");
    const today = await page.locator(".day-pager > *").evaluateAll((all) => all.map((el) => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right })));
    expect(today[1].left - today[0].right).toBeGreaterThanOrEqual(8);
    expect(today[2].left - today[1].right).toBeGreaterThanOrEqual(8);
    expect(await page.getByTestId("day-now").evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length; })).toBe(1);
  });

  test("761 to 1023: the list is the page with nothing over it; a row's content slides in from the right and Escape closes it", async ({ page, request }) => {
    await start(page, request, { size: [900, 800] });
    await expect(page.getByTestId("split-list")).toHaveCount(0);
    await expect(month(page)).toBeVisible();
    await expect(page.getByTestId("slide")).toHaveCount(0);
    await expect(openRow(page)).toHaveCount(0);
    await shot(page, "list-zh-900x800");
    // An item: over the list, which stays where it stands; a mark closes it and the row says the mark.
    const first = rows(page).locator("a.drow[data-item]").first();
    const id = (await first.getAttribute("data-item"))!;
    await first.click();
    await expect(page.getByTestId("slide").locator(`[data-open-item="${id}"]`)).toBeVisible();
    expect(await here(page)).toBe(`/digest?item=${id}`);
    await expect(month(page)).toBeVisible();
    await shot(page, "item-zh-900x800");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    expect(await here(page)).toBe("/digest");
    await first.click();
    await page.getByTestId("slide").getByRole("button", { name: "看过了" }).click();
    await expect(page.getByTestId("slide")).toHaveCount(0);
    expect(await here(page)).toBe("/digest");
    await expect(rows(page).locator(`[data-part="rest"] a.drow[data-item="${id}"]`).getByTestId("rest-state")).toHaveText("你标的：看过了");
    // The summary: it slides in too, with "Read. Good night", and its "Close" closes it.
    await rows(page).locator('a.drow[data-row="summary"]').click();
    expect(await here(page)).toBe("/digest?part=summary");
    const slide = page.getByTestId("slide");
    await expect(slide.getByTestId("digest-beside")).toHaveAttribute("data-shows", "summary");
    await expect(slide.getByRole("button", { name: "读了，晚安" })).toBeVisible();
    await shot(page, "summary-zh-900x800");
    await slide.getByTestId("panel-close").click();
    await expect(page.getByTestId("slide")).toHaveCount(0);
    expect(await here(page)).toBe("/digest");
    // By its address, with no list entered before it: closing leaves the day's own address.
    await page.goto("/digest?part=question");
    await expect(page.getByTestId("slide").getByTestId("digest-beside")).toHaveAttribute("data-shows", "question");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    expect(await here(page)).toBe("/digest");
  });

  test("a phone's width is as it was: one page, the digest whole, no month", async ({ page, request }) => {
    await start(page, request, { size: [760, 900] });
    await expect(page.locator("article[data-day] .digest-summary")).toBeVisible();
    await expect(month(page)).toHaveCount(0);
    await expect(page.getByTestId("digest-rows")).toHaveCount(0);
  });
});
