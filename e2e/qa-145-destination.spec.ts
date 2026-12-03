// internal-qa#145, F14–F16 (Project's ruling 7374066539), with the item internal-qa#146 added to it (7374258828, 7374257970).
//
// After "Seen" or "Not interested" the card is gone from where it was pressed. The sentence said only "Marked seen.", and
// nothing told the user where the item went. Now the sentence names the group the item is in from then on ("Handled today"
// on Today, "The rest" in a daily digest), the name is pressed to open that group with the item's row brought into view,
// and the way back, the roll-back on a refusal and the reason said for it are as they were. On a wide screen the handled
// items are listed once, in the list's own group: the column beside Today counts them and lists none.
//
// Synthetic data only: the fake core's seed, its `/__test/digest-today`, `/__test/delay` and `/__test/fail-next` hooks.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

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
const restore = (page: Page) => page.locator(".said > button", { hasText: "挽回" });
const handledBox = (page: Page) => page.locator('[data-part="handled"] details');
const handledRow = (page: Page, id: string) => page.locator(`[data-handled="${id}"]`);
const restBox = (page: Page) => page.locator('[data-part="rest"] details');
const restRow = (page: Page, id: string) => page.locator(`.rest-line[data-item="${id}"]`);
const card = (page: Page, id: string) => page.locator(`.card[data-item="${id}"]`);
const panel = (page: Page) => page.getByTestId("panel");
const list = (page: Page) => page.getByTestId("split-list");
const press = (within: Locator, name: string) => within.locator(".actions button", { hasText: name }).click();

/** The row the sentence led to: on the screen, marked, and holding the keyboard. */
async function expectFound(row: Locator) {
  await expect(row).toBeVisible();
  await expect(row).toBeInViewport();
  await expect(row).toHaveAttribute("data-found", "");
  expect(await row.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))).toBe(true);
}
const isOpen = (box: Locator) => box.evaluate((el) => (el as HTMLDetailsElement).open);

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

test.describe("Today, pressed on the card", () => {
  test("Seen: the sentence names Handled today; pressing the name opens the group at the item's row; the sentence keeps its way back", async ({ page }) => {
    await signIn(page);
    await expect(card(page, "it_know")).toBeVisible();
    // The seed has one handled item, so the group is there, shut.
    expect(await isOpen(handledBox(page))).toBe(false);

    await press(card(page, "it_know"), "看过了");
    await expect(card(page, "it_know")).toHaveCount(0);
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");
    await expect(place(page)).toHaveText("今天处理过的");
    await expect(restore(page)).toBeVisible();
    // Naming the group does not open it: the name is pressed for that.
    expect(await isOpen(handledBox(page))).toBe(false);

    await place(page).click();
    await expectFound(handledRow(page, "it_know"));
    expect(await isOpen(handledBox(page))).toBe(true);
    await expect(handledRow(page, "it_know")).toContainText("你标的：看过了");
    await expect(handledRow(page, "it_know").getByRole("button", { name: "挽回" })).toBeVisible();
    // Only that row is marked, and the page is where it was.
    await expect(page.locator("[data-found]")).toHaveCount(1);
    await expect(page).toHaveURL(/\/$/);
    // The sentence is still there, with its way back.
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");

    await restore(page).click();
    await expect(page.locator(".said")).toHaveText("已挽回。");
    await expect(card(page, "it_know")).toBeVisible();
    await expect(handledRow(page, "it_know")).toHaveCount(0);
  });

  test("Not interested: after the sentence has gone the item is found in the group by its id, says what was done, and comes back on Restore, across reloads", async ({ page }) => {
    await signIn(page);
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「今天处理过的」。");
    await expect(place(page)).toHaveText("今天处理过的");
    // The sentence goes after its eight seconds.
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });

    await handledBox(page).locator("summary").click();
    await expect(handledRow(page, "it_skip")).toBeVisible();
    await expect(handledRow(page, "it_skip")).toContainText("你标的：不感兴趣");

    await page.reload();
    await expect(card(page, "it_know")).toBeVisible();
    await expect(card(page, "it_skip")).toHaveCount(0);
    await handledBox(page).locator("summary").click();
    await expect(handledRow(page, "it_skip")).toContainText("你标的：不感兴趣");

    await handledRow(page, "it_skip").getByRole("button", { name: "挽回" }).click();
    await expect(page.locator(".said")).toHaveText("已挽回。");
    await expect(card(page, "it_skip")).toBeVisible();
    await page.reload();
    await expect(card(page, "it_skip")).toBeVisible();
    await expect(handledRow(page, "it_skip")).toHaveCount(0);
  });

  test("the core refuses: the card is back, the reason is said, and no group is named", async ({ page, request }) => {
    await signIn(page);
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_skip/signal$" } });
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(place(page)).toHaveCount(0);
    await expect(card(page, "it_skip")).toBeVisible();
    await expect(handledRow(page, "it_skip")).toHaveCount(0);
  });

  test("the user has left Today when the name is pressed: the page goes back to Today and shows the row", async ({ page }) => {
    await signIn(page);
    await press(card(page, "it_know"), "看过了");
    await expect(place(page)).toBeVisible();
    await page.locator('nav a[href="/digest"]').first().click();
    await expect(page).toHaveURL(/\/digest$/);
    await expect(page.locator("article[data-day]")).toBeVisible();
    // The sentence went along; its name still leads to the row.
    await place(page).click();
    await expect(page).toHaveURL(/\/$/);
    await expectFound(handledRow(page, "it_know"));
    expect(await isOpen(handledBox(page))).toBe(true);
  });
});

