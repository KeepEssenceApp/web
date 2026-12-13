// project#8: several answers kept from one item's conversation are notes with the item's title and the same day, and the
// lists could not tell them apart. The core now says which question each was kept from (`NoteSummary.question`); the item's
// page shows it as the line's main words, the Notes page in the place of the excerpt, and both show the moment to the
// minute. A note without a question is shown by its own title or its excerpt. The pages take `question` as it is given
// and never read a note's body for it. What a line says in every case is in `tests/note-line.test.ts`.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { credentialOf, FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

const ITEM = "it_worth";
const TITLE = "租约与认领：一份活怎么只归一个人";
const WHEN = { zh: /^\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/, en: /^\d{1,2} [A-Z][a-z]+ (at )?\d{2}:\d{2}$/ };
const ALL = { zh: (n: number) => `看全部 ${n} 篇`, en: (n: number) => `See all ${n}` };
const LONG = "租约定 30 分钟这个数是怎么来的？如果最慢的一次处理要四十分钟，是把租约加长，还是让助手中途续期？两种做法各自会在什么情况下出乱子，原文里有没有哪一段是直接谈这个取舍的，还是只能从别处推出来？";

const lines = (page: Page) => page.getByTestId("item-notes").locator("a.item-note");
const leads = (page: Page) => lines(page).locator(".title-clip");

