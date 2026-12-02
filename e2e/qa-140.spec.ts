// QA #140 (web#70): the calendar's month heading, which stands between the two paging controls.
//
// In English the heading was split inside the month's name: at 412 px "November 2026" came out as "Novem / ber /
// 2026", at 360 px as eight lines of one or two letters, and at 1100 px (the narrowest list column of a wide screen)
// as "Novembe / r 2026". The page's overflow-wrap: anywhere reached the heading, and the two English paging labels
// leave it less room than one name needs.
//   1. In every month of the year, from 320 to 1440 px: no word of the heading is split, both paging controls are on
//      the screen and are what a press at their middle lands on, and nothing reaches past the window's edge (the
//      row, the grid, the document).
//   2. At 1280 px the heading is one line, between the two controls, as it was.
//   3. At 360 and 412 px the heading has a line of its own above the two controls, which stand at the two ends of
//      the row below it. Pressing them goes to the month before and back.
//   4. Labels wider than this machine's typeface draws them still split nothing and push nothing past the edge.
//   5. Chinese is as it was: the heading between the two controls, on one line at 412 and 1280 px, with none of the
//      English rules on it.
// Synthetic data only (the fake core's seed). The months are the twelve up to this one, whatever the date: every
// month's name once, and no case needs a seeded day. Each case sets its own widths; on the phone the widths are a
// phone's, with its touch input and pixel ratio.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

type Lang = "zh" | "en";

/** The seeded user lives in Asia/Shanghai. */
const thisMonth = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
const shift = (month: string, k: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
};
/** This month and the eleven before it: every month's name once. */
const year = () => Array.from({ length: 12 }, (_, i) => shift(thisMonth(), -i));
/** The heading of a month, as the app writes it: "November 2026" / "2026年11月". */
const nameOf = (month: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-GB", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

/** 360 and 412 are the widths the ticket names; 320 overflowed before, 480 is just under where the row has room again. */
const PHONE_WIDTHS = [320, 360, 375, 390, 412, 430, 480, 520];
/** 1280 is the width the ticket names; from 1100 to 1221 the list column is too narrow for the row, 1222 is the first that is not. */
const DESKTOP_WIDTHS = [1440, 1280, 1222, 1221, 1131, 1100, 900, 761];

interface Box { left: number; right: number; top: number; bottom: number; }
interface Step extends Box { rel: string | null; link: boolean; hit: boolean; }
interface Look {
  window: number;
  heading: string;
  /** The heading's lines, read letter by letter from where each one is drawn. */
  lines: string[];
  /** Words of the heading whose letters are on more than one line. */
  split: string[];
  h1: Box;
  nav: Box;
  steps: Step[];
  grid: Box | null;
  docWidth: number;
  /** How far the page could be dragged sideways. */
  scrollX: number;
  /** What reaches past the window's left or right edge. */
  outside: string[];
  styles: { wrap: string; container: string; overflowWrap: string; order: string; basis: string };
}

async function look(page: Page): Promise<Look> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const nav = document.querySelector(".month-nav")!;
    const h1 = nav.querySelector("h1")!;
    const text = h1.firstChild as Text;
    const range = document.createRange();
    const topOf = (i: number) => {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      return Math.round(range.getBoundingClientRect().top);
    };
    const lines: { top: number; text: string; gap: boolean }[] = [];
    for (let i = 0; i < text.data.length; i++) {
      const ch = text.data[i];
      const last = lines[lines.length - 1];
      if (/\s/.test(ch)) {
        if (last) last.gap = true;
        continue;
      }
      const top = topOf(i);
      if (!last || last.top !== top) lines.push({ top, text: ch, gap: false });
      else {
        last.text += (last.gap ? " " : "") + ch;
        last.gap = false;
      }
    }
    const split: string[] = [];
    for (const m of text.data.matchAll(/\S+/g)) {
      const tops = new Set<number>();
      for (let i = m.index!; i < m.index! + m[0].length; i++) tops.add(topOf(i));
      if (tops.size > 1) split.push(m[0]);
    }
    const steps = [...nav.querySelectorAll(".btn")].map((el) => {
      const b = box(el);
      const at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      return { ...b, rel: el.getAttribute("rel"), link: el.tagName === "A", hit: at === el || el.contains(at) };
    });
    const grid = document.querySelector(".cal-large");
    const outside = [...document.querySelectorAll(".calendar-page *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < -0.5 || r.right > window.innerWidth + 0.5);
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    window.scrollTo(200, 0);
    const scrollX = window.scrollX;
    window.scrollTo(0, 0);
    const ns = getComputedStyle(nav);
    const hs = getComputedStyle(h1);
    return {
      window: window.innerWidth,
      heading: text.data,
      lines: lines.map((l) => l.text),
      split,
      h1: box(h1),
      nav: box(nav),
      steps,
      grid: grid ? box(grid) : null,
      docWidth: document.documentElement.scrollWidth,
      scrollX,
      outside,
      styles: { wrap: ns.flexWrap, container: ns.getPropertyValue("container-type"), overflowWrap: hs.overflowWrap, order: hs.order, basis: hs.flexBasis },
    };
  });
}

