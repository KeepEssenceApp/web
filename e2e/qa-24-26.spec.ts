// The internal QA issues #24 to #26 as the web app sees them, named after the issue.
// #24: the app is capped and centred on very wide screens, idle panels are laid out, and the
// calendar has the two-column layout. #25: the account's data can be downloaded and the account
// deleted. #26: an open item and the Today list show an analysis when it lands.
// Since web#245 Today is one list of like cards (`li.today-row` > `a.tcard`), newest saved first: a card keeps its
// place whatever happens to its item, and says it in its mark (`data-mark`) and its second line. A handled card is in
// that list too (`data-handled`), not in a folded group; the three actions are on the item (the panel, here).
import fs from "node:fs";
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import { EMAIL, FAKE, NOON, credentialOf, dayAgo, forgetHere, readWidth, reset, resetAtNoon, signIn, state, openInbox } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const list = (page: Page) => page.getByTestId("split-list");
const panel = (page: Page) => page.getByTestId("panel");
const box = async (l: Locator) => (await l.boundingBox())!;
/** One card of Today's one list (web#245), and the ids of all of them in the order of the page. */
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
const order = (page: Page) => page.locator(".page.today li.today-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
// The cases that compare days (`dayAgo`) put the fake and the browser at one fixed minute first (`resetAtNoon`, web#464);
// the rest keep the real clock of the reset above.

// ---------------------------------------------------------------- QA #24

/**
 * The app's outer box. Since web#285 it has no widest width (QA #24's 1440 px, centred, is gone): it is as wide as
 * the screen, the list keeps the left, and the panel takes all the rest. There is no rail (web#285): the row of the
 * four entries and the "+" stands at the foot of the list's column. Nothing scrolls sideways.
 */
async function expectFrame(page: Page, viewport: number) {
  const shell = await box(page.locator(".shell"));
  expect(Math.round(shell.width)).toBe(viewport);
  expect(Math.round(shell.x)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // List and panel, in that order from the left edge, with nothing left over to the right of the panel.
  const nav = await box(page.locator(".nav"));
  const plus = await box(page.getByTestId("dock-plus"));
  const l = await box(list(page));
  const p = await box(panel(page));
  expect(Math.round(l.x)).toBe(0);
  // The row and the "+" beside it are inside the list's column.
  expect(nav.x).toBeGreaterThanOrEqual(l.x);
  expect(plus.x).toBeGreaterThanOrEqual(nav.x + nav.width);
  expect(plus.x + plus.width).toBeLessThanOrEqual(l.x + l.width);
  // The list's column: 420 px, 480 px past 1920 (web#285).
  expect(Math.round(l.width)).toBe(viewport > 1920 ? 480 : 420);
  expect(Math.round(p.x)).toBe(Math.round(l.x + l.width));
  expect(Math.round(p.x + p.width)).toBe(viewport);
  return { shell, list: l, panel: p };
}

/** The room above what is read in the panel (web#285). How wide it may be is `readWidth` of the screen (web#427). */
const PANEL_TOP = 32;
/**
 * What the panel shows is a column of at most the reading's width in the middle of the panel, starting 32 px down, and the
 * elements named by `inside` together reach across that column (at least `share` of it).
 */
async function expectFilled(page: Page, inside: string, share = 0.9, read = readWidth(page.viewportSize()!.width)) {
  const p = await box(panel(page));
  const reach = await panel(page).evaluate((el, selector) => {
    const of = (q: string) => [...el.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const first = of(".page > *:not(.panel-foot)");
    const rects = of(selector);
    return { left: Math.min(...first.map((r) => r.left)), top: Math.min(...first.map((r) => r.top)), from: Math.min(...rects.map((r) => r.left)), to: Math.max(...rects.map((r) => r.right)), width: el.clientWidth };
  }, inside);
  // The room at each side: what the column leaves, 24 px at least (a scroll bar's width is the panel's, not the column's).
  const column = Math.min(read, reach.width - 48);
  const side = (p.width - column) / 2;
  expect(Math.abs(reach.left - p.x - side)).toBeLessThanOrEqual(9);
  expect(Math.round(reach.top - p.y)).toBe(PANEL_TOP);
  expect(Math.abs(reach.from - p.x - side)).toBeLessThanOrEqual(9);
  expect(reach.to - reach.from).toBeGreaterThanOrEqual((column - 16) * share);
  expect(reach.to - reach.from).toBeLessThanOrEqual(column + 1);
}

/** Elements that stand side by side: the same top, each to the right of the one before. */
async function expectInARow(items: Locator, n: number) {
  await expect(items).toHaveCount(n);
  const boxes = await items.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, right: r.right })));
  for (let i = 1; i < boxes.length; i++) {
    expect(Math.abs(boxes[i].y - boxes[0].y)).toBeLessThanOrEqual(8);
    expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].right - 1);
  }
}

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
] as const) {
  test.describe(`QA #24 at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });
    test.skip(({ isMobile }) => isMobile, "the panel is for wide screens");

    test(`QA #24: Today — the app is as wide as the screen; the panel shows the newest item with no item named, and what was handled is listed once, in the list; the text of the open item is no wider than the reading's width`, async ({ page, request }) => {
      await signIn(page);
      // No item named: the newest is open beside the list (web#285). The four counts and the month card that stood
      // here are gone; the month is one press away in the list's head.
      await expect(panel(page).locator("[data-open-item]")).toBeVisible();
      await expect(panel(page).getByTestId("panel-rest")).toHaveCount(0);
      await expect(panel(page).getByTestId("today-counts")).toHaveCount(0);
      await expectFrame(page, width);
      // What was handled is listed once, in the list (internal-qa#146): under the line at the foot of the list's
      // column (web#368). The seed has one item in the deep-dive queue.
      const handled = list(page).locator("li.today-row[data-handled]");
      await expect(panel(page).locator("[data-handled]")).toHaveCount(0);
      await expect(handled).toHaveCount(1);
      await expect(list(page).getByTestId("today-list-head")).toHaveText("新的在前 · 还有 6 条");
      const before = await order(page);
      // Marking one (web#245: on the item its card opens, here in the panel) shows on its card at once, and the card
      // stays where it is while the sentence about it stands.
      await row(page, "it_skip").locator("a.tcard").click();
      await panel(page).locator(".actions button", { hasText: "看过了" }).click();
      await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "seen");
      await expect(handled).toHaveCount(2);
      expect(await order(page)).toEqual(before);
      await list(page).getByTestId("today-handled").locator("button").click();
      await expect(row(page, "it_queued")).toContainText("durable-harness");
      await expect(row(page, "it_queued").getByTestId("mark")).toHaveText("你标的：在深挖队列里");
      // Once on the whole page.
      await expect(page.locator('[data-item="it_queued"]')).toHaveCount(1);
      // A handled card opens its item, and what is read of an open item is no wider than the reading's width, in the middle of the panel.
      await row(page, "it_queued").locator("a").click();
      await expect(page).toHaveURL(/\/item\/it_queued$/);
      await expect(panel(page).locator(".item-title")).toContainText("durable-harness");
      await expectFrame(page, width);
      expect((await box(panel(page).locator("section.read"))).width).toBeLessThanOrEqual(readWidth(width));
      // From 1680 the narrow column stands beside the reading: the two together are what is in the middle (that width + 32 + 240).
      await expectFilled(page, "article > *:not(.panel-foot)", 0.9, width >= 1680 ? readWidth(width) + 32 + 240 : readWidth(width));
      // With nothing saved the panel has one sentence, and nothing on the page is marked as handled.
      await reset(request, { empty: true });
      await signIn(page);
      await expect(panel(page).getByTestId("panel-none")).toHaveText("存进来的东西，点开会在这里看。");
      await expect(page.locator("[data-handled]")).toHaveCount(0);
    });

    test("QA #24: Notes — idle, the panel shows the deep-dive queue in short beside the month card; open, the note", async ({ page, request }) => {
      // Since web#285 the panel is idle only for an account with no note: with one, the newest is open.
      await reset(request, { no_notes: true });
      await signIn(page, "/notes");
      const rest = panel(page).getByTestId("panel-rest");
      const queue = rest.getByTestId("queue-summary");
      await expect(queue.locator("h2")).toHaveText("深挖队列 · 3 条");
      await expectFrame(page, width);
      // One row an entry (QA #34): its title, then its state.
      await expect(queue.locator("[data-state] .state")).toHaveText(["等着读", "正在读", "读好了"]);
      await expect(queue.locator('[data-item="d2_q1"] b')).toHaveText("认领过期之后：重放安全的三种做法");
      // Two columns: the queue on the left, the month card beside it, both starting at the same height.
      await expectInARow(rest.locator(".panel-grid > *"), 2);
      await expect(rest.getByTestId("month-panel").getByTestId("month-counts").locator(".stat-n")).toHaveCount(4);
      await expectFilled(page, ".panel-grid > *");
      // The summary's line opens that deep read in the panel.
      await queue.locator('[data-item="d2_q1"] a').click();
      await expect(page).toHaveURL(/\/notes\/queue\?read=d2_q1$/);
      // Beside the queue the entry is a region named by its title, not a dialog (web#286).
      await expect(panel(page).getByRole("region")).toContainText("作者的结论是按内容去重最省事");
      // A note open: the frame is the same, the text within the reading's width. (The seeded account, which has notes.)
      await reset(request);
      // The page is open and signed in, beside the queue: see `forgetHere` (web#711; the cause is that of web#676).
      await forgetHere(page);
      await signIn(page, "/notes/n1");
      await expect(panel(page).locator("article.note")).toBeVisible();
      await expectFrame(page, width);
      expect((await box(panel(page).locator("article.note"))).width).toBeLessThanOrEqual(readWidth(width));
      await expectFilled(page, "article.note");
    });

    test("QA #24: Daily digest — with no row named, the panel has the day's summary within the reading width; open, the item behind a row", async ({ page, request }) => {
      // At the fixed minute (web#464, ticket 991): the fake makes its five digests one to five days back, and the month
      // on the page is the latest one's. On the real clock the five are in that one month only from the 6th on: on
      // 2 January there is the 1st alone, and the other four are in December, a month back.
      await resetAtNoon(request, page);
      await signIn(page, "/digest");
      // The digests by date and the two numbers are gone from the panel (web#350): the month in the list's column
      // has a dot for each digest, and the panel has what the open row holds, the summary first.
      const beside = panel(page).getByTestId("digest-beside");
      await expect(beside).toHaveAttribute("data-shows", "summary");
      // A day with no digest can be pressed as well (ticket 904): the days with a digest are those that say whether it is read.
      await expect(list(page).getByTestId("digest-month")).toHaveAttribute("data-month", dayAgo(1).slice(0, 7));
      await expect(list(page).getByTestId("digest-month").locator("a.dcal-day[data-read]")).toHaveCount(5);
      await expect(list(page).getByTestId("digest-month").locator('a.dcal-day[data-read="false"]')).toHaveCount(1);
      await expectFrame(page, width);
      expect((await box(beside.locator(".digest-summary"))).width).toBeLessThanOrEqual(readWidth(width));
      await list(page).locator('[data-part="worth"] a.drow').first().click();
      await expect(page).toHaveURL(/\/digest\?item=d1_w1$/);
      await expect(panel(page).locator("[data-open-item]")).toBeVisible();
      await expectFrame(page, width);
      expect((await box(panel(page).locator("section.read"))).width).toBeLessThanOrEqual(readWidth(width));
    });

    test("QA #24: Calendar — the month with paging is on the left; the panel shows today, a chosen day with its counts and its daily digest, or the month's counts", async ({ page, request }) => {
      await resetAtNoon(request, page);
      await signIn(page, "/calendar");
      const today = dayAgo(0);
      const day = panel(page).getByTestId("day-panel");
      // Nothing chosen: today, and under it the month in numbers.
      await expect(day).toHaveAttribute("data-day", today);
      await expectFrame(page, width);
      await expect(day.locator("h1")).toContainText(`${Number(today.slice(5, 7))}月${Number(today.slice(8))}日`);
      await expect(day.getByTestId("day-mark")).toHaveText("今天，存入了条目，还没有每日摘要");
      await expect(day.getByTestId("day-counts").locator(".stat-label")).toHaveText(["存入", "解读了几条", "每日摘要", "笔记"]);
      await expect(day.getByTestId("day-counts").locator(".stat-n")).toHaveText(["7", "6", "0", "0"]);
      await expectInARow(day.getByTestId("day-counts").locator("> div"), 4);
      await expect(day.getByTestId("month-counts").locator(".stat-n")).toHaveCount(4);
      await expect(day.getByTestId("panel-close")).toHaveCount(0);
      await expect(list(page).locator(".cal-large [aria-current]")).toHaveCount(0);
      await expectFilled(page, '[data-testid="day-counts"] > div', 0.8);
      // The month is in the list column, with its paging; the grid is dots only, seven to a row.
      await expect(list(page).locator(".month-nav h1")).toBeVisible();
      await expect(list(page).locator(".month-nav a[rel=prev]")).toBeVisible();
      await expect(list(page).locator(".cal-large")).toHaveText("");
      const xs = await list(page).locator(".cal-large .cal-day").evaluateAll((els) => els.slice(0, 8).map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(xs[7]).toBe(xs[0]);
      expect(new Set(xs.slice(0, 7)).size).toBe(7);

      // A day with a daily digest: its date, what happened as counts, and the digest with its actions.
      const yesterday = dayAgo(1);
      await list(page).locator(`.cal-large [data-day="${yesterday}"]`).click();
      await expect(page).toHaveURL(new RegExp(`/calendar\\?day=${yesterday}$`));
      await expect(day).toHaveAttribute("data-day", yesterday);
      await expect(list(page).locator(`.cal-large [data-day="${yesterday}"]`)).toHaveAttribute("aria-current", "true");
      await expect(list(page).locator(".cal-large [aria-current]")).toHaveCount(1);
      await expect(day.locator("h1")).toContainText(`${Number(yesterday.slice(5, 7))}月${Number(yesterday.slice(8))}日`);
      await expect(day.getByTestId("day-mark")).toHaveText("留下了笔记");
      await expect(day.getByTestId("day-counts").locator(".stat-n")).toHaveText(["8", "7", "1", /^\d+$/]);
      // The month's numbers stay under a chosen day too (QA #45).
      await expect(day.getByTestId("month-counts").locator(".stat-n")).toHaveCount(4);
      const digest = day.locator("article[data-day]");
      await expect(digest).toHaveAttribute("data-day", yesterday);
      await expect(digest.getByTestId("digest-header")).toHaveText("这份每日摘要里有 8 条。2 条值得深挖的还没处理。");
      await expect(digest.locator('[data-part="worth"] .card')).toHaveCount(2);
      await expect(digest.locator(".card").first().locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
      await expect(digest.locator('[data-part="question"]')).toContainText("如果只能留下今天读到的一句话");
      await expectFrame(page, width);
      await expectFilled(page, "article[data-day] > *");
      // Its actions work in the panel: a line is handled, the digest is marked read.
      await digest.locator(".card").first().locator(".actions button", { hasText: "看过了" }).click();
      await expect(digest.locator('[data-part="worth"] .card')).toHaveCount(1);
      await expect(digest.locator('[data-part="rest"] summary')).toHaveText("其余的 · 5 条");
      await digest.getByRole("button", { name: "读了，晚安" }).click();
      await expect(digest.getByRole("button", { name: "读了，晚安" })).toHaveCount(0);
      await expect(page.getByTestId("digest-unread")).toHaveCount(0);
      // A line of the digest opens its item beside that day's digest.
      await digest.locator(".card h3 a").first().click();
      await expect(page).toHaveURL(new RegExp(`/digest/${yesterday}\\?item=d1_w2$`));
      await page.goBack();

      // Reload keeps the chosen day; a day without a digest shows its counts and nothing more.
      await page.reload();
      await expect(day).toHaveAttribute("data-day", yesterday);
      const plain = dayAgo(6).startsWith(today.slice(0, 7)) ? dayAgo(6) : null;
      if (plain) {
        await list(page).locator(`.cal-large [data-day="${plain}"]`).click();
        await expect(day).toHaveAttribute("data-day", plain);
        await expect(day.getByTestId("day-counts")).toBeVisible();
        await expect(day.locator("article[data-day]")).toHaveCount(0);
        // Up and down move from day to day while the month has the focus.
        await page.keyboard.press("ArrowDown");
        await expect(day).toHaveAttribute("data-day", dayAgo(5));
        await page.keyboard.press("ArrowUp");
        await expect(day).toHaveAttribute("data-day", plain);
      }
      // "Close" (and Escape) clear the choice: today again.
      await day.getByTestId("panel-close").click();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(day).toHaveAttribute("data-day", today);

      // Another month, nothing chosen: that month's counts.
      await list(page).locator(".month-nav a[rel=prev]").click();
      const rest = panel(page).getByTestId("month-rest");
      await expect(rest).toBeVisible();
      await expect(rest.locator("h1")).toHaveText(await list(page).locator(".month-nav h1").innerText());
      await expect(rest).toContainText("在左边选一天，在这里看那一天。");
      await expect(rest.getByTestId("month-counts").locator(".stat-label")).toHaveText(["存入", "每日摘要", "读了的摘要", "笔记"]);
      await expectInARow(rest.getByTestId("month-counts").locator("> div"), 4);
      await expectFrame(page, width);
      // A day of that month can be chosen too.
      const earlier = list(page).locator(".cal-large .cal-day").nth(9);
      const date = (await earlier.getAttribute("data-day"))!;
      await earlier.click();
      await expect(page).toHaveURL(new RegExp(`/calendar/${date.slice(0, 7)}\\?day=${date}$`));
      await expect(day).toHaveAttribute("data-day", date);
      await expect(day.getByTestId("day-counts")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(new RegExp(`/calendar/${date.slice(0, 7)}$`));
      await expect(rest).toBeVisible();
    });

    test("QA #24: Assistants and Account — forms keep a readable width; short sections sit in two columns; the panel ends with its content", async ({ page }) => {
      await signIn(page, "/assistants");
      await expect(panel(page).locator('[data-section="assistants"]')).toBeVisible();
      await expectFrame(page, width);
      await page.goto("/assistants/rules");
      await expect(panel(page).locator("textarea")).toBeVisible();
      await expectFrame(page, width);
      expect((await box(panel(page).locator("textarea"))).width).toBeLessThanOrEqual(readWidth(width));

      // Notifications: the switch for all devices beside this device's state.
      await page.goto("/assistants/notify");
      await expect(panel(page).getByTestId("notify-state")).toBeVisible();
      await expectInARow(panel(page).locator(".cols > *"), 2);

      // Account: language and time zone on the left; beside them signing out and the data section.
      await page.goto("/assistants/account");
      const account = panel(page).getByTestId("account");
      await expect(account.getByTestId("language")).toBeVisible();
      await expectFrame(page, width);
      await expectInARow(account.locator(".cols > *"), 2);
      const prefs = await box(account.locator('[data-part="prefs"]'));
      const session = await box(account.locator('[data-part="session"]'));
      const data = await box(account.locator('[data-part="data"]'));
      const del = await box(account.locator('[data-part="delete"]'));
      expect(session.x).toBeGreaterThan(prefs.x + prefs.width);
      expect(data.x).toBe(session.x);
      expect(data.y).toBeGreaterThan(session.y + session.height);
      // The delete area is below both columns, as wide as the panel's content, its text at a readable width.
      expect(del.y).toBeGreaterThan(Math.max(prefs.y + prefs.height, data.y + data.height));
      expect(Math.round(del.x)).toBe(Math.round(prefs.x));
      await expectFilled(page, '[data-part="delete"], .cols > *');
      // The right-hand column of the two ends where the panel's column ends (web#285), not at the panel's edge.
      expect(Math.abs(data.x + data.width - (del.x + del.width))).toBeLessThanOrEqual(1);
      expect(del.width).toBeLessThanOrEqual(readWidth(width));
      expect((await box(account.getByTestId("delete-what"))).width).toBeLessThanOrEqual(520);
      // The select is as wide as its column of the two (web#427: the two share the reading's width, 36 between them).
      expect((await box(account.getByTestId("language"))).width).toBeLessThanOrEqual((readWidth(width) - 36) / 2);
      // The panel just ends: nothing is stretched to the bottom, and the section fits without an empty box under it.
      const section = await box(panel(page).locator('[data-section="account"]'));
      expect(section.height).toBeLessThanOrEqual(del.y + del.height - section.y + 81);
      // With the email typed in (the "open" state of the screenshots) the frame is the same.
      await account.locator('input[name="confirm_email"]').fill(EMAIL);
      await expect(account.getByTestId("delete-confirm")).toBeEnabled();
      await expectFrame(page, width);
    });
  });
}

