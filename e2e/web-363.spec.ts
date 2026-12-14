// web#363 (internal-qa#205): on a desktop Getting started (`/start`) has no list's column, and the row at the foot of
// where that column would be (the four entries and the "+") lay over the page's words: at 1024 x 768 over the name of
// the iPhone's way to save, at 1440 x 900 against the foot of that way's sentence. From 1024 px the page now stands
// beside that column, in the middle of what is left, so the row has the column's width to itself.
//
// What is held: at 1024 x 768, 1280 x 720 and 1440 x 900, in Chinese and in English, with the page at its top, in its
// middle and at its end, no word of the page is under the row. Every line of text is measured (the boxes of the text
// itself, not of the blocks it stands in). Each case prints its readings ("[web#363] ..."), and with KE_SHOTS=<folder>
// it also leaves a picture of each and the readings there. Below 1024 px nothing has moved.
//
// Feedback is the other long page without a list's column, and the row lay over its last sentence and the word on
// its button the same way (measured while this was made, not in the issue): it stands in the same place now, and
// the same is held of it, its fields and its button included.
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
const SHOTS = process.env.KE_SHOTS;
const round = (n: number) => Math.round(n * 10) / 10;

type Reading = {
  /** The row: from the left edge of the entries to the right edge of the "+", and its top. */
  row: { left: number; right: number; top: number; bottom: number };
  /** The leftmost and the lowest of the page's words, on the screen as it is scrolled now. */
  text: { left: number; bottom: number };
  /** The lines of the page that have a part under the row. */
  under: string[];
  /** Whether the name over the ways to save is one of them. */
  waysUnder: boolean;
  scrollY: number;
  scrollMax: number;
};

/** Where the row is and where every line of the page's text is, as the screen is now. */
const read = (page: Page, root = ".start-page") =>
  page.evaluate((rootSel): Reading => {
    const box = (el: Element) => el.getBoundingClientRect();
    const nav = box(document.querySelector(".nav")!);
    const plus = box(document.querySelector('[data-testid="dock-plus"]')!);
    const parts = [nav, plus];
    const row = { left: Math.min(nav.left, plus.left), right: Math.max(nav.right, plus.right), top: Math.min(nav.top, plus.top), bottom: Math.max(nav.bottom, plus.bottom) };
    const root = document.querySelector(rootSel)!;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const under = new Set<string>();
    let left = Infinity;
    let bottom = -Infinity;
    let waysUnder = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width === 0 || r.height === 0) continue;
        left = Math.min(left, r.left);
        bottom = Math.max(bottom, r.bottom);
        if (parts.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top)) {
          under.add(node.textContent.trim().slice(0, 24));
          if (node.parentElement?.closest("h2.label")) waysUnder = true;
        }
      }
    }
    // What is typed in and what is pressed: their own boxes.
    for (const el of root.querySelectorAll("input, textarea, select, button")) {
      const r = box(el);
      if (r.width === 0 || r.height === 0) continue;
      left = Math.min(left, r.left);
      if (parts.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top)) under.add(`<${el.tagName.toLowerCase()}>`);
    }
    return { row, text: { left, bottom }, under: [...under], waysUnder, scrollY: window.scrollY, scrollMax: document.documentElement.scrollHeight - window.innerHeight };
  }, root);

