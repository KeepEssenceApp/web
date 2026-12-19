// web#427, the second step: how wide what is read beside a list is (2026-12-19; the numbers are KE v2 用户体验's
// table on web#427, c7859085195, part B).
//
// 1. `--ke-read-width` was 640 at every width. It is three quarters of the column beside the list now, 640 at the
//    least and 800 at the most: 640 at 1280 (645 by the sum), 765 at 1440, 800 from 1680, where the narrow column of
//    240 still stands beside it. At 1024 the column has no room for 640 and the reading is what the column leaves
//    (616), as it was. The reading's block, "Original" and the selects of an item are all that wide.
// 2. The row of buttons at the foot is as wide as what is read (the reading and the narrow column, where there is
//    one), its two ends at the reading's edges. It was held at 640 (912) for a while and stood 60 to 90 short of the
//    reading at each end; KE v2 用户体验 looked at the pictures and said so (web#506, c-2026-12-19T11:23). The
//    foot's ground still reaches both edges, and the sentence about what just happened is as wide as the reading
//    (web#285's case holds that, unchanged).
// 3. Long words with no column of names at their left are 44 of their own letters wide at the most: the original's
//    words (15 px: 660, and the 30 of their box) and a note (16 px: 704). An answer in the conversation is the same
//    block as a note's words; its page is 740 wide at the most, so nothing changes there.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { cameIn, FAKE, openOriginal, readWidth, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "the column beside a list is a desktop's");
  await reset(request);
});

const panel = (page: Page) => page.getByTestId("panel");
const rect = (l: Locator) =>
  l.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width, middle: (r.left + r.right) / 2 };
  });
/** A scroll bar's width, where the column has one: it is the column's, and the reading is that much narrower. */
const bar = (page: Page) => panel(page).evaluate((el) => (el as HTMLElement).offsetWidth - el.clientWidth);
// A width worked out by the browser from `100vw` and a quarter is compared within 0.01 px (web#470), not rounded.
const SUB = 0.01;

for (const [width, list, aside] of [[1024, 360, false], [1280, 420, false], [1440, 420, false], [1680, 420, true], [1920, 420, true]] as const) {
  // What the token says, and what the column has room for (24 at each side at the least).
  const token = readWidth(width);
  const room = width - list - 48 - (aside ? 32 + 240 : 0);
  const want = Math.min(token, room);
  test(`at ${width} wide the reading is ${want} wide, "Original" and the selects with it; the row of buttons at the foot is as wide, its ends at the reading's edges`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "/item/it_worth");
    await expect(panel(page).locator("section.read")).toBeVisible();
    await cameIn(page);
    const scroll = await bar(page);
    const read = await rect(panel(page).locator("section.read"));
    expect(Math.abs(read.width - (want - (token > room ? scroll : 0)))).toBeLessThanOrEqual(SUB);
    // Never wider than the token says, whatever the column has.
    expect(read.width).toBeLessThanOrEqual(token + SUB);
    for (const part of ["details.original", ".select"]) {
      const all = panel(page).locator(`article > ${part}, article > * > ${part}`);
      for (let i = 0; i < (await all.count()); i++) {
        const r = await rect(all.nth(i));
        if (part === "details.original") expect(Math.abs(r.width - read.width)).toBeLessThanOrEqual(SUB);
        // A select is as wide as its words need and never wider than the reading.
        else expect(r.right).toBeLessThanOrEqual(read.right + SUB);
      }
    }
    await expect(panel(page).locator("details.original")).toHaveCount(1);
    // The narrow column from 1680: 240, 32 from the reading.
    const side = page.getByTestId("item-aside");
    await expect(side).toHaveCount(aside ? 1 : 0);
    const group = aside ? { left: read.left, right: (await rect(side)).right } : read;
    if (aside) expect(Math.abs(group.right - read.right - 32 - 240)).toBeLessThanOrEqual(SUB);
    // The foot: its ground reaches both edges of the column, what is in it does not.
    const foot = await rect(page.getByTestId("panel-foot"));
    const p = await rect(panel(page));
    expect(Math.abs(foot.width - (p.width - scroll))).toBeLessThanOrEqual(SUB);
    const row = await rect(page.locator(".panel-row"));
    expect(Math.abs(row.left - group.left)).toBeLessThanOrEqual(SUB);
    expect(Math.abs(row.right - group.right)).toBeLessThanOrEqual(SUB);
    // Its buttons are on one line, the three actions at the right end of the row.
    const tops = await page.locator(".panel-row").locator("a, button").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)));
    expect(new Set(tops).size).toBe(1);
    const last = await rect(page.locator('.panel-row [data-act="deep_dive"]'));
    expect(Math.abs(last.right - row.right)).toBeLessThanOrEqual(SUB);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