test.describe("QA #24 below 1100 px", () => {
  test.use({ viewport: { width: 1000, height: 800 } });
  test.skip(({ isMobile }) => isMobile, "phones are covered by the phone project");

  test("QA #24: under 1100 px nothing changed — one column, the calendar on its own, a digest day opens the digest page", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await signIn(page, `/calendar?day=${dayAgo(1)}`);
    await expect(page.locator(".cal-large .cal-day").first()).toBeVisible();
    await expect(page.getByTestId("panel")).toHaveCount(0);
    await expect(page.getByTestId("day-panel")).toHaveCount(0);
    const shell = await box(page.locator(".shell"));
    expect(Math.round(shell.width)).toBe(1000);
    // No rail beside it (web#285): the page's column is the whole screen.
    expect(Math.round((await box(page.locator(".main"))).width)).toBe(1000);
    // Days without a digest are not links; a day with one opens the digest page.
    expect(await page.locator(".cal-large span.cal-day").count()).toBeGreaterThan(0);
    const day = page.locator(".cal-large a.cal-day").last();
    const date = await day.getAttribute("data-day");
    await expect(day).toHaveAttribute("href", `/digest/${date}`);
    await day.click();
    await expect(page).toHaveURL(new RegExp(`/digest/${date}$`));
    // Account: one column, the same sections in order.
    await page.goto("/assistants/account");
    await expect(page.getByTestId("delete-account")).toBeVisible();
    const tops = await page.locator('[data-part="prefs"], [data-part="session"], [data-part="data"], [data-part="delete"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops).toHaveLength(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test("QA #24: on a phone the calendar and the account are one column, as before", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the phone project");
  await signIn(page, "/calendar");
  await expect(page.locator(".cal-large .cal-day").first()).toBeVisible();
  await expect(page.getByTestId("panel")).toHaveCount(0);
  expect(await page.locator(".cal-large span.cal-day").count()).toBeGreaterThan(0);
  await page.goto("/assistants/account");
  await expect(page.getByTestId("delete-account")).toBeVisible();
  const parts = await page.locator('[data-part="prefs"], [data-part="session"], [data-part="data"], [data-part="delete"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.x), y: Math.round(r.y) })));
  expect(parts).toHaveLength(4);
  expect(new Set(parts.map((p) => p.x)).size).toBe(1);
  expect([...parts].sort((a, b) => a.y - b.y)).toEqual(parts);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// ---------------------------------------------------------------- QA #25

/** Presses a button that saves a file, and gives back the file's name and text. */
async function download(page: Page, button: Locator): Promise<{ name: string; text: string }> {
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return { name: file.suggestedFilename(), text: fs.readFileSync((await file.path())!, "utf8") };
}

test.describe("QA #25: the account's data and deleting the account", () => {
  test("QA #25: Account says what the download holds and what it does not, and “Download my data” saves the export as keepessence-export-YYYY-MM-DD.json", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await signIn(page, "/assistants/account");
    const data = page.getByTestId("your-data");
    await expect(data.getByTestId("data-in")).toHaveText("下载的文件里有：你的规则和各项选择、每一份每日摘要、每一篇笔记连同出处和来源、每一条还在的条目连同解读。");
    await expect(data.getByTestId("data-out")).toHaveText("里面没有：已经删除的条目、文件本身的内容，和你在条目里跟助手的对话。文件只列出名称、类型和大小，要到它所在的条目里单独下载。对话里想留的回答，先存成笔记，笔记在下载里。");
    const file = await download(page, data.getByTestId("download-data"));
    expect(file.name).toBe(`keepessence-export-${dayAgo(0)}.json`);
    // The file is the core's document, unchanged.
    const doc = JSON.parse(file.text);
    expect(Object.keys(doc)).toEqual(["version", "exported_at", "contents", "account", "settings", "digests", "notes", "items", "files"]);
    expect(doc.account.email).toBe(EMAIL);
    expect(doc.settings.rules).toContain("讲工程实践的长文交给阿读");
    expect(doc.digests).toHaveLength(5);
    expect(doc.notes.map((n: { id: string }) => n.id).sort()).toEqual(["n1", "n2", "n3", "n4"]);
    expect(doc.items.length).toBe((await state(page.request)).counts.items);
    expect(doc.items.find((i: { id: string }) => i.id === "it_worth").analysis.verdict).toBe("worth_deep_dive");
    expect(doc.items.find((i: { id: string }) => i.id === "it_worth").tags).toContain("source:web");
    expect(doc.contents.files).toContain("单独下载");
    await expect(data.getByTestId("downloaded")).toHaveText(`已下载：${file.name}`);
    await expect(page.locator(".said")).toContainText(file.name);
  });

  test("QA #25: “Download my notes” saves every note as one Markdown file, made in the browser from the export", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await signIn(page, "/assistants/account");
    const exports: string[] = [];
    page.on("request", (r) => r.url().endsWith("/v1/export") && exports.push(r.method()));
    const file = await download(page, page.getByTestId("download-notes"));
    expect(file.name).toBe(`keepessence-notes-${dayAgo(0)}.md`);
    expect(exports).toEqual(["GET"]);
    // Newest first, each with its title as a heading, its date, assistant, origin, sources and text.
    const titles = file.text.split("\n").filter((l) => l.startsWith("# "));
    expect(titles).toEqual(["# 一份活只归一个人：认领、租约、重放", "# 评审意见的写法", "# 向量检索的边界", "# 设计文档的开头只回答三个问题"]);
    const notes = file.text.split("\n---\n\n<!-- next note -->\n\n");
    expect(notes).toHaveLength(4);
    // The note was written 26 hours ago; its date is the day in the account's time zone.
    expect(notes[0]).toContain(`- 日期: ${new Date(Date.parse(NOON) + (8 - 26) * 3600e3).toISOString().slice(0, 10)}`);
    expect(notes[0]).toContain("- 助手: 阿深");
    expect(notes[0]).toContain(`- 来自: [一次线上事故的完整复盘](https://read.example.com/d2_w1) · 出自 ${dayAgo(2)} 的每日摘要`);
    expect(notes[0]).toContain("- 出处:\n  - [Leases in job queues](https://blog.example.dev/leases)\n  - [Durable harness: intent, effect, result](https://code.example.com/example/durable-harness)");
    expect(notes[0]).toContain("三件事缺一件，另外两件都白做。\n\n## 结论\n\n1. 租约定 30 分钟");
    expect(notes[2]).toContain("- 助手: 阿深 (由用户交回)");
    // A source without an address is a plain line.
    expect(notes[3]).toContain("  - 写好一份设计文档的开头\n");
    expect(file.text.startsWith("<!-- 笔记: 4 · ")).toBe(true);

    // With no notes there is nothing to save, and the page says so.
    await reset(request, { empty: true });
    await signIn(page, "/assistants/account");
    let saved = false;
    page.on("download", () => (saved = true));
    await page.getByTestId("download-notes").click();
    await expect(page.locator(".said")).toHaveText("还没有笔记可下载。");
    expect(saved).toBe(false);
  });

  test("QA #25: “Delete my account” is red, asks for the account's email, and stays disabled until it matches", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    const zone = page.getByTestId("delete-account");
    await expect(zone.locator("h3")).toHaveText("删除我的账户");
    await expect(zone.getByTestId("delete-what")).toHaveText("这会删除你的账户和里面的一切：条目、解读、每日摘要、笔记、和助手的对话、文件、设备和助手。删除后不能恢复。");
    await expect(zone).toContainText("想留下什么，请先下载你的数据。");
    // Red, from the token for what loses data: the sentence, the line above the area, the button.
    const danger = await page.evaluate(() => {
      const probe = document.createElement("i");
      probe.style.color = "var(--ke-danger)";
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    });
    const css = (l: Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    expect(await css(zone.getByTestId("delete-what"), "color")).toBe(danger);
    expect(await css(zone, "border-top-color")).toBe(danger);
    expect(await css(zone.getByTestId("delete-confirm"), "background-color")).toBe(danger);
    // The data section above it is not red.
    expect(await css(page.getByTestId("data-in"), "color")).not.toBe(danger);

    const button = zone.getByTestId("delete-confirm");
    const field = zone.locator('input[name="confirm_email"]');
    await expect(field).toHaveValue("");
    await expect(button).toBeDisabled();
    await field.fill("someone-else@example.com");
    await expect(button).toBeDisabled();
    await expect(zone.getByTestId("delete-mismatch")).toHaveText("和这个账户的邮箱不一致。");
    await field.fill(EMAIL.slice(0, -1));
    await expect(button).toBeDisabled();
    // Pressing Enter in the field while it does not match deletes nothing.
    await field.press("Enter");
    expect((await state(request)).deleted_account).toBeNull();
    await field.fill(`  ${EMAIL.toUpperCase()} `);
    await expect(button).toBeEnabled();
    await expect(zone.getByTestId("delete-mismatch")).toHaveCount(0);
    expect((await state(request)).counts.notes).toBe(4);
  });

  test("QA #25: deleting the account clears the browser's session, and the sign-in page says in one sentence that it is deleted; the email can join again as new", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    const cred = await credentialOf(page);
    expect(cred.length).toBeGreaterThan(10);
    const sent: { method: string; body: string | null }[] = [];
    page.on("request", (r) => r.url().endsWith("/v1/account") && sent.push({ method: r.method(), body: r.postData() }));
    await page.locator('input[name="confirm_email"]').fill(EMAIL);
    await page.getByTestId("delete-confirm").click();

    // The sign-in page, with the one sentence; nothing of the session is left in the browser.
    await expect(page.getByTestId("account-deleted")).toHaveText("你的账户和里面的一切都已删除。");
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    expect(await credentialOf(page)).toBe("");
    expect(sent).toEqual([{ method: "DELETE", body: JSON.stringify({ confirm_email: EMAIL }) }]);
    // The core has deleted it: the old credential is refused, and everything is gone.
    expect((await request.get("/v1/devices/me", { headers: { Authorization: `Bearer ${cred}` } })).status()).toBe(401);
    const after = await state(request);
    expect(after.deleted_account.email).toBe(EMAIL);
    expect(after.counts).toMatchObject({ items: 0, notes: 0, digests: 0, queue: 0 });
    // A reload does not bring the session back.
    await page.reload();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    expect(await credentialOf(page)).toBe("");

    // Invited again, the same email signs in to a new, empty account; the sentence is gone.
    await signIn(page, "/");
    // A new, empty account: the guide stands where the list would be (QA #79).
    await expect(page.getByTestId("start")).toBeVisible();
    await expect(page.getByTestId("account-deleted")).toHaveCount(0);
    expect((await credentialOf(page)).length).toBeGreaterThan(10);
    expect(await credentialOf(page)).not.toBe(cred);
  });

  test("QA #25: when the core refuses the deletion, the page says why and the account and the session stay", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/account$" } });
    await page.locator('input[name="confirm_email"]').fill(EMAIL);
    await page.getByTestId("delete-confirm").click();
    // The fake core fails with its own sentence, as the real one does (500); the page says the interface's sentence for it (web#212).
    await expect(page.getByTestId("delete-account").getByRole("alert")).toHaveText("出错了，请稍后再试。");
    await expect(page.getByTestId("account-deleted")).toHaveCount(0);
    expect((await credentialOf(page)).length).toBeGreaterThan(10);
    expect((await state(request)).deleted_account).toBeNull();
    await expect(page.getByTestId("delete-confirm")).toBeEnabled();
  });

  test("QA #25: a device without the manage tier has no export and no deletion on its account page, and the core refuses both calls with 403", async ({ page, request }) => {
    await signIn(page, "/assistants/account");
    const cred = await credentialOf(page);
    const headers = { Authorization: `Bearer ${cred}` };
    expect((await request.post("/__test/set-tier", { headers, data: { tier: "read" } })).ok()).toBe(true);
    expect((await request.get("/v1/export", { headers })).status()).toBe(403);
    expect((await request.delete("/v1/account", { headers, data: { confirm_email: EMAIL } })).status()).toBe(403);
    expect((await request.get("/v1/settings", { headers })).ok()).toBe(true);
    expect((await (await request.get("/v1/settings", { headers })).json()).email).toBeUndefined();
    await page.goto("/assistants/account");
    // Since QA #28 this address leads to the device's own small account page, not to Today.
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId("device-account")).toBeVisible();
    await expect(page.getByTestId("account")).toHaveCount(0);
    await expect(page.locator('[data-part="data"]')).toHaveCount(0);
    await expect(page.getByTestId("delete-account")).toHaveCount(0);
    await expect(page.locator('[data-entry="assistants"]')).toHaveCount(0);
    expect((await state(request)).deleted_account).toBeNull();
  });
});

