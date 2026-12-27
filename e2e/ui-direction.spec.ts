// The interface follows the interaction prototype (spec: product/form.md "样子和位置", W6/W8): the reading before the
// original, what can be done at the foot and only what is true, gold ink for the one hint, no explaining paragraphs on
// the daily screens. The save controls and the notice have their tests in inbox.spec.ts; the width of the page in overflow.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saveControl, signIn, actionBar, openAgain, digestRows } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const rgb = (page: Page, selector: string, prop = "color") => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p as "color"], prop);

test("an analysed item: the reading first, the original shut until it is asked for", async ({ page }) => {
  await signIn(page, "/item/it_worth");
  const reading = page.locator("section.read");
  const original = page.locator("details.original");
  await expect(reading.locator("dl.fields")).toBeVisible();
  await expect(original).not.toHaveAttribute("open", "");
  // The reading is above the original.
  const a = (await reading.boundingBox())!;
  const b = (await original.boundingBox())!;
  expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
  // The original's words are not on the screen until it is opened; opening shows them, and its link.
  await expect(page.locator(".original-body")).toBeHidden();
  await original.locator("> summary").click();
  await expect(page.locator(".original-body")).toBeVisible();
  await expect(original.getByRole("link", { name: "blog.example.dev" })).toBeVisible();
  await original.locator("> summary").click();
  await expect(page.locator(".original-body")).toBeHidden();
});

test("an item nobody has read yet: the original is open, and it says where the item is, not what to do", async ({ page }) => {
  await signIn(page, "/item/it_triaged");
  await expect(page.locator("details.original")).toHaveAttribute("open", "");
  await expect(page.locator(".original-body")).toBeVisible();
  await expect(page.getByTestId("item-stage")).toHaveText("等 阿读 解读");
  // Nothing to decide yet: no action is offered. (On a wide screen the foot of the column is there all the same, with
  // the way to the original: web#285.)
  await expect(actionBar(page).locator(".actions button")).toHaveCount(0);
  await page.goto("/item/it_saved");
  await expect(page.getByTestId("item-stage")).toHaveText("已收到，正在处理");
  await expect(actionBar(page).locator(".actions button")).toHaveCount(0);
});

test("when the reading arrives while the page is open, the original stays as the user left it", async ({ page, request }) => {
  await signIn(page, "/item/it_triaged");
  await expect(page.locator("details.original")).toHaveAttribute("open", "");
  expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
  await expect(page.locator("section.read dl.fields")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("details.original")).toHaveAttribute("open", "");
  await expect(actionBar(page)).toBeVisible();
});

test("what the page could not read is said where the reading would be, whatever the original does", async ({ page }) => {
  await signIn(page, "/item/it_unavail");
  await expect(page.locator("section.read")).toContainText("没取到内容");
  await expect(page.getByTestId("unavailable-hint")).toBeVisible();
  await expect(page.locator("details.original")).not.toHaveAttribute("open", "");
});