async function core(page: Page, lang: Lang, path: string, data: unknown) {
  const res = await page.request.fetch(path, {
    method: "POST",
    headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Accept-Language": lang, "Idempotency-Key": `note-question-${Math.random().toString(36).slice(2)}-${Date.now()}` },
    data,
  });
  expect(res.ok(), `POST ${path}`).toBe(true);
  return res.json();
}
let turn = 0;
/** One question asked about the item and its answer kept as a note, the way the conversation's page does it. */
async function keep(page: Page, lang: Lang, question: string, after: string | null): Promise<string> {
  const id = `turn-note-question-${String(++turn).padStart(4, "0")}`;
  await core(page, lang, `/v1/items/${ITEM}/thread`, { turn_id: id, after, question });
  await core(page, lang, `/v1/items/${ITEM}/thread/${id}`, { action: "keep", attempt: 1 });
  // The fake orders notes by the moment they were made: two made in the same millisecond have no order to check.
  await page.waitForTimeout(5);
  return id;
}
async function paste(page: Page, title: string, body: string) {
  await core(page, "zh", "/v1/notes", { title, body, item_id: ITEM });
  await page.waitForTimeout(5);
}
/** How many lines of text an element shows, and whether more is cut off under them. */
const shown = (el: Locator) =>
  el.evaluate((e) => {
    const line = parseFloat(getComputedStyle(e).lineHeight);
    return { lines: Math.round(e.clientHeight / line), cut: e.scrollHeight > e.clientHeight + 1 };
  });

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  test(`three answers kept from one item are three lines one can tell apart: each says its question, a long one is cut after two lines, and each has its moment (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}`);
    await expect(page.locator(".read")).toBeVisible();
    // Oldest first: a note with a title of its own, a note with the item's title and no question, then three kept answers.
    await paste(page, "评审时记下的三条", "三条都和租约有关。");
    await paste(page, TITLE, "贴回来的一段：租约要比最慢的一次处理长。");
    const a = await keep(page, lang, "这个结论根据原文哪一段？", null);
    const b = await keep(page, lang, LONG, a);
    await keep(page, lang, "续期失败时\n该放弃还是做完再交？", b);
    await page.reload();

    // The three newest are the three kept answers: the same title, the same day, and three different lines.
    await expect(leads(page)).toHaveText(["续期失败时 该放弃还是做完再交？", LONG, "这个结论根据原文哪一段？"]);
    for (const lead of await leads(page).all()) await expect(lead).toHaveAttribute("data-lead", "question");
    await expect(lines(page).locator(".small")).toHaveText([WHEN[lang], WHEN[lang], WHEN[lang]]);
    // Nothing of how the note's body is written is on the line.
    await expect(page.getByTestId("item-notes")).not.toContainText(/问：|Question:/);
    await expect(page.getByTestId("item-notes")).not.toContainText(TITLE);
    // The long question: two lines and no more, the rest cut; the whole of it is the line's `title`.
    expect(await shown(leads(page).nth(1))).toEqual({ lines: 2, cut: true });
    await expect(leads(page).nth(1)).toHaveAttribute("title", LONG);
    expect((await shown(leads(page).nth(2))).cut).toBe(false);
    // The order, the three at first and the line under them are as they were.
    await expect(page.getByTestId("item-notes-all")).toHaveText(ALL[lang](5));
    await page.getByTestId("item-notes-all").click();
    await expect(lines(page)).toHaveCount(5);
    // Without a question: the item's title is not shown in its place, the excerpt is; a title of its own is shown.
    await expect(leads(page).nth(3)).toHaveText("贴回来的一段：租约要比最慢的一次处理长。");
    await expect(leads(page).nth(3)).toHaveAttribute("data-lead", "excerpt");
    await expect(leads(page).nth(4)).toHaveText("评审时记下的三条");
    await expect(leads(page).nth(4)).toHaveAttribute("data-lead", "title");
    await expect(lines(page).locator(".small")).toHaveText(Array(5).fill(WHEN[lang]));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Each line still opens its own note, and the note's page is as it was: the item's title, the body with its first line.
    await lines(page).nth(1).click();
    await expect(page.locator(".note-title")).toHaveText(TITLE);
    await expect(page.locator(".prose blockquote").first()).toContainText(LONG);
  });

  test(`on the item's page the moment is on a line of its own under the question, and the question has the whole width of the line (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}`);
    await expect(page.locator(".read")).toBeVisible();
    // A title of its own, a short question and a long one: the three kinds of line a moment could sit beside.
    await paste(page, "评审时记下的三条", "三条都和租约有关。");
    const a = await keep(page, lang, "这个结论根据原文哪一段？", null);
    await keep(page, lang, LONG, a);
    await page.reload();
    await expect(lines(page)).toHaveCount(3);
    const measure = () =>
      lines(page).evaluateAll((as) =>
        as.map((a) => {
          const row = a.getBoundingClientRect();
          const lead = a.querySelector(".title-clip")!.getBoundingClientRect();
          const when = a.querySelector(".small")!.getBoundingClientRect();
          return { row: row.width, lead: lead.width, leadBottom: lead.bottom, whenTop: when.top, whenLeft: when.left, leadLeft: lead.left, whenBottom: when.bottom, rowBottom: row.bottom };
        }),
      );
    // At the size of the run, and at the width of a small phone (360, where a moment beside the question took the most).
    for (const width of [null, 360]) {
      if (width) {
        await page.setViewportSize({ width, height: 780 });
        // Going from a wide window to a narrow one the page is laid out anew and reads its notes again. The old lines
        // stay for a moment after the window has its new size (seen on a Mac: counted as three, then gone before they
        // were measured), so first the column beside the list, which a narrow window does not have, has to be gone.
        await expect(page.getByTestId("panel")).toHaveCount(0);
      }
      await expect(lines(page)).toHaveCount(3);
      const rows = await measure();
      expect(rows).toHaveLength(3);
      for (const r of rows) {
        // Under it: the moment starts at or below where the main words end, at the same left edge, inside the line.
        expect(r.whenTop, `moment under the main words at ${width ?? "the run's width"}`).toBeGreaterThanOrEqual(r.leadBottom);
        expect(Math.abs(r.whenLeft - r.leadLeft)).toBeLessThanOrEqual(1);
        expect(r.whenBottom).toBeLessThanOrEqual(r.rowBottom);
        // The whole width: the moment takes none of the main words' line.
        expect(r.lead, `main words on the whole width at ${width ?? "the run's width"}`).toBeGreaterThanOrEqual(r.row - 1);
      }
      // The long question still stops after two lines, and the moment is still one line that says the minute.
      expect(await shown(leads(page).nth(0))).toEqual({ lines: 2, cut: true });
      await expect(lines(page).locator(".small")).toHaveText(Array(3).fill(WHEN[lang]));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });

  test(`the Notes page: a kept answer's second line is its question in the place of the excerpt, the others keep their excerpt, and every row has its moment (${lang})`, async ({ page }) => {
    await pickLang(page, lang);
    await signIn(page, `/item/${ITEM}`);
    await expect(page.locator(".read")).toBeVisible();
    await paste(page, "评审时记下的三条", "三条都和租约有关。");
    const a = await keep(page, lang, "这个结论根据原文哪一段？", null);
    await keep(page, lang, LONG, a);
    await page.goto("/notes");
    const rows = page.locator("li.note-item a.tcard");
    await expect(rows.first()).toBeVisible();
    // The two kept answers, newest first: the title stays the item's (it says which item), the second line is the question.
    for (const [i, question] of [[0, LONG], [1, "这个结论根据原文哪一段？"]] as const) {
      await expect(rows.nth(i).locator(".tcard-title")).toHaveText(TITLE);
      await expect(rows.nth(i).locator("[data-second]")).toHaveText(question);
      await expect(rows.nth(i).locator("[data-second]")).toHaveAttribute("data-second", "question");
      // Three blocks as before: the title, one second block, the line with the moment. The question did not add one.
      await expect(rows.nth(i).locator("> *")).toHaveCount(3);
      await expect(rows.nth(i)).not.toContainText(/问：|Question:/);
    }
    expect(await shown(rows.nth(0).locator("[data-second]"))).toEqual({ lines: 2, cut: true });
    // A note that was not kept from a conversation is as it was: its excerpt.
    await expect(rows.nth(2).locator(".tcard-title")).toHaveText("评审时记下的三条");
    await expect(rows.nth(2).locator("[data-second]")).toHaveText("三条都和租约有关。");
    await expect(rows.nth(2).locator("[data-second]")).toHaveAttribute("data-second", "excerpt");
    // Every row, the seeded ones too, says its moment to the minute.
    const whens = await rows.locator(".tcard-when").allInnerTexts();
    expect(whens.length).toBeGreaterThanOrEqual(7);
    for (const when of whens) expect(when).toMatch(WHEN[lang]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("a core that names no question: a kept answer is shown by its excerpt, as the core gave it on the item and as plain words on the Notes page, and no word is cut out of it", async ({ page, request }) => {
  await reset(request, { no_question: true });
  await signIn(page, `/item/${ITEM}`);
  await expect(page.locator(".read")).toBeVisible();
  await keep(page, "zh", "这个结论根据原文哪一段？", null);
  await page.reload();
  await expect(leads(page)).toHaveCount(1);
  await expect(leads(page).first()).toHaveAttribute("data-lead", "excerpt");
  const excerpt = await leads(page).first().innerText();
  // The excerpt is the core's: the page shows it whole and does not look for the question in it.
  expect(excerpt).toContain("这个结论根据原文哪一段？");
  expect(excerpt.startsWith("> 问：")).toBe(true);
  await page.goto("/notes");
  const row = page.locator("li.note-item a.tcard").first();
  await expect(row.locator(".tcard-title")).toHaveText(TITLE);
  await expect(row.locator("[data-second]")).toHaveAttribute("data-second", "excerpt");
  // A note's card says its excerpt as plain words (web#281): the marks of Markdown go (the ">" of the quote, the "-" of
  // the list), every word stays, the question among them.
  const plain = excerpt.replace(/(^|\s)[>-](?=\s)/g, "$1").replace(/\s+/g, " ").trim();
  expect(plain).toContain("问：这个结论根据原文哪一段？");
  await expect(row.locator("[data-second]")).toHaveText(plain);
});
