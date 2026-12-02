// QA #141 (web#72): the calendar's month heading in Chinese, which stands between the two paging controls.
//
// Chinese writes the month's name without spaces, "2026年11月", and a line may end between any two of its characters.
// At 360 px the two controls leave the heading 132 px and the name needs up to 146: ten of the twelve months came out
// as "2026年11 / 月", the month's number at the end of one line and 月 alone on the next. The page now writes the name
// in two pieces, "2026年" and "11月", and a piece is never split.
//   1. In every month of the year, from 320 to 1440 px: the name is one line, or two with the year on the first and
//      the month on the second. Both paging controls are on the screen, each label on one line, and are what a press
//      at their middle lands on; nothing reaches past the window's edge (the row, the grid, the document).
//   2. At 360 and 412 px the heading stands between the two controls, which are at the two ends of one row, in every
//      month; at 412 px the name is one line. Pressing the controls goes to the month before and back.
//   3. At 1280 px the name is one line between the two controls, as it was.
//   4. Glyphs wider than this machine's typeface draws them still split no piece and push nothing past the edge
//      (a control may then go to the next line).
//   5. Going to another month changes only the month's piece, so the heading asks for the whole name to be said
//      (aria-atomic), as it was said when the name was one text.
//   6. English is as it was: its heading is one plain text with no piece marked and nothing added to it. How it is
//      laid out is QA #140's.
// Synthetic data only (the fake core's seed). The months are the twelve up to this one, whatever the date: every
// month's number once, and no case needs a seeded day. Each case sets its own widths; on the phone the widths are a
// phone's, with its touch input and pixel ratio.
//
// The heading's letters are read across every text under the h1, each from where it is drawn: the h1's first child is
// a piece now, not the text.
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
/** This month and the eleven before it: every month's number once. */
const year = () => Array.from({ length: 12 }, (_, i) => shift(thisMonth(), -i));
/** The heading of a month, as the app writes it: "2026年11月" / "November 2026". */
const nameOf = (month: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-GB", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
/** The two pieces of the Chinese name: "2026年", "11月". */
const piecesOf = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return [`${y}年`, `${m}月`];
};

/** 360 and 412 are the widths the ticket names; 320 is the narrowest phone, 520 a small tablet's column. */
const PHONE_WIDTHS = [320, 360, 375, 390, 412, 430, 480, 520];
/** 1280 is the width the ticket names; at 1100 the list column of a wide screen is at its narrowest. */
const DESKTOP_WIDTHS = [1440, 1280, 1222, 1221, 1131, 1100, 900, 761];

interface Box { left: number; right: number; top: number; bottom: number; }
interface Step extends Box { rel: string | null; link: boolean; hit: boolean; lines: number; }
interface Look {
  window: number;
  /** The heading's letters, in order. */
  heading: string;
  /** The pieces the page marked, in order (none in English: the heading is plain text). */
  pieces: string[];
  /** The heading is one text and nothing else. */
  plain: boolean;
  /** What the heading says of how a change in it is to be announced: its aria-live and aria-atomic. */
  said: { live: string | null; atomic: string | null };
  /** The heading's lines, read letter by letter from where each one is drawn. */
  lines: string[];
  h1: Box;
  nav: Box;
  steps: Step[];
  grid: Box | null;
  docWidth: number;
  /** How far the page could be dragged sideways. */
  scrollX: number;
  /** What reaches past the window's left or right edge. */
  outside: string[];
}

async function look(page: Page): Promise<Look> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const range = document.createRange();
    /** The lines an element's letters stand on, by the top of each letter. */
    const linesOf = (el: Element) => {
      const lines: { top: number; text: string }[] = [];
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
        for (let i = 0; i < node.data.length; i++) {
          if (/\s/.test(node.data[i])) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          const last = lines[lines.length - 1];
          if (!last || last.top !== top) lines.push({ top, text: node.data[i] });
          else last.text += node.data[i];
        }
      }
      return lines.map((l) => l.text);
    };
    const nav = document.querySelector(".month-nav")!;
    const h1 = nav.querySelector("h1")!;
    const steps = [...nav.querySelectorAll(".btn")].map((el) => {
      const b = box(el);
      const at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      return { ...b, rel: el.getAttribute("rel"), link: el.tagName === "A", hit: at === el || el.contains(at), lines: linesOf(el).length };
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
    return {
      window: window.innerWidth,
      heading: h1.textContent ?? "",
      pieces: [...h1.querySelectorAll(".month-piece")].map((el) => el.textContent ?? ""),
      plain: h1.childNodes.length === 1 && h1.firstChild!.nodeType === Node.TEXT_NODE,
      said: { live: h1.getAttribute("aria-live"), atomic: h1.getAttribute("aria-atomic") },
      lines: linesOf(h1),
      h1: box(h1),
      nav: box(nav),
      steps,
      grid: grid ? box(grid) : null,
      docWidth: document.documentElement.scrollWidth,
      scrollX,
      outside,
    };
  });
}

