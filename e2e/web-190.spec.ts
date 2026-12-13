// web#190: the tab bar of the settings (Assistants, Rules, Devices, My calendar, Notifications, Account).
// Before: the six tabs were one row that scrolled sideways with its scrollbar hidden. In English on a phone the row
// ended in the middle of "Notifications", "Account" was off the screen, and nothing said there was more to the right.
// Now what does not fit on one line goes on to the next. These cases measure boxes; none of them looks at a picture.
//   1. Chinese and English, at a Pixel 7's width, at 360 px and at 320 px, on each of the six pages, opened by its address and
//      reached by pressing its tab: every tab's box is whole inside the bar's box and inside the screen, a press at its
//      middle lands on it, and neither the bar nor the page can be moved sideways. Nothing between a tab and the body
//      scrolls on its own, so e2e/overflow.spec.ts (W14) measures the tabs like everything else.
//   2. Which tab stands on which line is the same on all six pages. The current page's tab is bold, so its word is
//      wider: where a line has little room left, its last tab dropped to the next line on that page only (English at
//      320 px, on two of the six pages). On a phone each tab now keeps room for its word in that weight, so every tab
//      is as wide on every page; that is measured too, because it is what holds at every width and not only at two.
//   3. Chinese at a Pixel 7's width is as it was: six tabs on one line; the bar's size and each tab's place in it
//      are what the rules before this change give.
//   4. A computer is as it was: 1280 px, where the sections are a list, one under the other, and 800 px, where they
//      are a row.
//   5. Each of the six can be pressed and leads to its page, and the keyboard reaches each.
//   6. The current page's tab: weight, colour and the line under its word are computed as they were. On the bar's
//      last line that line is cut as it was: the bar's lower edge takes its lower pixel, so the bar's own line shows
//      under the current page's tab too. (While the bar scrolled, its edge cut everything that reached past it.)
//   7. Chinese at 360 px, a common Android phone's width: all six tabs stand on one line, on each of the six pages,
//      opened by its address and reached by pressing its tab (web#202). With the tabs 22 px apart the six words need
//      334 px where a character is 16 px wide, and the bar there is 328 px, so the last tab stood on a line of its
//      own; from 346 to 365 px the tabs stand 18 px apart (314 px). Below 346 px and from 366 px they stand 22 px
//      apart as they were: that is measured as the distance between two tabs on one line, on both sides of both ends
//      of that range, which holds in any typeface.
//   8. Every pixel from 300 to 370 px, on each of the six pages, set against the same bar with its tabs put 22 px
//      apart for a moment, in the same browser (web#202). Outside 346–365 px the two are the same, box for box. From
//      346 to 365 px: no tab stands a line lower than at 22 px, every tab stands on the same line on all six pages,
//      nothing moves sideways and no tab is outside the bar; in Chinese all six stand on one line from 347 px (at
//      346 px they fit with nothing to spare where a character is 16 px wide, so that one width is not held to it).
//      How the English words split between 346 and 365 px is not said by any case: it goes by the typeface (four
//      and two in Roboto, an Android phone's, and in a Mac's own; three and three in Liberation Sans).
// "As it was" is measured, not remembered. How wide a word is depends on the typeface, so numbers read on one machine
// hold only there. WAS below is the rules the bar had before this change (src/styles/app.css on main 6732be59), written
// out; a copy of the bar made from them stands in the bar's place for a moment and is measured in the same browser.
// The numbers read on the machine this was written on are in the pull request.
// Synthetic data only (the fake core's seed).
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

