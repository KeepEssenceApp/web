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

const LABEL = { zh: "简版", en: "Short version" };
const byline = (page: Page) => page.getByTestId("digest-byline");
/** How a small line is drawn: its colour, its size, its weight, and whether anything but letters is in it. */
const drawn = (el: Element) => {
  const s = getComputedStyle(el);
  return { color: s.color, size: s.fontSize, weight: s.fontWeight, style: s.fontStyle, background: s.backgroundColor, marks: el.querySelectorAll("svg, img, .dot, [class*=icon]").length, before: getComputedStyle(el, "::before").content };
};

async function start(page: Page, request: APIRequestContext, opts: { short: boolean; lang?: "zh" | "en"; path?: string; noFact?: boolean; unmarked?: boolean }) {
  await reset(request);
  if (opts.short) expect((await request.post("/__test/digest-short", { data: { lang: opts.lang ?? "zh", no_fact: !!opts.noFact, unmarked: !!opts.unmarked } })).ok()).toBe(true);
  if (opts.lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, opts.path ?? "/digest");
}

test.describe("a phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's page"));

  for (const lang of ["zh", "en"] as const) {
    test(`no question (${lang}): three parts, no heading left hanging, every line there, "Read. Good night" works`, async ({ page, request }) => {
      await start(page, request, { short: true, lang });
      await expect(page.locator(".digest-summary")).toHaveText(SENTENCE[lang]);
      // No assistant wrote it: the line that names one says "Short version" and nothing else.
      await expect(byline(page)).toHaveText(LABEL[lang]);
      await expect(page.locator("main")).not.toContainText(lang === "zh" ? "汇总" : "Daily digest by");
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

  test('"Short version" is drawn as the line that names an assistant is: the same small grey, no colour of warning, no mark', async ({ page, request }) => {
    await start(page, request, { short: false });
    await expect(byline(page)).toHaveText(/ 汇总$/);
    const usual = await byline(page).evaluate(drawn);
    await start(page, request, { short: true });
    await expect(byline(page)).toHaveText(LABEL.zh);
    expect(await byline(page).evaluate(drawn)).toEqual(usual);
    expect(usual.marks).toBe(0);
    await expect(byline(page)).not.toContainText(/[!！⚠]/);
  });

  test("an item with no key fact: its card has the title alone, no empty line and no word in its place; the others have their key fact, and none is missing", async ({ page, request }) => {
    await start(page, request, { short: true, noFact: true });
    const digest = (await (await page.request.get("/v1/digests/latest", { headers: { authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}` } })).json()) as { short: boolean; worth: { item_id: string; title: string; line: string }[]; rest: unknown[]; counts: { saved: number } };
    expect(digest.short).toBe(true);
    expect(digest.worth.length).toBeGreaterThan(1);
    expect(digest.worth[0].line).toBe("");
    expect(digest.worth.length + digest.rest.length).toBe(digest.counts.saved);
    // The heading's number is the number of lines on the page.
    await expect(page.getByTestId("digest-header")).toContainText(String(digest.worth.length + digest.rest.length));
    await expect(page.locator('[data-part="rest"] .rest-line')).toHaveCount(digest.rest.length);
    const cards = page.locator('[data-part="worth"] .card');
    await expect(cards).toHaveCount(digest.worth.length);
    const bare = page.locator(`[data-part="worth"] .card[data-item="${digest.worth[0].item_id}"]`);
    await expect(bare.locator("h3")).toHaveText(digest.worth[0].title);
    await expect(bare.locator(".summary")).toHaveCount(0);
    // Nothing empty is left standing in the card: every paragraph in it has words.
    expect(await bare.locator("p").evaluateAll((ps) => ps.filter((p) => !(p.textContent ?? "").trim()).length)).toBe(0);
    // The card is shorter than one with a line by about that line: no room is kept for it.
    const full = page.locator(`[data-part="worth"] .card[data-item="${digest.worth[1].item_id}"]`);
    await expect(full.locator(".summary")).toHaveText(digest.worth[1].line);
    const gap = await bare.locator("h3").evaluate((h) => Math.round(h.nextElementSibling!.getBoundingClientRect().top - h.getBoundingClientRect().bottom));
    const gapFull = await full.locator("h3").evaluate((h) => Math.round(h.nextElementSibling!.getBoundingClientRect().top - h.getBoundingClientRect().bottom));
    expect(gap).toBe(gapFull);
  });

  test("a digest that only has no question and is not marked still names its assistant", async ({ page, request }) => {
    await start(page, request, { short: true, unmarked: true });
    await expect(page.locator(".digest-question")).toHaveCount(0);
    await expect(byline(page)).toHaveText(/ 汇总$/);
    await expect(byline(page)).not.toHaveAttribute("data-short", "true");
  });

  test("a digest with a question is as it was: four parts, the question last", async ({ page, request }) => {
    await start(page, request, { short: false });
    await expect(byline(page)).toHaveText(/ 汇总$/);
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
      // "Short version" stands where the assistant is named, beside the rows and nowhere else: the rows, the month
      // over them and the list of days do not tell this digest apart.
      await expect(byline(page)).toHaveText(LABEL[lang]);
      await expect(page.getByText(LABEL[lang], { exact: false })).toHaveCount(1);
      await expect(page.getByTestId("split-list")).not.toContainText(LABEL[lang]);
      await expect(beside(page)).not.toContainText(lang === "zh" ? "汇总" : "Daily digest by");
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

  test("an item with no key fact: its row is there as any other, and over the item nothing is quoted from the digest; an item with one has it", async ({ page, request }) => {
    await start(page, request, { short: true, noFact: true });
    const digest = (await (await page.request.get("/v1/digests/latest", { headers: { authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("ke.credential"))}` } })).json()) as { worth: { item_id: string; title: string; line: string }[]; rest: unknown[] };
    expect(digest.worth[0].line).toBe("");
    await expect(rows(page).locator("a.drow[data-item]")).toHaveCount(digest.worth.length + digest.rest.length);
    const bare = rows(page).locator(`a.drow[data-item="${digest.worth[0].item_id}"]`);
    await expect(bare.locator(".drow-title")).toHaveText(digest.worth[0].title);
    await bare.click();
    await expect(page.locator(`[data-open-item="${digest.worth[0].item_id}"]`)).toBeVisible();
    await expect(page.getByTestId("digest-said")).toHaveCount(0);
    await rows(page).locator(`a.drow[data-item="${digest.worth[1].item_id}"]`).click();
    await expect(page.locator(`[data-open-item="${digest.worth[1].item_id}"]`)).toBeVisible();
    await expect(page.getByTestId("digest-said").locator("p")).toHaveText(digest.worth[1].line);
  });

  test('"Short version" beside the rows is drawn as the line that names an assistant is', async ({ page, request }) => {
    await start(page, request, { short: false });
    await expect(byline(page)).toHaveText(/ 汇总$/);
    const usual = await byline(page).evaluate(drawn);
    await start(page, request, { short: true });
    await expect(byline(page)).toHaveText(LABEL.zh);
    expect(await byline(page).evaluate(drawn)).toEqual(usual);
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
