// W2: Today, the one line under its title and the item behind each of its cards.
// Since web#245 Today is one list of like cards (`li.today-row` > `a.tcard`), newest saved first, whatever was done
// with each: three lines (title; summary or address; mark, site, time of saving). Nothing on the list is a button:
// the four fields of an analysis, the three actions and the way back are on the item's own page, which a card opens
// (beside the list on a wide screen, as a page of its own on a phone).
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, state, openInbox, pressCard, listColumn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

/** One card of Today's one list (web#245). */
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
/** The ids of the cards, in the order of the page: the cards, then what is under "handled" (web#368), each newest first. */
const order = (page: Page) => page.locator(".page.today li.today-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
/** The seed's seven items of today, newest saved first. */
const SEED = ["it_saved", "it_triaged", "it_worth", "it_queued", "it_know", "it_skip", "it_unavail"];
/** The page's order with `handled` under the line (web#368): what was not dealt with first, then those, each as saved. */
const withHandled = (...handled: string[]) => [...SEED.filter((id) => !handled.includes(id)), ...SEED.filter((id) => handled.includes(id))];
/** Presses a card: the item opens (beside the list on a wide screen, as its own page on a phone). Gives the open item. */
async function open(page: Page, id: string) {
  await pressCard(page, row(page, id).locator("a.tcard"));
  await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
  return page.locator(`[data-open-item="${id}"]`);
}

test("W2: no status bar and one line under the title, one list of like cards newest first, the four fields and three actions on the item's page, the calendar's icon", async ({ page, request }) => {
  // Today's digest is not due yet, whatever the hour of the run: from 21:00 in Asia/Shanghai the fake would say it is
  // due and missing, and that sentence stands in place of the line about the unread one.
  await reset(request, { no_digest_reason: "not_yet_time" });
  await signIn(page);
  // No screen has a status bar (web#282 a phone, web#285 every other width). Under the title there is one line, only
  // when there is something to say: with the seed, that a daily digest is unread. Nothing is wrong with the assistants,
  // so nothing says so.
  await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
  await expect(page.locator(".status, .status-mark, .status-pop")).toHaveCount(0);
  const line = page.locator(".page-head").getByTestId("today-line");
  await expect(line).toHaveCount(1);
  await expect(line).toHaveAttribute("data-line", "digest");
  await expect(line.locator(".today-line-text")).toHaveText(/^新的每日摘要出了，共 \d+ 条$/);
  await expect(page.getByTestId("today-no-digest")).toHaveCount(0);
  await expect(page.getByTestId("nav-trouble")).toHaveCount(0);

  // An analysis on the list (web#245): its verdict is the card's mark, its summary the second line, its site beside the mark.
  const card = row(page, "it_worth");
  await expect(card).toHaveAttribute("data-mark", "worth_deep_dive");
  await expect(card.getByTestId("mark")).toHaveText("值得深挖");
  await expect(card.locator(".tcard-about")).toHaveText("用租约解决任务队列里「一份活两个人做」的问题，给出了三条可照做的规则。");
  await expect(card.locator(".tcard-where")).toHaveText("blog.example.dev");
  // The raw address is not shown.
  await expect(card).not.toContainText("http");
  // web#245: nothing on the list is a button, and the card has no "original" link; both are on the item (below).
  // The one thing to press beside the cards is the line that holds what was dealt with (web#368).
  await expect(page.locator('.page.today [data-part="list"] ul.today-list button')).toHaveCount(0);
  await expect(page.locator('.page.today [data-part="list"] button')).toHaveCount(1);

  // Content that could not be fetched is said plainly, by the card's mark.
  const missing = row(page, "it_unavail");
  await expect(missing).toHaveAttribute("data-mark", "unreadable");
  await expect(missing.getByTestId("mark")).toHaveText("没能解读");

  // The order is the moment of saving alone, newest first (web#245; before it, what nobody had analysed came first,
  // web#139). What was dealt with is under one line at the foot of the list again (web#368): the item in the deep-dive
  // queue is there, and the head counts what is left.
  expect(await order(page)).toEqual(withHandled("it_queued"));
  await expect(page.getByTestId("today-list-head")).toHaveText("新的在前 · 还有 6 条");
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 1 条");
  await expect(row(page, "it_queued")).toHaveAttribute("data-handled", "");
  await expect(row(page, "it_queued")).toBeHidden();
  await expect(row(page, "it_queued").getByTestId("mark")).toHaveText("你标的：在深挖队列里");
  // What nobody has analysed yet says so in its mark, and names no assistant: that is on the item's own page.
  const waiting = row(page, "it_triaged");
  await expect(waiting).toHaveAttribute("data-mark", "received");
  await expect(waiting.getByTestId("mark")).toHaveText("已收到");
  await expect(waiting).not.toContainText("阿读");
  await expect(row(page, "it_saved")).toBeVisible();
  await expect(row(page, "it_saved").getByTestId("mark")).toHaveText("已收到");
  // web#245: an unanalysed item is a card like any other, so "lighter: a row with no card behind it" is gone, and
  // the days left are on the card only when fewer than three are left (`e2e/web-245.spec.ts`), not "30 days left".

  // The way to the month is an icon at the top right, at every width (web#282, web#285): the faint month is gone.
  const cal = page.locator("a.today-cal.today-cal-icon");
  await expect(cal).toBeVisible();
  await expect(cal.locator("svg")).toBeVisible();
  await expect(page.locator(".today-cal .cal-day")).toHaveCount(0);
  const box = (await cal.boundingBox())!;
  // web#285: on a wide screen that is the top right of the list's column, not of the window.
  const column = (await listColumn(page).boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(column.x + column.width / 2);
  expect(box.y).toBeLessThan(120);

  // The card opens the item, where the analysis is whole: four fields in their order, at most three points, the
  // related hint, the three actions and the original.
  const item = await open(page, "it_worth");
  await expect(item.locator("dt")).toHaveText(["内容概述", "关键事实", "要点", "判定"]);
  expect(await item.locator(".points li").count()).toBeLessThanOrEqual(3);
  await expect(item.locator("dl.fields .state")).toContainText("值得深挖");
  await expect(item.locator(".related")).toContainText("关联提示");
  // QA #52: the label and its text are two lines, never run together.
  expect(await item.locator(".related").innerText()).toMatch(/^关联提示\n+\S/);
  await expect(item.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  await expect(item.locator("details.original > summary")).toHaveText("原文");
  await expect(item.locator("details.original a.link")).toHaveAttribute("href", /^https?:\/\//);

  // The item that could not be fetched says so in one sentence, with no points and no verdict.
  await page.goto("/");
  const unread = await open(page, "it_unavail");
  await expect(unread.locator("section.read")).toContainText("没取到内容");
  await expect(unread.locator("dt")).toHaveCount(0);
});

test("W2: the three actions, each said in one sentence and restorable", async ({ page, isMobile }) => {
  await signIn(page);
  // web#245: the three actions are on the item, not on the card. A marked card stays where it stands and says the
  // mark; the sentence is the plain one and names no group (there is none on Today any more).
  let item = await open(page, "it_know");
  await item.locator(".actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  expect(await page.locator(".said").getByTestId("said-place").count()).toBe(0);
  // Beside the list (a wide screen) the card follows at once.
  if (!isMobile) await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
  await page.locator(".said button", { hasText: "撤销" }).click();
  await expect(item.getByTestId("item-state")).toHaveCount(0);
  await page.goto("/");
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
  await expect(row(page, "it_know")).not.toHaveAttribute("data-handled", "");

  item = await open(page, "it_skip");
  await item.locator(".actions button", { hasText: "不感兴趣" }).click();
  await expect(page.locator(".said")).toContainText("标了不感兴趣。");
  await page.goto("/");
  await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");
  await expect(row(page, "it_skip")).toHaveAttribute("data-handled", "");
  // The marked one is under "handled" (web#368); the one taken back is where it was.
  expect(await order(page)).toEqual(withHandled("it_queued", "it_skip"));
});

test("W2: when everything is handled the page says so where the cards were, above the line that holds the handled one", async ({ page, request }) => {
  await reset(request, { empty: true });
  await signIn(page);
  // A new account with nothing saved is shown how a day goes (QA #79), in words only.
  await expect(page.getByTestId("start")).toBeVisible();
  await expect(page.getByTestId("today-empty")).toHaveCount(0);
  await expect(page.locator(".page.today li.today-row")).toHaveCount(0);
  await expect(page.locator(".page img, .page svg.illustration")).toHaveCount(0);

  await openInbox(page);
  await page.locator(".inbox-box").fill("https://example.com/one-thing");
  await page.getByTestId("inbox-save").click();
  // The notice says what was saved, a link by its host (web#283, web#285).
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  const saved = page.locator(".page.today li.today-row");
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveAttribute("data-mark", "received");
  await request.post("/__test/analyse", { data: {} });
  await page.reload();
  await expect(saved).toHaveAttribute("data-mark", "good_to_know");
  // web#245: "seen" is pressed on the item the card opens.
  await pressCard(page, saved.locator("a.tcard"));
  await page.locator("[data-open-item] .actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  await page.goto("/");
  await expect(page.getByTestId("today-caught-up").locator("h2")).toHaveText("都清空了。");
  await expect(page.getByTestId("today-caught-up-sum")).toHaveText("存进来 1 条。");
  // The handled item is still on the page, under the line below the sentence (web#368).
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 1 条");
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveAttribute("data-handled", "");
});

test("W2: with no assistant working one line under the title says so, and the settings' entry carries the red mark", async ({ page, request }) => {
  await reset(request, { no_assistants: true });
  await signIn(page);
  // No screen has a status bar (web#282, web#285): one row under the title says it, and the settings' entry carries the mark.
  await expect(page.getByTestId("today-line")).toHaveAttribute("data-line", "trouble");
  await expect(page.getByTestId("today-line")).toContainText("现在没有助手在干活");
  await expect(page.getByTestId("nav-trouble")).toBeVisible();
  await expect(page.locator(".status")).toHaveCount(0);
  // One line at a time: why there is no digest is not said beside it, and nothing says "no assistant came" (QA #29).
  await expect(page.getByTestId("today-line")).toHaveCount(1);
  await expect(page.getByTestId("today-no-digest")).toHaveCount(0);
  await expect(page.locator(".page-head")).not.toContainText(/没有助手来|助手还没来/);
});

// web#286: "deep dive" is one press that queues (it opened a dialog: "Add to the deep-dive queue", or "Start a deep
// dive" with a choice of assistant). The opening line for another assistant is on the queue entry's page, second.
test("deep dive: one press adds to the queue; the opening line for another assistant, with a choice of assistant, is on the entry's page", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  // web#245: "deep dive" is pressed on the item the card opens.
  const item = await open(page, "it_worth");
  await item.locator(".actions button", { hasText: "深挖" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".said")).toContainText("已加入深挖队列。");
  // It says it is in the queue, and is under "handled" (web#368).
  await page.goto("/");
  await expect(row(page, "it_worth")).toHaveAttribute("data-mark", "queued");
  expect(await order(page)).toEqual(withHandled("it_worth", "it_queued"));
  await page.goto("/notes/queue");
  await expect(page.locator('.queue-item[data-item="it_worth"]')).toBeVisible();

  await page.goto("/notes/queue?read=it_worth");
  await page.getByTestId("entry-elsewhere").click();
  const sheet = page.getByTestId("dive-elsewhere");
  await expect(sheet.getByRole("radio")).toHaveCount(2);
  // The default deep-dive assistant is chosen already; it can be changed.
  await expect(sheet.locator("label.option", { hasText: "阿深" }).getByRole("radio")).toBeChecked();
  const line = sheet.getByTestId("opening-line");
  await expect(line).toContainText("深挖这一条：");
  await sheet.getByTestId("opening-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await line.innerText());
  await expect(sheet.getByRole("link", { name: "打开 阿深" })).toHaveAttribute("href", /^https:\/\/chat\.example\.com\//);
});

test("opening an item: original, analysis; manage can change who and how long, and delete", async ({ page, request }) => {
  await signIn(page);
  await pressCard(page, page.locator('[data-item="it_triaged"] a').first());
  await expect(page).toHaveURL(/\/item\/it_triaged$/);
  // No tag strings (A6, QA #94); the two controls below are how the user sees them.
  await expect(page.locator("[data-open-item]")).not.toContainText(/\b(assistant|expiry|source):/);
  await expect(page.locator("section", { hasText: "解读" }).last()).toContainText("还没解读");

  // One control for how long it is kept: the days, and "never" as its last choice.
  const kept = page.locator("label", { hasText: "保留多久" }).locator("select");
  await expect(kept).toHaveValue("30");
  await kept.selectOption("90");
  await expect(page.locator(".said")).toContainText("保留 90 天");
  await expect(page.locator("label", { hasText: "交给哪个助手" }).locator("select")).toBeVisible();
  await kept.selectOption("never");
  await expect(page.locator("header .quiet")).toContainText("收藏了，不过期");
  await kept.selectOption("30");
  await expect(page.locator("header .quiet")).toContainText("还剩 30 天");

  const before = (await state(request)).counts.items;
  await page.getByRole("button", { name: "删除" }).click();
  await expect(page.locator(".confirm")).toContainText("不能恢复");
  await page.locator(".confirm").getByRole("button", { name: "删除" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-item="it_triaged"]')).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(before - 1);
});

test("no status bar: other pages say nothing of the assistants at their title, at any width", async ({ page }) => {
  await signIn(page, "/notes");
  // The status bar is gone from every screen (web#282 a phone, web#285 the others), and nothing opens one; the line
  // under the title is Today's alone.
  await expect(page.locator(".page-head h1")).toBeVisible();
  await expect(page.locator(".status, .status-mark, .status-pop")).toHaveCount(0);
  await expect(page.locator(".page-head > *")).toHaveCount(1);
  await expect(page.getByTestId("today-line")).toHaveCount(0);
  await expect(page.getByTestId("today-no-digest")).toHaveCount(0);
});