type Lang = "zh" | "en";
const PAGES = [
  { path: "/assistants", zh: "助手", en: "Assistants" },
  { path: "/assistants/rules", zh: "规则", en: "Rules" },
  { path: "/assistants/devices", zh: "设备", en: "Devices" },
  { path: "/assistants/calendar", zh: "我的月历", en: "My calendar" },
  { path: "/assistants/notify", zh: "通知", en: "Notifications" },
  { path: "/assistants/account", zh: "账户", en: "Account" },
];
/** A Pixel 7 (the phone project's own width), a common narrower phone, and the narrowest phone. */
const PHONE_WIDTHS = [412, 360, 320];
/** From NARROW_FROM to NARROW_UP_TO px the tabs stand NARROW px apart; below and above, APART px, as they always did (web#202). */
const NARROW_FROM = 346;
const NARROW_UP_TO = 365;
const NARROW = 18;
const APART = 22;
const narrow = (width: number) => width >= NARROW_FROM && width <= NARROW_UP_TO;
/** The widths looked at one pixel at a time (guard 8): from well below that range to a little above it. */
const SWEEP_FROM = 300;
const SWEEP_TO = 370;

/** The rules before this change: `row` below 1100 px, `list` from 1100 px (inside the list column of a wide screen). */
const WAS = {
  row: {
    bar: "display:flex;gap:22px;border-bottom:1px solid var(--ke-line);overflow-x:auto;scrollbar-width:none",
    tab: "padding:8px 0;margin-bottom:-1px;border-bottom:2px solid transparent;color:var(--ke-text-2);white-space:nowrap",
    current: "color:var(--ke-text);font-weight:600;border-bottom-color:var(--ke-text)",
  },
  list: {
    bar: "display:flex;flex-direction:column;gap:0;border-bottom:0;overflow:visible",
    tab: "margin:0;padding:12px 0;border-bottom:0;border-top:1px solid var(--ke-line);color:var(--ke-text-2);white-space:nowrap",
    current: "color:var(--ke-text);font-weight:600;background:var(--ke-quiet);box-shadow:-10px 0 0 var(--ke-quiet),10px 0 0 var(--ke-quiet)",
  },
};
type Kind = keyof typeof WAS;

interface Box { left: number; right: number; top: number; bottom: number; }
interface Tab extends Box {
  text: string;
  current: boolean;
  /** The line of the bar it stands on, counted from 0. */
  line: number;
  /** A press at its middle lands on it. */
  hit: boolean;
  /** How wide its word is as it is drawn (the letters alone). */
  word: number;
  weight: string;
  color: string;
  /** The line under its word: its bottom border's width, style and colour. */
  under: string;
}
interface Look {
  window: { width: number; height: number };
  bar: Box & {
    scrollWidth: number;
    clientWidth: number;
    /** How far the bar itself could be moved sideways. */
    moved: number;
    /** What between a tab and the body scrolls on its own (W14 does not measure what is inside such a thing). */
    scroller: string | null;
    /** Under the middle of the current page's tab, half a pixel above the bar's lower edge: the bar, or the tab. */
    lowest: "bar" | "tab" | "other";
  };
  tabs: Tab[];
  docWidth: number;
  /** How far the page could be dragged sideways. */
  dragged: number;
  /** The colours of the text of the current page's tab and of the others, as this page works them out. */
  ink: { text: string; text2: string };
}
/** The bar's size and each tab's place in it, counted from the bar's top left corner. */
interface Shape { width: number; height: number; tabs: Box[]; }
/** Guard 8: the bar as it stands, and as it stands with its tabs put APART px apart. */
interface Stand extends Shape { scrollWidth: number; clientWidth: number; lines: number[]; }
interface Both { window: number; docWidth: number; now: Stand; apart: Stand; }

