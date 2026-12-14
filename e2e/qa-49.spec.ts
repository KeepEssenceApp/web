// QA #49: the count of today's saves moves with the save, not later.
// It was the status bar's "saved today". No screen has a status bar (web#282 a phone, web#285 every other width): the
// count is the one above Today's list, of the items on it.
import { expect, test } from "@playwright/test";
import { FAKE, reset, signIn, openInbox } from "./helpers";

test.beforeEach(async ({ request }) => {
  await reset(request);
});


test("QA #49: the count above the list follows a save at once", async ({ page }) => {
  await signIn(page, "/");
  const head = page.getByTestId("today-list-head");
  const said = /还有 (\d+) 条/;
  await expect(head).toContainText(said);
  const before = Number(said.exec((await head.textContent()) ?? "")?.[1] ?? NaN);
  for (let i = 1; i <= 3; i++) {
    await openInbox(page);
    await page.locator(".inbox-box").fill(`第 ${i} 条，用来数数 ${Date.now()}`);
    await page.locator(".inbox-box").press("Meta+Enter");
    await expect(head).toContainText(`还有 ${before + i} 条`, { timeout: 3000 });
  }
});

// Until web#285 a wide screen had the same numbers a second and a third time, in the column beside the list (four counts
// and the month's card), and the cases here held the three places to one step. That column shows the open item now and
// says no number: the line above the list is the one place left, and it follows the first save too.
test("QA #49: on a wide screen the column beside the list says none of these numbers any more; the count above the list follows the first save", async ({ page }, info) => {
  test.skip(!FAKE, "needs an account that has saved nothing today");
  test.skip(info.project.name !== "desktop", "the column beside the list is on wide screens only");
  await reset(page.request, { empty: true });
  await signIn(page, "/");
  // Nothing saved: no list and no count, and no status bar says one.
  await expect(page.getByTestId("start")).toBeVisible();
  const head = page.getByTestId("today-list-head");
  await expect(head).toHaveCount(0);
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.getByTestId("panel").getByTestId("today-counts")).toHaveCount(0);
  await expect(page.getByTestId("panel").getByTestId("month-panel")).toHaveCount(0);
  await openInbox(page);
  await page.locator(".inbox-box").fill(`同一页上只剩一处 ${Date.now()}`);
  await page.getByTestId("inbox-save").click();
  await expect(head).toContainText("还有 1 条", { timeout: 3000 });
  await expect(page.getByTestId("panel").getByTestId("today-counts")).toHaveCount(0);
  // What was saved is open beside the list: it is the newest, and no item is named in the address.
  await expect(page.getByTestId("panel").locator("[data-open-item]")).toBeVisible();
});
