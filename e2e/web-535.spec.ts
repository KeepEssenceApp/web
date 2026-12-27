// web#535: on the approve page the three permissions are each a name and a smaller line about it, beside a round
// mark. In English on a phone "Save only" had its line after the name, while the lines about "Read" and "Manage",
// too long for the row, went to the next line as a whole and began under the mark: three rows, three looks. Now the
// name and its line are one block beside the mark: the line about the name stands under the name and begins where
// the name does, however long it is and however many lines it takes, on a phone and on a desktop alike. No word is
// changed. Measured where the browser drew them, in Chinese and in English.
//
// The two other places that draw such rows are as they were. The allow page's rows have words only (web#530's cases
// hold them). The choice of assistant for a deep dive also has a name and a line about it; it is measured here to be
// as before: the line about the name after the name, on the name's line.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the stand-in's short codes and its items");
test.beforeEach(async ({ request }) => reset(request));

// The three permissions, each its name and the line about it, as the dictionaries have them: put here by a program,
// not typed. Not a word of them is changed.
const WORDS = {
  zh: [
    ["只存入", "只能存入，看不到任何内容"],
    ["读", "能读，能对解读和每日摘要做动作"],
    ["管理", "还能管理助手、规则、设备、条目和账户"],
  ],
  en: [
    ["Save only", "can only save and sees no content"],
    ["Read", "can read and act on analyses and daily digests"],
    ["Manage", "can also manage assistants, rules, devices, items and the account"],
  ],
} as const;

type Box = { left: number; right: number; top: number; bottom: number };
type Row = { name: string; about: string; mark: Box; nameLine: Box; nameWords: Box; aboutLines: Box[] };

/**
 * Where each row was drawn: the mark; the name's line, as high as a line is (the top of the name's box and one line
 * height down: a font's own height differs from one machine to the next, the line does not); the name's words; and
 * each line the smaller line about the name takes.
 */
const measure = (rows: Locator): Promise<Row[]> =>
  rows.evaluateAll((labels) =>
    labels.map((label) => {
      const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      const lines = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()].filter((r) => r.width > 0).map(box);
      };
      const about = label.querySelector("span.quiet")!;
      const name = about.previousElementSibling!;
      const top = name.getBoundingClientRect().top;
      const words = lines(name)[0];
      return {
        name: name.textContent ?? "",
        about: about.textContent ?? "",
        mark: box(label.querySelector("input")!.getBoundingClientRect()),
        nameLine: { left: words.left, right: words.right, top, bottom: top + parseFloat(getComputedStyle(name).lineHeight) },
        nameWords: words,
        aboutLines: lines(about),
      };
    }),
  );

const middle = (b: Box) => (b.top + b.bottom) / 2;

/** The approve page for a device that asks for the widest permission: all three are there to choose from. */
async function approvePage(page: Page, request: Parameters<typeof reset>[0]) {
  const made = await (await request.post("/v1/device-codes", { data: { device_name: "E2E 扩展", client: "extension", requested_tier: "manage" } })).json();
  await signIn(page, `/approve?code=${made.code}`);
  const rows = page.locator(".standalone-box label.option");
  await expect(rows).toHaveCount(3);
  return rows;
}

/** One permission's row: the mark beside the name, the line about the name under the name and beginning where it does. */
function standsUnderItsName(row: Row) {
  const said = `"${row.name}"`;
  // The mark is on the name's line, in the middle of it, and the name begins after it (8px is the gap; half is asked).
  expect(Math.abs(middle(row.mark) - middle(row.nameLine)), `${said}: the mark's middle and the middle of the name's line, px apart`).toBeLessThanOrEqual(0.5);
  expect(row.nameWords.left - row.mark.right, `${said}: the name begins this many px after the mark ends`).toBeGreaterThanOrEqual(4);
  expect(row.aboutLines.length, `${said}: the line about it is drawn`).toBeGreaterThan(0);
  // The line about the name is under the name's line, not after the name on it.
  expect(row.aboutLines[0].top - row.nameLine.bottom, `${said}: the line about it begins this many px under the name's line`).toBeGreaterThanOrEqual(-0.5);
  for (const line of row.aboutLines) {
    // Every line of it begins where the name's words begin: never under the mark.
    expect(Math.abs(line.left - row.nameWords.left), `${said}: a line about it and the name begin this many px apart`).toBeLessThanOrEqual(0.5);
    expect(line.left - row.mark.right, `${said}: a line about it begins this many px after the mark ends`).toBeGreaterThanOrEqual(4);
  }
}

for (const lang of ["zh", "en"] as const) {
  // The language is the browser's; everything else of the page (the phone's size and touch) stays the project's.
  test.describe(lang === "zh" ? "in Chinese" : "in English", () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test(`${lang}: on the approve page each permission's line stands under its name and begins where the name does, the three alike`, async ({ page, request }) => {
      const rows = await measure(await approvePage(page, request));
      // Not a word is changed.
      expect(rows.map((r) => [r.name, r.about])).toEqual(WORDS[lang].map((w) => [...w]));
      for (const row of rows) standsUnderItsName(row);
      // The three are one arrangement: the line about the name is as far under the name's line in each.
      const under = rows.map((r) => r.aboutLines[0].top - r.nameLine.top);
      for (const u of under) expect(Math.abs(u - under[0]), `how far under the name each line about it begins: ${under.join(", ")}`).toBeLessThanOrEqual(0.5);
    });

    test(`${lang}: where the page is 320 wide a line about a permission that takes more lines keeps every line under its name`, async ({ page, request }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      const rows = await measure(await approvePage(page, request));
      for (const row of rows) standsUnderItsName(row);
      // The longest of them does not fit one line here, in either language: that is what is measured.
      expect(rows[2].aboutLines.length, `"${rows[2].about}" at 320`).toBeGreaterThan(1);
    });

    test(`${lang}: the choice of assistant for a deep dive is as it was: the line about a name after the name, on the name's line`, async ({ page }) => {
      // The rows are on the card a queue entry's page opens since web#286 ("Deep dive" on an item opened them).
      await signIn(page, "/notes/queue?read=it_queued");
      await page.getByTestId("entry-elsewhere").click();
      const able = page.getByRole("dialog").locator("label.option");
      await expect(able).toHaveCount(2);
      // These rows are not made one block: the name and the line about it are two things beside the mark.
      await expect(page.getByRole("dialog").locator(".option-words")).toHaveCount(0);
      for (const row of await measure(able)) {
        const said = `"${row.name}"`;
        expect(Math.abs(middle(row.mark) - middle(row.nameLine)), `${said}: the mark's middle and the middle of the name's line, px apart`).toBeLessThanOrEqual(0.5);
        expect(row.aboutLines, `${said}: the line about it takes one line`).toHaveLength(1);
        const about = row.aboutLines[0];
        expect(middle(about), `${said}: the line about it is on the name's line`).toBeGreaterThan(row.nameLine.top);
        expect(middle(about), `${said}: the line about it is on the name's line`).toBeLessThan(row.nameLine.bottom);
        expect(about.left - row.nameWords.right, `${said}: the line about it begins this many px after the name ends`).toBeGreaterThanOrEqual(4);
      }
    });
  });
}