async function look(page: Page): Promise<Look> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const bar = document.querySelector<HTMLElement>("nav.tabs")!;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const links = [...bar.querySelectorAll("a")];
    const tops = [...new Set(links.map((a) => Math.round(a.getBoundingClientRect().top)))].sort((a, b) => a - b);
    const range = document.createRange();
    const tabs = links.map((a) => {
      const b = box(a);
      const cs = getComputedStyle(a);
      range.selectNodeContents(a);
      const at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      return {
        ...b,
        text: a.textContent ?? "",
        current: a.getAttribute("aria-current") === "page",
        line: tops.indexOf(Math.round(b.top)),
        hit: at === a,
        word: range.getBoundingClientRect().width,
        weight: cs.fontWeight,
        color: cs.color,
        under: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`,
      };
    });
    const before = bar.scrollLeft;
    bar.scrollLeft = 240;
    const moved = bar.scrollLeft;
    bar.scrollLeft = before;
    let scroller: string | null = null;
    for (let p = links[0].parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden") {
        scroller = `${p.tagName.toLowerCase()}.${String(p.className).split(" ")[0]}`;
        break;
      }
    }
    const on = tabs.find((t) => t.current);
    const under = on ? document.elementFromPoint((on.left + on.right) / 2, bar.getBoundingClientRect().bottom - 0.5) : null;
    const lowest = under === bar ? "bar" : under && links.includes(under as HTMLAnchorElement) ? "tab" : "other";
    const x = window.scrollX;
    window.scrollTo(240, window.scrollY);
    const dragged = window.scrollX;
    window.scrollTo(x, window.scrollY);
    const inkOf = (token: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${token})`;
      bar.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    return {
      window: { width: window.innerWidth, height: window.innerHeight },
      bar: { ...box(bar), scrollWidth: bar.scrollWidth, clientWidth: bar.clientWidth, moved, scroller, lowest },
      tabs,
      docWidth: document.documentElement.scrollWidth,
      dragged,
      ink: { text: inkOf("--ke-text"), text2: inkOf("--ke-text-2") },
    };
  });
}

const shapeOf = (l: Look): Shape => ({
  width: l.bar.right - l.bar.left,
  height: l.bar.bottom - l.bar.top,
  tabs: l.tabs.map((t) => ({ left: t.left - l.bar.left, right: t.right - l.bar.left, top: t.top - l.bar.top, bottom: t.bottom - l.bar.top })),
});

/** Puts a copy of the bar, made from the rules before this change, in the bar's place, and says its shape. */
async function putWas(page: Page, kind: Kind): Promise<Shape> {
  return page.evaluate(async (was) => {
    const bar = document.querySelector<HTMLElement>("nav.tabs")!;
    const copy = document.createElement("nav");
    copy.dataset.was = "";
    copy.style.cssText = was.bar;
    for (const a of bar.querySelectorAll("a")) {
      const b = document.createElement("a");
      b.href = a.href;
      b.textContent = a.textContent;
      b.style.cssText = a.getAttribute("aria-current") === "page" ? `${was.tab};${was.current}` : was.tab;
      copy.append(b);
    }
    bar.before(copy);
    bar.style.display = "none";
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const at = copy.getBoundingClientRect();
    return {
      width: at.width,
      height: at.height,
      tabs: [...copy.querySelectorAll("a")].map((b) => {
        const r = b.getBoundingClientRect();
        return { left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top };
      }),
    };
  }, WAS[kind]);
}

/** Takes the copy away again. */
async function takeWas(page: Page) {
  await page.evaluate(async () => {
    document.querySelector("nav[data-was]")!.remove();
    document.querySelector<HTMLElement>("nav.tabs")!.style.display = "";
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });
}

/** The bar as it is now has the shape the rules before this change give it. */
async function sameShape(page: Page, kind: Kind, where: string) {
  const now = shapeOf(await look(page));
  const was = await putWas(page, kind);
  await takeWas(page);
  expect(now.tabs.length, where).toBe(6);
  expect(now.width, `${where}: the bar's width`).toBeCloseTo(was.width, 2);
  expect(now.height, `${where}: the bar's height`).toBeCloseTo(was.height, 2);
  now.tabs.forEach((t, i) => {
    for (const side of ["left", "right", "top", "bottom"] as const) expect(t[side], `${where}: tab ${i + 1}'s ${side} edge`).toBeCloseTo(was.tabs[i][side], 2);
  });
}

/** Reads the bar as it stands, then with its tabs put APART px apart (on the bar itself, for the length of this
    reading), and puts it back. Reading a box makes the browser lay the page out again, so no wait is needed between. */