// ---------------------------------------------------------------- QA #26

const SUMMARY = "这是一份刚交回的解读，内容是编的。";
/** How the item's own requests are counted: the page asks `GET /v1/items/{id}`. */
function countItemRequests(page: Page, id: string) {
  const seen = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === `/v1/items/${id}`) seen.n++;
  });
  return seen;
}
/**
 * Every `GET` of `pathname` the page starts ("ask") and every one that has answered in full ("answer"), in the order they
 * happen: `/v1/items` is Today's list, `/v1/items/{id}` an open item.
 */
function readsOf(page: Page, pathname: string) {
  const reads: ("ask" | "answer")[] = [];
  const mine = (r: Request) => r.method() === "GET" && new URL(r.url()).pathname === pathname;
  page.on("request", (r) => void (mine(r) && reads.push("ask")));
  page.on("requestfinished", (r) => void (mine(r) && reads.push("answer")));
  return reads;
}
/**
 * The round an analysis's landing sets off on Today is over. The quiet ask that brings the analysis is not the end of it:
 * the page, told that something landed, reads the list once more (twice on a wide screen, the panel's too), a moment after
 * it has drawn the card. So, among the reads since `from`: one was started after another had answered, and none is still out.
 * Not `networkidle`: a document reaches it once, the first time half a second passes with no request out, and from then on
 * waiting for it returns at once. Whichever of the two a line gets, a page that has not got round to its second read passes.
 */