/** What is wrong with the heading's row at this moment (empty: nothing). */
function problems(l: Look, width: number): string[] {
  const out: string[] = [];
  if (l.window !== width) out.push(`the window is ${l.window} px wide, not ${width}: something makes the page wider than the screen`);
  if (l.split.length) out.push(`split inside a word: ${l.lines.join(" / ")}`);
  if (l.docWidth > l.window) out.push(`the document is ${l.docWidth} px wide in a ${l.window} px window`);
  if (l.scrollX !== 0) out.push(`the page can be dragged ${l.scrollX} px sideways`);
  if (l.outside.length) out.push(`past the window's edge: ${[...new Set(l.outside)].join(", ")}`);
  if (l.steps.length !== 2) out.push(`${l.steps.length} paging controls`);
  for (const s of l.steps) {
    if (s.right - s.left < 1 || s.bottom - s.top < 1) out.push(`the ${s.rel ?? "missing"} control has no size`);
    // A control with no month to go to is not a link and takes no press: only a link is asked what a press lands on.
    if (s.link && !s.hit) out.push(`a press at the middle of the ${s.rel} link lands on something else`);
  }
  if (l.h1.left < l.nav.left - 0.5 || l.h1.right > l.nav.right + 0.5) out.push(`the heading spans ${Math.round(l.h1.left)}..${Math.round(l.h1.right)}, outside its row ${Math.round(l.nav.left)}..${Math.round(l.nav.right)}`);
  if (l.grid && (l.grid.left < -0.5 || l.grid.right > l.window + 0.5)) out.push(`the grid spans ${Math.round(l.grid.left)}..${Math.round(l.grid.right)} in a ${l.window} px window`);
  return out;
}

const shownMonth = (page: Page, month: string) => page.locator(`.calendar-page [data-month="${month}"]`);

async function open(page: Page, month: string, first: boolean) {
  if (first) await signIn(page, `/calendar/${month}`);
  else await page.goto(`/calendar/${month}`);
  await expect(shownMonth(page, month)).toBeVisible();
}

