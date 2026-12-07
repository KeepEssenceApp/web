// One notification of a kind (cto, 2026-12-07), the page's side.
//
// A notification about analyses says how many there are, and that number is the number of the group it leads to on
// Today. So what could not be read is no longer counted among the analyses: it is a part of the list of its own, below
// them, with its own number, and a notification about what could not be read leads to that part. On the item's page
// "could not be read" is said once, not twice one above the other, and a row that is still waiting carries a short
// word for it, not the whole sentence.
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
const part = (page: Page) => page.locator('[data-part="unreadable"]');
const analyses = (page: Page) => page.locator("section", { hasText: /新的在前|newest first/ }).first();
const top = async (l: Locator) => (await l.boundingBox())!.y;
const times = (text: string, word: string) => text.split(word).length - 1;
/** The page that the worker tells where to go after a press on a notification (`public/sw.js`, `src/main.tsx`). */
const pressed = (page: Page, url: string) =>
  page.evaluate((to) => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "open", url: to } })), url);
/** The page comes back to the front: a list with something waiting asks the core again. */
const comesBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

test("Today: the analyses and what could not be read are two parts, each with its own number", async ({ page, request, isMobile }) => {
  await signIn(page);
  // The seed: three analyses that say something, one that could not be read, two items nobody has analysed, one in the queue.
  await expect(analyses(page).locator("h2")).toHaveText("解读 · 新的在前 · 现有 3 条");
  await expect(analyses(page).locator("[data-item]")).toHaveCount(3);
  await expect(analyses(page).locator('[data-item="it_unavail"]')).toHaveCount(0);
  await expect(part(page).locator("h2")).toHaveText("没读出来 · 1 条");
  await expect(part(page).locator("[data-item]")).toHaveCount(1);
  // The same card as an analysis: the one sentence the analysis says, no field, and the three actions.
  const card = part(page).locator('.card.analysis[data-item="it_unavail"]');
  await expect(card.locator(".summary")).toHaveText("没取到内容");
  await expect(card.locator("dt")).toHaveCount(0);
  await expect(card.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
  // Below the analyses. What is not analysed yet is above both, the first thing on the page (web#139).
  const waiting = page.locator('[data-part="waiting"]');
  const tops = [await top(waiting.locator("h2")), await top(analyses(page).locator("h2")), await top(part(page).locator("h2"))];
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  // The column beside the list counts the analyses with the same sieve.
  const counted = page.getByTestId("today-counts").locator('[data-stat="analyses"] .stat-n');
  if (!isMobile) await expect(counted).toHaveText("3");

  // A second one could not be read: it joins the part, and the analyses' number does not move.
  await unreadable(request, "it_saved");
  await page.reload();
  await expect(part(page).locator("h2")).toHaveText("没读出来 · 2 条");
  await expect(part(page).locator("[data-item]")).toHaveCount(2);
  await expect(part(page).locator('[data-item="it_saved"] .summary')).toHaveText(NEW_SENTENCE.zh);
  await expect(analyses(page).locator("h2")).toHaveText("解读 · 新的在前 · 现有 3 条");
  await expect(waiting.locator("h2")).toHaveText("刚存入的");
  await expect(waiting.locator(".waiting")).toHaveCount(1);
  if (!isMobile) await expect(counted).toHaveText("3");

  // Marked seen, it is handled like any analysed item: it leaves the part, whose number follows at once.
  await part(page).locator('[data-item="it_unavail"] .actions button', { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了，已移到「今天处理过的」。");
  await expect(part(page).locator("h2")).toHaveText("没读出来 · 1 条");
  await expect(page.locator('[data-part="handled"] summary')).toHaveText("今天处理过的 · 2 条");
  await expect(analyses(page).locator("h2")).toHaveText("解读 · 新的在前 · 现有 3 条");
  // The last one of the part handled: the part is gone.
  await part(page).locator('[data-item="it_saved"] .actions button', { hasText: "不感兴趣" }).click();
  await expect(part(page)).toHaveCount(0);
});

test("Today in English: Couldn't read · n, and one is said like any other number", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await signIn(page);
  await expect(part(page).locator("h2")).toHaveText("Couldn't read · 1");
  await expect(analyses(page).locator("h2")).toHaveText("Analyses · newest first · 3 here now");
  await unreadable(request, "it_saved", NEW_SENTENCE.en);
  await page.reload();
  await expect(part(page).locator("h2")).toHaveText("Couldn't read · 2");
  await expect(part(page).locator('[data-item="it_saved"] .summary')).toHaveText(NEW_SENTENCE.en);
});

test("Today: with no analysis left and something that could not be read, nothing says that everything is handled", async ({ page, request }) => {
  await signIn(page);
  await remove(page, request, "it_worth", "it_know", "it_skip", "it_saved", "it_triaged");
  await page.reload();
  // Left: the item in the deep-dive queue (handled) and the one that could not be read.
  await expect(part(page).locator("h2")).toHaveText("没读出来 · 1 条");
  await expect(page.locator('[data-part="handled"] summary')).toHaveText("今天处理过的 · 1 条");
  await expect(analyses(page)).toHaveCount(0);
  await expect(page.locator("[data-testid^='today-empty']")).toHaveCount(0);
  await expect(page.locator(".page.today")).not.toContainText("今天的都处理完了。");
  await expect(page.locator(".page.today")).not.toContainText("现在这里没有等着处理的条目。");
  // Handled too, it is true, and said.
  await part(page).locator('[data-item="it_unavail"] .actions button', { hasText: "看过了" }).click();
  await expect(page.getByTestId("today-empty")).toHaveText("今天的都处理完了。");
});

// The number on a notification is counted by the core over everything it keeps. The number on the page is counted over the
// list the page has read. They are the same number only because the page counts the WHOLE list: `api.today()` hands the
// list over once every page of it is read (QA #116) and `todayGroups` sieves that list, not one page of it and not what
// happens to be drawn. Here Today is longer than two pages of 100, the items of both groups alternate over the first
// pages, and a few of each are handled (marked, or in the deep-dive queue), which no notification counts either.
test("a Today longer than one page: the two numbers on the page are the numbers a notification carries", async ({ page, request, isMobile }) => {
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

  await expect(analyses(page).locator("h2")).toHaveText(`解读 · 新的在前 · 现有 ${sent.analysis} 条`);
  await expect(analyses(page).locator("[data-item]")).toHaveCount(sent.analysis);
  await expect(part(page).locator("h2")).toHaveText(`没读出来 · ${sent.unreadable} 条`);
  await expect(part(page).locator("[data-item]")).toHaveCount(sent.unreadable);
  // The column beside the list says the same number of analyses.
  if (!isMobile) await expect(page.getByTestId("today-counts").locator('[data-stat="analyses"] .stat-n')).toHaveText(String(sent.analysis));
  await expect(page.locator('[data-part="handled"] summary')).toHaveText("今天处理过的 · 4 条");

  // The list was read to its end: three pages, the last one asked for with the cursor the second gave.
  const asked = ((await state(request)).item_list_requests as { limit: string | null; cursor: string | null }[]).map((r) => r.cursor ?? "first");
  expect(asked).toEqual(expect.arrayContaining(["first", "100", "200"]));

  // One more is handled on the page: both sides follow, and are still the same number.
  await analyses(page).locator('[data-item="it_a0150"] .actions button', { hasText: "看过了" }).click();
  await expect(analyses(page).locator("h2")).toHaveText("解读 · 新的在前 · 现有 146 条");
  await expect.poll(async () => (await state(request)).push_counts).toEqual({ analysis: 146, unreadable: 59 });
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
  test(`a row that is still waiting carries a short word for it, not the sentence (${lang})`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    await notFetched(request, "it_saved");
    await signIn(page);
    const row = page.locator('.waiting[data-item="it_saved"] p.quiet.small');
    await expect(row).toContainText(lang === "zh" ? "notes.example.net · 没读出来 · " : "notes.example.net · Couldn't read · ");
    await expect(row).not.toContainText(lang === "zh" ? "没取到内容" : "Content could not be fetched");
    // A row whose content was fetched says nothing of it.
    await expect(page.locator('.waiting[data-item="it_triaged"]')).not.toContainText(lang === "zh" ? "没读出来" : "Couldn't read");
  });
}

test.describe("the notification about what could not be read was pressed: Today opens at that part", () => {
  // Short, so that the part is below the fold when the page opens at its top.
  test.beforeEach(async ({ page, isMobile }) => page.setViewportSize({ width: isMobile ? 412 : 1280, height: 480 }));
  const head = (page: Page) => part(page).locator("h2");

  test("no page was open: the address names the part; its heading comes into view and takes the keyboard, and the address is plain Today again", async ({ page }) => {
    await signIn(page);
    await expect(head(page)).toBeVisible();
    await expect(head(page)).not.toBeInViewport();
    await page.goto("/?part=unreadable");
    await expect(head(page)).toBeInViewport();
    await expect(head(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    // The asking is not kept in the address: a reload is plain Today, and the heading is a heading like the others.
    await page.reload();
    await expect(head(page)).toBeVisible();
    await expect(head(page)).not.toBeFocused();
    await expect(head(page)).not.toHaveAttribute("data-found", "");
  });

  test("the page was open with the part on it: the same, as often as a notification is pressed", async ({ page }) => {
    await signIn(page);
    await expect(head(page)).not.toBeInViewport();
    for (const _ of [1, 2]) {
      await pressed(page, "/?part=unreadable");
      await expect(head(page)).toBeInViewport();
      await expect(head(page)).toBeFocused();
      await expect(page).toHaveURL(/\/$/);
      // The user goes back to the top and puts the keyboard elsewhere.
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        for (const el of [document.scrollingElement, ...document.querySelectorAll("*")]) if (el && el.scrollTop) el.scrollTop = 0;
      });
      await expect(head(page)).not.toBeInViewport();
    }
  });

  test("the page was on another page: Today opens at the part", async ({ page }) => {
    await signIn(page, "/notes");
    await page.locator(".nav").waitFor();
    await expect(part(page)).toHaveCount(0);
    await pressed(page, "/?part=unreadable");
    await expect(head(page)).toBeInViewport();
    await expect(head(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test("the page was behind and shows the list from before the push: the part is brought into view once the list has it", async ({ page, request }) => {
    await signIn(page);
    await remove(page, request, "it_unavail");
    await page.reload();
    await expect(analyses(page)).toBeVisible();
    await expect(part(page)).toHaveCount(0);
    // The core has it; the page, behind, has not asked since.
    await unreadable(request, "it_saved");
    await pressed(page, "/?part=unreadable");
    await expect(page).toHaveURL(/\/$/);
    await expect(part(page)).toHaveCount(0);
    await comesBack(page);
    await expect(head(page)).toHaveText("没读出来 · 1 条");
    await expect(head(page)).toBeInViewport();
    await expect(head(page)).toBeFocused();
  });

  test("the next list read has no such part: the asking is over, and a part that comes later does not move the page", async ({ page, request }) => {
    await signIn(page);
    await remove(page, request, "it_unavail");
    await page.reload();
    await expect(analyses(page)).toBeVisible();
    await pressed(page, "/?part=unreadable");
    await expect(page).toHaveURL(/\/$/);
    // A list read after the press: one more analysis, nothing that could not be read (it was dealt with elsewhere).
    await request.post("/__test/analyse", { data: { item_id: "it_saved" } });
    await comesBack(page);
    await expect(analyses(page).locator("h2")).toHaveText("解读 · 新的在前 · 现有 4 条");
    await expect(part(page)).toHaveCount(0);
    // Later one cannot be read: the part is on the page, where the user finds it; nothing moved, and the keyboard is where it was.
    await unreadable(request, "it_triaged");
    await comesBack(page);
    await expect(head(page)).toHaveText("没读出来 · 1 条");
    await expect(head(page)).not.toBeFocused();
    await expect(head(page)).not.toHaveAttribute("data-found", "");
    expect(await page.evaluate(() => document.querySelector("[data-found]"))).toBeNull();
  });

  test("an address that names another part, or none, is plain Today", async ({ page }) => {
    await signIn(page);
    for (const address of ["/?part=analyses", "/?part=", "/"]) {
      await page.goto(address);
      await expect(head(page)).toBeVisible();
      await expect(head(page)).not.toBeFocused();
    }
  });
});