async function landingReadOver(reads: ("ask" | "answer")[], from: number) {
  const over = () => {
    const round = reads.slice(from);
    const answered = round.indexOf("answer");
    return answered >= 0 && round.includes("ask", answered) && round.filter((r) => r === "ask").length === round.filter((r) => r === "answer").length;
  };
  // A round that does not end fails with the reads it did see, not with "false".
  await expect.poll(() => over() || `not over: ${reads.slice(from).join(", ") || "no read"}`).toBe(true);
}
/**
 * Whatever the page has asked so far, this test has heard of: the page makes one more request, of this test's own, and the
 * browser reports requests in the order they were started, so when this one has answered every earlier one is counted.
 */
async function heardEveryRequest(page: Page) {
  const mark = `/v1/meta?heard=${Date.now()}`;
  const answered = page.waitForResponse((r) => r.url().endsWith(mark));
  await page.evaluate((url) => void fetch(url), mark);
  await answered;
}
/**
 * How many requests of the page are out: started, and neither answered in full nor failed. Counted from the call on. Not
 * the requests a case makes the page send for its own sake (`heardEveryRequest`, whose answer nobody reads to the end).
 */
function requestsOut(page: Page) {
  const out = { n: 0 };
  const pages = (r: Request) => !/[?&](heard|taken)=/.test(r.url());
  page.on("request", (r) => void (pages(r) && out.n++));
  page.on("requestfinished", (r) => void (pages(r) && out.n--));
  page.on("requestfailed", (r) => void (pages(r) && out.n--));
  return out;
}
/**
 * Everything the landing of an open item's analysis makes the page read has answered. The quiet ask that brings the analysis
 * is not the end of it: the page tells the lists twice (`ItemPage.tsx`: once when the ask answers, once when it has drawn),
 * and each telling makes it read the item again — asked quietly on its own page, loaded again in the panel beside a list
 * (where one more read than that was counted; what starts it was not traced).
 * Those reads follow one another, each started in an effect after a draw, and between two of them there can be a moment
 * with none out: "one answered, none out" is not the end here. An effect runs when the page's clock gets to the next frame,
 * or when an answer (the item's, or the list's beside it) makes the page draw again. So this case moves the clock itself:
 * nothing of the page's is out and the page has taken every answer, then a second of the page's time is run through, and
 * if that started anything, the same again, until a second starts nothing. No number of reads is written down, and no
 * real time is waited for.
 */