test.describe("QA #140 in English", () => {
  // The browser speaks the account's language: in another one the app mounts again when it signs in.
  test.use({ locale: "en-US" });
  test.beforeEach(async ({ request }) => reset(request, { account_lang: "en" }));

  test("no month's name is split, both paging controls can be pressed, and nothing reaches past the edge, at every width", async ({ page }, info) => {
    const widths = info.project.name === "phone" ? PHONE_WIDTHS : DESKTOP_WIDTHS;
    const height = page.viewportSize()!.height;
    const found: string[] = [];
    let looked = 0;
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        const l = await look(page);
        expect(l.heading).toBe(nameOf(month, "en"));
        for (const p of problems(l, width)) found.push(`${l.heading} @${width}px  ${p}`);
        looked++;
      }
    }
    expect(looked).toBe(12 * widths.length);
    expect(found, "the month heading's row").toEqual([]);
  });

  test("at 1280 px the heading is one line between the two controls, in every month", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "the wide screen");
    const found: string[] = [];
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      await page.setViewportSize({ width: 1280, height: 839 });
      const l = await look(page);
      const [prev, next] = l.steps;
      if (l.lines.length !== 1 || l.lines[0] !== nameOf(month, "en")) found.push(`${l.heading}: ${l.lines.join(" / ")}`);
      if (!(prev.right <= l.h1.left + 0.5 && l.h1.right <= next.left + 0.5)) found.push(`${l.heading}: not between the controls`);
      // One row: the heading's line lies within the controls' height.
      if (!(l.h1.top >= prev.top - 0.5 && l.h1.bottom <= prev.bottom + 0.5 && prev.top === next.top)) found.push(`${l.heading}: not on the controls' row`);
      found.push(...problems(l, 1280).map((p) => `${l.heading}: ${p}`));
    }
    expect(found).toEqual([]);
  });

  for (const width of [360, 412]) {
    test(`at ${width} px the heading has a line of its own above the two controls, and they page to the month before and back`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "the phone");
      const cur = thisMonth();
      const before = shift(cur, -1);
      await page.setViewportSize({ width, height: 839 });
      // The longest name of the year first: September.
      const longest = year().find((m) => m.endsWith("-09"))!;
      await open(page, longest, true);
      for (const month of [longest, before]) {
        if (month !== longest) await open(page, month, false);
        const l = await look(page);
        const [prev, next] = l.steps;
        expect(problems(l, width), l.heading).toEqual([]);
        expect(l.lines, "the whole heading on one line").toEqual([nameOf(month, "en")]);
        expect(l.h1.bottom, "the heading is above the controls").toBeLessThanOrEqual(Math.min(prev.top, next.top));
        expect(prev.top, "the two controls share a row").toBe(next.top);
        expect(Math.abs(prev.left - l.nav.left), "Previous month at the row's left end").toBeLessThan(1);
        expect(Math.abs(next.right - l.nav.right), "Next month at the row's right end").toBeLessThan(1);
      }
      // From the month before this one: forward to this month, and back again.
      await page.locator('.month-nav a[rel="next"]').click();
      await expect(page).toHaveURL(new RegExp(`/calendar/${cur}$`));
      await expect(shownMonth(page, cur)).toBeVisible();
      await expect(page.locator(".month-nav h1")).toHaveText(nameOf(cur, "en"));
      await page.locator('.month-nav a[rel="prev"]').click();
      await expect(page).toHaveURL(new RegExp(`/calendar/${before}$`));
      await expect(shownMonth(page, before)).toBeVisible();
      await expect(page.locator(".month-nav h1")).toHaveText(nameOf(before, "en"));
      expect(problems(await look(page), width)).toEqual([]);
    });
  }

  test("labels wider than this typeface draws them split nothing and push nothing past the edge", async ({ page }, info) => {
    const widths = info.project.name === "phone" ? [360, 412, 492, 520, 560] : [1100, 1222, 1250, 1280, 761];
    const height = page.viewportSize()!.height;
    const longest = year().find((m) => m.endsWith("-09"))!;
    await open(page, longest, true);
    // About a fifth wider, as another typeface or a larger text setting might draw them.
    await page.addStyleTag({ content: ".month-nav .btn, .month-nav h1 { letter-spacing: 0.1em; }" });
    const found: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height });
      const l = await look(page);
      for (const p of problems(l, width)) found.push(`@${width}px  ${p}`);
    }
    expect(found).toEqual([]);
  });
});

test.describe("QA #140 in Chinese", () => {
  test.use({ locale: "zh-CN" });
  test.beforeEach(async ({ request }) => reset(request));

  test("the heading is as it was: one line between the two controls, with none of the English rules", async ({ page }, info) => {
    const width = info.project.name === "phone" ? 412 : 1280;
    const found: string[] = [];
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      await page.setViewportSize({ width, height: 839 });
      const l = await look(page);
      const [prev, next] = l.steps;
      expect(l.heading).toBe(nameOf(month, "zh"));
      if (l.lines.length !== 1) found.push(`${l.heading}: ${l.lines.join(" / ")}`);
      if (!(prev.right <= l.h1.left + 0.5 && l.h1.right <= next.left + 0.5 && prev.top === next.top)) found.push(`${l.heading}: not between the controls`);
      found.push(...problems(l, width).map((p) => `${l.heading}: ${p}`));
      expect(l.styles, l.heading).toEqual({ wrap: "nowrap", container: "normal", overflowWrap: "anywhere", order: "0", basis: "auto" });
    }
    expect(found).toEqual([]);
  });
});
