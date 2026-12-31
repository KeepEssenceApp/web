import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

test("W3: opens on the latest; four parts in order; unread dot; Read. Good night", async ({ page, isMobile }) => {
  await signIn(page);
  // One dot on the entry while the latest digest is unread.
  await expect(page.getByTestId("digest-unread")).toHaveCount(1);
  await page.locator('[data-entry="digest"]').click();
  await expect(page.getByTestId("digest-header")).toHaveText(/这份每日摘要里有 \d+ 条。\d+ 条值得深挖的还没处理。/);
  // From 761 px wide (web#350) the digest is rows in the list's column, and what the open row holds is beside them:
  // the summary's row is open, with the summary, the question and "Read. Good night" beside it.
  if (!isMobile) {
    const rows = page.getByTestId("digest-rows");
    await expect(rows.locator('a.drow[aria-current="true"]')).toHaveAttribute("data-row", "summary");
    await expect(rows.locator("h2")).toHaveText(["值得深挖的", "其余的"]);
    await expect(rows.locator('[data-part="worth"] a.drow')).toHaveCount(2);
    await expect(rows.locator('[data-part="rest"] a.drow').first()).toBeVisible();
    await expect(rows.locator("a.drow").last()).toHaveText("睡前一问");
    const beside = page.getByTestId("digest-beside");
    await expect(beside.locator("[data-part]")).toHaveCount(2);
    await expect(beside.locator('[data-part="question"]')).toBeVisible();
    await expect(page.locator("article img")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/\b(assistant|expiry|source):/);
    await page.getByRole("button", { name: "读了，晚安" }).click();
    await expect(page.getByRole("button", { name: "读了，晚安" })).toHaveCount(0);
    await expect(page.getByTestId("digest-read-done")).toHaveText("这份每日摘要你读过了。");
    await expect(rows.getByTestId("digest-read-state")).toHaveText("读了");
    await expect(page.getByTestId("digest-unread")).toHaveCount(0);
    return;
  }
  const parts = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part")));
  expect(parts).toEqual(["summary", "worth", "rest", "question"]);
  await expect(page.locator("[data-part] .label, [data-part] summary.label")).toHaveText(["总结", "值得深挖的", /^其余的 · \d+ 条$/, "睡前一问"]);

  // Worth a deep dive: cards with the three actions. The rest: collapsed title lines.
  const worth = page.locator('[data-part="worth"] .card');
  await expect(worth).toHaveCount(2);
  await expect(worth.first().locator(".actions button")).toHaveText(["不感兴趣", "看过了", "深挖"]);
  // The rest is open, a row to each (ticket 904): nothing is pressed to see it.
  await expect(page.locator('[data-part="rest"] details')).toHaveCount(0);
  await expect(page.locator(".rest-line").first()).toBeVisible();
  // Plain text: no images, no tags.
  await expect(page.locator("article img")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/\b(assistant|expiry|source):/);

  await page.getByRole("button", { name: "读了，晚安" }).click();
  await expect(page.getByRole("button", { name: "读了，晚安" })).toHaveCount(0);
  // In its place: a whole sentence, not a bare label (QA #89).
  await expect(page.getByTestId("digest-read-done")).toHaveText("这份每日摘要你读过了。");
  await expect(page.locator("article header .state")).toHaveText("读了");
  await expect(page.getByTestId("digest-unread")).toHaveCount(0);
});