async function landingReadsOver(page: Page, reads: ("ask" | "answer")[], out: { n: number }) {
  // Asked by the page and answered to the page: every answer that came before this one has been taken by then.
  const taken = () => page.evaluate((url) => fetch(url).then((r) => r.text()), `/v1/meta?taken=${Date.now()}`);
  for (let round = 0; round < 20; round++) {
    await expect.poll(() => (out.n ? `${out.n} out; the item's reads: ${reads.join(", ")}` : "none out")).toBe("none out");
    await taken();
    const n = reads.length;
    await page.clock.runFor(1000);
    await heardEveryRequest(page);
    if (reads.length === n && !out.n) return;
  }
  throw new Error(`the page keeps reading the item: ${reads.join(", ")}`);
}
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test.describe("QA #26: an analysis that lands shows without a reload", () => {
  test("QA #26: the open item shows its analysis when it lands — in place, about 15 seconds later, keeping the scroll position and an open choice", async ({ page, request, isMobile }) => {
    await page.clock.install();
    const out = requestsOut(page);
    // A short window, so that the item is longer than the screen and can be scrolled.
    await page.setViewportSize(isMobile ? { width: 412, height: 520 } : { width: 1280, height: 520 });
    await signIn(page, "/item/it_triaged");
    const item = page.locator('[data-open-item="it_triaged"]');
    await expect(item.locator("section", { hasText: "解读" }).last()).toContainText("还没解读");
    await expect(item.getByTestId("kept-for")).toBeEnabled();
    // A mark on the page that a reload would wipe, an open choice (the delete question), and a scroll position.
    await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
    await item.getByRole("button", { name: "删除" }).click();
    await expect(item.locator(".confirm")).toBeVisible();
    const scroller = isMobile ? "html" : '[data-testid="panel"]';
    const scrollTop = () => page.locator(scroller).evaluate((el) => (el === document.documentElement ? window.scrollY : el.scrollTop));
    await page.locator(scroller).evaluate((el) => (el === document.documentElement ? window.scrollTo(0, 99999) : (el.scrollTop = 99999)));
    const before = await scrollTop();
    expect(before).toBeGreaterThan(40);
    const reads = readsOf(page, "/v1/items/it_triaged");

    // The assistant hands the analysis in. Nothing is pressed.
    expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
    await page.clock.fastForward(5000);
    await expect(item).toContainText("还没解读");
    expect(reads).toEqual([]);
    await page.clock.fastForward(11000);
    await expect(item.locator(".summary")).toHaveText(SUMMARY);
    await expect(item).not.toContainText("还没解读");
    await expect(item.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
    // The same page: not reloaded, the delete question still open, still scrolled down.
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
    await expect(item.locator(".confirm")).toBeVisible();
    expect(await scrollTop()).toBeGreaterThanOrEqual(before);
    await expect(page).toHaveURL(/\/item\/it_triaged$/);
    if (!isMobile) {
      // Beside the list: the item's card says the analysis there as well. web#245: it does not move up into a group
      // of analyses any more; it says so where it stands, in its mark and its second line.
      const beside = page.getByTestId("split-list").locator('li.today-row[data-item="it_triaged"]');
      await expect(beside).toHaveAttribute("data-mark", "good_to_know");
      await expect(beside.locator(".tcard-about")).toHaveText(SUMMARY);
    }

    // Analysed: the page stops asking. Counted only from here: the reads this landing set off are not the minute that follows.
    await landingReadsOver(page, reads, out);
    const settled = reads.length;
    await page.clock.fastForward(60000);
    await heardEveryRequest(page);
    expect(reads.slice(settled)).toEqual([]);
  });

  test("QA #26: a waiting item is asked for only while the tab is visible, at once when the tab comes back, and no longer after 20 minutes", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page, "/item/it_saved");
    const item = page.locator('[data-open-item="it_saved"]');
    await expect(item).toContainText("还没解读");
    await page.waitForLoadState("networkidle");
    const asked = countItemRequests(page, "it_saved");
    // Visible: one quiet request per 15 seconds, and the page does not flicker into "loading".
    await page.clock.fastForward(15500);
    await expect.poll(() => asked.n).toBe(1);
    await expect(item.locator('[aria-busy="true"]')).toHaveCount(0);
    await page.clock.fastForward(15000);
    await expect.poll(() => asked.n).toBe(2);

    // Hidden: nothing is asked.
    await hide(page, true);
    await page.clock.fastForward(15000);
    await page.clock.fastForward(15000);
    await page.clock.fastForward(15000);
    expect(asked.n).toBe(2);
    // The analysis lands while the tab is hidden; coming back shows it at once, without waiting for the interval.
    expect((await request.post("/__test/analyse", { data: { item_id: "it_saved" } })).ok()).toBe(true);
    await hide(page, false);
    await expect(item.locator(".summary")).toHaveText(SUMMARY);
    expect(asked.n).toBeGreaterThanOrEqual(3);

    // Another item that nobody analyses: after 20 minutes the page stops asking on its own.
    await page.goto("/item/it_triaged");
    const other = page.locator('[data-open-item="it_triaged"]');
    await expect(other).toContainText("还没解读");
    await page.waitForLoadState("networkidle");
    const again = countItemRequests(page, "it_triaged");
    await page.clock.fastForward(15500);
    await expect.poll(() => again.n).toBe(1);
    await page.clock.fastForward("21:00");
    await page.waitForLoadState("networkidle");
    const settled = again.n;
    for (let i = 0; i < 4; i++) await page.clock.fastForward(15000);
    await heardEveryRequest(page);
    expect(again.n).toBe(settled);
    // Coming back to the tab still asks once.
    await hide(page, true);
    await hide(page, false);
    await expect.poll(() => again.n).toBe(settled + 1);
  });

  test("QA #26: a failed quiet request changes nothing on the page", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page, "/item/it_triaged");
    const item = page.locator('[data-open-item="it_triaged"]');
    await expect(item).toContainText("还没解读");
    await page.waitForLoadState("networkidle");
    await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items/it_triaged$" } });
    const failed = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items/it_triaged" && r.status() === 500);
    await page.clock.fastForward(15500);
    await failed;
    await expect(item.locator(".item-title")).toContainText("读书会备忘");
    await expect(item).toContainText("还没解读");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await page.locator(".said").count()).toBe(0);
    // The next one works again.
    await request.post("/__test/analyse", { data: { item_id: "it_triaged" } });
    await page.clock.fastForward(15000);
    await expect(item.locator(".summary")).toHaveText(SUMMARY);
  });

  test("QA #26: Today's card of a waiting item says its analysis when it lands, where it stands; what is typed in the inbox stays", async ({ page, request }) => {
    await page.clock.install();
    const reads = readsOf(page, "/v1/items");
    await signIn(page);
    // web#245: an item nobody has analysed is a card of the one list, marked "not analysed yet" (or "just in"); when
    // its analysis lands the card does not move up into a group of analyses, it changes its mark and its second line.
    const card = row(page, "it_triaged");
    const unanalysed = page.locator('.page.today li.today-row[data-mark="received"], .page.today li.today-row[data-mark="working"]');
    await expect(card).toHaveAttribute("data-mark", "received");
    await expect(card.getByTestId("mark")).toHaveText("已收到");
    await expect(unanalysed).toHaveCount(2);
    const before = await order(page);
    await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
    const inbox = page.locator(".inbox-box");
    await openInbox(page);
    await inbox.fill("写到一半的话");

    expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
    let round = reads.length;
    await page.clock.fastForward(15500);
    await expect(card.locator(".tcard-about")).toHaveText(SUMMARY);
    await landingReadOver(reads, round);
    await expect(card).toHaveAttribute("data-mark", "good_to_know");
    await expect(card.getByTestId("mark")).toHaveText("知道就行");
    await expect(unanalysed).toHaveCount(1);
    expect(await order(page)).toEqual(before);
    await expect(inbox).toHaveValue("写到一半的话");
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

    // With nothing waiting the list no longer asks.
    expect((await request.post("/__test/analyse", { data: { item_id: "it_saved" } })).ok()).toBe(true);
    round = reads.length;
    await page.clock.fastForward(15500);
    await expect(row(page, "it_saved")).toHaveAttribute("data-mark", "good_to_know");
    await expect(unanalysed).toHaveCount(0);
    // Counted only from here: the read this landing set off belongs to the round before, not to the minute that follows.
    await landingReadOver(reads, round);
    const rest = reads.length;
    for (let i = 0; i < 4; i++) await page.clock.fastForward(15000);
    await heardEveryRequest(page);
    expect(reads.slice(rest)).toEqual([]);
    await expect(inbox).toHaveValue("写到一半的话");
  });

  test("QA #26: the service worker's “refresh” message makes the open item ask again at once", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page, "/item/it_triaged");
    const item = page.locator('[data-open-item="it_triaged"]');
    await expect(item).toContainText("还没解读");
    await page.waitForLoadState("networkidle");
    expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
    // What public/sw.js posts to an open, focused page when a notification arrives.
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
    await expect(item.locator(".summary")).toHaveText(SUMMARY);
    await expect(item).not.toContainText("还没解读");
  });
});
