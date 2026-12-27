// The internal QA issues #17 to #19 as the web app sees them, named after the issue.
// #17: the panel beside the list on wide screens. #18: the account's language. #19: titles.
// Since web#245 Today is one list of like cards (`li.today-row` > `a.tcard`), newest saved first: the whole card is the
// link that opens the item, nothing on the list is a button, and the three actions are on the item (the panel here).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, saidSentence, saveControl, signIn, state, openInbox, swipe, pressCard, digestRows, readWidth } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const list = (page: Page) => page.getByTestId("split-list");
const panel = (page: Page) => page.getByTestId("panel");
const path = (page: Page) => page.evaluate(() => location.pathname + location.search);
const box = async (l: Locator) => (await l.boundingBox())!;
/** The rows of the list that open beside it, in the order they are shown. */
const rows = (page: Page) =>
  list(page).locator("[data-open]").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute("data-open")));
/**
 * The item the column opens when the address names none (web#285, as set on web#325): the newest card that has a
 * reading and was not dealt with; the newest card, with none such.
 */
const opensUnasked = (page: Page) =>
  page.locator(".page.today li.today-row").evaluateAll((els) => {
    const cards = els as HTMLElement[];
    const read = (c: HTMLElement) => !c.hasAttribute("data-handled") && !["received", "working", "unreadable"].includes(c.dataset.mark ?? "");
    return (cards.find(read) ?? cards[0]).dataset.item!;
  });
