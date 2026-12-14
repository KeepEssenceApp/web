// Internal QA #108: where an item is on the screen, the user can still see when the assistants are in trouble (rule A5).
// It was held by a status bar on the item's own page. No screen has a status bar any more (web#282 a phone, web#285
// every other width): an item's page has the way back alone, and the red mark on the settings' entry, in the row at the
// foot, says when the assistants are in trouble (`web-282.spec.ts`). Today has one line under its title then, and only then.
// Since web#285 an item of Today, between a phone and a wide screen (761 to 1023 px), is slid in over Today from the
// right, and on a wide screen it is beside Today's list. An item opened from the deep-dive queue is a page of its own
// below 1024 px.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const ITEMS = ["it_triaged", "it_saved"]; // one analysed, one not read yet: the same on both
const BAR = ".status, .status-mark, .status-pop, .status-press";
/** Today's one line when it is about the assistants (it can also be about a daily digest, which the seed has unread). */
const TROUBLE_LINE = '[data-testid="today-line"][data-line="trouble"]';

/** A phone is the phone project; the other project is made as narrow as a tablet (not wide, not a phone) to see the other layout. */
async function narrowScreen(page: Page, isMobile: boolean) {
  if (!isMobile) await page.setViewportSize({ width: 900, height: 900 });
}

test.describe("QA #108: the item page has no status bar, and the mark on the settings' entry says when the assistants are in trouble", () => {
  for (const id of ITEMS) {
    test(`${id}, in Chinese: the way back alone on a phone, slid in over Today on a tablet width, no bar and no word of trouble while all is well`, async ({ page, request, isMobile }) => {
      await reset(request);
      await narrowScreen(page, isMobile);
      await signIn(page, `/item/${id}`);
      await expect(page.locator("[data-open-item]")).toBeVisible();
      if (isMobile) {
        const top = page.locator(".item-top");
        await expect(top.locator("a.back")).toBeVisible();
        await expect(top.locator("> *")).toHaveCount(1);
      } else {
        // Slid in over Today, which is under it.
        await expect(page.getByTestId("slide").locator("[data-open-item]")).toBeVisible();
        await expect(page.locator(".page.today")).toHaveCount(1);
      }
      // Nothing is wrong: no bar anywhere, no line about the assistants under Today's title, no mark.
      await expect(page.locator(BAR)).toHaveCount(0);
      await expect(page.locator(TROUBLE_LINE)).toHaveCount(0);
      await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
    });
  }

  test("in English the mark is there too, and says what it is", async ({ page, request, isMobile }) => {
    await reset(request, { account_lang: "en", all_quiet: true });
    await narrowScreen(page, isMobile);
    await signIn(page, "/item/it_triaged");
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(BAR)).toHaveCount(0);
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toHaveAttribute("aria-label", "Something is wrong with an assistant");
  });

  test("the manage tier goes from Today's line, under the item, to Assistants", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "on a phone the item is a page of its own, with no Today under it");
    await reset(request, { all_quiet: true });
    await narrowScreen(page, isMobile);
    await signIn(page, "/item/it_triaged");
    await expect(page.getByTestId("slide").locator("[data-open-item]")).toBeVisible();
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
    // The line is Today's, under the item that slid in, and the item has none: the item is closed first.
    await expect(page.getByTestId("today-line")).toHaveCount(1);
    await expect(page.getByTestId("slide").getByTestId("today-line")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("slide")).toHaveCount(0);
    await expect(page.getByTestId("today-line")).toHaveAttribute("data-line", "trouble");
    await page.getByTestId("today-line").click();
    await expect(page).toHaveURL(/\/assistants$/);
  });

  test("an item opened from the deep-dive queue of Notes has no bar either, and the way back still goes to the queue", async ({ page, request, isMobile }) => {
    await reset(request, { all_quiet: true });
    await narrowScreen(page, isMobile);
    await signIn(page, "/notes/queue?item=it_triaged");
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(BAR)).toHaveCount(0);
    // A page of its own, with no Today under it: the mark on the settings' entry is what says the assistants are in trouble.
    await expect(page.getByTestId("today-line")).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
    await page.locator(".item-top a.back").click();
    await expect(page).toHaveURL(/\/notes\/queue$/);
  });

  test("beside a list (wide screen) there is no status bar, and Today's one line is in the list's column", async ({ page, request, isMobile }) => {
    test.skip(isMobile, "the panel is for wide screens");
    await reset(request);
    await signIn(page, "/item/it_triaged");
    await expect(page.locator("[data-open-item]")).toBeVisible();
    await expect(page.locator(BAR)).toHaveCount(0);
    await expect(page.locator(TROUBLE_LINE)).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
    await expect(page.locator(".item-top")).toHaveCount(0);
    // Beside Today's list there is always an item open (web#285): the column has nothing to close.
    await expect(page.getByTestId("panel").locator("[data-open-item]")).toBeVisible();
    await expect(page.getByTestId("panel-close")).toHaveCount(0);
    // With the assistants in trouble: one line, in the list's column and not beside the item, and the mark.
    await reset(request, { all_quiet: true });
    await page.evaluate(() => localStorage.clear());
    await signIn(page, "/item/it_triaged");
    await expect(page.getByTestId("panel").locator("[data-open-item]")).toBeVisible();
    await expect(page.getByTestId("today-line")).toHaveCount(1);
    await expect(page.getByTestId("split-list").getByTestId("today-line")).toHaveAttribute("data-line", "trouble");
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
    await expect(page.locator(BAR)).toHaveCount(0);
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
