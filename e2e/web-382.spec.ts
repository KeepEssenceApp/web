// web#382: the daily digest the core writes by itself when the assistant's could not be had (core#181). Its summary is
// the core's one sentence and its `question` is empty: the part "a question to sleep on" is then left out whole, on a
// phone and on a desktop, nothing stands in its place, and after the last item there is no question to move on to.
// "Read. Good night" is there as on any digest. A digest with a question is as it was.
// Chromium and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

const SENTENCE = { zh: "这一份没能写出总结和睡前一问。条目都在下面，一条没少。", en: "The summary and the question to sleep on couldn't be written for this one. Every item is still listed below." };
const HEADING = { zh: /^睡前一问$/, en: /^A question to sleep on$/ };
/** Words that say why, which the user is not to read anywhere on the page (the bar of core#181). */
const WHY = /兜底|模型|失败|出错|重试|fallback|failed|error|model/i;
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const rows = (page: Page) => page.getByTestId("digest-rows");
const openRow = (page: Page) => rows(page).locator('a.drow[aria-current="true"]');
const beside = (page: Page) => page.getByTestId("digest-beside");

async function start(page: Page, request: APIRequestContext, opts: { short: boolean; lang?: "zh" | "en"; path?: string }) {
  await reset(request);
  if (opts.short) expect((await request.post("/__test/digest-short", { data: { lang: opts.lang ?? "zh" } })).ok()).toBe(true);
  if (opts.lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, opts.path ?? "/digest");
}

test.describe("a phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's page"));

  for (const lang of ["zh", "en"] as const) {
    test(`no question (${lang}): three parts, no heading left hanging, every line there, "Read. Good night" works`, async ({ page, request }) => {
      await start(page, request, { short: true, lang });
      await expect(page.locator(".digest-summary")).toHaveText(SENTENCE[lang]);
      expect(await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part")))).toEqual(["summary", "worth", "rest"]);
      await expect(page.locator(".digest-question")).toHaveCount(0);
      // No heading says it (the core's sentence, in the summary, is the one place that names it).
      await expect(page.locator("main .label").filter({ hasText: HEADING[lang] })).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(WHY);
      // The lines are the digest's own: as many as the core sent.
      const digest = (await (await page.request.get("/v1/digests/latest", { headers: { authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}` } })).json()) as { worth: unknown[]; rest: unknown[]; question: string };
      expect(digest.question).toBe("");
      await expect(page.locator('[data-part="worth"] .card')).toHaveCount(digest.worth.length);
      await expect(page.locator('[data-part="rest"] .rest-line')).toHaveCount(digest.rest.length);
      const read = page.getByRole("button", { name: lang === "zh" ? "读了，晚安" : /Good night/ });
      await read.click();
      await expect(read).toHaveCount(0);
      await expect(page.getByTestId("digest-read-done")).toBeVisible();
    });
  }

  test("a digest with a question is as it was: four parts, the question last", async ({ page, request }) => {
    await start(page, request, { short: false });
    expect(await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part")))).toEqual(["summary", "worth", "rest", "question"]);
    await expect(page.locator('[data-part="question"] .label')).toHaveText("睡前一问");
    await expect(page.locator(".digest-question")).not.toBeEmpty();
  });
});

test.describe("a desktop", () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "a desktop's layout");
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  for (const lang of ["zh", "en"] as const) {
    test(`no question (${lang}): the rows end with the last item, and beside them the summary has no question under it`, async ({ page, request }) => {
      await start(page, request, { short: true, lang });
      await expect(openRow(page)).toHaveAttribute("data-row", "summary");
      await expect(rows(page).locator('a.drow[data-row="question"]')).toHaveCount(0);
      await expect(rows(page).locator(".drows-last")).toHaveCount(0);
      await expect(rows(page).locator("a.drow").last()).toHaveAttribute("data-item", /.+/);
      await expect(beside(page).getByTestId("beside-summary")).toHaveText(SENTENCE[lang]);
      await expect(beside(page).locator("[data-part]")).toHaveCount(1);
      await expect(page.locator(".label, .drow-title").filter({ hasText: HEADING[lang] })).toHaveCount(0);
      await expect(page.getByTestId("split-list")).not.toContainText(WHY);
      await expect(beside(page)).not.toContainText(WHY);
      const read = beside(page).getByRole("button", { name: lang === "zh" ? "读了，晚安" : /Good night/ });
      await read.click();
      await expect(read).toHaveCount(0);
      await expect(beside(page).getByTestId("digest-read-done")).toBeVisible();
    });
  }

  test("no question: a mark on the last item does not go to a question; the column is the summary again, under the day's own address", async ({ page, request }) => {
    await start(page, request, { short: true });
    const last = (await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!))).at(-1)!;
    await rows(page).locator(`a.drow[data-item="${last}"]`).click();
    await expect(page.locator(`[data-open-item="${last}"]`)).toBeVisible();
    await page.getByTestId("panel-foot").getByRole("button", { name: "不感兴趣" }).click();
    await expect(beside(page)).toHaveAttribute("data-shows", "summary");
    expect(await here(page)).toBe("/digest");
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await expect(beside(page).locator('[data-part="question"]')).toHaveCount(0);
  });

  test("no question: an address that names the question shows the summary, and the summary's row is the open one", async ({ page, request }) => {
    await start(page, request, { short: true, path: "/digest?part=question" });
    await expect(beside(page)).toHaveAttribute("data-shows", "summary");
    await expect(beside(page).getByTestId("beside-summary")).toHaveText(SENTENCE.zh);
    await expect(beside(page).locator('[data-part="question"]')).toHaveCount(0);
    await expect(openRow(page)).toHaveAttribute("data-row", "summary");
    await expect(beside(page).getByRole("button", { name: "读了，晚安" })).toBeVisible();
  });

  test("a digest with a question is as it was: the question's row is the last, and a mark on the last item goes to it", async ({ page, request }) => {
    await start(page, request, { short: false });
    await expect(rows(page).locator("a.drow").last()).toHaveText("睡前一问");
    await expect(beside(page).locator('[data-part="question"]')).toBeVisible();
    const last = (await rows(page).locator("a.drow[data-item]").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.item!))).at(-1)!;
    await rows(page).locator(`a.drow[data-item="${last}"]`).click();
    await page.getByTestId("panel-foot").getByRole("button", { name: "不感兴趣" }).click();
    await expect(openRow(page)).toHaveAttribute("data-row", "question");
    expect(await here(page)).toBe("/digest?part=question");
  });
});
