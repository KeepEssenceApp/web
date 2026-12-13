// QA #49: the header's "saved today" count moves with the save, not later.
import { expect, test } from "@playwright/test";
import { FAKE, reset, signIn, openInbox } from "./helpers";

test.beforeEach(async ({ request }) => {
  await reset(request);
});


test("QA #49: the header count follows a save at once", async ({ page, isMobile }) => {
  await signIn(page, "/");
  // A phone has no status bar since web#282: the count there is the one above the list, of the items on it.
  const head = isMobile ? page.getByTestId("today-list-head") : page.locator('[role="status"]').first();
  const said = isMobile ? /共 (\d+) 条/ : /今天存入了 (\d+) 条/;
  await expect(head).toContainText(said);
  const before = Number(said.exec((await head.textContent()) ?? "")?.[1] ?? NaN);
  for (let i = 1; i <= 3; i++) {
    await openInbox(page);
    await page.locator(".inbox-box").fill(`第 ${i} 条，用来数数 ${Date.now()}`);
    await page.locator(".inbox-box").press("Meta+Enter");
    await expect(head).toContainText(isMobile ? `共 ${before + i} 条` : `今天存入了 ${before + i} 条`, { timeout: 3000 });
  }
});

// Until web#285 a wide screen had the same numbers a second and a third time, in the column beside the list (four counts
// and the month's card), and the cases here held the three places to one step. That column shows the open item now and
// says no number: the status line is the one place left, and the case above holds it to the save.
test("QA #49: on a wide screen the column beside the list says none of these numbers any more; the status line follows a save", async ({ page }, info) => {
  test.skip(!FAKE, "needs an account that has saved nothing today");
  test.skip(info.project.name !== "desktop", "the column beside the list is on wide screens only");
  await reset(page.request, { empty: true });
  await signIn(page, "/");
  const line = page.locator('.status[data-layout="wide"] .status-cell .quiet').first();
  await expect(line).toContainText("今天存入了 0 条");
  await expect(page.getByTestId("panel").getByTestId("today-counts")).toHaveCount(0);
  await expect(page.getByTestId("panel").getByTestId("month-panel")).toHaveCount(0);
  await openInbox(page);
  await page.locator(".inbox-box").fill(`同一页上只剩一处 ${Date.now()}`);
  await page.getByTestId("inbox-save").click();
  await expect(line).toContainText("今天存入了 1 条", { timeout: 3000 });
  // What was saved is open beside the list: it is the newest, and no item is named in the address.
  await expect(page.getByTestId("panel").locator("[data-open-item]")).toBeVisible();
});
