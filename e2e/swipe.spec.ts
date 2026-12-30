// W7: the finger's swipe on a card. Since web#245 Today is one list of like cards (`li.today-row`); a card with an
// analysis nobody handled yet is the one that swipes (`.swipe > .swipe-top` around its link). It stays in its place
// with a new mark while the sentence about it stands, and is under "handled" at the foot of the list once that
// sentence has gone (web#368). A daily digest's cards swipe as before.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, handledLast, reset, signIn, swipe } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

/** One card of Today's one list (web#245), and the part of it a finger drags. */
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
const top = (id: string) => `.page.today li.today-row[data-item="${id}"] .swipe-top`;
const order = (page: Page) => page.locator(".page.today li.today-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));

test("W7: on a phone an analysis swipes right into the deep-dive queue, left to not interested", async ({ page, isMobile }) => {
  test.skip(!isMobile, "swiping exists on touch screens only");
  await signIn(page);
  await expect(row(page, "it_know")).toBeVisible();
  const before = await order(page);
  await swipe(page, top("it_know"), 220);
  await expect(page.locator(".said")).toContainText("已加入深挖队列。");
  // The swiped card does not move under the finger; its mark says what was done.
  await expect(row(page, "it_know")).toHaveAttribute("data-mark", "queued");

  await swipe(page, top("it_skip"), -220);
  // The sentence is the plain one: Today has no group to name any more (web#245).
  await expect(page.locator(".said")).toContainText("标了不感兴趣。");
  expect(await page.locator(".said").getByTestId("said-place").count()).toBe(0);
  await expect(row(page, "it_skip")).toHaveAttribute("data-mark", "not_interested");

  // A short drag does nothing; "seen" has no swipe.
  await swipe(page, top("it_worth"), 40);
  await expect(row(page, "it_worth")).toHaveAttribute("data-mark", "worth_deep_dive");
  // The first one swiped is under "handled" since its sentence gave way to the second's; the second is still where
  // it was swiped (web#368).
  const SEED = ["it_saved", "it_triaged", "it_worth", "it_queued", "it_know", "it_skip", "it_unavail"];
  expect(before).toEqual(handledLast(SEED, "it_queued"));
  expect(await order(page)).toEqual(handledLast(SEED, "it_queued", "it_know"));
  // A handled card is not swiped again: the way back is on its item.
  await expect(row(page, "it_know").locator(".swipe")).toHaveCount(0);
  await expect(row(page, "it_skip").locator(".swipe")).toHaveCount(0);

  await page.goto("/notes/queue");
  await expect(page.locator('.queue-item[data-item="it_know"]')).toBeVisible();
  // No assistant was chosen and nothing was opened: it waits to be read.
  await expect(page.locator('.queue-item[data-item="it_know"] [data-testid="mark"]')).toHaveText("等着读");
});

test("W7: a daily digest card swipes the same way", async ({ page, isMobile }) => {
  test.skip(!isMobile, "swiping exists on touch screens only");
  await signIn(page, "/digest");
  await swipe(page, '[data-part="worth"] [data-item="d1_w1"]', 220);
  await expect(page.locator(".said")).toContainText("已加入深挖队列。");
  await expect(page.locator('[data-part="worth"] [data-item="d1_w1"]')).toHaveCount(0);
  await swipe(page, '[data-part="worth"] [data-item="d1_w2"]', -220);
  await expect(page.locator(".said")).toContainText("标了不感兴趣，已移到「其余的」。");
  await page.locator('[data-part="rest"] summary').click();
  await expect(page.locator('.rest-line[data-item="d1_w1"]')).toContainText("在深挖队列里");
  await expect(page.locator('.rest-line[data-item="d1_w2"]')).toContainText("不感兴趣");
});

test("W7: there is no swipe on wide screens", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await signIn(page);
  await expect(page.locator('.page.today li.today-row[data-mark="worth_deep_dive"]').first()).toBeVisible();
  await expect(page.locator(".swipe")).toHaveCount(0);
});
