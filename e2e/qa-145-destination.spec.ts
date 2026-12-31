// internal-qa#145, F14–F16 (Project's ruling 7374066539), with the item internal-qa#146 added to it (7374258828, 7374257970),
// as web#245 left it.
//
// After "Seen" or "Not interested" in a daily digest the line is gone from where it was pressed, so the sentence names the
// group the item is in from then on ("The rest"), and the name is pressed to open that group with the item's row brought
// into view; the way back, the roll-back on a refusal and the reason said for it are as they were.
//
// Today had such a group too ("Handled today"), and the same was done for it. Since web#245 Today is one list in which a
// marked item stays where it stands and only its mark changes, and the three actions are on the item's own page (beside
// the list on a wide screen). So there is nowhere to lead to: a mark made beside Today's list is said with the plain
// sentence, which names no group, and what these cases hold for Today now is that the card says the mark at once, keeps
// it while the core has not answered, takes it back when the core refuses, and that a handled item still stands on the
// page once (the column beside the list shows the item that is open and lists none). Since web#285 that column moves
// on to the next item not dealt with after a mark made in it; the marked card stays in the list.
//
// Synthetic data only: the fake core's seed, its `/__test/digest-today`, `/__test/delay` and `/__test/fail-next` hooks.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { actionBar, aHandLater, credentialOf, digestRows, FAKE, handledLast, reset, signIn, todayLink } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");
test.beforeEach(async ({ request }) => {
  await reset(request);
});
test.afterEach(async ({ request }) => {
  await request.post("/__test/delay", { data: { ms: 0 } });
});

const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1100;
/** The sentence itself, without the button beside it. */
const sentence = (page: Page) => page.locator(".said > span");
/** The group's name in the sentence: the part that is pressed. */
const place = (page: Page) => page.getByTestId("said-place");
const restore = (page: Page) => page.locator(".said > button", { hasText: "撤销" });
// The rest's rows: open as they stand, on a phone as beside a column (ticket 904): nothing folds them.
const restBox = (page: Page) => page.locator('[data-part="rest"] .rest-rows, [data-part="rest"] details').first();
/** A line of the rest: from 761 px wide it is a row of the digest's list (web#350), and what is found is the row's place in the list. */
const restRow = (page: Page, id: string) => page.locator(digestRows(page) ? `[data-part="rest"] li[data-line="${id}"]` : `.rest-line[data-item="${id}"]`);
/** A card of a daily digest. */
const card = (page: Page, id: string) => page.locator(`.card[data-item="${id}"]`);
/** A card of Today's one list, and the link that is the card. */
const row = (page: Page, id: string) => page.locator(`li.today-row[data-item="${id}"]`);
const link = (page: Page, id: string) => row(page, id).locator("a.tcard");
/** The seed's seven items of today, newest saved first; what was dealt with is under "handled" at the foot (web#368). */
const SEED = ["it_saved", "it_triaged", "it_worth", "it_queued", "it_know", "it_skip", "it_unavail"];
const order = (page: Page) => page.locator("li.today-row").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
const panel = (page: Page) => page.getByTestId("panel");
const press = (within: Locator, name: string) => within.locator(".actions button", { hasText: name }).click();
/**
 * Where the column beside the list goes after `id` is marked there (web#285): the first card below it that was not
 * dealt with, or with none below the first such card from the top. Read off the list as it stands before the mark.
 */
const nextAfter = (page: Page, id: string) =>
  page.locator("li.today-row").evaluateAll((els, id) => {
    const rows = els.map((el) => ({ id: (el as HTMLElement).dataset.item!, handled: el.hasAttribute("data-handled") }));
    const at = rows.findIndex((r) => r.id === id);
    const open = (r: { id: string; handled: boolean }) => !r.handled && r.id !== id;
    return (rows.slice(at + 1).find(open) ?? rows.slice(0, Math.max(at, 0)).find(open))?.id ?? null;
  }, id);
const NO_COLUMN = "the three actions are beside the list only on a wide screen; on a narrow one they are on the item's own page, which no list is beside";

/** The row the sentence led to: on the screen, marked, and holding the keyboard. */
async function expectFound(found: Locator) {
  await expect(found).toBeVisible();
  await expect(found).toBeInViewport();
  await expect(found).toHaveAttribute("data-found", "");
  expect(await found.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))).toBe(true);
}
const isOpen = (box: Locator) => box.evaluate((el) => (el instanceof HTMLDetailsElement ? el.open : (el as HTMLElement).offsetParent !== null));
/** Every mark the card shows from now on is written down, in order. */
const watchMark = (page: Page, id: string) =>
  row(page, id).evaluate((el) => {
    const seen: string[] = [];
    (window as unknown as { marks: string[] }).marks = seen;
    new MutationObserver(() => seen.push((el as HTMLElement).dataset.mark ?? "")).observe(el, { attributes: true, attributeFilter: ["data-mark"] });
  });