/** What is wrong with the row of this month's heading at this moment (empty: nothing). */
function problems(l: Look, width: number, month: string): string[] {
  const out: string[] = [];
  if (l.window !== width) out.push(`the window is ${l.window} px wide, not ${width}: something makes the page wider than the screen`);
  // A line holds whole pieces: the name on one line, or the year on one and the month on the next.
  const pieces = piecesOf(month);
  if (![pieces.join(""), pieces.join(" / ")].includes(l.lines.join(" / "))) out.push(`a line ends inside a piece: ${l.lines.join(" / ")}`);
  if (l.docWidth > l.window) out.push(`the document is ${l.docWidth} px wide in a ${l.window} px window`);
  if (l.scrollX !== 0) out.push(`the page can be dragged ${l.scrollX} px sideways`);
  if (l.outside.length) out.push(`past the window's edge: ${[...new Set(l.outside)].join(", ")}`);
  if (l.steps.length !== 2) out.push(`${l.steps.length} paging controls`);
  for (const s of l.steps) {
    const name = s.rel ?? "missing";
    if (s.right - s.left < 1 || s.bottom - s.top < 1) out.push(`the ${name} control has no size`);
    if (s.lines !== 1) out.push(`the ${name} control's label is on ${s.lines} lines`);
    // A control with no month to go to is not a link and takes no press: only a link is asked what a press lands on.
    if (s.link && !s.hit) out.push(`a press at the middle of the ${name} link lands on something else`);
    // Inside the window is not enough: a row too narrow lets a control hang over the page's margin.
    if (s.left < l.nav.left - 0.5 || s.right > l.nav.right + 0.5) out.push(`the ${name} control spans ${Math.round(s.left)}..${Math.round(s.right)}, outside its row ${Math.round(l.nav.left)}..${Math.round(l.nav.right)}`);
  }
  if (l.h1.left < l.nav.left - 0.5 || l.h1.right > l.nav.right + 0.5) out.push(`the heading spans ${Math.round(l.h1.left)}..${Math.round(l.h1.right)}, outside its row ${Math.round(l.nav.left)}..${Math.round(l.nav.right)}`);
  if (l.grid && (l.grid.left < -0.5 || l.grid.right > l.window + 0.5)) out.push(`the grid spans ${Math.round(l.grid.left)}..${Math.round(l.grid.right)} in a ${l.window} px window`);
  return out;
}

/** The heading between the two controls, which are at the two ends of one row (empty: it is). */
function notBetween(l: Look): string[] {
  const out: string[] = [];
  const [prev, next] = l.steps;
  if (prev.top !== next.top) out.push("the two controls are not on one row");
  if (Math.abs(prev.left - l.nav.left) >= 1) out.push("the control for the month before is not at the row's left end");
  if (Math.abs(next.right - l.nav.right) >= 1) out.push("the control for the month after is not at the row's right end");
  if (!(prev.right <= l.h1.left + 0.5 && l.h1.right <= next.left + 0.5)) out.push("the heading is not between the controls");
  return out;
}

const shownMonth = (page: Page, month: string) => page.locator(`.calendar-page [data-month="${month}"]`);

async function open(page: Page, month: string, first: boolean) {
  if (first) await signIn(page, `/calendar/${month}`);
  else await page.goto(`/calendar/${month}`);
  await expect(shownMonth(page, month)).toBeVisible();
}