for (const [width, aside] of [[1440, false], [1920, true]] as const) {
  test(`at ${width} wide the line over the row that says how the item was dealt with has its ends at the reading's edges too`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "/item/it_know");
    await panel(page).locator('[data-act="seen"]').click();
    await expect(page).not.toHaveURL(/it_know$/);
    await page.locator('li.today-row[data-item="it_know"] a.tcard').click();
    const line = panel(page).getByTestId("item-state");
    await expect(line).toBeVisible();
    await cameIn(page);
    const read = await rect(panel(page).locator("section.read"));
    const right = aside ? (await rect(page.getByTestId("item-aside"))).right : read.right;
    for (const part of [line, panel(page).locator(".panel-row")]) {
      const r = await rect(part);
      expect(Math.abs(r.left - read.left)).toBeLessThanOrEqual(SUB);
      expect(Math.abs(r.right - right)).toBeLessThanOrEqual(SUB);
    }
  });
}

for (const width of [1280, 1440, 1920] as const) {
  test(`at ${width} wide the row at the foot of the daily digest ("Read, good night") is as wide as what is read, its ends at the reading's edges`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "/digest");
    const beside = panel(page).getByTestId("digest-beside");
    await expect(beside.getByRole("button", { name: "读了，晚安" })).toBeVisible();
    await cameIn(page);
    const read = await rect(beside.locator('[data-part="summary"]'));
    // What is read is as wide as the token says (the digest has no narrow column beside it), less a scroll bar's width.
    expect(Math.abs(read.width - (readWidth(width) - (await bar(page))))).toBeLessThanOrEqual(SUB);
    const foot = await rect(beside.getByTestId("panel-foot"));
    expect(foot.width).toBeGreaterThan(read.width + 2 * 24 - SUB);
    const row = await rect(beside.locator(".panel-row"));
    expect(Math.abs(row.left - read.left)).toBeLessThanOrEqual(SUB);
    expect(Math.abs(row.right - read.right)).toBeLessThanOrEqual(SUB);
    // The button stands at the row's right end.
    const button = await rect(beside.getByRole("button", { name: "读了，晚安" }));
    expect(Math.abs(button.right - row.right)).toBeLessThanOrEqual(SUB);
  });
}

// The daily digest's summary is a few sentences, not long words: it is not held at 44 letters and is as wide as what
// is read. With `.digest-summary` held at 44em every case here was green (web#507, c7873827929; web#510): the case
// above measures the block the summary is in, which is a block and so as wide as the column whatever is in it.
for (const width of [1440, 1920] as const) {
  test(`at ${width} wide the daily digest's summary is as wide as what is read, not held at 44 letters, however long it is`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "/digest");
    const beside = panel(page).getByTestId("digest-beside");
    const summary = beside.locator(".digest-summary");
    await expect(summary).toBeVisible();
    await cameIn(page);
    const measure = async () => {
      const got = await summary.evaluate((el) => ({ width: el.getBoundingClientRect().width, left: el.getBoundingClientRect().left, size: parseFloat(getComputedStyle(el).fontSize), most: getComputedStyle(el).maxWidth, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) }));
      const read = readWidth(width) - (await bar(page));
      // 44 of its letters would be narrower than the reading at both widths: the case can tell the two apart.
      expect(44 * got.size).toBeLessThan(read - 40);
      expect(got.most).toBe("none");
      expect(Math.abs(got.width - read)).toBeLessThanOrEqual(SUB);
      // The same left edge and width as the block it is in, and as the question under it.
      const part = await rect(beside.locator('[data-part="summary"]'));
      expect(Math.abs(got.left - part.left)).toBeLessThanOrEqual(SUB);
      expect(Math.abs(got.width - part.width)).toBeLessThanOrEqual(SUB);
      expect(Math.abs(got.width - (await rect(beside.locator(".digest-question"))).width)).toBeLessThanOrEqual(SUB);
      return got;
    };
    // As the seed has it, then made much longer: the words go to more lines, not wider or narrower.
    const short = await measure();
    await summary.evaluate((el) => (el.textContent = (el.textContent ?? "").repeat(12)));
    const long = await measure();
    expect(long.lines).toBeGreaterThan(short.lines + 4);
  });
}