test("the actions are at the foot, only for an item that has a reading, and follow what is true of it", async ({ page, isMobile }) => {
  await signIn(page, "/item/it_worth");
  const bar = actionBar(page);
  await expect(bar).toBeVisible();
  await expect(bar.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  const vh = page.viewportSize()!.height;
  const box = (await bar.boundingBox())!;
  expect(box.y).toBeGreaterThan(vh / 2);
  if (isMobile) expect(box.y + box.height).toBeLessThanOrEqual((await page.locator("nav.nav").boundingBox())!.y + 0.5);
  // Deep dive is pressed once (web#286): the item is in the queue and nothing is asked. The button stays, says so and
  // leads to the item's entry of the queue (a link now); "Undo" in the sentence takes it out again.
  await bar.getByRole("button", { name: "深挖" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Beside Today's list the column goes on after "Deep dive" as after a mark (web#650).
  await openAgain(page, "it_worth");
  await expect(bar.locator(".actions .btn")).toHaveText(["不感兴趣", "看过了", "已在深挖队列"]);
  await expect(bar.locator('[data-act="deep_dive"]')).toHaveAttribute("href", "/notes/queue?read=it_worth");
  await page.locator(".said").getByRole("button", { name: "撤销" }).click();
  await expect(bar.locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  await expect(bar.locator('[data-act="deep_dive"]')).toBeEnabled();
  // Marked seen: the bar says so, with the way back, and no longer offers what was done.
  await bar.getByRole("button", { name: "看过了" }).click();
  await openAgain(page, "it_worth");
  await expect(page.getByTestId("item-state")).toContainText("看过了");
  await expect(page.getByTestId("item-state").getByRole("button", { name: "撤销" })).toBeVisible();
  await expect(bar.locator(".actions button")).toHaveText(["不感兴趣", "深挖"]);
  await page.getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
  await expect(page.getByTestId("item-state")).toHaveCount(0);
});

test("gold ink is for the one hint: 'worth a deep dive' is in it, in light and in dark; the other verdicts are not", async ({ page, browser, baseURL }) => {
  await signIn(page, "/item/it_worth");
  await expect(page.locator("section.read .verdict-worth")).toHaveText("值得深挖");
  // Light theme: the darker gold the tokens name (never the brand gold itself as a word).
  expect(await rgb(page, "section.read .verdict-worth")).toBe("rgb(121, 86, 0)");
  await page.goto("/item/it_know");
  await expect(page.locator("section.read").getByText("知道就行")).toBeVisible();
  await expect(page.locator("section.read .verdict-worth")).toHaveCount(0);

  const ctx = await browser.newContext({ colorScheme: "dark", baseURL, locale: "zh-CN" });
  const dark = await ctx.newPage();
  await signIn(dark, "/item/it_worth");
  await expect(dark.locator("section.read .verdict-worth")).toBeVisible();
  expect(await rgb(dark, "section.read .verdict-worth")).toBe("rgb(242, 210, 125)");
  await ctx.close();
});

test("the daily screens carry no paragraph of instructions: the calendar page has its dots and its rule of what they count, not how to use them", async ({ page }) => {
  await signIn(page, "/calendar");
  await expect(page.getByTestId("cal-legend")).toBeVisible();
  await expect(page.locator(".calendar-page")).not.toContainText("有每日摘要的那天可以点开");
  await expect(page.locator(".calendar-page")).not.toContainText("选中一个圆点，右边显示那一天");
});

test("controls are as big as the tokens say, buttons are pills, cards are rounded by the scale, and nothing uses the old 6px", async ({ page }) => {
  await signIn(page);
  // Today's cards are the small ones of web#245 (three lines each); a card that holds a whole analysis is on the daily digest.
  await expect(page.locator("a.tcard").first()).toBeVisible();
  // What saves: the one round button of the row at the foot (web#283 on a phone, every width since web#285).
  await expect(saveControl(page)).toBeVisible();
  const measure = (el: HTMLElement | SVGElement) => {
    const box = el.getBoundingClientRect();
    // A radius given as a share of the box ("50%") is worked out in px, as one given in px is read.
    const r = getComputedStyle(el).borderTopLeftRadius;
    return { h: box.height, w: box.width, radius: r.endsWith("%") ? (parseFloat(r) / 100) * box.height : parseFloat(r) };
  };
  const sizes = { card: await page.locator("a.tcard").first().evaluate(measure) };
  const plus = await saveControl(page).evaluate(measure);
  expect(plus.h).toBeGreaterThanOrEqual(44);
  expect(plus.w).toBe(plus.h);
  expect(plus.radius).toBeGreaterThanOrEqual(plus.h / 2 - 1);
  // The scale has two steps for a block: 14 for a small one and 20 for a card. A card of Today's list was the small
  // one from web#245; since web#427 it is rounded as the scale says a card is, like the daily digest's. Neither is
  // the old 6.
  expect(sizes.card.radius).toBe(20);
  // From 761 px wide the daily digest has rows and no cards (web#350).
  if (digestRows(page)) return;
  await page.goto("/digest");
  const worth = page.locator('[data-part="worth"] .card').first();
  await expect(worth).toBeVisible();
  expect(await worth.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBe(20);
});