const marksSeen = (page: Page) => page.evaluate(() => (window as unknown as { marks: string[] }).marks);

/**
 * Holds the mark of one item for `ms` before it reaches the core: that request only, everything else is as fast as ever.
 * Says how the core answered it (`status`), and how often Today's list or the digest was read after that answer (`reread`).
 */
async function holdMark(page: Page, id: string, ms: number) {
  const seen = { status: null as number | null, reread: 0 };
  await page.route(`**/v1/items/${id}/signal`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });
  page.on("response", (res) => {
    const path = new URL(res.url()).pathname;
    const method = res.request().method();
    if (method === "PUT" && path === `/v1/items/${id}/signal`) seen.status = res.status();
    else if (seen.status !== null && method === "GET" && (path === "/v1/items" || path.startsWith("/v1/digests/"))) seen.reread++;
  });
  return seen;
}
/** The core has answered the held mark, and the list has been read again since. */
async function answered(seen: { status: number | null; reread: number }, status: number) {
  await expect.poll(() => seen.status, { timeout: 20000 }).toBe(status);
  await expect.poll(() => seen.reread, { timeout: 20000 }).toBeGreaterThan(0);
}

test.describe("Today on a wide screen, pressed in the column beside the list", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1100, NO_COLUMN);

  test("Seen, then Not interested, then Restore: the column moves on to the next item not dealt with (web#285); the marked card stays where it stands and says each mark; opened again it shows what was done and its way back; the sentence names no group", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await expect(link(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    const before = await order(page);
    const next = (await nextAfter(page, "it_know"))!;
    expect(next).toBeTruthy();

    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    expect(await place(page).count()).toBe(0);
    await expect(restore(page)).toBeVisible();
    // The column has moved on, and the list's frame with it.
    await expect(panel(page).locator(`[data-open-item="${next}"]`)).toBeVisible();
    await expect(link(page, next)).toHaveAttribute("aria-current", "true");
    await expect(link(page, "it_know")).not.toHaveAttribute("aria-current", "true");
    await expect(page).toHaveURL(new RegExp(`/item/${next}$`));
    // The card is where it was and says the mark; it is the only card of this item (internal-qa#146).
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(row(page, "it_know").getByTestId("mark")).toHaveText("看过了");
    await expect(row(page, "it_know")).toHaveCount(1);
    expect(await order(page)).toEqual(before);

    // A card that was dealt with is opened again: it shows what was done and the way back, and can be marked the other way.
    await link(page, "it_know").click();
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
    await expect(panel(page).getByTestId("item-state").getByRole("button", { name: "撤销" })).toBeVisible();
    await aHandLater(page);
    await press(panel(page), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣。");
    expect(await place(page).count()).toBe(0);
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "not_interested");
    await expect(row(page, "it_know").getByTestId("mark")).toHaveText("不感兴趣");

    // The way back, in the column: the card says its verdict again, stays the open one, in the same place.
    await link(page, "it_know").click();
    await panel(page).getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
    await expect(page.locator(".said")).toHaveText("已撤销。");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    await expect(link(page, "it_know")).toHaveAttribute("aria-current", "true");
    expect(await order(page)).toEqual(before);
    await page.reload();
    await expect(link(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    expect(await order(page)).toEqual(before);
  });

  test("the way back in the sentence brings the column back to the item the mark was made on (web#285)", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const next = (await nextAfter(page, "it_know"))!;
    await press(panel(page), "看过了");
    await expect(panel(page).locator(`[data-open-item="${next}"]`)).toBeVisible();
    await restore(page).click();
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await expect(link(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    await expect(page).toHaveURL(/\/item\/it_know$/);
  });

  test("the mark is found again after a reload, on the card and beside it when the card is opened, and comes back on Restore", async ({ page }) => {
    await signIn(page, "/item/it_skip");
    await expect(panel(page).locator('[data-open-item="it_skip"]')).toBeVisible();
    await press(panel(page), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣。");
    // The sentence goes after its eight seconds; the item keeps saying it, under "handled" now (web#368).
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });
    await expect(row(page, "it_skip").getByTestId("mark")).toHaveText("你标的：不感兴趣");

    await page.reload();
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");
    await (await todayLink(page, "it_skip")).click();
    await expect(panel(page).getByTestId("item-state")).toContainText("不感兴趣");

    await panel(page).getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
    await expect(page.locator(".said")).toHaveText("已撤销。");
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "skippable");
    await page.reload();
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "skippable");
    await expect(panel(page).locator('[data-open-item="it_skip"]')).toBeVisible();
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
  });

  test("the core is slow: the card says the mark from the press on, before the core has answered", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await request.post("/__test/delay", { data: { ms: 1200 } });
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。", { timeout: 700 });
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen", { timeout: 700 });
    // The slow write is let through before the case ends: left on its way, it reaches the fake core during the next
    // case and takes the refusal that case arms for its own write.
    await page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/v1/items/it_know/signal");
  });

  test("the core refuses: the reason is said, no group is named, the column comes back to the item and offers the three actions again, and the card says its verdict again", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const before = await order(page);
    await request.post("/__test/delay", { data: { ms: 800 } });
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_know/signal$" } });
    await press(panel(page), "看过了");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(page.locator(".said.bad")).toBeVisible();
    expect(await place(page).count()).toBe(0);
    // Rolled back, and the column is on the item the reason is about again.
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await expect(link(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(panel(page).locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    expect(await order(page)).toEqual(before);
    await expect(page.locator("[data-found]")).toHaveCount(0);

    // Marked again, and taken this time.
    await request.post("/__test/delay", { data: { ms: 0 } });
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("an item the list does not hold (it is in a daily digest): the sentence names no group", async ({ page }) => {
    await signIn(page, "/item/d1_w1");
    await expect(panel(page).locator('[data-open-item="d1_w1"]')).toBeVisible();
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    expect(await place(page).count()).toBe(0);
    await expect(restore(page)).toBeVisible();
  });
});

// QA's return on web#89 `47290225` (internal-qa#145, 7375453191; Project 7375494826) was about a core that took the mark
// after 9.5 s, when the sentence had gone after its eight: the row stayed folded away. There is no folded group any more;
// what a slow answer must not do now is put the old mark back on the card for a moment, or leave a mark the core refused.
test.describe("the core answers after the sentence has gone (9.5 s)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1100, NO_COLUMN);
  test.beforeEach(() => {
    test.setTimeout(60000);
  });

  test("the mark is taken: the card says it from the press on, through the sentence going, and the answer leaves it there", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await page.waitForLoadState("networkidle");
    const before = await order(page);
    const next = (await nextAfter(page, "it_know"))!;
    await watchMark(page, "it_know");
    const mark = await holdMark(page, "it_know", 9500);
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    // The sentence goes after its eight seconds. The core has not answered.
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });
    expect(mark.status).toBeNull();
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");

    await answered(mark, 204);
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    // The column moved on at the press (web#285) and the answer does not move it again.
    await expect(link(page, next)).toHaveAttribute("aria-current", "true");
    await expect(panel(page).locator(`[data-open-item="${next}"]`)).toBeVisible();
    // The card was never anything else in between, and nothing was led to. It stayed where it was while the sentence
    // stood, and is under "handled" since the sentence went (web#368).
    expect(await marksSeen(page)).toEqual(["seen"]);
    expect(before).toEqual(handledLast(SEED, "it_queued"));
    expect(await order(page)).toEqual(handledLast(SEED, "it_queued", "it_know"));
    await expect(page.locator("[data-found]")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/item/${next}$`));
  });

  test("the mark is refused: rolled back on the card and beside it, and the reason is said", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_know/signal$" } });
    const mark = await holdMark(page, "it_know", 9500);
    await press(panel(page), "看过了");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });
    expect(mark.status).toBeNull();

    await answered(mark, 500);
    await expect(page.locator(".said.bad")).toBeVisible();
    expect(await place(page).count()).toBe(0);
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    await expect(page.locator("[data-found]")).toHaveCount(0);
    // Another item's card was not touched by any of it.
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "skippable");
  });
});

// Project's addition to the return (7375494826, point 3), as it stands without a group to open: what is done before the
// core answers is what the card says in the end.
test.describe("something else is done before the core answers", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1100, NO_COLUMN);

  test("Restore, pressed in the sentence: the mark is taken back once the core has taken it", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await restore(page).click();
    await answered(mark, 204);
    await expect(page.locator(".said")).toHaveText("已撤销。");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "good_to_know");
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("another item is opened and marked: each card says its own mark, and the earlier one keeps it when its answer comes", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const before = await order(page);
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await link(page, "it_skip").click();
    await expect(panel(page).locator('[data-open-item="it_skip"]')).toBeVisible();
    await press(panel(page), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣。");
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await answered(mark, 204);
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");
    // The earlier one is under "handled" since its sentence gave way to the later one's; the later one is still where
    // it was pressed (web#368).
    expect(before).toEqual(handledLast(SEED, "it_queued"));
    expect(await order(page)).toEqual(handledLast(SEED, "it_queued", "it_know"));
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("the user leaves Today: on the way back the card says the mark, and nothing is led to", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await page.locator('nav a[href="/digest"]').first().click();
    await expect(page.locator("article[data-day]")).toBeVisible();
    await expect.poll(() => mark.status, { timeout: 20000 }).toBe(204);
    await expect(page).toHaveURL(/\/digest$/);

    await page.locator('nav a[href="/"]').first().click();
    await expect(row(page, "it_know")).toHaveAttribute("data-mark", "seen");
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });
});

test.describe("the daily digest of the same day", () => {
  test.beforeEach(async ({ request }) => {
    // Today's digest is written: what was in Today is in it.
    expect((await request.post("/__test/digest-today")).ok()).toBe(true);
  });

  test("pressed on the card: the sentence names The rest; the name opens the rest at the item's line; it is found again after a reload and comes back on Restore", async ({ page }) => {
    test.skip(digestRows(page), "from 761 px wide a daily digest has no cards: its item is marked beside its rows (the next case)");
    await signIn(page, "/digest");
    await expect(card(page, "it_worth")).toBeVisible();
    // Beside a column (a wide screen, web#285) the rest is never folded; on one column it is, until it is asked for.
    expect(await isOpen(restBox(page))).toBe(true);

    await press(card(page, "it_worth"), "不感兴趣");
    await expect(card(page, "it_worth")).toHaveCount(0);
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「其余的」。");
    await expect(place(page)).toHaveText("其余的");
    await expect(restore(page)).toBeVisible();
    expect(await isOpen(restBox(page))).toBe(true);

    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    expect(await isOpen(restBox(page))).toBe(true);
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：不感兴趣");
    await expect(page.locator("[data-found]")).toHaveCount(1);

    await page.reload();
    await expect(page.locator("article[data-day]")).toBeVisible();
    await expect(card(page, "it_worth")).toHaveCount(0);
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：不感兴趣");

    await restRow(page, "it_worth").getByRole("button", { name: "撤销" }).click();
    await expect(page.locator(".said")).toHaveText("已撤销。");
    await expect(card(page, "it_worth")).toBeVisible();
    await page.reload();
    await expect(card(page, "it_worth")).toBeVisible();
    await expect(restRow(page, "it_worth")).toHaveCount(0);
  });

  test("pressed in the column beside the digest's rows: the column goes on to the row under the item; the name leads to the item's row in the rest; a line of the rest is not said to have moved", async ({ page }) => {
    test.skip(!isWide(page), "the column beside the digest is for wide screens");
    await signIn(page, "/digest?item=it_worth");
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
    await expect(page.locator('[data-part="worth"] a.drow[data-item="it_worth"]')).toHaveAttribute("aria-current", "true");

    // Marked: the item is a row of the rest that says the mark, and the column has gone on to the row under it (web#350).
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「其余的」。");
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toHaveCount(0);
    await expect(page.locator('[data-part="worth"] [data-item="it_worth"]')).toHaveCount(0);
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：看过了");
    await expect(page).not.toHaveURL(/item=it_worth/);
    const at = page.url();

    // The name in the sentence: the item's row is brought into view and has the keyboard; nothing else is opened.
    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    await expect(page.locator("[data-found]")).toHaveCount(1);
    expect(page.url()).toBe(at);

    // A line that was in the rest all along (the assistant did not judge it worth a deep dive): marked, it stays there.
    await restRow(page, "it_know").locator("a").click();
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await aHandLater(page);
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，仍在「其余的」里。");
    await expect(place(page)).toHaveText("其余的");
    await place(page).click();
    await expectFound(restRow(page, "it_know"));
  });
});

test.describe("where no list holds the item", () => {
  test("the item's own page on a narrow screen says what was done and names no group", async ({ page }) => {
    test.skip(isWide(page), "on a wide screen the item is open beside a list");
    await signIn(page, "/item/it_know");
    await press(actionBar(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    expect(await place(page).count()).toBe(0);
    await expect(restore(page)).toBeVisible();
    await expect(page.getByTestId("item-state")).toContainText("看过了");
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });
  test.beforeEach(async ({ request }) => {
    await reset(request, { account_lang: "en" });
  });

  test("beside Today's list the sentence names no group and the card says the mark; a daily digest names The rest, and the name leads to the row", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    if (isWide(page)) {
      await panel(page).locator(".actions button", { hasText: "Seen" }).click();
      await expect(row(page, "it_know").getByTestId("mark")).toHaveText("Seen");
    } else await actionBar(page).locator(".actions button", { hasText: "Seen" }).click();
    await expect(sentence(page)).toHaveText("Marked seen.");
    expect(await place(page).count()).toBe(0);

    expect((await request.post("/__test/digest-today")).ok()).toBe(true);
    await page.goto("/digest");
    // From 761 px wide the item is marked beside the digest's rows (web#350).
    if (digestRows(page)) {
      await page.locator('[data-part="worth"] a.drow[data-item="it_worth"]').click();
      await panel(page).locator(".actions button", { hasText: "Not interested" }).click();
    } else await card(page, "it_worth").locator(".actions button", { hasText: "Not interested" }).click();
    await expect(sentence(page)).toHaveText("Marked not interested. Moved to “The rest”.");
    await expect(place(page)).toHaveText("The rest");
    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    // On a phone the row says the mark alone, after the title (ticket 913); beside the rows it says whose mark it is.
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText(digestRows(page) ? "You marked it: Not interested" : "Not interested");
  });
});

// internal-qa#146: on a wide screen the handled items stood on the page twice, in the list's group and in the column beside
// it. The group is gone (web#245); each handled item is one card of the list, and the column still counts them and lists none.
test.describe("handled items are listed once", () => {
  const ids = ["it_queued", "it_skip", "it_know"];
  /** How often each handled item is on the page, and where. */
  const rows = (page: Page) =>
    page.evaluate(
      (wanted) =>
        wanted.map((id) => {
          const all = [...document.querySelectorAll(`[data-item="${id}"]`)];
          return { id, n: all.length, inList: all.filter((el) => el.matches('[data-part="list"] li.today-row[data-handled]')).length, beside: all.filter((el) => el.closest('[data-testid="panel"]')).length };
        }),
      ids,
    );
  const once = ids.map((id) => ({ id, n: 1, inList: 1, beside: 0 }));
  /** Two more are marked, as from another device: the seed has one in the deep-dive queue already. */
  async function markTwo(page: Page) {
    const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
    expect((await page.request.put("/v1/items/it_skip/signal", { headers, data: { signal: "not_interested" } })).ok()).toBe(true);
    expect((await page.request.put("/v1/items/it_know/signal", { headers, data: { signal: "seen" } })).ok()).toBe(true);
    await page.reload();
  }

  test("wide: one card an item, in the list; the column beside it shows the open item and lists none, also after a reload", async ({ page }) => {
    test.skip(!isWide(page), "the column beside the list is for wide screens");
    await signIn(page);
    await markTwo(page);

    const check = async () => {
      await expect(page.locator('[data-part="list"] li.today-row[data-handled]')).toHaveCount(3);
      expect(await rows(page)).toEqual(once);
      await expect(panel(page).locator("[data-handled], [data-item]")).toHaveCount(0);
      await expect(page.getByTestId("rest-handled")).toHaveCount(0);
      // The column is the one item that is open (web#285): it counts nothing and lists nothing.
      await expect(panel(page).locator("[data-open-item]")).toHaveCount(1);
      await expect(panel(page).getByTestId("today-counts")).toHaveCount(0);
    };
    await check();
    await expect(row(page, "it_skip").getByTestId("mark")).toHaveText("你标的：不感兴趣");
    await expect(row(page, "it_know").getByTestId("mark")).toHaveText("你标的：看过了");
    await expect(row(page, "it_queued").getByTestId("mark")).toHaveText("你标的：在深挖队列里");
    await page.reload();
    await expect(row(page, "it_know")).toHaveCount(1);
    await check();
  });

  test.describe("narrow, 390 px", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("one column: one card an item, and no group of them", async ({ page }) => {
      await signIn(page);
      await markTwo(page);
      await expect(page.locator('[data-part="list"] li.today-row[data-handled]')).toHaveCount(3);
      await expect(page.locator('[data-part="handled"], details.handled')).toHaveCount(0);
      expect(await rows(page)).toEqual(once);
      await expect(page.getByTestId("panel")).toHaveCount(0);
      await page.reload();
      await expect(page.locator('[data-part="list"] li.today-row[data-handled]')).toHaveCount(3);
      expect(await rows(page)).toEqual(once);
    });
  });
});