test("W3: a line in the rest can be restored; an action moves a card to the rest", async ({ page, isMobile }) => {
  await signIn(page, "/digest");
  // From 761 px wide (web#350) a line is a row, and its item, with the way to restore it, is beside the rows.
  if (!isMobile) {
    const rows = page.getByTestId("digest-rows");
    const foot = page.getByTestId("panel-foot");
    await expect(rows).toHaveAttribute("data-day", /^\d{4}-\d{2}-\d{2}$/);
    const line = rows.locator('[data-part="rest"] a.drow[data-item="d1_r3"]');
    await expect(line.getByTestId("rest-state")).toContainText("不感兴趣");
    await line.click();
    await expect(page.locator('[data-open-item="d1_r3"]')).toBeVisible();
    await foot.getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
    await expect(line.getByTestId("rest-state")).toHaveCount(0);

    await rows.locator('[data-part="worth"] a.drow[data-item="d1_w1"]').click();
    await expect(page.locator('[data-open-item="d1_w1"]')).toBeVisible();
    await foot.getByRole("button", { name: "看过了" }).click();
    await expect(rows.locator('[data-part="worth"] [data-item="d1_w1"]')).toHaveCount(0);
    const moved = rows.locator('[data-part="rest"] a.drow[data-item="d1_w1"]');
    await expect(moved.getByTestId("rest-state")).toContainText("看过了");
    await moved.click();
    await expect(page.locator('[data-open-item="d1_w1"]')).toBeVisible();
    await foot.getByTestId("item-state").getByRole("button", { name: "撤销" }).click();
    await expect(rows.locator('[data-part="worth"] a.drow[data-item="d1_w1"]')).toBeVisible();
    return;
  }
  const day = await page.locator("article[data-day]").getAttribute("data-day");
  expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const line = page.locator('.rest-line[data-item="d1_r3"]');
  await expect(line).toContainText("不感兴趣");
  await line.getByRole("button", { name: "撤销" }).click();
  await expect(page.locator('.rest-line[data-item="d1_r3"] button')).toHaveCount(0);

  await page.locator('[data-part="worth"] [data-item="d1_w1"] .actions button', { hasText: "看过了" }).click();
  await expect(page.locator('[data-part="worth"] [data-item="d1_w1"]')).toHaveCount(0);
  await expect(page.locator('.rest-line[data-item="d1_w1"]')).toContainText("看过了");
  await page.locator('.rest-line[data-item="d1_w1"]').getByRole("button", { name: "撤销" }).click();
  await expect(page.locator('[data-part="worth"] [data-item="d1_w1"]')).toBeVisible();
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The read of the latest digest, or of every day's, answers this much later: what a slow machine does, made certain. */
const digestLate = (page: Page, ms: number, every = false) =>
  page.route(every ? /\/v1\/digests\/[^/?]+$/ : "**/v1/digests/latest", async (route) => {
    await new Promise((done) => setTimeout(done, ms));
    await route.fallback().catch(() => undefined);
  });

for (const [late, every] of [[0, false], [300, false], [300, true]] as const) {
test(`W3: page back and forth through earlier days${late ? (every ? ", every day's digest read slowly" : ", the digest read slowly") : ""}`, async ({ page, isMobile }) => {
  if (late) await digestLate(page, late, every);
  await signIn(page, "/digest");
  // From 761 px wide (web#350): the day before and the day after, over the day's rows.
  if (!isMobile) {
    const rows = page.getByTestId("digest-rows");
    // While the digest is being read the rows are a place held for them, with no day (web#689): the day is read
    // once there is one. Read at once it was null on a slow machine, and no day is earlier than that.
    await expect(rows).toHaveAttribute("data-day", DAY);
    const latest = (await rows.getAttribute("data-day"))!;
    // The seed's digests are on the days before today, one after another: the day before the latest has one.
    await page.getByTestId("day-prev").click();
    await expect(rows).not.toHaveAttribute("data-day", latest);
    // The earlier day is read in its turn, and the rows are again a place held with no day until it is there
    // (web#737): "not the latest" is true of that place too, so the day is waited for before it is read.
    await expect(rows).toHaveAttribute("data-day", DAY);
    const earlier = (await rows.getAttribute("data-day"))!;
    expect(earlier < latest).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/digest/${earlier}$`));
    await expect(rows.getByTestId("digest-read-state")).toHaveText("读了");
    await page.getByTestId("day-next").click();
    await expect(rows).toHaveAttribute("data-day", latest);
    return;
  }
  const latest = await page.locator("article[data-day]").getAttribute("data-day");
  // The two ways are above the digest and go a day at a time (ticket 904); the seed has a digest on the day before.
  await page.getByTestId("day-prev").click();
  await expect(page.locator("article[data-day]")).not.toHaveAttribute("data-day", latest!);
  const earlier = await page.locator("article[data-day]").getAttribute("data-day");
  expect(earlier! < latest!).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/digest/${earlier}$`));
  await expect(page.locator("article header .state")).toHaveText("读了");
  await page.getByTestId("day-next").click();
  await expect(page.locator("article[data-day]")).toHaveAttribute("data-day", latest!);
});
}

test("with no daily digest there is one sentence and the reason", async ({ page, request }) => {
  await reset(request, { empty: true });
  await signIn(page, "/digest");
  await expect(page.getByTestId("digest-none")).toHaveText("还没有每日摘要。");
  await expect(page.getByTestId("digest-unread")).toHaveCount(0);
});
