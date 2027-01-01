// The internal QA issues #7 to #16, one or more tests each, named after the issue.
// Since web#245 Today is one list of like cards (`li.today-row` > `a.tcard`), newest saved first, whatever was done
// with each: a marked card stays where it stands and says the mark. Nothing on the list is a button: the three actions
// and the way back are on the item a card opens (beside the list on a wide screen, a page of its own on a phone).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { aHandLater, credentialOf, FAKE, handledLast, openAgain, openInbox, pressCard, reset, saidSentence, saveControl, signIn, todayLink, wide, todayHeld, resetAtNoon, NOON } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const keptFor = (page: Page) => page.getByTestId("kept-for");
const analysedBy = (page: Page) => page.getByTestId("analysed-by");
const header = (page: Page) => page.locator("article header .quiet");
// Rule A6 (QA #94): the internal tag strings are never shown to the user.
const noRawTags = (page: Page) => expect(page.locator("article")).not.toContainText(/\b(assistant|expiry|source):/);
/** One card of Today's one list (web#245); the cards that were handled; the ones nobody has analysed yet. */
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
const handledRows = (page: Page) => page.locator(".page.today li.today-row[data-handled]");
const unanalysedRows = (page: Page) => page.locator('.page.today li.today-row[data-mark="received"], .page.today li.today-row[data-mark="working"]');
const listHead = (page: Page) => page.getByTestId("today-list-head");
/** The seed's seven items of today, newest saved first. */
const SEED = ["it_saved", "it_triaged", "it_worth", "it_queued", "it_know", "it_skip", "it_unavail"];
const order = (page: Page) => page.locator(".page.today li.today-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
/** Presses a card: the item opens (beside the list on a wide screen, as its own page on a phone). Gives the open item. */
async function open(page: Page, id: string) {
  await pressCard(page, await todayLink(page, id));
  await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
  return page.locator(`[data-open-item="${id}"]`);
}
const setTier = async (page: Page, request: APIRequestContext, tier: string) =>
  request.post("/__test/set-tier", { data: { tier }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });

test("QA #7: one retention control; what the user set survives triage; header and control always agree", async ({ page, request }) => {
  await signIn(page);
  await page.goto("/item/it_saved");
  // One control: the user's days, then "never" as the last choice. No separate button to mistake for "save".
  // Not sorted yet: nothing is decided (QA #32), and the choices are the user's days and "never".
  await expect(keptFor(page)).toHaveValue("");
  await expect(keptFor(page).locator("option")).toHaveText(["初筛时定", "7 天", "30 天", "90 天", "365 天", "收藏（不过期）"]);
  await expect(page.getByRole("button", { name: /收藏|Keep/ })).toHaveCount(0);

  // The user sets only who analyses it, before triage has run. One sentence says both values.
  await analysedBy(page).selectOption({ label: "阿读" });
  await expect(page.locator(".said")).toHaveText(/交给 阿读。 保留 30 天，到 .+ 删除。/);
  // Triage comes later and would have said the built-in assistant and 7 days: neither value moves.
  await request.post("/__test/triage", { data: { item_id: "it_saved", assistant_id: "as_builtin", expiry_days: 7 } });
  await page.reload();
  await expect(analysedBy(page)).toHaveValue("as_adu");
  await expect(keptFor(page)).toHaveValue("30");
  await expect(header(page)).toContainText("还剩 30 天");
  await noRawTags(page);

  // Never delete: said in one sentence; the header agrees.
  await keptFor(page).selectOption("never");
  await expect(page.locator(".said")).toHaveText("收藏了，不过期。");
  await expect(header(page)).toContainText("收藏了，不过期");
  await expect(keptFor(page)).toHaveValue("never");
  await noRawTags(page);

  // Choosing days on a kept item gives it an end date: the sentence names the days and the day.
  await keptFor(page).selectOption("90");
  await expect(page.locator(".said")).toHaveText(/^保留 90 天，到 .*\d+月\d+日 删除。$/);
  await expect(header(page)).toContainText("还剩 90 天");
  await expect(header(page)).not.toContainText("不过期");
  await expect(keptFor(page)).toHaveValue("90");
  await noRawTags(page);

  // It stays so after a reload.
  await page.reload();
  await expect(keptFor(page)).toHaveValue("90");
  await expect(header(page)).toContainText("还剩 90 天");
  await noRawTags(page);
});

test("QA #7: without the manage tier the button says what it does, never a bare Keep", async ({ page, request }) => {
  await resetAtNoon(request, page);
  await signIn(page);
  await setTier(page, request, "read");
  await page.goto("/item/it_worth");
  await expect(keptFor(page)).toHaveCount(0);
  await page.getByRole("button", { name: "收藏（不过期）", exact: true }).click();
  await expect(page.locator(".said")).toHaveText("收藏了，不过期。");
  await expect(header(page)).toContainText("收藏了，不过期");
  await page.getByRole("button", { name: "改回有期限", exact: true }).click();
  await expect(page.locator(".said")).toHaveText(/^保留 30 天，到 .+ 删除。$/);
  await expect(header(page)).toContainText("还剩 30 天");
});

test("QA #8: the item page always shows the current state, the way back and the other actions", async ({ page }) => {
  await signIn(page);
  await page.goto("/item/it_know");
  const state = page.getByTestId("item-state");
  const actions = page.locator("article .actions button");
  await expect(state).toHaveCount(0);
  await expect(actions).toHaveText(["不感兴趣", "看过了", "深挖"]);

  await actions.filter({ hasText: "看过了" }).click();
  await openAgain(page, "it_know");
  await expect(state).toContainText("看过了");
  await expect(actions).toHaveText(["不感兴趣", "深挖"]);
  // It can be changed from here.
  await aHandLater(page);
  await actions.filter({ hasText: "不感兴趣" }).click();
  await openAgain(page, "it_know");
  await expect(state).toContainText("不感兴趣");
  await expect(actions).toHaveText(["看过了", "深挖"]);
  await page.reload();
  await expect(state).toContainText("不感兴趣");
  await state.getByRole("button", { name: "撤销" }).click();
  await expect(state).toHaveCount(0);
  await expect(actions).toHaveText(["不感兴趣", "看过了", "深挖"]);

  // The deep-dive queue is a state too, with its own way back.
  // One press since web#286 (it opened a dialog with "Add to the deep-dive queue" in it), and the button stays, saying so.
  await actions.filter({ hasText: "深挖" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650).
  await openAgain(page, "it_know");
  await expect(state).toContainText("在深挖队列里");
  await expect(actions).toHaveText(["不感兴趣", "看过了"]);
  // In the queue the third one is a link to the item's entry there (it was a button that could not be pressed).
  await expect(page.locator('.actions [data-act="deep_dive"]')).toHaveText("已在深挖队列");
  await expect(page.locator('.actions [data-act="deep_dive"]')).toHaveAttribute("href", "/notes/queue?read=it_know");
  await state.getByRole("button", { name: "移出队列" }).click();
  await expect(page.locator(".said")).toContainText("已移出队列。");
  await expect(state).toHaveCount(0);

  // From Today: the card opens the item, and marking it there gives one sentence and Restore. The sentence names no
  // group (web#245); the item is under "handled" at the foot of the list once the page is come back to (web#368).
  await page.goto("/");
  // The list has been read (the seed's seven) before its order is written down.
  await expect(page.locator(".page.today li.today-row")).toHaveCount(7);
  const before = await order(page);
  const item = await open(page, "it_know");
  await item.locator(".actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  await expect(page.locator(".said button", { hasText: "撤销" })).toBeVisible();
  await page.goto("/");
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
  await expect(row(page, "it_know")).toHaveAttribute("data-handled", "");
  expect(before).toEqual(handledLast(SEED, "it_queued"));
  expect(await order(page)).toEqual(handledLast(SEED, "it_queued", "it_know"));
});

test("QA #9: Analysed by never offers None, and shows the current assistant from the first render", async ({ page }) => {
  await signIn(page);
  // The list of assistants arrives late: the control is already there with the current one.
  await page.route("**/v1/assistants", async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    await route.continue();
  });
  await page.goto("/item/it_worth");
  await expect(analysedBy(page)).toHaveValue("as_builtin");
  await expect(analysedBy(page).locator("option:checked")).toHaveText("内置助手");
  await expect(analysedBy(page)).toBeDisabled();
  // Then it holds every assistant that can analyse: no chat assistant, and no "None".
  await expect(analysedBy(page)).toBeEnabled();
  await expect(analysedBy(page).locator("option")).toHaveText(["内置助手", "阿读"]);

  // Before dispatch nobody has it: that is shown as a state that cannot be chosen.
  await page.goto("/item/it_saved");
  await expect(analysedBy(page)).toBeEnabled();
  await expect(analysedBy(page).locator("option")).toHaveText(["还没分派", "内置助手", "阿读"]);
  await expect(analysedBy(page).locator("option").first()).toBeDisabled();
  await expect(analysedBy(page).locator("option:checked")).toHaveText("还没分派");
  await analysedBy(page).selectOption({ label: "内置助手" });
  await expect(analysedBy(page).locator("option")).toHaveText(["内置助手", "阿读"]);
});

test("QA #10: handled analyses stay listed on Today, each saying how it was handled and restorable from its item; a calendar day with a digest opens it", async ({ page, request, isMobile }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetAtNoon(request, page);
  await signIn(page);
  // The seed has one item in the deep-dive queue.
  await expect(handledRows(page)).toHaveCount(1);
  await expect(listHead(page)).toHaveText("新的在前 · 还有 6 条");
  // web#368: what was handled is under one line at the foot of the list, shut until it is pressed. The marks are made
  // on the items the cards open.
  await (await open(page, "it_know")).locator(".actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  await page.goto("/");
  await (await open(page, "it_skip")).locator(".actions button", { hasText: "不感兴趣" }).click();
  await expect(page.locator(".said")).toContainText("标了不感兴趣。");
  await page.goto("/");
  await expect(handledRows(page)).toHaveCount(3);
  // Still seven on the page: four cards, and three under "handled", each part in the order of saving.
  await expect(listHead(page)).toHaveText("新的在前 · 还有 4 条");
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 3 条");
  expect(await order(page)).toEqual(handledLast(SEED, "it_queued", "it_know", "it_skip"));

  const line = row(page, "it_know");
  await expect(line).toHaveAttribute("data-handled", "");
  await expect(line.locator(".tdone-title")).toHaveText("十分钟看懂向量检索");
  await expect(line.getByTestId("mark")).toHaveText("你标的：看过了");
  await expect(row(page, "it_skip").getByTestId("mark")).toHaveText("你标的：不感兴趣");
  await expect(row(page, "it_queued").getByTestId("mark")).toHaveText("你标的：在深挖队列里");
  // A card opens the item, where the state can be changed and restored (web#245: the Restore button that stood on
  // the handled line is on the item now).
  await expect(line.locator("a")).toHaveAttribute("href", "/item/it_know");
  const item = await open(page, "it_know");
  await item.getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
  await expect(page.locator(".said")).toHaveText("已撤销。");
  await page.goto("/");
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
  await expect(row(page, "it_know")).not.toHaveAttribute("data-handled", "");
  await expect(handledRows(page)).toHaveCount(2);

  // It is still there after signing in afresh on a reload.
  await page.reload();
  await expect(handledRows(page)).toHaveCount(2);
  await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");

  // The calendar: a day that has a daily digest opens that day's digest.
  // On a wide screen the digest opens beside the month (QA #24); on a narrow one as its own page.
  await page.goto("/calendar");
  const day = page.locator(".cal-large a.cal-day.mark-digest_unread, .cal-large a.cal-day.mark-digest_read").last();
  const date = await day.getAttribute("data-day");
  await day.click();
  await expect(page).toHaveURL(new RegExp(isMobile ? `/digest/${date}$` : `/calendar\\?day=${date}$`));
  await expect(page.locator("article[data-day]")).toHaveAttribute("data-day", date!);
});

test("QA #11: every action gives one sentence, and counts follow at once; cumulative counts say so", async ({ page, isMobile }) => {
  await signIn(page);
  // No width has a status bar with counts (a phone since web#282, the rest since web#285): the list alone follows.
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(unanalysedRows(page)).toHaveCount(2);
  // web#368: the line above the list counts what is left to deal with: six of the seed's seven (one is in the
  // deep-dive queue). How many are handled is said by the line at the foot of the list.
  await expect(listHead(page)).toHaveText("新的在前 · 还有 6 条");
  await expect(handledRows(page)).toHaveCount(1);

  // Seen, and its restore, each say one sentence; the list follows: one more is handled, then one fewer, and the
  // count above goes with it. Both are pressed on the item the card opens.
  let item = await open(page, "it_know");
  await item.locator(".actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  // Beside the list (a wide screen) the list follows at once.
  if (!isMobile) await expect(handledRows(page)).toHaveCount(2);
  await page.goto("/");
  await expect(handledRows(page)).toHaveCount(2);
  await expect(listHead(page)).toHaveText("新的在前 · 还有 5 条");
  item = await open(page, "it_know");
  await item.getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
  await expect(page.locator(".said")).toHaveText("已撤销。");
  if (!isMobile) await expect(handledRows(page)).toHaveCount(1);
  await page.goto("/");
  await expect(handledRows(page)).toHaveCount(1);
  await expect(listHead(page)).toHaveText("新的在前 · 还有 6 条");

  // Delete: one sentence; the cards that wait and the list count drop at once.
  await page.goto("/item/it_triaged");
  await page.getByRole("button", { name: "删除" }).click();
  await page.locator(".confirm").getByRole("button", { name: "删除" }).click();
  await expect(page.locator(".said")).toHaveText("已删除。");
  await expect(page).toHaveURL(/\/$/);
  await expect(unanalysedRows(page)).toHaveCount(1);
  await expect(listHead(page)).toHaveText("新的在前 · 还有 5 条");

  // What a day counts is what was saved on it: the calendar states the rule in words.
  await page.goto("/calendar");
  await expect(page.locator(".calendar-page")).toContainText("之后删除条目，圆点和数字都不变。");
});

test("QA #12: a switch moves at once, shows it is waiting, and goes back with a reason when the core refuses", async ({ page, request }) => {
  await signIn(page, "/assistants/notify");
  const sw = page.getByRole("switch", { name: "通知" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await request.post("/__test/delay", { data: { ms: 1500 } });
  await sw.click();
  // At once: the new position, busy, not pressable. No old state in between.
  await expect(sw).toHaveAttribute("aria-checked", "false", { timeout: 700 });
  await expect(sw).toHaveAttribute("aria-busy", "true", { timeout: 700 });
  await expect(sw).toBeDisabled();
  await expect(sw).toHaveAttribute("aria-busy", "false");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".said")).toHaveText("通知已关闭。");

  // Refused: it goes back to where it was and one sentence says why.
  await request.post("/__test/fail-next", { data: { method: "PATCH", path: "^/v1/settings$" } });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true", { timeout: 700 });
  await expect(page.locator(".said.bad")).toBeVisible();
  await expect(sw).toHaveAttribute("aria-busy", "false");
  await expect(sw).toHaveAttribute("aria-checked", "false");

  // The calendar image address switch behaves the same way.
  await page.goto("/assistants/calendar");
  const image = page.getByRole("switch", { name: "图片地址" });
  await image.click();
  await expect(image).toHaveAttribute("aria-checked", "true", { timeout: 700 });
  await expect(image).toHaveAttribute("aria-busy", "true", { timeout: 700 });
  await expect(page.getByTestId("calendar-address")).toBeVisible();
  await expect(image).toHaveAttribute("aria-busy", "false");
});

test("QA #12: a verdict action shows and says its result at once, and is taken back when the core refuses", async ({ page, request, isMobile }) => {
  await signIn(page);
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
  // web#245: the action is pressed on the item the card opens; the item shows the new state at once, and so does
  // the card beside it on a wide screen (before, the card left the list at once).
  let item = await open(page, "it_know");
  await expect(item.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  await request.post("/__test/delay", { data: { ms: 1500 } });
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items/it_know/signal");
  await item.locator(".actions button", { hasText: "看过了" }).click();
  if (!wide(page)) await expect(item.getByTestId("item-state")).toContainText("看过了", { timeout: 700 });
  await expect(page.locator(".said")).toContainText("标了看过了。", { timeout: 700 });
  if (!isMobile) await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen", { timeout: 700 });
  // web#285: on a wide screen the column has moved on to the next one; the marked item says its state when opened again.
  await openAgain(page, "it_know");
  await expect(item.getByTestId("item-state")).toContainText("看过了");
  await request.post("/__test/delay", { data: { ms: 0 } });
  // The core's slow answer is waited for before the page is left, so the mark is not lost on the way.
  await answered;

  await page.goto("/");
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
  item = await open(page, "it_skip");
  await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_skip/signal$" } });
  await item.locator(".actions button", { hasText: "不感兴趣" }).click();
  await expect(page.locator(".said.bad")).toBeVisible();
  // Taken back: the item has no state again and all three actions, and its card says its verdict as before.
  await expect(item.getByTestId("item-state")).toHaveCount(0);
  await expect(item.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  await page.goto("/");
  await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "skippable");
  await expect(row(page, "it_skip")).not.toHaveAttribute("data-handled", "");

  // A select that waits on the core is busy and not pressable until the answer.
  await page.goto("/item/it_worth");
  await expect(keptFor(page)).toBeEnabled();
  await request.post("/__test/delay", { data: { ms: 1500 } });
  await keptFor(page).selectOption("90");
  await expect(keptFor(page)).toHaveAttribute("aria-busy", "true", { timeout: 700 });
  await expect(keptFor(page)).toBeDisabled();
  await expect(page.locator(".said")).toContainText("保留 90 天");
  await expect(keptFor(page)).toBeEnabled();
});

// QA #13 was about the dialog "Deep dive" opened: with no assistant for deep reads or deep dives it said what queueing
// does and hid "Go now". The dialog is gone (web#286): one press queues, and what an entry waits for is said on its own
// page, with one place to go.
test("QA #13: with no assistant for deep reads or deep dives, one press still queues; the entry says nobody will read it first, and where to go", async ({ page, request }) => {
  await reset(request, { no_deep: true });
  await signIn(page);
  // web#245: "deep dive" is pressed on the item the card opens.
  await (await open(page, "it_worth")).locator(".actions button", { hasText: "深挖" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".said")).toContainText("已加入深挖队列。");
  await page.goto("/notes/queue");
  const card = page.locator('.queue-item[data-item="it_worth"]');
  await expect(card).toHaveAttribute("data-state", "none");
  await expect(card.getByTestId("mark")).toHaveText("还没人读");
  // Nothing claims a deep read will happen.
  await page.goto("/notes/queue?read=it_worth");
  const entry = page.getByTestId("queue-entry");
  await expect(entry.getByTestId("entry-said")).toHaveText("还没有助手会替你先读这一条。现在就可以自己聊。");
  await expect(entry).not.toContainText("下次来时");
  await expect(entry.getByTestId("entry-chat")).toBeVisible();
  await expect(entry.getByTestId("entry-connect")).toHaveAttribute("href", "/assistants/connect");
  await expect(entry.getByTestId("entry-elsewhere")).toHaveCount(0);

  // A device without the manage tier is not sent to a page it cannot open.
  await setTier(page, request, "read");
  await page.goto("/notes/queue?read=it_worth");
  await expect(entry.getByTestId("entry-chat")).toBeVisible();
  await expect(entry.getByTestId("entry-connect")).toHaveCount(0);
});

test("QA #13: with assistants for both, the entry says the assistant reads it first, and the way elsewhere is there", async ({ page }) => {
  await signIn(page);
  // web#245: "deep dive" is pressed on the item the card opens.
  await (await open(page, "it_worth")).locator(".actions button", { hasText: "深挖" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".said")).toContainText("已加入深挖队列。");
  await page.goto("/notes/queue?read=it_worth");
  const entry = page.getByTestId("queue-entry");
  await expect(entry.getByTestId("entry-said")).toContainText("它下次来时会先读");
  await expect(entry.getByTestId("entry-elsewhere")).toHaveText("复制开场白，去别的助手那边聊");
  await expect(entry.getByTestId("entry-connect")).toHaveCount(0);
});

test("QA #14: a product that is not verified has no tab, only one line that names it", async ({ page }) => {
  await signIn(page, "/assistants/connect");
  await expect(page.getByRole("tab")).toHaveText(["Claude", "ChatGPT", "Gemini", "自己部署的 agent"]);
  await expect(page.getByRole("tab", { name: "Muse" })).toHaveCount(0);
  await expect(page.getByTestId("not-verified")).toHaveText("另外这些产品还没验证过接入步骤，所以没有列出：Muse。");
  // Every tab that is there has real steps.
  for (const name of ["Claude", "ChatGPT", "Gemini", "自己部署的 agent"]) {
    await page.getByRole("tab", { name }).click();
    expect(await page.locator(".guide-steps li").count()).toBeGreaterThanOrEqual(3);
  }
});

test("QA #15: the calendar pages by month with the month named, digest days open, and a day says its date", async ({ page, request, isMobile }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetAtNoon(request, page);
  await signIn(page, "/calendar");
  const nav = page.locator(".month-nav");
  const month = (await page.locator("[data-month]").getAttribute("data-month"))!;
  const [y, m] = month.split("-").map(Number);
  await expect(nav.locator("h1")).toHaveText(`${y}年${m}月`);
  // This month: there is no later month, and the control says so instead of vanishing.
  await expect(nav.locator('[rel="next"], [aria-disabled="true"]').last()).toHaveAttribute("aria-disabled", "true");
  await expect(nav.locator('[aria-disabled="true"]')).toHaveAttribute("title", "没有更晚的月份");

  // Today is named without pointing at anything.
  const readout = page.getByTestId("cal-readout");
  await expect(readout).toContainText("今天，");
  // Any day says its date on hover or focus.
  const first = page.locator(".cal-large .cal-day").first();
  if (isMobile) await first.focus();
  else await first.hover();
  await expect(readout).toHaveText(new RegExp(`^${m}月1日: `));
  await expect(first).toHaveAttribute("title", new RegExp(`^${m}月1日: `));

  // A day with a daily digest can be pressed, and its label carries the date. On a wide screen
  // (QA #24) every day can be chosen and shows beside the month, so the label is the day itself.
  const day = page.locator(".cal-large a.cal-day.mark-digest_unread, .cal-large a.cal-day.mark-digest_read").last();
  const date = (await day.getAttribute("data-day"))!;
  await expect(day).toHaveAttribute("aria-label", new RegExp(`${Number(date.slice(5, 7))}月${Number(date.slice(8))}日${isMobile ? ".*打开这天的每日摘要" : ": 有每日摘要|: 每日摘要读了"}`));

  // By design the grid is dots only: seven to a row by date, no weekday columns, no printed numbers.
  await expect(page.locator(".cal-large")).toHaveText("");
  const xs = await page.locator(".cal-large .cal-day").evaluateAll((els) => els.slice(0, 8).map((e) => Math.round(e.getBoundingClientRect().left)));
  if (xs.length === 8) expect(xs[7]).toBe(xs[0]);

  // Previous month, and back.
  await nav.getByRole("link", { name: /上个月/ }).click();
  await expect(page.locator("[data-month]")).not.toHaveAttribute("data-month", month);
  const prev = m === 1 ? `${y - 1}年12月` : `${y}年${m - 1}月`;
  await expect(nav.locator("h1")).toHaveText(prev);
  await nav.getByRole("link", { name: /下个月/ }).click();
  await expect(page.locator("[data-month]")).toHaveAttribute("data-month", month);

  await day.click();
  await expect(page).toHaveURL(new RegExp(isMobile ? `/digest/${date}$` : `/calendar/${month}\\?day=${date}$`));
});

test("QA #16: with no daily digest the page says when one comes, what it needs, how today stands, and where to read meanwhile", async ({ page, request }) => {
  await reset(request, { empty: true, no_digest_reason: "not_yet_time" });
  // No digest at all: what a digest will be, and when (ticket 904; the rules and the zone's name are not here).
  await signIn(page, "/digest");
  await expect(page.getByTestId("digest-none")).toHaveText("还没有每日摘要。");
  await expect(page.getByTestId("digest-why")).toHaveText("存进来的东西解读好以后，当天 21:00 以后会有第一份：一段总结、值得细看的几条，和一个睡前的问题。");
  expect(await page.locator("body").innerText()).not.toMatch(/Asia\/Shanghai|至多一份/);
  await expect(page.getByTestId("digest-empty").getByRole("link", { name: "去「今天」看看" })).toHaveAttribute("href", "/");
  // Today's own day says how today stands.
  await page.goto(`/digest/${await todayHeld(page)}`);
  await expect(page.getByTestId("digest-none")).toHaveText("今天的每日摘要还没写。");
  await expect(page.getByTestId("digest-why")).toHaveText("每天 21:00 以后写。今天还没有解读好的条目。");
  // Nothing is made on demand: no button here, only the way to today's analyses.
  await expect(page.getByTestId("digest-empty").locator("button")).toHaveCount(0);
  await expect(page.getByTestId("digest-empty").getByRole("link", { name: "去「今天」看今天的解读" })).toHaveAttribute("href", "/");

  // The count is the current one.
  await page.goto("/");
  await expect(saveControl(page)).toBeVisible();
  await openInbox(page);
  await page.locator(".inbox-box").fill("https://example.com/for-tonight");
  await page.getByTestId("inbox-save").click();
  // The notice says what was saved, a link by its host (web#283 on a phone, every width since web#285).
  await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
  await request.post("/__test/analyse", { data: {} });
  await page.goto(`/digest/${await todayHeld(page)}`);
  await expect(page.getByTestId("digest-why")).toHaveText("每天 21:00 以后写。今天到现在解读好了 1 条。");
  await expect(page.getByTestId("digest-empty").getByRole("link", { name: "去「今天」看这 1 条" })).toHaveAttribute("href", "/");
});

test("QA #16: each reason has its own sentence, and earlier digests can be reached from the empty state", async ({ page, request }) => {
  await resetAtNoon(request, page, { empty: true, no_digest_reason: "no_assistant" });
  await signIn(page, `/digest/${await todayHeld(page)}`);
  await expect(page.getByTestId("digest-why")).toContainText("还没有指定写每日摘要的助手");
  await expect(page.getByTestId("digest-empty").getByRole("link", { name: "去设置" })).toHaveAttribute("href", "/assistants");

  await reset(request, { now: NOON, empty: true, no_digest_reason: "nothing_analysed" });
  await signIn(page, `/digest/${await todayHeld(page)}`);
  await expect(page.getByTestId("digest-why")).toHaveText("今天没有解读好的条目，所以今晚不写。");

  // A day without a digest, while earlier ones exist: the way to the latest one is there.
  await reset(request, { now: NOON, no_digest_reason: "waiting_for_assistant" });
  await signIn(page, "/digest/2020-01-01");
  await expect(page.getByTestId("digest-none")).toHaveText("这一天没有每日摘要。");
  // A day of the past says why a day may have none, not how today stands (ticket 904).
  await expect(page.getByTestId("digest-why")).toHaveText("不是每天都有。那天有解读好的条目，晚上才会写一份。");
  await page.getByTestId("digest-empty").getByRole("link", { name: /看最近的一份/ }).click();
  await expect(page.locator("article[data-day]")).toBeVisible();
});
