// web#285: the three lines the two columns of a desktop are held to, measured (requirements.md, item 13):
//   1. the first screen of the list's column has at least five whole cards (the drawing: five, with a list of eight);
//   2. what can be pressed is at least 28 px high;
//   3. words stand at 4.5 to 1 or more against what is behind them, in light and in dark.
// What is measured is printed, so that a run says the numbers and not only "passed".
// Chromium with a desktop's viewport and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const MIN = 60_000, HOUR = 60 * MIN;
const an = (verdict: string, n: number) => ({ verdict, summary: `第 ${n} 条的概述：一句话说它讲了什么，再多说半句好让它排到第二行去。`, key_fact: "文本，共47词。", points: ["要点一：先说结论。", "要点二：再说依据。"] });
/** Eight items, as the drawing's list has: every label a card can carry is among them. */
const EIGHT = [
  { id: "g_1", title: "最新存入的这一条", url: "https://xhslink.com/a/1", age_ms: 2 * MIN, analysis: an("good_to_know", 1) },
  { id: "g_2", title: "第二条：值得深挖的", url: "https://devnotes.example/2", age_ms: 3 * HOUR, analysis: an("worth_deep_dive", 2) },
  { id: "g_3", title: "第三条：知道就行", url: "https://blog.example/3", age_ms: 5 * HOUR, analysis: an("good_to_know", 3) },
  { id: "g_4", title: "第四条：可以略过", url: "https://more.example/4", age_ms: 6 * HOUR, analysis: an("skippable", 4) },
  { id: "g_5", title: "第五条：看过了的", url: "https://more.example/5", age_ms: 7 * HOUR, analysis: an("good_to_know", 5), signal: "seen" },
  { id: "g_6", title: "第六条：不感兴趣的", url: "https://more.example/6", age_ms: 8 * HOUR, analysis: an("skippable", 6), signal: "not_interested" },
  { id: "g_7", title: "第七条：还在解读", url: "https://more.example/7", age_ms: 9 * HOUR },
  { id: "g_8", title: "第八条：值得深挖的另一条", url: "https://more.example/8", age_ms: 10 * HOUR, analysis: an("worth_deep_dive", 8) },
];

async function start(page: Page, request: APIRequestContext, size: { width: number; height: number }, path = "/") {
  await reset(request);
  expect((await request.post("/__test/today-items", { data: { items: EIGHT } })).ok()).toBe(true);
  await page.setViewportSize(size);
  await signIn(page, path);
}
/** The page has stopped growing: what stands above the list (the status line, the last save) arrives after it. */
async function settled(page: Page) {
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  let last = -1;
  for (let n = 0; n < 20; n++) {
    const h = await page.evaluate(() => [...document.querySelectorAll('[data-testid="split-list"] > *, [data-testid="panel"] > *')].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0));
    if (h === last) return;
    last = h;
    await page.waitForTimeout(150);
  }
}
const say = (line: string) => console.log(`[web#285 gates] ${line}`);