async function both(page: Page): Promise<Both> {
  return page.evaluate(async (apart) => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const bar = document.querySelector<HTMLElement>("nav.tabs")!;
    const stand = () => {
      const at = bar.getBoundingClientRect();
      const links = [...bar.querySelectorAll("a")];
      const tops = [...new Set(links.map((a) => Math.round(a.getBoundingClientRect().top)))].sort((a, b) => a - b);
      const boxes = links.map((a) => a.getBoundingClientRect());
      return {
        width: at.width,
        height: at.height,
        scrollWidth: bar.scrollWidth,
        clientWidth: bar.clientWidth,
        tabs: boxes.map((r) => ({ left: r.left - at.left, right: r.right - at.left, top: r.top - at.top, bottom: r.bottom - at.top })),
        lines: boxes.map((r) => tops.indexOf(Math.round(r.top))),
      };
    };
    const now = stand();
    bar.style.columnGap = `${apart}px`;
    const then = stand();
    bar.style.columnGap = "";
    return { window: window.innerWidth, docWidth: document.documentElement.scrollWidth, now, apart: then };
  }, APART);
}

/** Guard 1, and the line under the bar: it is under the last line of tabs and nowhere else. */
function whole(l: Look, where: string) {
  expect(l.tabs.length, where).toBe(6);
  const last = Math.max(...l.tabs.map((t) => t.line));
  for (const t of l.tabs) {
    const what = `${where}: “${t.text}”`;
    expect(t.left, `${what} starts inside the bar`).toBeGreaterThanOrEqual(l.bar.left - 0.01);
    expect(t.right, `${what} ends inside the bar`).toBeLessThanOrEqual(l.bar.right + 0.01);
    expect(t.top, `${what} is not above the bar`).toBeGreaterThanOrEqual(l.bar.top - 0.01);
    expect(t.bottom, `${what} is not below the bar`).toBeLessThanOrEqual(l.bar.bottom + 0.01);
    expect(t.left, `${what} starts on the screen`).toBeGreaterThanOrEqual(0);
    expect(t.right, `${what} ends on the screen`).toBeLessThanOrEqual(l.window.width);
    expect(t.top, `${what} is not above the screen`).toBeGreaterThanOrEqual(0);
    expect(t.bottom, `${what} is not below the screen`).toBeLessThanOrEqual(l.window.height);
    expect(t.hit, `${what}: a press at its middle lands on it`).toBe(true);
    // The bar's own line is under its last line of tabs: those reach down to it, the ones above end a line higher.
    if (t.line === last) expect(t.bottom, `${what} reaches down to the bar's line`).toBeCloseTo(l.bar.bottom, 2);
    else expect(t.bottom, `${what} ends above the last line`).toBeLessThan(l.bar.bottom - 20);
    // The lines stand right under each other, as one line stood on the bar's line: the next begins 1 px above the
    // lower edge of the one before, with no gap added between them.
    const above = l.tabs.find((x) => x.line === t.line - 1);
    if (above) expect(t.top, `${what} begins right under the line above`).toBeCloseTo(above.bottom - 1, 2);
  }
  expect(l.bar.scrollWidth, `${where}: the bar is no wider inside than it shows`).toBeLessThanOrEqual(l.bar.clientWidth);
  expect(l.bar.moved, `${where}: the bar cannot be moved sideways`).toBe(0);
  expect(l.bar.scroller, `${where}: nothing around the tabs scrolls on its own`).toBeNull();
  expect(l.docWidth, `${where}: the page is no wider than the screen`).toBeLessThanOrEqual(l.window.width);
  expect(l.dragged, `${where}: the page cannot be dragged sideways`).toBe(0);
}