test.describe("QA #141 in Chinese", () => {
  test.use({ locale: "zh-CN" });
  test.beforeEach(async ({ request }) => reset(request));

  test("no month's number is parted from 月 and no year is split, both paging controls can be pressed, and nothing reaches past the edge, at every width", async ({ page }, info) => {
    const widths = info.project.name === "phone" ? PHONE_WIDTHS : DESKTOP_WIDTHS;
    const height = page.viewportSize()!.height;
    const found: string[] = [];
    let looked = 0;
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        const l = await look(page);
        expect(l.heading).toBe(nameOf(month, "zh"));
        for (const p of problems(l, width, month)) found.push(`${l.heading} @${width}px  ${p}`);
        looked++;
      }
    }
    expect(looked).toBe(12 * widths.length);
    expect(found, "the month heading's row").toEqual([]);
  });

  for (const width of [360, 412]) {
    test(`at ${width} px the heading is between the two controls in every month, and they page to the month before and back`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "the phone");
      const cur = thisMonth();
      const before = shift(cur, -1);
      await page.setViewportSize({ width, height: 839 });
      const found: string[] = [];
      // The month before this one last: the paging below starts from it.
      const months = [...year().filter((m) => m !== before), before];
      for (const [i, month] of months.entries()) {
        await open(page, month, i === 0);
        const l = await look(page);
        expect(l.heading).toBe(nameOf(month, "zh"));
        found.push(...problems(l, width, month).map((p) => `${l.heading}: ${p}`));
        found.push(...notBetween(l).map((p) => `${l.heading}: ${p}`));
        // 412 px has room for every month's name on one line; 360 px has not, and the year takes the first line.
        if (width === 412 && l.lines.length !== 1) found.push(`${l.heading}: ${l.lines.join(" / ")}`);
      }
      expect(found).toEqual([]);
      // From the month before this one: forward to this month, and back again.
      const h1 = page.locator(".month-nav h1");
      await h1.evaluate((el) => el.setAttribute("data-seen", "before paging"));
      await page.locator('.month-nav a[rel="next"]').click();
      await expect(page).toHaveURL(new RegExp(`/calendar/${cur}$`));
      await expect(shownMonth(page, cur)).toBeVisible();
      await expect(h1).toHaveText(nameOf(cur, "zh"));
      const there = await look(page);
      expect(problems(there, width, cur)).toEqual([]);
      // The heading that was there took the new month (a change is only announced in an element that stays): its
      // pieces are the new name's, and the whole name is what is said.
      await expect(h1).toHaveAttribute("data-seen", "before paging");
      expect(there.pieces).toEqual(piecesOf(cur));
      expect(there.said).toEqual({ live: "polite", atomic: "true" });
      await page.locator('.month-nav a[rel="prev"]').click();
      await expect(page).toHaveURL(new RegExp(`/calendar/${before}$`));
      await expect(shownMonth(page, before)).toBeVisible();
      await expect(page.locator(".month-nav h1")).toHaveText(nameOf(before, "zh"));
      expect(problems(await look(page), width, before)).toEqual([]);
    });
  }

  test("at 1280 px the heading is one line between the two controls, in every month", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "the wide screen");
    const found: string[] = [];
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      await page.setViewportSize({ width: 1280, height: 839 });
      const l = await look(page);
      const [prev] = l.steps;
      expect(l.heading).toBe(nameOf(month, "zh"));
      if (l.lines.length !== 1) found.push(`${l.heading}: ${l.lines.join(" / ")}`);
      found.push(...notBetween(l).map((p) => `${l.heading}: ${p}`));
      // One row: the heading's line lies within the controls' height.
      if (!(l.h1.top >= prev.top - 0.5 && l.h1.bottom <= prev.bottom + 0.5)) found.push(`${l.heading}: not on the controls' row`);
      found.push(...problems(l, 1280, month).map((p) => `${l.heading}: ${p}`));
    }
    expect(found).toEqual([]);
  });

  for (const spacing of ["0.1em", "0.2em", "0.35em"]) {
    test(`glyphs drawn ${spacing} wider split no piece and push nothing past the edge`, async ({ page }, info) => {
      const widths = info.project.name === "phone" ? [320, 360, 412, 520] : [1100, 1280, 900, 761];
      const height = page.viewportSize()!.height;
      // The widest month piece is 10月, and with it the widest name.
      const widest = year().find((m) => m.endsWith("-10"))!;
      await open(page, widest, true);
      // As another typeface or a larger text setting might draw them.
      await page.addStyleTag({ content: `.month-nav .btn, .month-nav h1 { letter-spacing: ${spacing}; }` });
      const found: string[] = [];
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        const l = await look(page);
        for (const p of problems(l, width, widest)) found.push(`@${width}px  ${p}`);
      }
      expect(found).toEqual([]);
    });
  }
});

test.describe("QA #141 in English", () => {
  // The browser speaks the account's language: in another one the app mounts again when it signs in.
  test.use({ locale: "en-US" });
  test.beforeEach(async ({ request }) => reset(request, { account_lang: "en" }));

  test("the heading is one plain text as it was: no piece is marked and nothing is added to it", async ({ page }) => {
    for (const [i, month] of year().entries()) {
      await open(page, month, i === 0);
      const l = await look(page);
      expect(l.heading).toBe(nameOf(month, "en"));
      expect(l.plain, l.heading).toBe(true);
      expect(l.pieces, l.heading).toEqual([]);
      expect(l.said, l.heading).toEqual({ live: "polite", atomic: null });
    }
  });
});