test.describe("Today on a wide screen, pressed in the column beside the list", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1100, "the column beside the list is for wide screens");

  test("the item stays open beside the list with what was done and its way back; the name opens the group in the list at the same item", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await expect(card(page, "it_know")).toHaveAttribute("aria-current", "true");

    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");
    // The column still shows the same item, now with what was done and the way back.
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
    await expect(panel(page).getByTestId("item-state").getByRole("button", { name: "挽回" })).toBeVisible();

    await place(page).click();
    await expectFound(handledRow(page, "it_know"));
    expect(await isOpen(handledBox(page))).toBe(true);
    // The row is in the list, is the open one, and is the only row of this item on the page (internal-qa#146).
    await expect(list(page).locator('[data-handled="it_know"]')).toHaveAttribute("aria-current", "true");
    await expect(handledRow(page, "it_know")).toHaveCount(1);
    await expect(page).toHaveURL(/\/item\/it_know$/);
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();

    // Marked the other way: the item is in the group already, and is not said to have moved.
    await press(panel(page), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣，仍在「今天处理过的」里。");
    await expect(place(page)).toHaveText("今天处理过的");
    await expect(handledRow(page, "it_know")).toContainText("你标的：不感兴趣");

    // The way back, in the column: the item is among the analyses again, still the open one.
    await panel(page).getByTestId("item-state").getByRole("button", { name: "挽回" }).click();
    await expect(page.locator(".said")).toHaveText("已挽回。");
    await expect(card(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(handledRow(page, "it_know")).toHaveCount(0);
    await page.reload();
    await expect(card(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(handledRow(page, "it_know")).toHaveCount(0);
  });

  test("the name pressed before the core has answered: the row is shown once the list has it", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await request.post("/__test/delay", { data: { ms: 1200 } });
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。", { timeout: 700 });
    await place(page).click();
    // The list hears of the mark with the core's answer: until then the card is where it was and the group is shut.
    await expect(card(page, "it_know")).toBeVisible();
    expect(await isOpen(handledBox(page))).toBe(false);
    await expectFound(handledRow(page, "it_know"));
    expect(await isOpen(handledBox(page))).toBe(true);
  });

  test("the name pressed, then the core refuses: nothing is opened then, nor when the item is marked again later", async ({ page, request }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await request.post("/__test/delay", { data: { ms: 800 } });
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_know/signal$" } });
    await press(panel(page), "看过了");
    await place(page).click();
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(place(page)).toHaveCount(0);
    // Rolled back: the column offers the three actions again, the card is in the list, the group is shut.
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(card(page, "it_know")).toBeVisible();
    expect(await isOpen(handledBox(page))).toBe(false);

    await request.post("/__test/delay", { data: { ms: 0 } });
    await press(card(page, "it_know"), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");
    await expect(handledRow(page, "it_know")).toHaveCount(1);
    // The earlier press was for a sentence that is gone: it opens nothing now.
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("an item the list does not hold (it is in a daily digest): the sentence names no group", async ({ page }) => {
    await signIn(page, "/item/d1_w1");
    await expect(panel(page).locator('[data-open-item="d1_w1"]')).toBeVisible();
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    await expect(place(page)).toHaveCount(0);
    await expect(restore(page)).toBeVisible();
  });
});

// QA's return on web#89 `47290225` (internal-qa#145, 7375453191; Project 7375494826): the name was pressed beside the list, the
// core took the mark after 9.5 s, and the row stayed folded away, because the press went with the sentence after its eight
// seconds. The press is kept until that mark has its answer.
test.describe("the core answers after the sentence has gone (9.5 s)", () => {
  test.beforeEach(() => {
    test.setTimeout(60000);
  });
  const NO_COLUMN = "a narrow screen has no column beside the list: there the mark is pressed on the card, whose row is in the group from the press on (the two card cases)";

  test("beside the list, the mark is taken: the name pressed before is met then, at the same item's row", async ({ page }) => {
    test.skip(!isWide(page), NO_COLUMN);
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 9500);
    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");
    await place(page).click();
    // The sentence goes after its eight seconds. The core has not answered: the card is where it was, the group is shut.
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });
    expect(mark.status).toBeNull();
    await expect(card(page, "it_know")).toBeVisible();
    expect(await isOpen(handledBox(page))).toBe(false);

    await answered(mark, 204);
    await expectFound(handledRow(page, "it_know"));
    expect(await isOpen(handledBox(page))).toBe(true);
    await expect(handledRow(page, "it_know")).toHaveAttribute("aria-current", "true");
    await expect(handledRow(page, "it_know")).toContainText("你标的：看过了");
    await expect(page.locator("[data-found]")).toHaveCount(1);
    await expect(page).toHaveURL(/\/item\/it_know$/);
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
  });

  test("beside the list, the mark is refused: rolled back, the reason said, nothing opened; a later mark of another item leads to that item only", async ({ page, request }) => {
    test.skip(!isWide(page), NO_COLUMN);
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_know/signal$" } });
    const mark = await holdMark(page, "it_know", 9500);
    await press(panel(page), "看过了");
    await place(page).click();
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });
    expect(mark.status).toBeNull();

    await answered(mark, 500);
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(place(page)).toHaveCount(0);
    await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
    await expect(card(page, "it_know")).toBeVisible();
    await expect(handledRow(page, "it_know")).toHaveCount(0);
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);

    // Another item is marked: that alone opens nothing. Its own name, pressed, leads to it and to nothing else.
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「今天处理过的」。");
    await expect(handledRow(page, "it_skip")).toHaveCount(1);
    expect(await isOpen(handledBox(page))).toBe(false);
    await place(page).click();
    await expectFound(handledRow(page, "it_skip"));
    await expect(page.locator("[data-found]")).toHaveCount(1);
    await expect(handledRow(page, "it_know")).toHaveCount(0);
  });

  test("on the card, the mark is taken: the row is in the group from the press on, the name leads to it at once, and the answer leaves it there", async ({ page }) => {
    await signIn(page);
    const mark = await holdMark(page, "it_know", 9500);
    await press(card(page, "it_know"), "看过了");
    await place(page).click();
    await expectFound(handledRow(page, "it_know"));
    expect(mark.status).toBeNull();
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 12000 });

    await answered(mark, 204);
    await expect(handledRow(page, "it_know")).toBeVisible();
    await expect(handledRow(page, "it_know")).toContainText("你标的：看过了");
    expect(await isOpen(handledBox(page))).toBe(true);
    await expect(card(page, "it_know")).toHaveCount(0);
  });

  test("on the card, the mark is refused: the row leaves the group, the card is back, the reason is said; a later mark of another item leads to that item only", async ({ page, request }) => {
    await signIn(page);
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_know/signal$" } });
    const mark = await holdMark(page, "it_know", 9500);
    await press(card(page, "it_know"), "看过了");
    await place(page).click();
    await expectFound(handledRow(page, "it_know"));

    await answered(mark, 500);
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(place(page)).toHaveCount(0);
    await expect(card(page, "it_know")).toBeVisible();
    await expect(handledRow(page, "it_know")).toHaveCount(0);
    await expect(page.locator("[data-found]")).toHaveCount(0);

    await press(card(page, "it_skip"), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「今天处理过的」。");
    await expect(handledRow(page, "it_skip")).toHaveCount(1);
    await expect(page.locator("[data-found]")).toHaveCount(0);
    await place(page).click();
    await expectFound(handledRow(page, "it_skip"));
    await expect(page.locator("[data-found]")).toHaveCount(1);
    await expect(handledRow(page, "it_know")).toHaveCount(0);
  });
});