/** Guard 6: the one tab that is the current page's, and the five that are not. */
function marked(l: Look, label: string, where: string) {
  expect(l.tabs.filter((t) => t.current).map((t) => t.text), where).toEqual([label]);
  for (const t of l.tabs) {
    const what = `${where}: “${t.text}”`;
    expect(t.weight, `${what}: weight`).toBe(t.current ? "600" : "400");
    expect(t.color, `${what}: colour`).toBe(t.current ? l.ink.text : l.ink.text2);
    expect(t.under, `${what}: the line under the word`).toBe(t.current ? `2px solid ${l.ink.text}` : "2px solid rgba(0, 0, 0, 0)");
    // The current page's tab, and so its line, is as wide as its word and no wider: the room a tab keeps on a phone
    // is the room of its word in this weight, not more.
    if (t.current) expect(t.right - t.left, `${what} is as wide as its word`).toBeCloseTo(t.word, 1);
  }
  // The lowest pixel inside the bar belongs to the bar's own line all the way across, under the current page's tab too.
  expect(l.bar.lowest, `${where}: what is at the bar's lower edge under the current page's tab`).toBe("bar");
}

const linesOf = (l: Look) => l.tabs.map((t) => t.line);
const widthsOf = (l: Look) => l.tabs.map((t) => t.right - t.left);
/** How far apart two tabs stand: from the right edge of each tab to the left edge of the next one on its line. */
const gapsOf = (l: Look) => l.tabs.slice(1).flatMap((t, i) => (t.line === l.tabs[i].line ? [t.left - l.tabs[i].right] : []));

/** Guard 2: every tab stands on the line, and is as wide, as on the page looked at first. */
function unmoved(l: Look, first: Look, where: string) {
  expect(linesOf(l), `${where}: the line each tab stands on, as on ${PAGES[0].path}`).toEqual(linesOf(first));
  widthsOf(l).forEach((w, i) => expect(w, `${where}: “${l.tabs[i].text}” is as wide as on ${PAGES[0].path}`).toBeCloseTo(widthsOf(first)[i], 2));
}
const current = (page: Page) => page.locator('nav.tabs a[aria-current="page"]');

/** The phone project is a Pixel 7; 320 px is the same phone made narrower. */
async function phone(page: Page, width: number) {
  if (width !== page.viewportSize()!.width) await page.setViewportSize({ width, height: 720 });
}

