// web#511 (2026-12-20; KE v2 用户体验 saw it on the pictures of web#507, c7871406265): beside the calendar's month, the
// sentence "the calendar records what happened on each day…" stood right under the names of the day's four numbers,
// with nothing between, and read as if it went on from the last of them. It is 12 px under them now.
// Below 1024 the day's numbers and this sentence are not on the page (the month has the sentence once, under its
// legend, as it was): nothing changes there.
import { expect, test, type Page } from "@playwright/test";
import { cameIn, dayAgo, FAKE, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const RULE = "月历只记当天发生过什么：之后删除条目，圆点和数字都不变。";
// A length measured on the page is compared within 0.01 px, not for equality and not after rounding (web#470).
const SUB = 0.01;
/** Where the sentence stands against the day's numbers over it and the title of the month's numbers under it. */
const place = (page: Page) =>
  page.getByTestId("day-panel").evaluate((panel) => {
    const rule = panel.querySelector('[data-testid="day-counts-rule"]')!.getBoundingClientRect();
    const stats = panel.querySelector('[data-testid="day-counts"]')!;
    const names = [...stats.querySelectorAll(".stat-label")].map((el) => el.getBoundingClientRect().bottom);
    const s = stats.getBoundingClientRect();
    return { fromNumbers: rule.top - s.bottom, fromNames: rule.top - Math.max(...names), left: rule.left - s.left, high: rule.height };
  });

for (const width of [1024, 1280, 1440, 1920] as const) {
  test(`at ${width} wide, beside the calendar's month, the sentence about what the calendar records is 12 under the day's four numbers and their names`, async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the month is a desktop's");
    await resetAtNoon(request, page);
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "/calendar");
    const day = page.getByTestId("panel").getByTestId("day-panel");
    // Today, with nothing chosen.
    await expect(day.getByTestId("day-counts").locator(".stat-n")).toHaveCount(4);
    await expect(day.getByTestId("day-counts-rule")).toHaveText(RULE);
    await cameIn(page);
    for (const which of ["today", "a chosen day"]) {
      const got = await place(page);
      expect(Math.abs(got.fromNumbers - 12), `${which}: from the numbers' block, ${got.fromNumbers}`).toBeLessThanOrEqual(SUB);
      // The names are the last line of that block: 12 from them too, and the sentence starts where the numbers do.
      expect(Math.abs(got.fromNames - 12), `${which}: from the names, ${got.fromNames}`).toBeLessThanOrEqual(SUB);
      expect(Math.abs(got.left), `${which}: its left edge`).toBeLessThanOrEqual(SUB);
      expect(got.high).toBeGreaterThan(0);
      if (which === "a chosen day") break;
      // A day chosen in the month (yesterday, which has a daily digest under its numbers): the same.
      await page.getByTestId("split-list").locator(`.cal-large [data-day="${dayAgo(1)}"]`).click();
      await expect(day).toHaveAttribute("data-day", dayAgo(1));
      await expect(day.getByTestId("day-counts").locator(".stat-n")).toHaveCount(4);
      await cameIn(page);
    }
  });
}

test("below 1024 the day's numbers and their sentence are not on the page; the month has the sentence once, under its legend, where it was", async ({ page, request }, info) => {
  await resetAtNoon(request, page);
  const sizes = info.project.name === "desktop" ? [{ width: 800, height: 800 }, { width: 1023, height: 800 }] : [page.viewportSize()!, { width: 360, height: 780 }];
  await page.setViewportSize(sizes[0]);
  await signIn(page, "/calendar");
  await expect(page.getByTestId("cal-legend")).toBeVisible();
  await cameIn(page);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect(page.getByTestId("day-counts-rule")).toHaveCount(0);
    await expect(page.getByTestId("day-counts")).toHaveCount(0);
    await expect(page.getByText(RULE)).toHaveCount(1);
    await expect(page.getByText(RULE).locator("xpath=preceding-sibling::*[1]")).toHaveAttribute("data-testid", "cal-legend");
    // Under the legend by the gap of the block they are in (30), as before this change.
    const gap = await page.getByText(RULE).evaluate((el) => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom);
    expect(Math.abs(gap - 30), `${size.width} wide: ${gap}`).toBeLessThanOrEqual(SUB);
  }
});