// Project's addition to the return (7375494826, point 3): the press is void when, before the core answers, the user takes
// the mark back or marks another item; and nothing is opened for a list the user has left by then.
test.describe("the name pressed, and then something else is done before the core answers", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1100, "the row comes later than the press only beside the list, on a wide screen");

  test("Restore, pressed in the sentence: the mark is taken back once the core has taken it, and nothing is opened", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await place(page).click();
    await restore(page).click();
    await answered(mark, 204);
    await expect(page.locator(".said")).toHaveText("已挽回。");
    await expect(card(page, "it_know")).toBeVisible();
    await expect(handledRow(page, "it_know")).toHaveCount(0);
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("another item is marked: the earlier item comes into the group with the core's answer, and the group stays shut", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await place(page).click();
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「今天处理过的」。");
    await answered(mark, 204);
    await expect(handledRow(page, "it_know")).toHaveCount(1);
    await expect(handledRow(page, "it_skip")).toHaveCount(1);
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("the user leaves Today: nothing is opened when the core answers, nor on the way back", async ({ page }) => {
    await signIn(page, "/item/it_know");
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
    const mark = await holdMark(page, "it_know", 2500);
    await press(panel(page), "看过了");
    await place(page).click();
    await page.locator('nav a[href="/digest"]').first().click();
    await expect(page.locator("article[data-day]")).toBeVisible();
    await expect.poll(() => mark.status, { timeout: 20000 }).toBe(204);
    await expect(page).toHaveURL(/\/digest$/);

    await page.locator('nav a[href="/"]').first().click();
    await expect(handledBox(page)).toBeVisible();
    await expect(handledRow(page, "it_know")).toHaveCount(1);
    expect(await isOpen(handledBox(page))).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });
});