test("in a reading of 800 the original's words are 44 letters wide at the most, and so is a note; at 1280 they are as wide as their frame", async ({ page }) => {
  const words = (l: Locator) =>
    l.first().evaluate((el) => {
      const c = getComputedStyle(el);
      return { width: el.getBoundingClientRect().width, inside: el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), size: parseFloat(c.fontSize), most: c.maxWidth };
    });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, "/item/it_worth");
  await openOriginal(page);
  await cameIn(page);
  const frame = await rect(panel(page).locator("details.original"));
  expect(Math.abs(frame.width - 800)).toBeLessThanOrEqual(SUB);
  const body = await words(panel(page).locator(".original-body"));
  expect(body.size).toBe(15);
  expect(Math.abs(body.inside - 44 * 15)).toBeLessThanOrEqual(SUB);
  expect(Math.abs(body.width - (44 * 15 + 30))).toBeLessThanOrEqual(SUB);
  await page.goto("/notes/n1");
  await expect(panel(page).locator("article.note .prose")).toBeVisible();
  await cameIn(page);
  expect(Math.abs((await rect(panel(page).locator("article.note"))).width - 800)).toBeLessThanOrEqual(SUB);
  const note = await words(panel(page).locator("article.note .prose"));
  expect(note.size).toBe(16);
  expect(Math.abs(note.width - 44 * 16)).toBeLessThanOrEqual(SUB);
  // The note's name and the rest of its page keep the frame's width: only the long words are held.
  expect(Math.abs((await rect(panel(page).locator("article.note > header"))).width - 800)).toBeLessThanOrEqual(SUB);

  // At 1280 the frame is 645 less what stands around the words: narrower than 44 letters, so nothing holds them.
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/item/it_worth");
  await openOriginal(page);
  await cameIn(page);
  const narrow = await rect(panel(page).locator("details.original"));
  const inFrame = await words(panel(page).locator(".original-body"));
  expect(Math.abs(inFrame.width - (narrow.width - 2 - 2 * 22))).toBeLessThanOrEqual(SUB);
  await page.goto("/notes/n1");
  await expect(panel(page).locator("article.note .prose")).toBeVisible();
  const whole = await rect(panel(page).locator("article.note"));
  expect(Math.abs((await words(panel(page).locator("article.note .prose"))).width - whole.width)).toBeLessThanOrEqual(SUB);
});

test("in a reading of 800 what a deep read read and what else it found are 44 letters wide at the most; the title's row and the questions keep the reading's width", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, "/notes/queue?read=d2_q1");
  const read = panel(page).locator("[data-read]");
  await expect(read.locator(".report")).toBeVisible();
  await cameIn(page);
  expect(Math.abs((await rect(read.locator(".sheet-head"))).width - 800)).toBeLessThanOrEqual(SUB);
  expect(Math.abs((await rect(read.locator(".report"))).width - 800)).toBeLessThanOrEqual(SUB);
  const parts = read.locator(".report section > p.pre");
  await expect(parts).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    // The words are made longer than a line of 44 so that the most they may be is what is measured.
    await parts.nth(i).evaluate((el) => (el.textContent = (el.textContent ?? "").repeat(6)));
    const got = await parts.nth(i).evaluate((el) => ({ width: el.getBoundingClientRect().width, size: parseFloat(getComputedStyle(el).fontSize), left: el.getBoundingClientRect().left }));
    expect(Math.abs(got.width - 44 * got.size)).toBeLessThanOrEqual(SUB);
    expect(Math.abs(got.left - (await rect(read.locator(".report"))).left)).toBeLessThanOrEqual(SUB);
  }
  expect(Math.abs((await rect(read.locator(".report ul.points"))).width - 800)).toBeLessThanOrEqual(SUB);
});