test.describe("web#285: the three lines of the desktop's two columns, measured", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a desktop's layout"));

  // ---------------------------------------------------------------- 1. whole cards on the first screen
  /** The cards of the list that are whole inside the list's column as the page first stands, and how many of those are clear of the bar that saves, which lies over the column's foot. */
  const wholeCards = (page: Page) =>
    page.evaluate(() => {
      const col = document.querySelector('[data-testid="split-list"]')!.getBoundingClientRect();
      const bar = document.querySelector(".savebar")?.getBoundingClientRect();
      const cards = [...document.querySelectorAll("li.today-row")].map((el) => el.getBoundingClientRect());
      const whole = cards.filter((r) => r.top >= col.top - 0.5 && r.bottom <= col.bottom + 0.5);
      return { whole: whole.length, clear: whole.filter((r) => !bar || r.bottom <= bar.top + 0.5).length, first: Math.round(cards[0]?.top ?? -1), card: Math.round((cards[0]?.height ?? 0) * 10) / 10, column: Math.round(col.height) };
    });

  for (const [width, height, least] of [[1440, 900, 4], [1920, 1080, 5], [1280, 800, 4], [1024, 768, 3]] as const) {
    test(`gate 1: at ${width} x ${height} the first screen of the list's column has at least ${least} whole cards of a list of eight`, async ({ page, request }) => {
      await start(page, request, { width, height });
      await expect(page.locator("li.today-row")).toHaveCount(8);
      await settled(page);
      const m = await wholeCards(page);
      say(`gate 1, ${width} x ${height}: ${m.whole} whole cards in the column (${m.clear} of them clear of the bar that saves); the first card starts at ${m.first} px, a card is ${m.card} px high, the column ${m.column} px`);
      expect(m.whole).toBeGreaterThanOrEqual(least);
    });
  }

  // ---------------------------------------------------------------- 2. what can be pressed is 28 px high
  /**
   * Everything on the page that can be pressed and is on the screen, with how high it is. A link that stands in a
   * sentence (it is laid out in the line, with words of the sentence before or after it) is as high as its line and
   * is not counted: it cannot be made higher without pushing the lines apart. Neither is the link inside a row that
   * opens as a whole; a box to tick is measured by its label.
   */
  const pressables = (page: Page) =>
    page.evaluate(() => {
      const out: { what: string; h: number; w: number }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('a[href], button, select, input, textarea, summary, [role="button"], [role="switch"], [tabindex="0"]')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden" || el.closest("[hidden], [inert]")) continue;
        if (r.bottom < 0 || r.top > innerHeight) continue;
        const inLine = getComputedStyle(el).display === "inline" && [...el.parentElement!.childNodes].some((n) => n !== el && n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
        if (inLine) continue;
        // A row that opens as a whole (a card, a line of a list) is what is pressed: the link to the same place inside it is not counted a second time.
        const row = el.closest<HTMLElement>("[data-open]");
        if (row && row !== el && el.getAttribute("href") === row.dataset.open) continue;
        // A box to tick is pressed by its label: the label is what is measured.
        const label = el.matches("input[type=checkbox], input[type=radio]") ? el.closest("label") : null;
        const box = label ? label.getBoundingClientRect() : r;
        out.push({ what: `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).trim().split(/\s+/).join(".") : ""} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 16)}"`, h: Math.round(box.height * 10) / 10, w: Math.round(box.width * 10) / 10 });
      }
      return out;
    });

  for (const [name, path, ready] of [
    ["Today", "/", "panel-foot"],
    ["Notes", "/notes", "panel-foot"],
    ["the daily digest", "/digest", "digest-beside"],
    ["Settings", "/assistants", "panel"],
  ] as const) {
    test(`gate 2: on ${name}, in two columns, everything that can be pressed is at least 28 px high`, async ({ page, request }) => {
      await start(page, request, { width: 1280, height: 860 }, path);
      await expect(page.getByTestId(ready)).toBeVisible();
      await settled(page);
      const all = await pressables(page);
      const low = all.filter((p) => p.h < 28);
      const least = all.reduce((a, b) => (b.h < a.h ? b : a));
      say(`gate 2, ${name}: ${all.length} things can be pressed; the lowest is ${least.h} px (${least.what}); under 28 px: ${low.length}${low.length ? " → " + low.map((p) => `${p.what} ${p.h}`).join("; ") : ""}`);
      expect(low).toEqual([]);
    });
  }

  // ---------------------------------------------------------------- 3. words against what is behind them
  /**
   * Every run of words on the screen with its colour against what is behind it: the first background up the tree
   * that covers, each one above it laid over it; an element that is drawn fainter (`opacity`) has its words that
   * much nearer to what is behind them. The lowest are given back, lowest first.
   */
  const contrasts = (page: Page) =>
    page.evaluate(() => {
      type C = [number, number, number, number];
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const rgba = (value: string): C => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3] / 255];
      };
      const over = (top: C, under: C): C => {
        const a = top[3] + under[3] * (1 - top[3]);
        if (a === 0) return [0, 0, 0, 0];
        return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) as C;
      };
      const lum = (c: C) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const behind = (el: Element): C => {
        const layers: C[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) {
          const c = rgba(getComputedStyle(e).backgroundColor);
          if (c[3] > 0) layers.push(c);
          if (c[3] === 1) break;
        }
        const page = rgba(getComputedStyle(document.documentElement).backgroundColor);
        let under: C = page[3] === 1 ? page : [255, 255, 255, 1];
        for (const layer of layers.reverse()) under = over(layer, under);
        return under;
      };
      const seen = new Map<string, { ratio: number; words: string; where: string; faint: boolean }>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const words = (node.textContent ?? "").trim();
        const el = node.parentElement;
        if (!words || !el) continue;
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || style.visibility === "hidden" || r.bottom < 0 || r.top > innerHeight) continue;
        if (el.closest("[aria-hidden=true], [hidden], script, style, option")) continue;
        let faint = 1;
        for (let e: Element | null = el; e; e = e.parentElement) faint *= Number(getComputedStyle(e).opacity);
        const bg = behind(el);
        const ink = rgba(style.color);
        const drawn = over([ink[0], ink[1], ink[2], ink[3] * faint], bg);
        const [hi, lo] = [lum(drawn), lum(bg)].sort((a, b) => b - a);
        const ratio = Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
        const where = `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).trim().split(/\s+/).join(".") : ""}`;
        const key = `${where}|${ratio}`;
        if (!seen.has(key)) seen.set(key, { ratio, words: words.slice(0, 14), where, faint: faint < 1 || el.closest(":disabled, [aria-disabled=true]") !== null });
      }
      return [...seen.values()].sort((a, b) => a.ratio - b.ratio);
    });

  for (const scheme of ["light", "dark"] as const)
    for (const [name, path, ready] of [
      ["Today", "/", "panel-foot"],
      ["Notes", "/notes", "panel-foot"],
      ["the daily digest", "/digest", "digest-beside"],
      ["Settings", "/assistants", "panel"],
    ] as const) {
      test(`gate 3: on ${name}, in two columns, in ${scheme}, words stand at 4.5 to 1 or more against what is behind them`, async ({ page, request }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await start(page, request, { width: 1280, height: 860 }, path);
        await expect(page.getByTestId(ready)).toBeVisible();
        await settled(page);
        const all = await contrasts(page);
        const held = all.filter((c) => !c.faint);
        const low = held.filter((c) => c.ratio < 4.5);
        const faint = all.filter((c) => c.faint && c.ratio < 4.5);
        say(`gate 3, ${name}, ${scheme}: ${held.length} kinds of words; the lowest is ${held[0].ratio} (${held[0].where} "${held[0].words}"); under 4.5: ${low.length}${low.length ? " → " + low.map((c) => `${c.where} "${c.words}" ${c.ratio}`).join("; ") : ""}${faint.length ? `; drawn fainter on purpose and not held: ${faint.map((c) => `${c.where} "${c.words}" ${c.ratio}`).join("; ")}` : ""}`);
        expect(low).toEqual([]);
      });
    }
});
