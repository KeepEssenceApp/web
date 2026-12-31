// web#287: in English, the name over a number says one thing when the number is 1 ("Daily digest", not "Daily
// digests"), and several otherwise, 0 included. The places are the grids of numbers (`Stats`): the calendar's
// chosen day, the month's numbers under it, and the month's numbers beside Notes. Chinese has one form and is as
// it was. The sentence under the small month ("1 saved · 1 daily digest · …") already chose; it is held here too.
//
// The numbers are the case's own: the answers of `/v1/calendar` and `/v1/stats` are the fake core's, with every
// count set to the one number the case is about. Nothing else of the answers is touched.
//
// The grids are there on a wide screen only (the column beside the list), so those cases are the project
// `desktop`'s; the sentence is every project's.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, dayAgo, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake core");

/**
 * Every count of the month, and of each day, is `n`. A read the page gave up on (it left, or the case was over before
 * the fake core answered) has no answer to change and nobody to answer: that is not the case's failure. It was, once
 * in CI: "apiResponse.json: Response has been disposed" (run 52989558611).
 */
async function counts(page: Page, n: number) {
  const changed = (change: (body: { counts?: object; days?: object[] }) => void) => async (route: Route) => {
    try {
      const res = await route.fetch(), body = await res.json();
      change(body);
      await route.fulfill({ response: res, json: body });
    } catch {
      // Nobody waits for this answer any more.
    }
  };
  await page.route(/\/v1\/calendar(\?|$)/, changed((body) => void (body.counts = { saved: n, digests: n, read: n, notes: n })));
  await page.route(/\/v1\/stats(\?|$)/, changed((body) => void (body.days = body.days!.map((d) => ({ ...d, saved: n, analysed: n, digests: n, notes: n })))));
}
const english = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
const labels = (page: Page, grid: string) => page.getByTestId(grid).locator(".stat-label");
const numbers = (page: Page, grid: string) => page.getByTestId(grid).locator(".stat-n");

const DAY = { 1: ["Saved", "Item analysed", "Daily digest", "Note"], many: ["Saved", "Items analysed", "Daily digests", "Notes"] };
const MONTH = { 1: ["Saved", "Daily digest", "Digest read", "Note"], many: ["Saved", "Daily digests", "Digests read", "Notes"] };

for (const n of [0, 1, 2]) {
  const form = n === 1 ? 1 : "many";
  test(`English, every count ${n}: the chosen day's numbers and the month's under it are named for ${n === 1 ? "one" : "several"}`, async ({ page, request, isMobile }) => {
    test.skip(isMobile, "the grids are beside the list, on a wide screen");
    await resetAtNoon(request, page);
    await counts(page, n);
    await english(page);
    await signIn(page, `/calendar?day=${dayAgo(1)}`);
    await expect(numbers(page, "day-counts")).toHaveText(Array(4).fill(String(n)));
    await expect(labels(page, "day-counts")).toHaveText(DAY[form]);
    await expect(numbers(page, "month-counts")).toHaveText(Array(4).fill(String(n)));
    await expect(labels(page, "month-counts")).toHaveText(MONTH[form]);
  });

  test(`English, every count ${n}: the month's numbers beside Notes are named for ${n === 1 ? "one" : "several"}`, async ({ page, request, isMobile }) => {
    test.skip(isMobile, "the grids are beside the list, on a wide screen");
    // The panel beside Notes is idle, with the month in it, only for an account with no note (web#285).
    await resetAtNoon(request, page, { no_notes: true });
    await counts(page, n);
    await english(page);
    await signIn(page, "/notes");
    const grid = page.getByTestId("month-panel").getByTestId("month-counts");
    await expect(grid.locator(".stat-n")).toHaveText(Array(4).fill(String(n)));
    await expect(grid.locator(".stat-label")).toHaveText(MONTH[form]);
  });

  test(`English, every count ${n}: the sentence under the month says ${n === 1 ? "one of each" : "several of each"}`, async ({ page, request }) => {
    await resetAtNoon(request, page);
    await counts(page, n);
    await english(page);
    await signIn(page, "/calendar");
    await expect(page.locator(".cal-counts").first()).toHaveText(n === 1 ? "1 saved · 1 daily digest · 1 digest read · 1 note" : `${n} saved · ${n} daily digests · ${n} digests read · ${n} notes`);
  });
}

test("Chinese, every count 1: the names are as they were", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "the grids are beside the list, on a wide screen");
  await resetAtNoon(request, page);
  await counts(page, 1);
  await signIn(page, `/calendar?day=${dayAgo(1)}`);
  await expect(numbers(page, "day-counts")).toHaveText(["1", "1", "1", "1"]);
  await expect(labels(page, "day-counts")).toHaveText(["存入", "解读了几条", "每日摘要", "笔记"]);
  await expect(labels(page, "month-counts")).toHaveText(["存入", "每日摘要", "读了的摘要", "笔记"]);
});
