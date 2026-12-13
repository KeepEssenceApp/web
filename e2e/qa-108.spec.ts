// Internal QA #108: an item's own page has the status bar (rule A5). Where an item opens on a page of its own, without
// the bar the user never sees whether the assistant is at work. On a wide screen the item sits beside its list, whose
// page carries the bar, and the item must not add a second one.
// Since web#285 an item of Today, between a phone and a wide screen (761 to 1023 px), is slid in over Today from the
// right: Today is under it with its bar, and the item adds none. An item opened from the deep-dive queue is still a
// page of its own at that width, with the bar.
// Since web#282 a phone has no status bar on any page, and no mark that opens one: an item's page there has the way
// back alone, and the red mark on the settings' entry says when the assistants are in trouble (`web-282.spec.ts`). The
// width between a phone and a wide screen keeps the one line.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const ITEMS = ["it_triaged", "it_saved"]; // one analysed, one not read yet: the bar is on both

/** A phone is the phone project; the other project is made as narrow as a tablet (not wide, not a phone) to see the other layout. */
async function narrowScreen(page: Page, isMobile: boolean) {
  if (!isMobile) await page.setViewportSize({ width: 900, height: 900 });
}

test.describe("QA #108: the item page has the status bar", () => {
  for (const id of ITEMS) {
    test(`${id}, in Chinese: the way back alone on a phone, one line on a tablet width`, async ({ page, request, isMobile }) => {
      await reset(request);
      await narrowScreen(page, isMobile);
      await signIn(page, `/item/${id}`);
      await expect(page.locator("[data-open-item]")).toBeVisible();
      if (isMobile) {
        const top = page.locator(".item-top");
        await expect(top.locator("a.back")).toBeVisible();
        await expect(page.locator(".status, .status-mark, .status-pop, .status-press")).toHaveCount(0);
        await expect(top.locator("> *")).toHaveCount(1);
      } else {
        // Slid in over Today: one bar on the screen, Today's, and none in the item.
        await expect(page.getByTestId("slide").locator("[data-open-item]")).toBeVisible();
        const bar = page.locator(".status");
        await expect(bar).toHaveCount(1);
        await expect(bar).toHaveAttribute("aria-label", "助手的状态");
        await expect(bar).toContainText("2 个助手在干活");
        await expect(page.getByTestId("slide").locator(".status, .status-press")).toHaveCount(0);
      }
    });
  }

  test("in English the bar is there too", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "a phone has no bar (web#282)");
    await reset(request, { account_lang: "en" });
    await narrowScreen(page, isMobile);
    await signIn(page, "/item/it_triaged");
    await expect(page.getByTestId("slide").locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(".status")).toHaveCount(1);
    await expect(page.locator(".status")).toHaveAttribute("aria-label", "Assistant status");
    await expect(page.locator(".status")).toContainText(/working/);
  });

  test("the manage tier goes from the bar to Assistants", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "a phone has no bar (web#282)");
    await reset(request);
    await narrowScreen(page, isMobile);
    await signIn(page, "/item/it_triaged");
    await expect(page.getByTestId("slide").locator("[data-open-item]")).toBeVisible();
    // The bar is Today's, under the item that slid in: the item is closed first.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    await page.locator("a.status-press").click();
    await expect(page).toHaveURL(/\/assistants$/);
  });

  test("an item opened from the deep-dive queue of Notes has it as well (not on a phone), and the way back still goes to the queue", async ({ page, request, isMobile }) => {
    await reset(request);
    await narrowScreen(page, isMobile);
    await signIn(page, "/notes/queue?item=it_triaged");
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(".item-top .status-mark, .item-top .status")).toHaveCount(isMobile ? 0 : 1);
    await page.locator(".item-top a.back").click();
    await expect(page).toHaveURL(/\/notes\/queue$/);
  });

  test("beside a list (wide screen) there is one status bar, not two", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "the panel is for wide screens");
    await reset(request);
    await signIn(page, "/item/it_triaged");
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(".status")).toHaveCount(1);
    await expect(page.locator(".item-top")).toHaveCount(0);
    // Beside Today's list there is always an item open (web#285): the column has nothing to close.
    await expect(page.getByTestId("panel").locator("[data-open-item]")).toBeVisible();
    await expect(page.getByTestId("panel-close")).toHaveCount(0);
  });

  test("a phone: the top line is the way back, and nothing sticks out at the sides", async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await reset(request);
    await signIn(page, "/item/it_triaged");
    await expect(page.locator(".item-top a.back")).toBeVisible();
    await expect(page.locator(".item-top .status-mark")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // With the assistants in trouble the page still has no bar: the mark on the settings' entry says so.
    await reset(request, { all_quiet: true });
    await page.evaluate(() => localStorage.clear());
    await signIn(page, "/item/it_triaged");
    await expect(page.locator(".item-top a.back")).toBeVisible();
    await expect(page.locator(".status, .status-mark")).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
  });
});