const colour = (l: Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
/** One card of Today's one list (web#245), and the link it is: the link carries the address it opens and the selection. */
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
const link = (page: Page, id: string) => row(page, id).locator("a.tcard");

test.describe("QA #17 at 1440 × 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "the panel is for wide screens");

  test("QA #17: Today — no rail, a list of 420 px from the left edge (web#285), one line, the panel; an item opens beside the list and survives reload and back/forward", async ({ page }) => {
    await signIn(page);
    // No rail: the list starts at the left edge and is 420 wide, then the panel takes the rest; one line between
    // list and panel.
    await expect(page.locator(".nav-logo")).toHaveCount(0);
    const l = await box(list(page));
    const p = await box(panel(page));
    expect(Math.round(l.x)).toBe(0);
    expect(Math.round(l.width)).toBe(420);
    expect(Math.round(p.x)).toBe(420);
    expect(Math.round(p.x + p.width)).toBe(1440);
    expect(await colour(list(page), "border-right-width")).toBe("1px");
    expect(await colour(list(page), "border-right-style")).toBe("solid");

    // No item named in the address: the newest one with a reading that was not dealt with is open beside the list,
    // not the one saved a moment ago that nobody has read yet, and its card is the marked one (web#285, web#325).
    // The counts and the month that stood here are gone: the month is one press away in the list's head, and the
    // one line under the title is there only when there is something to say.
    const newest = await opensUnasked(page);
    expect(newest).not.toBe(((await rows(page))[0] as string).split("/").pop()!);
    await expect(panel(page).locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
    await expect(panel(page).locator("[data-open-item]")).toHaveAttribute("data-open-item", newest);
    await expect(list(page).locator('[aria-current="true"]')).toHaveCount(1);
    await expect(link(page, newest)).toHaveAttribute("aria-current", "true");
    await expect(panel(page).getByTestId("panel-rest")).toHaveCount(0);
    expect(await path(page)).toBe("/");

    // An analysis opens in the panel. The list stays; the address changes.
    const card = link(page, "it_worth");
    await card.click();
    await expect(page).toHaveURL(/\/item\/it_worth$/);
    await expect(panel(page).locator(".item-title")).toContainText("租约与认领：一份活怎么只归一个人");
    // The row of the four entries and the "+" that saves stand at the foot of the list's column.
    const entries = await box(page.locator("nav.nav"));
    const plus = await box(page.getByTestId("dock-plus"));
    expect(entries.x).toBeGreaterThanOrEqual(l.x);
    expect(plus.x).toBeGreaterThanOrEqual(entries.x + entries.width);
    expect(plus.x + plus.width).toBeLessThanOrEqual(l.x + l.width);
    expect(Math.round(plus.y + plus.height)).toBe(900 - 12);
    expect(Math.round(entries.y + entries.height)).toBe(900 - 12);
    await expect(row(page, "it_know")).toBeVisible();
    // The same content and controls as the item page.
    await expect(panel(page).locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
    await expect(panel(page).getByTestId("kept-for")).toHaveValue("30");
    await expect(panel(page).getByTestId("analysed-by")).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "删除" })).toBeVisible();
    await expect(panel(page).locator(".original-body")).toContainText("任务队列里");
    // The selected row: a calm state in the frame's colour (web#427: `--ke-frame`, a grey of the text), not gold.
    await expect(card).toHaveAttribute("aria-current", "true");
    const text = await page.evaluate(() => { const probe = document.createElement("i"); probe.style.color = "var(--ke-frame)"; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; });
    expect(await colour(card, "border-top-color")).toBe(text);
    expect(await colour(link(page, "it_know"), "border-top-color")).not.toBe(text);
    expect(await colour(card, "border-top-color")).not.toBe("rgb(197, 162, 41)");
    await expect(list(page).locator('[aria-current="true"]')).toHaveCount(1);

    // An item nobody has analysed yet is a card like any other (web#245) and opens the same way, also by a click on
    // the card away from its title: here on its last line, at the time of saving.
    const waiting = link(page, "it_triaged");
    await expect(row(page, "it_triaged")).toHaveAttribute("data-mark", "received");
    await waiting.locator(".tcard-when").click();
    await expect(page).toHaveURL(/\/item\/it_triaged$/);
    await expect(panel(page).locator("section", { hasText: "解读" }).last()).toContainText("还没解读");
    await expect(waiting).toHaveAttribute("aria-current", "true");
    // The selected card is told by the same calm line in the frame's colour, whatever its mark.
    expect(await colour(waiting, "border-top-color")).toBe(text);
    await expect(card).not.toHaveAttribute("aria-current", "true");
    expect(await colour(card, "border-top-color")).not.toBe(text);

    // Reload keeps the selection.
    await page.reload();
    await expect(page).toHaveURL(/\/item\/it_triaged$/);
    await expect(panel(page).locator(".item-title")).toContainText("读书会备忘");
    await expect(link(page, "it_triaged")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "it_worth")).toBeVisible();

    // Back and forward walk through the selections.
    await page.goBack();
    await expect(page).toHaveURL(/\/item\/it_worth$/);
    await expect(panel(page).locator(".item-title")).toContainText("租约与认领");
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(link(page, newest)).toHaveAttribute("aria-current", "true");
    await page.goForward();
    await expect(page).toHaveURL(/\/item\/it_worth$/);
    await expect(link(page, "it_worth")).toHaveAttribute("aria-current", "true");

    // The column always has an item open: it has no "Close" (web#285).
    await expect(panel(page).getByTestId("panel-close")).toHaveCount(0);
  });

  test("QA #17: Today — what is done in the panel shows in the list", async ({ page }) => {
    await signIn(page);
    const order = await rows(page);
    await link(page, "it_know").click();
    await expect(panel(page).locator(".item-title")).toContainText("十分钟看懂向量检索");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    // Marked in the panel: the card says so where it stands (web#245: a marked card does not leave the list or move
    // in it; only its mark changes), and the panel moves on to the next item (web#285); opened again, it says the state.
    await panel(page).locator(".actions button", { hasText: "看过了" }).click();
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(row(page, "it_know").getByTestId("mark")).toHaveText("看过了");
    await expect(row(page, "it_know")).toHaveAttribute("data-handled", "");
    await expect(link(page, "it_know")).not.toHaveAttribute("aria-current", "true");
    expect(await rows(page)).toEqual(order);
    await link(page, "it_know").click();
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
    // Deleting the open item: its card is gone, and the column opens what it opens with no item named.
    await panel(page).getByRole("button", { name: "删除" }).click();
    await panel(page).locator(".confirm").getByRole("button", { name: "删除" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(row(page, "it_know")).toHaveCount(0);
    await expect(panel(page).locator("[data-open-item]")).toHaveAttribute("data-open-item", await opensUnasked(page));
  });

  test.describe("with a finger on the list (a wide touch screen)", () => {
    test.use({ hasTouch: true });

    test("QA #17: Today — the other way round: what is done on the list shows in the panel", async ({ page }) => {
      // web#245 took the buttons off Today's cards: what is still done on the list itself is the finger's swipe, so
      // this half of the case is on a wide screen that is touched. Left is "not interested", as on a phone.
      await signIn(page);
      const order = await rows(page);
      await link(page, "it_skip").click();
      await expect(panel(page).locator(".item-title")).toContainText("某构建工具发布 2.4 版");
      await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
      // Marked in the list: the card changes its mark where it stands, and the open item in the panel follows.
      await swipe(page, '.page.today li.today-row[data-item="it_skip"] .swipe-top', -160);
      await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");
      // A mark made on the list does not move the column on: only one made in the column does (web#285).
      await expect(panel(page).getByTestId("item-state")).toContainText("不感兴趣");
      expect(await rows(page)).toEqual(order);
      await expect(page).toHaveURL(/\/item\/it_skip$/);
    });
  });

  test("QA #17: keyboard — up and down move the selection; on Today there is always an item open, so Escape leaves it (web#285)", async ({ page }) => {
    await signIn(page);
    await expect(row(page, "it_worth")).toBeVisible();
    const order = (await rows(page)) as string[];
    expect(order.length).toBeGreaterThanOrEqual(5);
    // The row is its own link on Today (web#245).
    await list(page).locator(`[data-open="${order[0]}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${order[0]}$`));

    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(new RegExp(`${order[1]}$`));
    await expect(list(page).locator(`[data-open="${order[1]}"]`)).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(new RegExp(`${order[2]}$`));
    await expect(panel(page).locator("[data-open-item]")).toHaveAttribute("data-open-item", order[2].split("/").pop()!);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(new RegExp(`${order[0]}$`));
    // The first row is the end: up stays there.
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(new RegExp(`${order[0]}$`));
    // Focus stays in the list, on the selected row.
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="split-list"] [aria-current="true"]'))).toBe(true);

    // Escape closes nothing here: the column always shows an item.
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp(`${order[0]}$`));
    await expect(list(page).locator('[aria-current="true"]')).toHaveCount(1);
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(new RegExp(`${order[1]}$`));

    // Typing in the inbox is typing: the arrow keys there do not move the selection.
    await openInbox(page);
    await page.locator(".inbox-box").fill("two\nlines");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    // Escape shuts the box and leaves the selection where it was.
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    expect(await path(page)).toBe(order[1]);
    // "Deep dive" opens no dialog since web#286 (it opened one, which Escape closed without clearing the selection):
    // pressed on an analysis it queues the item. Since web#650 the column then goes on to the next item not dealt
    // with, as after a mark, and the selection with it; the item's card opens it again, where the button says that
    // it is in the queue. The rows at the top of the list are the newest, which nobody has analysed yet, and those
    // have no actions.
    await link(page, "it_worth").click();
    await expect(page).toHaveURL(/it_worth$/);
    const open = await path(page);
    await panel(page).locator(".actions button", { hasText: "深挖" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator('[data-open-item="it_worth"]')).toHaveCount(0);
    expect(await path(page)).not.toBe(open);
    await link(page, "it_worth").click();
    await expect(panel(page).locator('.actions [data-act="deep_dive"]')).toHaveText("已在深挖队列");
    await expect(panel(page).locator('.actions [data-act="deep_dive"]')).toHaveAttribute("href", "/notes/queue?read=it_worth");
    expect(await path(page)).toBe(open);
  });

  test("QA #17: Daily digest — a row's item opens beside the digest's rows; with no row named, the day's summary (web#350)", async ({ page }) => {
    await signIn(page, "/digest");
    const rows = list(page).getByTestId("digest-rows");
    const month = list(page).getByTestId("digest-month");
    await expect(rows).toHaveAttribute("data-day", /^\d{4}-\d{2}-\d{2}$/);
    const day = (await rows.getAttribute("data-day"))!;
    // No row named: the summary is beside the rows. The digests there are have a dot each in the month (the two
    // numbers are of the whole history), and the open one is the chosen day, not read yet.
    await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-shows", "summary");
    await expect(month).toHaveAttribute("data-digests", "5");
    await expect(month).toHaveAttribute("data-unread", "1");
    const chosen = month.locator('a.dcal-day[aria-current="true"]');
    await expect(chosen).toHaveAttribute("data-day", day);
    await expect(chosen).toHaveAttribute("data-read", "false");

    // A row of "worth a deep dive" opens its item in the panel; the rows stay on the left.
    const row = rows.locator('a.drow[data-item="d1_w1"]');
    await row.click();
    expect(await path(page)).toBe("/digest?item=d1_w1");
    await expect(panel(page).locator(".item-title")).toContainText("把评审意见写成可以执行的句子");
    await expect(panel(page).locator(".actions button")).toHaveCount(3);
    await expect(month).toBeVisible();
    await expect(row).toHaveAttribute("aria-current", "true");
    // Reload keeps the selection.
    await page.reload();
    expect(await path(page)).toBe("/digest?item=d1_w1");
    await expect(panel(page).locator(".item-title")).toContainText("把评审意见写成可以执行的句子");
    await expect(row).toHaveAttribute("aria-current", "true");
    // Escape clears it: the summary is back.
    await row.focus();
    await page.keyboard.press("Escape");
    expect(await path(page)).toBe("/digest");
    await expect(panel(page).getByTestId("digest-beside")).toBeVisible();

    // A line of the rest opens its item too, and a reload shows it as the open row.
    const line = rows.locator('[data-part="rest"] a.drow[data-item="d1_r1"]');
    await line.click();
    expect(await path(page)).toBe("/digest?item=d1_r1");
    await expect(panel(page).locator("[data-open-item]")).toHaveAttribute("data-open-item", "d1_r1");
    await page.reload();
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Escape");
    expect(await path(page)).toBe("/digest");

    // The day before, twice: that day's rows on the left, its day chosen in the month, and its row's item under its address.
    await page.getByTestId("day-prev").click();
    await expect(rows).not.toHaveAttribute("data-day", day);
    await page.getByTestId("day-prev").click();
    await expect(page).toHaveURL(/\/digest\/\d{4}-\d{2}-\d{2}$/);
    const third = (await path(page)).slice("/digest/".length);
    expect(third < day).toBe(true);
    await expect(rows).toHaveAttribute("data-day", third);
    await expect(month.locator('a.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", third);
    await rows.locator('[data-part="worth"] a.drow').first().click();
    expect(await path(page)).toMatch(new RegExp(`^/digest/${third}\\?item=d3_w1$`));
  });

  test("QA #17: Notes — the opened note or a queue entry's deep read shows beside the list; with no note named, the newest one (web#285); beside the queue with nothing open, one sentence and the month card", async ({ page }) => {
    await signIn(page, "/notes");
    // Since web#285 the column beside the notes is never without a note while there is one: the newest is open, its
    // card marked, and the address is left as it is. The sentence and the month card stand beside the queue (below).
    await expect(panel(page).locator(".note-title")).toHaveText("一份活只归一个人：认领、租约、重放");
    await expect(list(page).locator('li.note-item a.tcard[href="/notes/n1"]')).toHaveAttribute("aria-current", "true");
    expect(await path(page)).toBe("/notes");
    await expect(page.locator(".month-card")).toHaveCount(0);

    // A note opens in the panel; the list stays.
    const row = list(page).locator('li.note-item a.tcard[href="/notes/n2"]');
    await row.click();
    await expect(page).toHaveURL(/\/notes\/n2$/);
    await expect(panel(page).locator(".note-title")).toHaveText("评审意见的写法");
    await expect(panel(page).getByRole("button", { name: "下载" })).toBeVisible();
    await expect(row).toHaveAttribute("aria-current", "true");
    await expect(list(page).locator(".find")).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/notes\/n2$/);
    await expect(panel(page).locator(".note-title")).toHaveText("评审意见的写法");
    await expect(row).toHaveAttribute("aria-current", "true");
    // Down moves to the next note.
    await row.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/notes\/n3$/);
    await expect(panel(page).locator(".note-title")).toHaveText("向量检索的边界");

    // A queue entry's deep read opens in the panel, not over the page. The queue is a page of its own (web#281):
    // the line in the notes' list leads there.
    await list(page).getByTestId("notes-queue-row").click();
    expect(await path(page)).toBe("/notes/queue");
    // web#286: the entry is a card, and the card is what is pressed.
    const ready = list(page).locator('li.queue-item[data-item="d2_q1"] a.tcard');
    await ready.click();
    expect(await path(page)).toBe("/notes/queue?read=d2_q1");
    await expect(page.locator(".scrim")).toHaveCount(0);
    await expect(panel(page).locator("[data-read] .label")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
    await expect(panel(page).locator("[data-read] h1")).toHaveText("认领过期之后：重放安全的三种做法");
    await expect(ready).toHaveAttribute("aria-current", "true");
    await page.reload();
    expect(await path(page)).toBe("/notes/queue?read=d2_q1");
    await expect(panel(page).locator("[data-read] .label")).toHaveCount(3);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes\/queue$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes\/n3$/);
    await page.goForward();
    await page.goForward();
    // Close leads to the queue, with the sentence and the month beside it, and the month card nowhere else.
    await panel(page).getByTestId("panel-close").click();
    expect(await path(page)).toBe("/notes/queue");
    await expect(panel(page).getByTestId("panel-rest").locator(".sentence:not([aria-busy])")).toHaveText("打开一篇笔记，或深挖队列里的一条，在这里看。");
    await expect(panel(page).locator(".month-card").getByTestId("month-counts").locator(".stat-label")).toHaveText(["存入", "每日摘要", "读了的摘要", "笔记"]);
    await expect(page.locator(".month-card")).toHaveCount(1);
    await expect(list(page).locator(".month-card")).toHaveCount(0);
  });

  test("QA #17: Assistants — the sections are the list, the section's content is in the panel", async ({ page }) => {
    await signIn(page, "/assistants");
    // Since web#285 the list is rows of a card (not the tab bar on its side): the sections, "Connect an assistant"
    // among them, and under them the account's rows.
    const tabs = list(page).locator(".set-list a");
    await expect(tabs).toHaveText(["助手", "接入一个助手", "规则", "设备", "我的月历", "通知", "reader@example.com", "开始用", "反馈"]);
    // One under the other, in the list column.
    const boxes = await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.x), y: Math.round(r.y) })));
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    expect([...boxes].sort((a, b) => a.y - b.y)).toEqual(boxes);
    expect(boxes[1].y).toBeGreaterThan(boxes[0].y + 20);
    await expect(panel(page).locator("[data-assistant]")).toHaveCount(3);
    await expect(list(page).locator("[data-assistant]")).toHaveCount(0);

    await tabs.nth(2).click();
    await expect(page).toHaveURL(/\/assistants\/rules$/);
    await expect(panel(page).locator('[data-section="rules"] textarea')).toBeVisible();
    await expect(tabs.nth(2)).toHaveAttribute("aria-current", "page");
    await page.reload();
    await expect(panel(page).locator('[data-section="rules"]')).toBeVisible();
    // The keys move between sections.
    await tabs.nth(2).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/assistants\/devices$/);
    await expect(panel(page).locator('[data-section="devices"]')).toBeVisible();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(/\/assistants\/connect$/);
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(/\/assistants$/);
  });
});