async function open(page: Page, lang: Lang, width: number, height: number, path = "/start") {
  await pickLang(page, lang);
  await page.setViewportSize({ width, height });
  await signIn(page);
  await page.goto(path);
  await expect(page.locator(path === "/start" ? ".start-page" : ".feedback-page")).toBeVisible();
  await expect(page.getByTestId("dock-plus")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((to) => window.scrollTo({ top: to, behavior: "instant" }), y);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
}

function note(name: string, r: Reading) {
  const line = `[web#363] ${name}: row x ${round(r.row.left)}-${round(r.row.right)} y ${round(r.row.top)}-${round(r.row.bottom)}; words from x ${round(r.text.left)}, ${round(r.text.left - r.row.right)} right of the row; lowest word ends at y ${round(r.text.bottom)}; scrolled ${r.scrollY} of ${r.scrollMax}; under the row: ${r.under.length ? r.under.map((s) => `"${s}"`).join(", ") : "nothing"}`;
  console.log(line);
  if (SHOTS) fs.appendFileSync(path.join(SHOTS, "readings.txt"), line + "\n");
}
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

const SIZES: [number, number][] = [[1024, 768], [1280, 720], [1440, 900]];

for (const lang of ["zh", "en"] as const)
  for (const [w, h] of SIZES)
    test(`${w} x ${h}, ${lang}: at its top, in its middle and at its end, no word of Getting started is under the row at the foot`, async ({ page }) => {
      if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
      await open(page, lang, w, h);
      const max = (await read(page)).scrollMax;
      // The page is longer than the screen at each of these sizes, so the three places are three different ones.
      expect(max).toBeGreaterThan(1);
      const seen: Reading[] = [];
      for (const [where, y] of [["top", 0], ["middle", Math.round(max / 2)], ["end", max]] as const) {
        await scrollTo(page, y);
        const r = await read(page);
        const name = `${w}x${h}-${lang}-${where}`;
        note(name, r);
        await shot(page, name);
        seen.push(r);
      }
      for (const r of seen) {
        expect(r.under, `scrolled ${r.scrollY} of ${r.scrollMax}`).toEqual([]);
        // Not by a hair: the words begin to the right of the row, whatever the page is scrolled to.
        expect(r.text.left - r.row.right).toBeGreaterThanOrEqual(24);
      }
      // At its end the last line is whole on the screen.
      expect(seen[2].text.bottom).toBeLessThanOrEqual(h);
    });

// internal-qa#205 said the row lay over the name "Ways to save". At the three sizes above it did not; in a lower
// window it did (the name stands where the row is). Held here at the heights where that was so.
for (const [w, h] of [[1024, 600], [1024, 650], [1024, 700], [1280, 650], [1440, 650], [1440, 700]] as const)
  test(`${w} x ${h}: the name over the ways to save is not under the row either, wherever the page is scrolled to`, async ({ page }) => {
    await open(page, "en", w, h);
    const max = (await read(page)).scrollMax;
    const under: string[] = [];
    let ways = 0;
    for (let y = 0; y <= max; y += 40) {
      await scrollTo(page, y);
      const r = await read(page);
      if (r.waysUnder) ways += 1;
      under.push(...r.under);
    }
    console.log(`[web#363] ${w}x${h}-en, every 40 px of ${max}: "Ways to save" under the row at ${ways} places; under the row at all: ${under.length ? [...new Set(under)].map((s) => `"${s}"`).join(", ") : "nothing"}`);
    expect(under).toEqual([]);
  });

for (const lang of ["zh", "en"] as const)
  for (const [w, h] of [...SIZES, [1024, 600]] as [number, number][])
    test(`${w} x ${h}, ${lang}: nothing of Feedback is under the row either, wherever the page is scrolled to`, async ({ page }) => {
      await open(page, lang, w, h, "/feedback");
      const max = (await read(page, ".feedback-page")).scrollMax;
      const under: string[] = [];
      let gap = Infinity;
      for (let y = 0; y <= max + 39; y += 40) {
        await scrollTo(page, Math.min(y, max));
        const r = await read(page, ".feedback-page");
        under.push(...r.under);
        gap = Math.min(gap, r.text.left - r.row.right);
      }
      console.log(`[web#363] feedback ${w}x${h}-${lang}, every 40 px of ${max}: ${round(gap)} right of the row; under the row: ${under.length ? [...new Set(under)].map((s) => `"${s}"`).join(", ") : "nothing"}`);
      expect(under).toEqual([]);
      expect(gap).toBeGreaterThanOrEqual(24);
    });

test("from 1024 px the page stands in the middle of what is left beside the list's column; below it, in the middle of the screen as before", async ({ page }) => {
  await open(page, "zh", 1440, 900);
  const sides = async () => {
    const b = (await page.locator(".start-page").boundingBox())!;
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    return { left: b.x, right: vw - b.x - b.width, width: b.width };
  };
  // 1440: the list's column is 420, the page 860, and the 160 left over are shared.
  expect(await sides()).toEqual({ left: 500, right: 80, width: 860 });
  // 1024: the column is 360 and the page has all of the rest.
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(sides).toEqual({ left: 360, right: 0, width: 664 });
  // 1920: the column is still 420 (480 only past 1920).
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(sides).toEqual({ left: 740, right: 320, width: 860 });
  // Below 1024 the row is in the middle of the screen's foot and the page in the middle of the screen: as it was.
  await page.setViewportSize({ width: 1023, height: 768 });
  await expect.poll(sides).toEqual({ left: 81.5, right: 81.5, width: 860 });
  await page.setViewportSize({ width: 800, height: 768 });
  await expect.poll(sides).toEqual({ left: 0, right: 0, width: 800 });
  // A phone: the page is the screen's width.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(sides).toEqual({ left: 0, right: 0, width: 390 });
  // Feedback stands where Getting started does.
  await page.goto("/feedback");
  const feedback = async () => (await page.locator(".feedback-page").boundingBox())?.x;
  await expect.poll(feedback).toBe(0);
  await page.setViewportSize({ width: 1023, height: 768 });
  await expect.poll(feedback).toBe(81.5);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(feedback).toBe(500);
});
