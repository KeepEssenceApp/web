// internal-qa#145: the two ways on from a sentence, in one build (the queue's part on top of the handled items' part;
// Project's ruling 7376799319 §2 and §5.4, QA's note 7375918712). Both parts gave the sentence said after an action
// something to press:
// - after "Seen" / "Not interested": the name of the group the item is in now, which opens that group at the item's row
//   on the page the user is on;
// - after "Added to the deep-dive queue": a link to the item's row on the Notes page, followed once the core has taken
//   the item.
// A merge that keeps one side only loses the other. These cases press both on one page, one after the other, and both
// refusals: neither leads anywhere then. Each way's own cases are in qa-145-destination.spec.ts and qa-145.spec.ts.
// Synthetic data only: the fake core's seed and its `/__test/delay` and `/__test/fail-next` hooks.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, swipe } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");
test.beforeEach(async ({ request }) => {
  await reset(request);
});
test.afterEach(async ({ request }) => {
  await request.post("/__test/delay", { data: { ms: 0 } });
});

const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
/** The sentence itself, without what stands beside it. */
const sentence = (page: Page) => page.locator(".said > span");
/** The group's name in the sentence about a mark. */
const place = (page: Page) => page.getByTestId("said-place");
/** The link to the queue row in the sentence about the queue. */
const link = (page: Page) => page.getByTestId("said-link");
const card = (page: Page, id: string) => page.locator(`.card[data-item="${id}"]`);
const handledBox = (page: Page) => page.locator('[data-part="handled"] details');
const handledRow = (page: Page, id: string) => page.locator(`[data-handled="${id}"]`);
const queueRow = (page: Page, id: string) => page.locator(`li.queue-row[data-item="${id}"]`);
const press = (within: Locator, name: string) => within.locator(".actions button", { hasText: name }).click();
const isOpen = (box: Locator) => box.evaluate((el) => (el as HTMLDetailsElement).open);

test.describe("the two ways on from a sentence are both there (internal-qa#145)", () => {
  test("one page, one after the other: the mark's sentence names its group and leads to the row there; the queue's sentence leads to the row on Notes", async ({ page }) => {
    await signIn(page);
    await expect(card(page, "it_know")).toBeVisible();

    // A mark: the group is named where it stands in the sentence, and there is no link to Notes.
    await press(card(page, "it_know"), "看过了");
    await expect(sentence(page)).toHaveText("标了看过了，已移到「今天处理过的」。");
    await expect(place(page)).toHaveText("今天处理过的");
    await expect(link(page)).toHaveCount(0);
    await place(page).click();
    await expect(handledRow(page, "it_know")).toBeInViewport();
    await expect(handledRow(page, "it_know")).toHaveAttribute("data-found", "");
    expect(await isOpen(handledBox(page))).toBe(true);
    // The row is on the page the user is on: the address has not changed.
    expect(await here(page)).toBe("/");

    // Another item goes into the queue: the sentence has the link to its row, and names no group.
    await page.locator('[data-item="it_worth"] .actions').getByRole("button", { name: "深挖", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "加入深挖队列", exact: true }).click();
    await expect(sentence(page)).toHaveText("已加入深挖队列。");
    await expect(place(page)).toHaveCount(0);
    await expect(link(page)).toHaveText("在笔记页看");
    await expect(link(page)).toHaveAttribute("href", "/notes?row=it_worth");
    await link(page).click();
    await expect.poll(() => here(page)).toBe("/notes?row=it_worth");
    await expect(queueRow(page, "it_worth")).toHaveAttribute("data-landed", "true");
    await expect(queueRow(page, "it_worth")).toBeInViewport();
    await expect(page.locator(".said")).toHaveCount(0);

    // Back on Today the item marked first is where its sentence said, and nothing is marked as found any more.
    await page.goBack();
    expect(await here(page)).toBe("/");
    await expect(card(page, "it_know")).toHaveCount(0);
    await handledBox(page).evaluate((el) => ((el as HTMLDetailsElement).open = true));
    await expect(handledRow(page, "it_know")).toBeVisible();
    await expect(page.locator("[data-found]")).toHaveCount(0);
  });

  test("both refused: the mark is rolled back and names no group; the queue's link, pressed before the answer, leads nowhere; the reason is said each time", async ({ page, request, isMobile }) => {
    await signIn(page);
    await expect(card(page, "it_skip")).toBeVisible();

    // The mark is refused.
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_skip/signal$" } });
    await press(card(page, "it_skip"), "不感兴趣");
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(place(page)).toHaveCount(0);
    await expect(link(page)).toHaveCount(0);
    await expect(card(page, "it_skip")).toBeVisible();
    await expect(handledRow(page, "it_skip")).toHaveCount(0);
    await expect(page.locator("[data-found]")).toHaveCount(0);
    expect(await here(page)).toBe("/");

    // Adding straight to the queue, with no dialog, is the swipe: the core's refusal can only reach a sentence there.
    if (!isMobile) return;
    await request.post("/__test/delay", { data: { ms: 800 } });
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/deep-read-queue/it_know$" } });
    await swipe(page, '[data-item="it_know"]', 220);
    await expect(sentence(page)).toHaveText("已加入深挖队列。");
    await expect(place(page)).toHaveCount(0);
    await link(page).click();
    await expect(page.locator(".said.bad")).toBeVisible({ timeout: 10000 });
    await request.post("/__test/delay", { data: { ms: 0 } });
    expect(await here(page)).toBe("/");
    await expect(link(page)).toHaveCount(0);
    await expect(place(page)).toHaveCount(0);
    // The card is back, and the queue the core gives does not hold the item.
    await expect(card(page, "it_know")).toBeVisible();
    const queue = await (await request.get("/v1/deep-read-queue", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).json();
    expect(queue.entries.map((e: { item_id: string }) => e.item_id)).not.toContain("it_know");
  });
});