for (const lang of ["zh", "en"] as Lang[]) {
  const name = lang === "zh" ? "Chinese" : "English";
  test.describe(`web#190 in ${name}`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    for (const width of PHONE_WIDTHS) {
      // Guard 7: Chinese at 360 px is one line.
      const oneLine = lang === "zh" && width === 360;
      const onOneLine = (l: Look, where: string) => {
        if (oneLine) expect(linesOf(l), `${where}: all six on one line`).toEqual([0, 0, 0, 0, 0, 0]);
      };

      test(`web#190: ${name} at ${width} px, each page opened by its address — all six tabs are whole inside the bar and the screen, nothing moves sideways, and every tab is on the same line and as wide on all six pages${oneLine ? "; all six stand on one line" : ""}`, async ({ page }, info) => {
        test.skip(info.project.name !== "phone", "the phone");
        await phone(page, width);
        await signIn(page, "/assistants");
        let first: Look | null = null;
        for (const p of PAGES) {
          await page.goto(p.path);
          await expect(current(page)).toHaveText(p[lang]);
          const l = await look(page);
          const where = `${p.path} at ${width} px`;
          expect(l.window.width).toBe(width);
          expect(l.tabs.map((t) => t.text)).toEqual(PAGES.map((x) => x[lang]));
          whole(l, where);
          marked(l, p[lang], where);
          onOneLine(l, where);
          first ??= l;
          unmoved(l, first, where);
        }
      });

      test(`web#190: ${name} at ${width} px, each page reached by pressing its tab — the press leads to the page, the tabs stay where they were, and the keyboard reaches each of the six${oneLine ? "; all six stand on one line" : ""}`, async ({ page }, info) => {
        test.skip(info.project.name !== "phone", "the phone");
        await phone(page, width);
        await signIn(page, "/assistants");
        await expect(current(page)).toHaveText(PAGES[0][lang]);
        const first = await look(page);
        // Forwards, then back again: each tab is pressed from the page before it and from the page after it.
        for (const p of [...PAGES.slice(1), ...PAGES.slice(0, -1).reverse()]) {
          await page.locator("nav.tabs a", { hasText: p[lang] }).click();
          await expect(page).toHaveURL(new RegExp(`${p.path}$`));
          await expect(current(page)).toHaveText(p[lang]);
          const l = await look(page);
          const where = `${p.path} after a press, at ${width} px`;
          whole(l, where);
          marked(l, p[lang], where);
          onOneLine(l, where);
          unmoved(l, first, where);
        }
        // The keyboard: from the first tab, Tab goes to each of the others in turn, and Enter opens the one in focus.
        const tabs = page.locator("nav.tabs a");
        await tabs.first().focus();
        for (let i = 0; i < PAGES.length; i++) {
          if (i) await page.keyboard.press("Tab");
          await expect(tabs.nth(i)).toBeFocused();
          await page.keyboard.press("Enter");
          await expect(page).toHaveURL(new RegExp(`${PAGES[i].path}$`));
          await expect(current(page)).toHaveText(PAGES[i][lang]);
        }
      });
    }

    test(`web#190: ${name}, how far apart the tabs stand — ${NARROW} px from ${NARROW_FROM} to ${NARROW_UP_TO} px, and ${APART} px, as they were, below ${NARROW_FROM} px and from ${NARROW_UP_TO + 1} px`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "the phone");
      await signIn(page, "/assistants");
      await expect(current(page)).toHaveText(PAGES[0][lang]);
      // Both sides of both widths where it changes, then the widths the other cases stand on.
      for (const width of [NARROW_FROM - 1, NARROW_FROM, NARROW_UP_TO, NARROW_UP_TO + 1, ...PHONE_WIDTHS]) {
        await phone(page, width);
        const l = await look(page);
        const where = `${PAGES[0].path} at ${width} px`;
        expect(l.window.width, where).toBe(width);
        const gaps = gapsOf(l);
        // At least the first two tabs share a line at every one of these widths.
        expect(gaps.length, `${where}: tabs that stand beside each other`).toBeGreaterThan(0);
        for (const gap of gaps) expect(gap, `${where}: from one tab to the next`).toBeCloseTo(narrow(width) ? NARROW : APART, 2);
      }
    });

    test(`web#190: ${name}, every pixel from ${SWEEP_FROM} to ${NARROW_FROM - 1} px and from ${NARROW_UP_TO + 1} to ${SWEEP_TO} px, on each of the six pages — the bar and every tab stand, box for box, where they stand with the tabs ${APART} px apart`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "the phone");
      test.setTimeout(180_000);
      await signIn(page, "/assistants");
      for (const p of PAGES) {
        await page.goto(p.path);
        await expect(current(page)).toHaveText(p[lang]);
        for (let width = SWEEP_FROM; width <= SWEEP_TO; width++) {
          if (narrow(width)) continue;
          await phone(page, width);
          const b = await both(page);
          const where = `${p.path} at ${width} px`;
          expect(b.window, where).toBe(width);
          expect(b.now.tabs.length, where).toBe(6);
          expect(b.now.width, `${where}: the bar's width`).toBeCloseTo(b.apart.width, 2);
          expect(b.now.height, `${where}: the bar's height`).toBeCloseTo(b.apart.height, 2);
          b.now.tabs.forEach((t, i) => {
            for (const side of ["left", "right", "top", "bottom"] as const) expect(t[side], `${where}: tab ${i + 1}'s ${side} edge`).toBeCloseTo(b.apart.tabs[i][side], 2);
          });
        }
      }
    });

    test(`web#190: ${name}, every pixel from ${NARROW_FROM} to ${NARROW_UP_TO} px, on each of the six pages — no tab stands a line lower than with the tabs ${APART} px apart, every tab is on the same line on all six pages, nothing moves sideways and no tab is outside the bar${lang === "zh" ? `; from ${NARROW_FROM + 1} px all six stand on one line` : ""}`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "the phone");
      test.setTimeout(180_000);
      await signIn(page, "/assistants");
      /** The line each tab stands on, on the page looked at first, by width. */
      const first = new Map<number, number[]>();
      for (const p of PAGES) {
        await page.goto(p.path);
        await expect(current(page)).toHaveText(p[lang]);
        for (let width = NARROW_FROM; width <= NARROW_UP_TO; width++) {
          await phone(page, width);
          const b = await both(page);
          const where = `${p.path} at ${width} px`;
          expect(b.window, where).toBe(width);
          const lines = b.now.lines;
          expect(lines.length, where).toBe(6);
          // Not more lines than with the tabs APART px apart, and no tab lower than it stands then.
          expect(Math.max(...lines), `${where}: the bar has no more lines than with the tabs ${APART} px apart`).toBeLessThanOrEqual(Math.max(...b.apart.lines));
          lines.forEach((line, i) => expect(line, `${where}: tab ${i + 1} stands no lower than with the tabs ${APART} px apart`).toBeLessThanOrEqual(b.apart.lines[i]));
          // The same line on every page. Which line that is, is not said: in English it goes by the typeface.
          if (!first.has(width)) first.set(width, lines);
          expect(lines, `${where}: the line each tab stands on, as on ${PAGES[0].path}`).toEqual(first.get(width));
          // Nothing moves sideways, and no tab is outside the bar.
          expect(b.now.scrollWidth, `${where}: the bar is no wider inside than it shows`).toBeLessThanOrEqual(b.now.clientWidth);
          expect(b.docWidth, `${where}: the page is no wider than the screen`).toBeLessThanOrEqual(width);
          b.now.tabs.forEach((t, i) => {
            expect(t.left, `${where}: tab ${i + 1} starts inside the bar`).toBeGreaterThanOrEqual(-0.01);
            expect(t.right, `${where}: tab ${i + 1} ends inside the bar`).toBeLessThanOrEqual(b.now.width + 0.01);
          });
          // Chinese: one line. Not at NARROW_FROM itself, where the six fit with nothing to spare.
          if (lang === "zh" && width > NARROW_FROM) expect(lines, `${where}: all six on one line`).toEqual([0, 0, 0, 0, 0, 0]);
        }
      }
    });

    test(`web#190: ${name} on a computer is as it was — at 800 px the sections are a row, with the shape the rules before gave it; at 1280 px they are not the tab bar any more (web#285)`, async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "the computer");
      await signIn(page, "/assistants");
      // Since web#285 the sections beside a column are not the tab bar on its side: they are rows of a card, with
      // rules of their own (`.set-list`; e2e/web-285-stage2.spec.ts). The bar is the row of one column, as it was.
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto("/assistants");
      await expect(page.locator("nav.set-list")).toHaveCount(2);
      await expect(page.locator("nav.tabs")).toHaveCount(0);
      for (const [width, kind] of [[800, "row"]] as [number, Kind][]) {
        await page.setViewportSize({ width, height: 860 });
        for (const p of PAGES) {
          await page.goto(p.path);
          await expect(current(page)).toHaveText(p[lang]);
          const where = `${p.path} at ${width} px`;
          await sameShape(page, kind, where);
          const l = await look(page);
          // A row: all six on one line. A list: six lines.
          expect(new Set(linesOf(l)).size, where).toBe(kind === "row" ? 1 : 6);
          if (kind === "row") marked(l, p[lang], where);
        }
      }
    });
  });
}

test.describe("web#190: Chinese at a Pixel 7's width", () => {
  test.use({ locale: "zh-CN" });
  test.beforeEach(async ({ request }) => reset(request));

  test("web#190: Chinese at a Pixel 7's width is as it was — six tabs on one line, and the bar's size and each tab's place in it are what the rules before gave", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "the phone");
    await signIn(page, "/assistants");
    for (const p of PAGES) {
      await page.goto(p.path);
      await expect(current(page)).toHaveText(p.zh);
      const where = `${p.path} on a Pixel 7`;
      const l = await look(page);
      expect(l.window.width).toBe(412);
      expect(linesOf(l), `${where}: all six on one line`).toEqual([0, 0, 0, 0, 0, 0]);
      await sameShape(page, "row", where);
      marked(l, p.zh, where);
    }
  });
});