test.describe("QA #17 at 1920 × 1080", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.skip(({ isMobile }) => isMobile, "the panel is for wide screens");

  test("QA #17: on a very wide screen the panel takes what the list leaves of the screen, and its text stays within the reading's width, 800 there (web#285, web#427)", async ({ page }) => {
    await signIn(page, "/item/it_worth");
    const l = await box(list(page));
    const p = await box(panel(page));
    // Since web#285 the app has no widest width (QA #24's 1440 is gone) and no rail: the list keeps the left, and the
    // panel takes the rest of the screen, with what is read in the middle of it.
    const shell = await box(page.locator(".shell"));
    expect(Math.round(shell.width)).toBe(1920);
    expect(Math.round(l.x)).toBe(0);
    expect(Math.round(l.width)).toBe(420);
    expect(Math.round(p.x + p.width)).toBe(1920);
    expect(Math.round(p.width)).toBe(1920 - 420);
    // The reading is 800 at most at this width; from 1680 the narrow column stands beside it (240, one gap of 32 between them).
    const read = await box(panel(page).locator("section.read"));
    expect(read.width).toBeLessThanOrEqual(readWidth(1920));
    expect(read.width).toBeGreaterThan(readWidth(1920) - 80);
    const article = await box(panel(page).locator("article"));
    expect(article.width).toBeLessThanOrEqual(readWidth(1920) + 32 + 240);
    await page.goto("/notes/n1");
    expect((await box(panel(page).locator("article.note"))).width).toBeLessThanOrEqual(readWidth(1920));
    // Nothing scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("QA #17 at 1000 × 800", () => {
  test.use({ viewport: { width: 1000, height: 800 } });
  test.skip(({ isMobile }) => isMobile, "the phone layout has its own tests");

  test("QA #17: below 1024 px there is one column; an item of Today slides in over it from the right (web#285), and the other pages are as they were", async ({ page }) => {
    await signIn(page);
    await expect(saveControl(page)).toBeVisible();
    await expect(page.getByTestId("panel")).toHaveCount(0);
    await expect(page.getByTestId("split-list")).toHaveCount(0);
    // One column, as before: the page is at most 860 px wide. There is no rail beside it (web#285), so it stands in
    // the middle of the screen.
    const today = await box(page.locator(".page.today"));
    expect(Math.round(today.width)).toBe(860);
    expect(Math.round(today.x)).toBe((1000 - 860) / 2);

    await link(page, "it_worth").click();
    await expect(page).toHaveURL(/\/item\/it_worth$/);
    // Since web#285 the item is over Today, slid in from the right, and Today is still under it; "Close" leads back.
    const slide = page.getByTestId("slide");
    await expect(slide.locator(".item-title")).toContainText("租约与认领");
    await expect(page.locator(".page.today")).toHaveCount(1);
    await expect(page.getByTestId("dock-plus")).toHaveCount(1);
    await expect(slide.locator("a.back")).toHaveText("关闭");
    await slide.locator("a.back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(slide).toHaveCount(0);
    // web#245: "a click beside the title does not open anything here" was checked at this place. On Today the whole
    // card is the link now, at every width, so there is no "beside the title" left on it to press; the daily digest's
    // line of the rest, further down, is still only a line here.
    // The arrow keys do nothing.
    await link(page, "it_worth").focus();
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/$/);

    // Notes: no month card on the page (web#281); a note is its own page; the queue is a page of its own, and since
    // web#286 so is what an entry opens (the deep read was a dialog over the queue).
    await page.goto("/notes");
    await expect(page.locator("li.note-item")).toHaveCount(4);
    await expect(page.locator(".month-card")).toHaveCount(0);
    await page.getByTestId("notes-queue-row").click();
    await expect(page).toHaveURL(/\/notes\/queue$/);
    await page.locator('li.queue-item[data-item="d2_q1"] a.tcard').click();
    await expect(page).toHaveURL(/\/notes\/queue\?read=d2_q1$/);
    await expect(page.locator('[data-testid="queue-entry"] .report .label')).toHaveCount(3);
    await expect(page.locator(".scrim")).toHaveCount(0);
    await page.getByTestId("entry-back").click();
    await expect(page).toHaveURL(/\/notes\/queue$/);
    await page.locator("a.back").click();
    await expect(page).toHaveURL(/\/notes$/);
    await page.locator('li.note-item a.tcard[href="/notes/n1"]').click();
    await expect(page.locator(".note-title")).toBeVisible();
    await expect(page.locator(".find")).toHaveCount(0);
    await expect(page.locator("a.back")).toHaveText("‹ 笔记");

    // The daily digest (web#350): its rows are the page, and a row's item slides in over them, as an item of Today does.
    await page.goto("/digest");
    await expect(page.locator('a.drow[data-item="d1_w1"]')).toHaveAttribute("href", "/digest?item=d1_w1");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    await page.locator('a.drow[data-item="d1_r1"]').click();
    await expect(page.getByTestId("slide").locator('[data-open-item="d1_r1"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    // Assistants: the sections are tabs in a row above the content.
    await page.goto("/assistants");
    await expect(page.locator(".tabs a")).toHaveCount(6);
    const tabs = await page.locator(".tabs a").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
    expect(new Set(tabs).size).toBe(1);
  });

  test("QA #17: an address with a selection, opened on a narrow screen, shows the page it belongs to", async ({ page }) => {
    // A row of a daily digest: the digest's rows are the page, and the item named is over them (web#350).
    await signIn(page, "/digest?item=d1_w1");
    await expect(page.getByTestId("digest-rows").locator('a.drow[data-item="d1_w1"]')).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("slide").locator('[data-open-item="d1_w1"]')).toBeVisible();
    await expect(page.getByTestId("panel")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    // The address a deep read had before the queue was a page of its own leads to that page (web#281).
    await page.goto("/notes?read=d2_q1");
    await expect(page).toHaveURL(/\/notes\/queue\?read=d2_q1$/);
    await expect(page.locator('[data-testid="queue-entry"][data-read="d2_q1"] .report .label')).toHaveCount(3);
    // Growing the window past 1100 px brings the panel and the selection it names.
    await page.setViewportSize({ width: 1300, height: 800 });
    await expect(page.getByTestId("panel").locator("[data-read] .label")).toHaveCount(3);
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.getByTestId("panel")).toHaveCount(0);
  });
});

test.describe("QA #18: the account's language", () => {
  test("QA #18: (a) changing the language in Account writes it through PATCH /v1/settings, and says what it is for", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    expect((await state(request)).user.lang).toBe("zh");
    // The hint says only what is true whatever the language: what already exists is not translated (QA #98).
    await expect(page.getByTestId("language-hint")).toHaveText("已有的解读和每日摘要不会重新翻译。");
    const [patch] = await Promise.all([
      page.waitForRequest((r) => r.method() === "PATCH" && new URL(r.url()).pathname === "/v1/settings"),
      page.getByTestId("language").selectOption("en"),
    ]);
    expect(patch.postDataJSON()).toEqual({ lang: "en" });
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("Today");
    await expect(page.getByTestId("language-hint")).toHaveText("Analyses and daily digests that already exist are not translated.");
    await expect(page.getByTestId("language-changed")).toHaveText("Interface language changed.");
    await expect(page.getByTestId("language")).toHaveValue("en");
    expect((await state(request)).user.lang).toBe("en");
    // It holds after a reload: the account says English, and so does this device.
    await page.reload();
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("Today");
    await expect(page.getByTestId("language")).toHaveValue("en");
  });

  test("QA #18: (a) when the core refuses, the interface does not pretend: language and account stay as they were", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    await request.post("/__test/fail-next", { data: { method: "PATCH", path: "^/v1/settings$" } });
    await page.getByTestId("language").selectOption("en");
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("今天");
    await expect(page.getByTestId("language")).toHaveValue("zh");
    expect((await state(request)).user.lang).toBe("zh");
  });

  test("QA #18: (c) the sign-in page sends its language with the code request, and a new account starts in it", async ({ browser, baseURL, request }) => {
    const ctx = await browser.newContext({ locale: "en-US", baseURL });
    const page = await ctx.newPage();
    await page.goto("/");
    const [asked] = await Promise.all([
      page.waitForRequest((r) => new URL(r.url()).pathname === "/v1/auth/email-codes"),
      (async () => {
        await page.locator('input[type="email"]').fill("reader@example.com");
        await page.locator('button[type="submit"]').click();
      })(),
    ]);
    expect(asked.postDataJSON()).toEqual({ email: "reader@example.com", lang: "en" });
    await page.locator('input[name="code"]').fill("246810");
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("Today");
    expect((await state(request)).user.lang).toBe("en");
    await ctx.close();
  });

  test("QA #18: a device follows the language of the account it signs in to, so the two cannot differ unseen", async ({ page, request }) => {
    // The account exists and writes in English; this browser prefers Chinese.
    await reset(request, { account_lang: "en" });
    await signIn(page, "/assistants/account");
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("Today");
    await expect(page.getByTestId("language")).toHaveValue("en");
    expect((await state(request)).user.lang).toBe("en");
    // Choosing Chinese changes the account, and with it what new analyses are written in.
    await page.getByTestId("language").selectOption("zh");
    await expect(page.locator("nav.nav .nav-entry").first()).toHaveText("今天");
    expect((await state(request)).user.lang).toBe("zh");
  });
});

