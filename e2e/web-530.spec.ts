// web#530: a row to choose from is a round or square mark and the words beside it (the class "option"). On the allow
// page in English the words of "Chat: works only while you talk to it, and can only deep dive" were too long for the
// line, went under the mark as a whole, and the mark stood alone above them. The mark stands on the first line of its
// words, in the middle of that line; words that take more lines break beside the mark, every line starting where the
// first does. Measured where the browser drew them, in Chinese and in English.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the stand-in's authorization endpoint, its short codes and its items");
test.beforeEach(async ({ request }) => reset(request));

type Box = { left: number; right: number; top: number; bottom: number };
type Row = { words: string; mark: Box; first: Box; lines: Box[] };

/**
 * Where each row's mark was drawn; the first line of the words that stand first beside it, as high as a line is (the
 * top of their box and one line height down: a font's own height and where it sits in the line differ from one
 * machine to the next, the line does not); and each line the words take, for where it begins.
 */
const measure = (rows: Locator): Promise<Row[]> =>
  rows.evaluateAll((labels) =>
    labels.map((label) => {
      const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      const words = label.querySelector("span")!;
      const range = document.createRange();
      range.selectNodeContents(words);
      // One rectangle for each line the words take.
      const lines = [...range.getClientRects()].filter((r) => r.width > 0).map(box);
      const all = words.getBoundingClientRect();
      const first = { left: all.left, right: all.right, top: all.top, bottom: all.top + parseFloat(getComputedStyle(words).lineHeight) };
      return { words: words.textContent ?? "", mark: box(label.querySelector("input")!.getBoundingClientRect()), first, lines };
    }),
  );

const middle = (b: Box) => (b.top + b.bottom) / 2;

/** The mark is on the first line of the words, in the middle of it; no line of the words is under the mark. */
function stands(row: Row) {
  const said = `"${row.words}"`;
  expect(row.lines.length, `${said} is drawn`).toBeGreaterThan(0);
  expect(Math.abs(middle(row.mark) - middle(row.first)), `${said}: the mark's middle and the middle of the first line of the words, px apart`).toBeLessThanOrEqual(0.5);
  for (const line of row.lines) {
    // 8px is the gap between the mark and the words; half of it is asked for, so that a font's side bearing does not matter.
    expect(line.left - row.mark.right, `${said}: a line of the words begins this many px after the mark ends`).toBeGreaterThanOrEqual(4);
    expect(Math.abs(line.left - row.lines[0].left), `${said}: a later line begins where the first does, px apart`).toBeLessThanOrEqual(1);
  }
}

/** The assistant's side asks; the browser lands on the allow page. */
async function allowPage(page: Page) {
  await signIn(page);
  await page.goto(`/oauth/authorize?response_type=code&client_id=${encodeURIComponent("Example Chat")}&redirect_uri=${encodeURIComponent("https://chat.example.com/cb")}&code_challenge=abc&code_challenge_method=S256&state=xyz&scope=deep_dive`);
  await expect(page).toHaveURL(/\/authorize\?request=/);
  const rows = page.locator(".standalone-box label.option");
  // Scheduled, Chat, and the one step a chat assistant may do.
  await expect(rows).toHaveCount(3);
  return rows;
}

for (const lang of ["zh", "en"] as const) {
  const chat = lang === "zh" ? "对话型：只在你和它聊天时干活，只能深挖" : "Chat: works only while you talk to it, and can only deep dive";

  test.describe(lang === "zh" ? "in Chinese" : "in English", () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test(`${lang}: on the allow page every mark stands on the first line of its words, the round ones and the square one alike`, async ({ page }) => {
      const rows = await measure(await allowPage(page));
      expect(rows.map((r) => r.words)).toContain(chat);
      for (const row of rows) stands(row);
      // The same way of standing for all three: every mark begins at the same place, and so do the words.
      for (const row of rows) {
        expect(Math.abs(row.mark.left - rows[0].mark.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(row.lines[0].left - rows[0].lines[0].left)).toBeLessThanOrEqual(1);
      }
    });

    test(`${lang}: where the page is 320 wide the words about a chat assistant take more than one line, beside the mark and not under it`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 720 });
      const rows = await measure(await allowPage(page));
      const row = rows.find((r) => r.words === chat)!;
      expect(row.lines.length, "the lines the words take at this width").toBeGreaterThan(1);
      stands(row);
      // The lines go down the page one under the other, the mark beside the first of them only.
      expect(row.lines[1].top).toBeGreaterThanOrEqual(row.lines[0].bottom - 1);
      expect(row.mark.bottom).toBeLessThanOrEqual(row.lines[1].top + 1);
      for (const other of rows) stands(other);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });

    test(`${lang}: a row with a name and a smaller line about it keeps its mark in the middle of the name's line (the approve page, the choice for a deep dive)`, async ({ page, request }) => {
      // The approve page: three permissions, each a name and what it can do.
      const made = await (await request.post("/v1/device-codes", { data: { device_name: "E2E 扩展", client: "extension", requested_tier: "manage" } })).json();
      await signIn(page, `/approve?code=${made.code}`);
      const tiers = page.locator(".standalone-box label.option");
      await expect(tiers).toHaveCount(3);
      for (const row of await measure(tiers)) {
        expect(Math.abs(middle(row.mark) - middle(row.first)), `"${row.words}": the mark's middle and the middle of the name's line, px apart`).toBeLessThanOrEqual(0.5);
        expect(row.lines[0].left - row.mark.right).toBeGreaterThanOrEqual(4);
      }

      // The choice of assistant for a deep dive: a name and its kind.
      // The rows are on the card a queue entry's page opens since web#286 ("Deep dive" on an item opened them).
      await page.goto("/notes/queue?read=it_queued");
      await page.getByTestId("entry-elsewhere").click();
      const able = page.getByRole("dialog").locator("label.option");
      await expect(able).toHaveCount(2);
      for (const row of await measure(able)) {
        expect(Math.abs(middle(row.mark) - middle(row.first)), `"${row.words}": the mark's middle and the middle of the name's line, px apart`).toBeLessThanOrEqual(0.5);
        expect(row.lines[0].left - row.mark.right).toBeGreaterThanOrEqual(4);
      }
    });
  });
}