test.describe("the daily digest of the same day", () => {
  test.beforeEach(async ({ request }) => {
    // Today's digest is written: what was in Today is in it.
    expect((await request.post("/__test/digest-today")).ok()).toBe(true);
  });

  test("pressed on the card: the sentence names The rest; the name opens the rest at the item's line; it is found again after a reload and comes back on Restore", async ({ page }) => {
    await signIn(page, "/digest");
    await expect(card(page, "it_worth")).toBeVisible();
    expect(await isOpen(restBox(page))).toBe(false);

    await press(card(page, "it_worth"), "不感兴趣");
    await expect(card(page, "it_worth")).toHaveCount(0);
    await expect(sentence(page)).toHaveText("标了不感兴趣，已移到「其余的」。");
    await expect(place(page)).toHaveText("其余的");
    await expect(restore(page)).toBeVisible();
    expect(await isOpen(restBox(page))).toBe(false);

    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    expect(await isOpen(restBox(page))).toBe(true);
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：不感兴趣");
    await expect(page.locator("[data-found]")).toHaveCount(1);

    await page.reload();
    await expect(page.locator("article[data-day]")).toBeVisible();
    await expect(card(page, "it_worth")).toHaveCount(0);
    await restBox(page).locator("summary").click();
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：不感兴趣");

    await restRow(page, "it_worth").getByRole("button", { name: "挽回" }).click();
    await expect(page.locator(".said")).toHaveText("已挽回。");
    await expect(card(page, "it_worth")).toBeVisible();
    await page.reload();
    await expect(card(page, "it_worth")).toBeVisible();
    await expect(restRow(page, "it_worth")).toHaveCount(0);
  });

  test("pressed in the column beside the digest: the item stays open there; the name leads to its line in the rest; a line of the rest is not said to have moved", async ({ page }) => {
    test.skip(!isWide(page), "the column beside the digest is for wide screens");
    await signIn(page, "/digest?item=it_worth");
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
    await expect(card(page, "it_worth")).toHaveAttribute("aria-current", "true");

    await press(panel(page), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「其余的」。");
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
    await expect(panel(page).getByTestId("item-state")).toContainText("看过了");
    await expect(panel(page).getByTestId("item-state").getByRole("button", { name: "挽回" })).toBeVisible();

    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    await expect(restRow(page, "it_worth")).toHaveAttribute("aria-current", "true");
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("你标的：看过了");
    await expect(page).toHaveURL(/\/digest\?item=it_worth$/);

    // A line that was in the rest all along (the assistant did not judge it worth a deep dive): marked, it stays there.
    await restRow(page, "it_know").locator("a").click();
    await expect(panel(page).locator('[data-open-item="it_know"]')).toBeVisible();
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
    await press(page.locator(".actionbar"), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了。");
    await expect(place(page)).toHaveCount(0);
    await expect(restore(page)).toBeVisible();
    await expect(page.getByTestId("item-state")).toContainText("看过了");
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });
  test.beforeEach(async ({ request }) => {
    await reset(request, { account_lang: "en" });
  });

  test("Today names Handled today, a daily digest The rest, and each name leads to the row", async ({ page, request }) => {
    await signIn(page);
    await card(page, "it_know").locator(".actions button", { hasText: "Seen" }).click();
    await expect(sentence(page)).toHaveText("Marked seen. Moved to “Handled today”.");
    await expect(place(page)).toHaveText("Handled today");
    await place(page).click();
    await expectFound(handledRow(page, "it_know"));
    await expect(handledRow(page, "it_know")).toContainText("You marked it: Seen");

    expect((await request.post("/__test/digest-today")).ok()).toBe(true);
    await page.goto("/digest");
    await card(page, "it_worth").locator(".actions button", { hasText: "Not interested" }).click();
    await expect(sentence(page)).toHaveText("Marked not interested. Moved to “The rest”.");
    await expect(place(page)).toHaveText("The rest");
    await place(page).click();
    await expectFound(restRow(page, "it_worth"));
    await expect(restRow(page, "it_worth").getByTestId("rest-state")).toHaveText("You marked it: Not interested");
  });
});

// internal-qa#146: on a wide screen the handled items stood on the page twice, in the list's group and in the column beside it.
test.describe("handled items are listed once", () => {
  const ids = ["it_queued", "it_skip", "it_know"];
  /** How often each handled item is on the page, and where. */
  const rows = (page: Page) =>
    page.evaluate(
      (wanted) =>
        wanted.map((id) => {
          const all = [...document.querySelectorAll(`[data-handled="${id}"]`)];
          return { id, n: all.length, inList: all.filter((el) => el.closest('[data-part="handled"]')).length, beside: all.filter((el) => el.closest('[data-testid="panel"]')).length };
        }),
      ids,
    );
  const once = ids.map((id) => ({ id, n: 1, inList: 1, beside: 0 }));

  test("wide, nothing open: one row an item, in the list; the column beside it counts them and lists none, also after opening, shutting and a reload", async ({ page }) => {
    test.skip(!isWide(page), "the column beside the list is for wide screens");
    await signIn(page);
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(card(page, "it_skip")).toHaveCount(0);
    await press(card(page, "it_know"), "看过了");
    await expect(card(page, "it_know")).toHaveCount(0);

    const handledCount = panel(page).getByTestId("today-counts").locator('[data-stat="handled"] .stat-n');
    const check = async () => {
      await expect(handledCount).toHaveText("3");
      await expect(handledBox(page).locator("summary")).toHaveText("今天处理过的 · 3 条");
      expect(await rows(page)).toEqual(once);
      await expect(panel(page).locator("[data-handled]")).toHaveCount(0);
      await expect(page.getByTestId("rest-handled")).toHaveCount(0);
      // The column keeps its four numbers and the month.
      await expect(panel(page).getByTestId("today-counts").locator(".stat-label")).toHaveText(["今天存入", "在等解读", "解读待看", "今天处理过的"]);
      await expect(panel(page).getByTestId("month-panel")).toBeVisible();
    };
    await check();
    await handledBox(page).locator("summary").click();
    expect(await isOpen(handledBox(page))).toBe(true);
    await expect(handledRow(page, "it_skip")).toContainText("你标的：不感兴趣");
    await expect(handledRow(page, "it_know")).toContainText("你标的：看过了");
    await check();
    await handledBox(page).locator("summary").click();
    expect(await isOpen(handledBox(page))).toBe(false);
    await check();
    await page.reload();
    await expect(handledBox(page)).toBeVisible();
    await check();
  });

  test.describe("narrow, 390 px", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("one column: the group is there once, with one row an item", async ({ page }) => {
      await signIn(page);
      await press(card(page, "it_skip"), "不感兴趣");
      await expect(card(page, "it_skip")).toHaveCount(0);
      await press(card(page, "it_know"), "看过了");
      await expect(card(page, "it_know")).toHaveCount(0);
      await expect(page.locator('[data-part="handled"]')).toHaveCount(1);
      await expect(handledBox(page).locator("summary")).toHaveText("今天处理过的 · 3 条");
      expect(await rows(page)).toEqual(once);
      await expect(page.getByTestId("panel")).toHaveCount(0);
      await page.reload();
      await expect(handledBox(page).locator("summary")).toHaveText("今天处理过的 · 3 条");
      expect(await rows(page)).toEqual(once);
    });
  });
});
