// One notification of a kind (cto, 2026-12-07), the page's side.
//
// A notification about analyses says how many there are, and a notification about what could not be read says how many
// of those there are. So what could not be read is not counted among the analyses. On the item's page "could not be
// read" is said once, not twice one above the other, and an item that is still waiting carries a short word for it,
// not the whole sentence.
//
// When these cases were written Today had a part of its own for what could not be read, below the analyses, with a
// heading that said its number, and the notification led to that heading. Since web#245 Today is one list of like
// cards, newest saved first: there is no part and no heading. A card whose item could not be read says so in its mark
// (`data-mark="unreadable"`, 「没能解读」 on this page, web#245 c7515332768), where it stands by its time of saving; once the user has handled it the mark
// says what was done with it instead (ruled in web#245). The numbers are still there to hold: the cards that carry the
// mark are as many as the notification says, the column beside the list still counts the analyses without them, and
// the notification leads to the newest such card. The three actions are on the item's own page.
//
// The sieve itself is in tests/today-groups.test.ts, the worker's side (what is shown, and the address a press opens)
// in tests/sw-push.test.ts. Here: what the page draws. The fake still says the sentence of the contract copy this
// repository holds ("没取到内容"); the core's new sentence comes with the contract copy, and nothing here is written
// against either wording except where a case hands in a sentence of its own.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const NEW_SENTENCE = { zh: "没读出来，存下的还在。", en: "Couldn't read it. Still saved." } as const;
/** The assistant hands the item back as one it could not read, with the sentence the core writes for that. */
const unreadable = async (request: APIRequestContext, item_id: string, sentence: string = NEW_SENTENCE.zh) =>
  expect((await request.post("/__test/analyse", { data: { item_id, unavailable: sentence } })).ok()).toBe(true);
/** The item's content could not be fetched; nobody has analysed it yet. */
const notFetched = async (request: APIRequestContext, item_id: string) =>
  expect((await request.post("/__test/video", { data: { item_id, content_unavailable: true } })).ok()).toBe(true);