test.describe("QA #19: titles", () => {
  const LONG = "Mixed language test 混合语言测试 — Please review the Q3 report 第三季度报告 before Friday 周五之前。" + " 还有很长的一段后续说明文字，用来确认标题在列表里被截断时带有省略号".repeat(3);

  test("QA #19: a long title is clamped with an ellipsis in the list, carries the full title, and is shown whole on the item", async ({ page, request }) => {
    await signIn(page);
    const saved = await request.post("/v1/items", {
      data: { kind: "text", text: "Body of the long one.", title: LONG, entry: "inbox" },
      headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `qa19-${Date.now()}` },
    });
    expect(saved.status()).toBe(201);
    const id = (await saved.json()).item_id as string;
    await page.reload();

    // In the list: one line since web#245 (every card is three lines of one line each), the cut marked by the
    // browser's ellipsis, the whole title one hover away.
    const title = row(page, id).locator(".tcard-title");
    await expect(title).toHaveAttribute("title", LONG);
    await expect(title).toHaveText(LONG);
    const clip = await title.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { nowrap: cs.whiteSpace === "nowrap", overflow: cs.overflowX, ellipsis: cs.textOverflow, cut: el.scrollWidth > el.clientWidth + 1, lines: Math.round(el.clientHeight / parseFloat(cs.lineHeight)) };
    });
    expect(clip).toEqual({ nowrap: true, overflow: "hidden", ellipsis: "ellipsis", cut: true, lines: 1 });

    // On the item: the full title, wrapped, never clipped.
    await pressCard(page, title);
    await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
    const heading = page.locator("h1.item-title");
    await expect(heading).toContainText(LONG);
    const whole = await heading.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { overflow: cs.overflow, clamp: cs.getPropertyValue("-webkit-line-clamp"), nowrap: cs.whiteSpace === "nowrap", fitsX: el.scrollWidth <= el.clientWidth, fitsY: el.scrollHeight <= el.clientHeight, lines: Math.round(el.clientHeight / parseFloat(cs.lineHeight)) };
    });
    expect(whole.overflow).toBe("visible");
    expect(whole.clamp).toBe("none");
    expect(whole.nowrap).toBe(false);
    expect(whole.fitsX).toBe(true);
    expect(whole.fitsY).toBe(true);
    expect(whole.lines).toBeGreaterThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("QA #19: a title the core made from a long first sentence ends with its ellipsis, in the list and on the item", async ({ page }) => {
    await signIn(page);
    const text = "Mixed language test 混合语言测试 — Please review the Q3 report 第三季度报告 before Friday 周五之前。";
    await openInbox(page);
    await page.locator(".inbox-box").fill(text);
    await page.getByTestId("inbox-save").click();
    // The notice names the text by its length, 83 characters, and shows none of it (web#283 on a phone, every width since web#285).
    await expect(saidSentence(page)).toHaveText("已存入：一段文字（83 字）");
    const saved = page.locator(".page.today li.today-row", { hasText: "Mixed language test" });
    await expect(saved.locator(".tcard-title")).toHaveText("Mixed language test 混合语言测试 — Please review the Q3 report 第三季度报告 before Friday…");
    await pressCard(page, saved.locator("a.tcard"));
    await expect(page.locator("h1.item-title")).toContainText("before Friday…");
    // Nothing is lost: the whole text is under Original.
    await expect(page.locator(".original-body")).toHaveText(text);
  });

  test("QA #19: other list titles carry their full title too", async ({ page }) => {
    await signIn(page, "/notes");
    await expect(page.locator('li.note-item a.tcard[href="/notes/n1"] .tcard-title')).toHaveAttribute("title", "一份活只归一个人：认领、租约、重放");
    await page.goto("/notes/queue");
    await expect(page.locator('li.queue-item[data-item="d2_q1"] .tcard-title')).toHaveAttribute("title", "认领过期之后：重放安全的三种做法");
    await page.goto("/digest");
    // A card's title on a phone; from 761 px wide the title of the row (web#350).
    await expect(page.locator(digestRows(page) ? 'a.drow[data-item="d1_w1"] .drow-title' : '.card.worth[data-item="d1_w1"] a.title-clip')).toHaveAttribute("title", "把评审意见写成可以执行的句子");
  });
});

test("QA #20: an analysis the assistant gave up on says so in its own words", async ({ page, request }) => {
  // The core hands such an item in as unavailable with a sentence of its own. Since web#245 the card on Today has no
  // room for an analysis: it says the short mark "could not be read", and the assistant's own sentence is where the
  // analysis is read, on the item the card opens.
  await signIn(page);
  await request.post("/__test/analyse", { data: { item_id: "it_triaged", unavailable: "内容读不出来" } });
  await page.reload();
  await expect(row(page, "it_triaged")).toHaveAttribute("data-mark", "unreadable");
  await expect(row(page, "it_triaged").getByTestId("mark")).toHaveText("没能解读");
  await pressCard(page, link(page, "it_triaged"));
  await expect(page).toHaveURL(/\/item\/it_triaged$/);
  const reading = page.locator("section.read");
  await expect(reading.locator(".summary")).toHaveText("内容读不出来");
  await expect(reading.locator("dt")).toHaveCount(0);
});