/** Deleted, as the user would from the item's page. */
async function remove(page: Page, request: APIRequestContext, ...ids: string[]) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  for (const id of ids) expect((await request.delete(`/v1/items/${id}`, { headers })).ok(), id).toBe(true);
}
const list = (page: Page) => page.locator('.page.today [data-part="list"]');
const cards = (page: Page) => list(page).locator("li.today-row");
const card = (page: Page, id: string) => list(page).locator(`li.today-row[data-item="${id}"]`);
const ids = (page: Page) => cards(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
const markOf = (c: Locator) => c.getByTestId("mark");
/** The cards that say "could not be read": what was the part of its own before web#245. Newest first, as the list is. */
const unread = (page: Page) => list(page).locator('li.today-row[data-mark="unreadable"]');
/** The cards of analyses that say something and that nobody handled: what a notification about analyses counts. */
const analysed = (page: Page) => list(page).locator('li.today-row:not([data-handled]):is([data-mark="worth_deep_dive"], [data-mark="good_to_know"], [data-mark="skippable"])');
/** The number of analyses in the column beside the list (a wide screen), counted with the same sieve as before. */
const counted = (page: Page) => page.getByTestId("today-counts").locator('[data-stat="analyses"] .stat-n');
/**
 * One of the three actions, pressed where they are since web#245: on the item's own page (beside Today on a wide
 * screen). Returns once the core has answered, so that Today can be opened and reads what the core has.
 */
async function press(page: Page, id: string, name: string) {
  await page.goto(`/item/${id}`);
  const answered = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/v1/items/${id}/signal`);
  await page.locator(".actionbar .actions").getByRole("button", { name, exact: true }).click();
  await answered;
}
const top = async (l: Locator) => (await l.boundingBox())!.y;
const times = (text: string, word: string) => text.split(word).length - 1;
/** The page that the worker tells where to go after a press on a notification (`public/sw.js`, `src/main.tsx`). */
const pressed = (page: Page, url: string) =>
  page.evaluate((to) => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "open", url: to } })), url);
/** The page comes back to the front: a list with something waiting asks the core again. */
const comesBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

test("Today: what could not be read is a card of the one list that says so in its mark, and is not counted among the analyses", async ({ page, request, isMobile }) => {
  await signIn(page);
  // The seed: three analyses that say something, one that could not be read, two items nobody has analysed, one in the queue.
  const order = ["it_saved", "it_triaged", "it_worth", "it_queued", "it_know", "it_skip", "it_unavail"];
  await expect(page.getByTestId("today-list-head")).toHaveText("新的在前 · 共 7 条");
  expect(await ids(page)).toEqual(order);
  await expect(analysed(page)).toHaveCount(3);
  await expect(unread(page)).toHaveCount(1);
  // web#245: there is no part of its own and no heading with a number any more ("没读出来 · 1 条"). The card says it.
  await expect(page.locator('[data-part="unreadable"]')).toHaveCount(0);
  const unavail = card(page, "it_unavail");
  await expect(unavail).toHaveAttribute("data-mark", "unreadable");
  await expect(markOf(unavail)).toHaveText("没能解读");
  // A card like any other: its second line is the address (the sentence would be the same on every such card), and
  // nothing on it is pressed but the card itself.
  await expect(unavail.locator(".tcard-about")).toHaveText("example.org/members/only");
  await expect(unavail).not.toContainText("没取到内容");
  await expect(list(page).locator("button")).toHaveCount(0);
  // It stands where its time of saving puts it (the oldest of the seed, so last), not in a group below the analyses.
  // The column beside the list counts the analyses with the same sieve: the one that could not be read is not among them.
  if (!isMobile) await expect(counted(page)).toHaveText("3");
  // The item's page is the same as an analysis's: the one sentence the analysis says, no field, and the three actions.
  await page.goto("/item/it_unavail");
  await expect(page.locator("section.read .summary")).toHaveText("没取到内容");
  await expect(page.locator("section.read dt")).toHaveCount(0);
  await expect(page.locator(".actionbar .actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);

  // A second one could not be read: its card says so too, and the analyses' number does not move.
  await unreadable(request, "it_saved");
  await page.goto("/");
  await expect(unread(page)).toHaveCount(2);
  await expect(card(page, "it_saved")).toHaveAttribute("data-mark", "unreadable");
  await expect(markOf(card(page, "it_saved"))).toHaveText("没能解读");
  await expect(analysed(page)).toHaveCount(3);
  // One item is left that nobody has analysed, and the list is as long and in the same order as before.
  await expect(list(page).locator('li.today-row:is([data-mark="working"], [data-mark="received"])')).toHaveCount(1);
  expect(await ids(page)).toEqual(order);
  if (!isMobile) await expect(counted(page)).toHaveText("3");
  // The sentence the core wrote for it is said on the item's page, as it was on the old card.
  await page.goto("/item/it_saved");
  await expect(page.locator("section.read .summary")).toHaveText(NEW_SENTENCE.zh);

  // Marked seen, it is handled like any analysed item. The sentence names no group (web#245: Today has none), the
  // card stays where it is and says what was done with it, not "could not be read" (ruled in web#245), and the number
  // of cards that say so follows.
  await press(page, "it_unavail", "看过了");
  await expect(page.locator(".said")).toContainText("标了看过了。");
  await expect(page.locator(".said")).not.toContainText("今天处理过的");
  await expect(page.locator(".said").getByRole("button", { name: "挽回" })).toBeVisible();
  await page.goto("/");
  await expect(unread(page)).toHaveCount(1);
  await expect(card(page, "it_unavail")).toHaveAttribute("data-mark", "seen");
  await expect(card(page, "it_unavail")).toHaveAttribute("data-handled", "");
  await expect(markOf(card(page, "it_unavail"))).toHaveText("看过了");
  await expect(list(page).locator("li.today-row[data-handled]")).toHaveCount(2);
  await expect(analysed(page)).toHaveCount(3);
  // The last one handled: no card says "could not be read" any more, and every card is still there, in its place.
  await press(page, "it_saved", "不感兴趣");
  await page.goto("/");
  await expect(card(page, "it_saved")).toHaveAttribute("data-mark", "not_interested");
  await expect(unread(page)).toHaveCount(0);
  expect(await ids(page)).toEqual(order);
  await expect(page.getByTestId("today-list-head")).toHaveText("新的在前 · 共 7 条");
});

// web#245: the heading "Couldn't read · n" is gone with the part, and with it the check that one is said like any other
// number ("Couldn't read · 1"). What is left of this case is the English of the mark and of the sentence.
test("Today in English: the card's label says Couldn't analyse, and the item's page says the core's sentence", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await signIn(page);
  await expect(page.getByTestId("today-list-head")).toHaveText("Newest first · 7 items");
  await expect(unread(page)).toHaveCount(1);
  await expect(markOf(card(page, "it_unavail"))).toHaveText("Couldn't analyse");
  await expect(analysed(page)).toHaveCount(3);
  await unreadable(request, "it_saved", NEW_SENTENCE.en);
  await page.reload();
  await expect(unread(page)).toHaveCount(2);
  await expect(markOf(card(page, "it_saved"))).toHaveText("Couldn't analyse");
  await page.goto("/item/it_saved");
  await expect(page.locator("section.read .summary")).toHaveText(NEW_SENTENCE.en);
});

test("Today: with no analysis left and something that could not be read, nothing says that everything is handled", async ({ page, request }) => {
  await signIn(page);
  await remove(page, request, "it_worth", "it_know", "it_skip", "it_saved", "it_triaged");
  await page.reload();
  // Left: the item in the deep-dive queue (handled) and the one that could not be read.
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, "it_unavail")).toHaveAttribute("data-mark", "unreadable");
  await expect(card(page, "it_queued")).toHaveAttribute("data-handled", "");
  await expect(analysed(page)).toHaveCount(0);
  await expect(page.locator("[data-testid^='today-empty']")).toHaveCount(0);
  await expect(page.locator(".page.today")).not.toContainText("今天的都处理完了。");
  await expect(page.locator(".page.today")).not.toContainText("现在这里没有等着处理的条目。");
  // Handled too, it is true, and said: above the list, whose two cards stay (web#245).
  await press(page, "it_unavail", "看过了");
  await page.goto("/");
  await expect(page.getByTestId("today-empty")).toHaveText("今天的都处理完了。");
  await expect(cards(page)).toHaveCount(2);
});

// The number on a notification is counted by the core over everything it keeps. The number on the page is counted over the
// list the page has read. They are the same number only because the page counts the WHOLE list: `api.today()` hands the
// list over once every page of it is read (QA #116) and `todayGroups` sieves that list, not one page of it and not what
// happens to be drawn. Here Today is longer than two pages of 100, the items of both groups alternate over the first
// pages, and a few of each are handled (marked, or in the deep-dive queue), which no notification counts either.
// Since web#245 the page has no heading that says either number. The numbers are the cards themselves: those whose mark
// is a verdict and that nobody handled, and those whose mark says "could not be read"; and, on a wide screen, the
// number of analyses in the column beside the list.
test("a Today longer than one page: the cards that say a verdict and the cards that say “could not be read” are as many as a notification says", async ({ page, request, isMobile }) => {
  expect((await request.post("/__test/today-list", { data: { analysed: 150, unreadable: 60, waiting: 20 } })).ok()).toBe(true);
  await signIn(page);
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const mark = async (id: string, signal: string) => expect((await request.put(`/v1/items/${id}/signal`, { headers, data: { signal } })).ok(), id).toBe(true);
  // One analysis on each page of the list is handled, and one of those that could not be read.
  await mark("it_a0003", "seen");
  await mark("it_a0077", "not_interested");
  expect((await request.put("/v1/deep-read-queue/it_a0149", { headers })).ok()).toBe(true);
  await mark("it_u0058", "seen");
  await page.reload();

  // What a notification sent now would say: `count` of a push for several, `all.count` beside a push for one. The fake
  // counts it over its store, as the core does, not over a page.
  const sent = (await state(request)).push_counts as { analysis: number; unreadable: number };
  expect(sent).toEqual({ analysis: 147, unreadable: 59 });
  // More analyses than one page holds, so no single page can give this number.
  expect(sent.analysis).toBeGreaterThan(100);

  // Every item is a card of the one list, handled or not; the line above says how many.
  await expect(page.getByTestId("today-list-head")).toHaveText("新的在前 · 共 230 条");
  await expect(cards(page)).toHaveCount(230);
  await expect(analysed(page)).toHaveCount(sent.analysis);
  await expect(unread(page)).toHaveCount(sent.unreadable);
  // The column beside the list says the same number of analyses.
  if (!isMobile) await expect(counted(page)).toHaveText(String(sent.analysis));
  // The four that were handled say what was done with them, the one that could not be read too (ruled in web#245).
  await expect(list(page).locator("li.today-row[data-handled]")).toHaveCount(4);
  await expect(card(page, "it_u0058")).toHaveAttribute("data-mark", "seen");

  // The list was read to its end: three pages, the last one asked for with the cursor the second gave.
  const asked = ((await state(request)).item_list_requests as { limit: string | null; cursor: string | null }[]).map((r) => r.cursor ?? "first");
  expect(asked).toEqual(expect.arrayContaining(["first", "100", "200"]));

  // One more is handled, on its own page: both sides follow, and are still the same number.
  await press(page, "it_a0150", "看过了");
  await expect.poll(async () => (await state(request)).push_counts).toEqual({ analysis: 146, unreadable: 59 });
  await page.goto("/");
  await expect(cards(page)).toHaveCount(230);
  await expect(analysed(page)).toHaveCount(146);
  await expect(unread(page)).toHaveCount(59);
  if (!isMobile) await expect(counted(page)).toHaveText("146");
});

test("the item's page says once that the content could not be read: before the analysis the page, after it the analysis", async ({ page, request }) => {
  await notFetched(request, "it_saved");
  await signIn(page, "/item/it_saved");
  const read = page.locator("section.read");
  // Nobody has analysed it yet: the page says it, once, and what to do instead stands below.
  await expect(page.getByTestId("unavailable-said")).toHaveText("没取到内容");
  expect(times(await read.innerText(), "没取到内容")).toBe(1);
  await expect(read).toContainText("还没解读。");
  expect(await top(page.getByTestId("unavailable-hint"))).toBeGreaterThan(await top(page.getByTestId("unavailable-said")));

  // The analysis comes back as "could not be read", in the core's sentence: that is the one place it is said. Before,
  // the page's sentence stood above the analysis's.
  await unreadable(request, "it_saved");
  await page.reload();
  await expect(read.locator(".summary")).toHaveText(NEW_SENTENCE.zh);
  await expect(page.getByTestId("unavailable-said")).toHaveCount(0);
  expect(times(await read.innerText(), "没取到内容")).toBe(0);
  expect(times(await read.innerText(), NEW_SENTENCE.zh)).toBe(1);
  await expect(read.locator("p.sentence")).toHaveCount(0);
  // What to do instead still follows the sentence, and comes before who analysed it.
  expect(await top(page.getByTestId("unavailable-hint"))).toBeGreaterThan(await top(read.locator(".summary")));
  expect(await top(read.locator("p.quiet.small").last())).toBeGreaterThan(await top(page.getByTestId("unavailable-hint")));
  await expect(read.locator("dt")).toHaveCount(0);

  // An analysis whose sentence is the very one the page used to add: once, not twice.
  await page.goto("/item/it_unavail");
  await expect(page.locator("section.read .summary")).toHaveText("没取到内容");
  expect(times(await page.locator("section.read").innerText(), "没取到内容")).toBe(1);
  await expect(page.getByTestId("unavailable-hint")).toBeVisible();
});

for (const lang of ["zh", "en"] as const) {
  test(`a card nobody has analysed whose content was not fetched carries the short word for it in its mark, not the sentence (${lang})`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    await notFetched(request, "it_saved");
    await signIn(page);
    // Saved two minutes ago and not analysed: "could not be read" comes before "just in" (web#245).
    const c = card(page, "it_saved");
    await expect(c).toHaveAttribute("data-mark", "unreadable");
    await expect(markOf(c)).toHaveText(lang === "zh" ? "没能解读" : "Couldn't analyse");
    await expect(c.locator(".tcard-where")).toHaveText("notes.example.net");
    await expect(c).not.toContainText(lang === "zh" ? "没取到内容" : "Content could not be fetched");
    // A card whose content was fetched says nothing of it.
    await expect(card(page, "it_triaged")).toHaveAttribute("data-mark", "received");
    await expect(card(page, "it_triaged")).not.toContainText(lang === "zh" ? "没能解读" : "Couldn't analyse");
  });
}

// web#245: there is no part with a heading to open at. The notification leads to the newest card that says "could not
// be read": it is brought into view, marked as found, and its link (the whole card) takes the keyboard.
test.describe("the notification about what could not be read was pressed: Today opens at the newest card that says so", () => {
  // Short, so that the card is below the fold when the page opens at its top: in the seed it is the oldest, the last of the list.
  test.beforeEach(async ({ page, isMobile }) => page.setViewportSize({ width: isMobile ? 412 : 1280, height: 480 }));
  const found = (page: Page) => unread(page).first();
  const link = (page: Page) => found(page).locator("a.tcard");
  /** The card is in view, marked as the one that was asked for, and has the keyboard. */
  const broughtIntoView = async (page: Page) => {
    await expect(found(page)).toBeInViewport();
    await expect(found(page)).toHaveAttribute("data-found", "");
    await expect(link(page)).toBeFocused();
  };

  test("no page was open: the address names the part; the card comes into view and takes the keyboard, and the address is plain Today again", async ({ page }) => {
    await signIn(page);
    await expect(found(page)).toBeVisible();
    await expect(found(page)).not.toBeInViewport();
    await page.goto("/?part=unreadable");
    await broughtIntoView(page);
    await expect(found(page)).toHaveAttribute("data-item", "it_unavail");
    await expect(page).toHaveURL(/\/$/);
    // The asking is not kept in the address: a reload is plain Today, and the card is a card like the others.
    await page.reload();
    await expect(found(page)).toBeVisible();
    await expect(link(page)).not.toBeFocused();
    await expect(found(page)).not.toHaveAttribute("data-found", "");
  });

  test("the page was open with such a card on it: the same, as often as a notification is pressed", async ({ page }) => {
    await signIn(page);
    await expect(found(page)).not.toBeInViewport();
    for (const _ of [1, 2]) {
      await pressed(page, "/?part=unreadable");
      await broughtIntoView(page);
      await expect(page).toHaveURL(/\/$/);
      // The user goes back to the top and puts the keyboard elsewhere.
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        for (const el of [document.scrollingElement, ...document.querySelectorAll("*")]) if (el && el.scrollTop) el.scrollTop = 0;
      });
      await expect(found(page)).not.toBeInViewport();
    }
  });

  test("the page was on another page: Today opens at the card", async ({ page }) => {
    await signIn(page, "/notes");
    await page.locator(".nav").waitFor();
    await expect(list(page)).toHaveCount(0);
    await pressed(page, "/?part=unreadable");
    await broughtIntoView(page);
    await expect(page).toHaveURL(/\/$/);
  });

  test("the page was behind and shows the list from before the push: the card is brought into view once the list says it could not be read", async ({ page, request }) => {
    await signIn(page);
    await remove(page, request, "it_unavail");
    await page.reload();
    // The oldest card left, below the fold; for the page it is an analysis like the others.
    await expect(card(page, "it_skip")).toHaveAttribute("data-mark", "skippable");
    await expect(card(page, "it_skip")).not.toBeInViewport();
    await expect(unread(page)).toHaveCount(0);
    // The core has it as one that could not be read; the page, behind, has not asked since.
    await unreadable(request, "it_skip");
    await pressed(page, "/?part=unreadable");
    await expect(page).toHaveURL(/\/$/);
    await expect(unread(page)).toHaveCount(0);
    await comesBack(page);
    await expect(card(page, "it_skip")).toHaveAttribute("data-mark", "unreadable");
    await expect(unread(page)).toHaveCount(1);
    await broughtIntoView(page);
  });

  test("the next list read has no such card: the asking is over, and a card that says so later does not move the page", async ({ page, request }) => {
    await signIn(page);
    await remove(page, request, "it_unavail");
    await page.reload();
    await expect(cards(page)).toHaveCount(6);
    await pressed(page, "/?part=unreadable");
    await expect(page).toHaveURL(/\/$/);
    // A list read after the press: one more analysis, nothing that could not be read (it was dealt with elsewhere).
    await request.post("/__test/analyse", { data: { item_id: "it_saved" } });
    await comesBack(page);
    await expect(card(page, "it_saved")).toHaveAttribute("data-mark", "good_to_know");
    await expect(analysed(page)).toHaveCount(4);
    await expect(unread(page)).toHaveCount(0);
    // Later one cannot be read: its card says so, where the user finds it; nothing moved, and the keyboard is where it was.
    await unreadable(request, "it_triaged");
    await comesBack(page);
    await expect(found(page)).toHaveAttribute("data-item", "it_triaged");
    await expect(link(page)).not.toBeFocused();
    await expect(found(page)).not.toHaveAttribute("data-found", "");
    expect(await page.evaluate(() => document.querySelector("[data-found]"))).toBeNull();
  });

  test("an address that names another part, or none, is plain Today", async ({ page }) => {
    await signIn(page);
    for (const address of ["/?part=analyses", "/?part=", "/"]) {
      await page.goto(address);
      await expect(found(page)).toBeVisible();
      await expect(link(page)).not.toBeFocused();
      await expect(found(page)).not.toHaveAttribute("data-found", "");
    }
  });
});
