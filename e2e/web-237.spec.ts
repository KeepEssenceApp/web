// web#237: the calendar's own way back ("‹ 今天") goes back to the Today it was opened from, as the browser's back
// does, however many months were turned and days chosen in between; Today is then where it stood (web#230). A calendar
// that was not opened from Today (its address typed, a link, the page loaded again is still the same entry) has the
// link enter Today anew, as before. The link never leads anywhere but Today. Cases (a) to (h) are KE v2 cto's
// (web#237 c7510966599, c7511212076).
// Synthetic data only: the fake core's `/__test/today-list` makes the list.
//
// Not covered here: a real phone, and the app put on the Home Screen (kept for the devices, with web#230).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, NOON, allAnswered, atNoon, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list hook");

const CARDS = 26;
const cards = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row');
/** A card of the list, to tell where the page stands. */
const CARD = '.page.today [data-part="list"] li.today-row[data-item="it_w0004"]';
/**
 * Where the page is put before Today is left. cto's cases say 180; on this screen the link that opens the calendar is
 * in the page's heading, so a finger cannot press it there. Since web#282 that link is an icon 44 px high in the
 * title's line (it was a month of dots, 106 px high, and the page stood at 60): it is off the screen from about 54 on.
 * At 24 most of it is still on the screen, and the press below is made on that part, at its place on the screen.
 */
const DOWN = 24;
/**
 * The link is pressed where it is on the screen, as a finger presses it: at the middle of the part of it that shows.
 * The page is not moved to bring it there (a `click()` of the test would move it, and Today would be left elsewhere).
 */
async function press(page: Page, selector: string, nth = 0) {
  const at = await page.evaluate(([s, n]) => {
    const el = [...document.querySelectorAll<HTMLElement>(s as string)].filter((e) => e.getClientRects().length > 0)[n as number];
    const r = el.getBoundingClientRect();
    const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight);
    const x = r.left + r.width / 2, y = (top + bottom) / 2;
    const hit = bottom - top >= 8 ? document.elementFromPoint(x, y) : null;
    return hit && (el === hit || el.contains(hit)) ? { x, y } : null;
  }, [selector, nth] as const);
  expect(at, `${selector} can be pressed where the page stands`).not.toBeNull();
  const y = await scrollY(page);
  await page.mouse.click(at!.x, at!.y);
  return y;
}

/** A new account whose Today is one list of twenty-six cards, more than three screens of a phone. */
async function list(request: APIRequestContext, seed: Record<string, unknown> = {}) {
  await reset(request, seed);
  expect((await request.post("/__test/today-list", { data: { analysed: 14, waiting: 12, handled: false } })).ok()).toBe(true);
}
/** A mark a reload of the page would wipe. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { web237: boolean }).web237 = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { web237?: boolean }).web237 === true);
const topOf = (page: Page, selector: string) => page.evaluate((s) => document.querySelector(s)!.getBoundingClientRect().top, selector);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const entriesOf = (page: Page) => page.evaluate(() => history.length);
/** What the entry the browser is at says about how far back Today is. */
const todayBack = (page: Page) => page.evaluate(() => (history.state as { todayBack?: unknown } | null)?.todayBack ?? null);

async function atToday(page: Page) {
  await expect(page).toHaveURL(/\/$/);
  await expect(cards(page)).toHaveCount(CARDS);
}
/** Today entered from Notes by the bar: the entry before it is Notes. */
async function fromNotes(page: Page) {
  await page.locator('.nav a[data-entry="notes"]').click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator('.nav a[data-entry="today"]').click();
  await atToday(page);
}
/** Today, entered from Notes, moved down as a finger moves it, with a mark a reload would wipe. */
async function todayMovedDown(page: Page, request: APIRequestContext) {
  await list(request);
  await signIn(page);
  await fromNotes(page);
  // The place is taken only once the row under the title is there: it is asked for again each time Today is drawn,
  // and a place taken before it came is 64 px off once it has (web#357, web#366).
  await allAnswered(page);
  await page.evaluate((to) => new Promise<void>((done) => {
    window.addEventListener("scroll", () => done(), { once: true });
    window.scrollTo(0, to);
  }), DOWN);
  expect(await scrollY(page)).toBe(DOWN);
  await mark(page);
  return { top: await topOf(page, CARD) };
}
/** The month is on the page: the one in the address has answered. */
async function atCalendar(page: Page, address: RegExp = /\/calendar\?from=today$/) {
  await expect(page).toHaveURL(address);
  await expect(page.locator(".calendar-page [data-month]")).toHaveCount(1);
}
/** The calendar is opened by the icon in Today's heading; its entry says Today is the one before it. */
async function openCalendar(page: Page) {
  expect(await press(page, "a.today-cal")).toBe(DOWN);
  await atCalendar(page);
  expect(await todayBack(page)).toBe(1);
}
/** The month before is turned to: one more entry. */
async function earlier(page: Page) {
  const month = await page.locator(".calendar-page [data-month]").getAttribute("data-month");
  await page.locator('nav.month-nav a[rel="prev"]').click();
  await expect(page.locator(".calendar-page [data-month]")).not.toHaveAttribute("data-month", month!);
  await expect(page).toHaveURL(/\/calendar\/\d{4}-\d{2}\?from=today$/);
}
const backLink = (page: Page) => page.getByTestId("calendar-back");
/**
 * "‹ 今天" is pressed. Today is the page again, where it stood, to the pixel; the page was not loaded again; and the
 * browser has as many entries as before the press: none was added.
 */
async function backWhereItStood(page: Page, top: number) {
  const entries = await entriesOf(page);
  await backLink(page).click();
  await atToday(page);
  await expect.poll(async () => Math.abs((await topOf(page, CARD)) - top)).toBeLessThanOrEqual(1);
  expect(Math.abs((await scrollY(page)) - DOWN)).toBeLessThanOrEqual(1);
  // It stays so once everything has answered, the row under the title among it (asked for again on the way back).
  await allAnswered(page);
  expect(Math.abs((await topOf(page, CARD)) - top)).toBeLessThanOrEqual(1);
  expect(await marked(page)).toBe(true);
  expect(await entriesOf(page)).toBe(entries);
}
/** Today drawn anew: from the top. */
async function fromTheTop(page: Page) {
  await atToday(page);
  await allAnswered(page);
  expect(await scrollY(page)).toBe(0);
}

test.describe("web#237, 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("(a) Today moved down, the calendar opened, “‹ 今天”: Today where it stood, not loaded again, no entry added; the browser's back does not lead to the calendar", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    const entries = await entriesOf(page);
    await openCalendar(page);
    expect(await entriesOf(page)).toBe(entries + 1);
    await backWhereItStood(page, top);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(b) two months turned in between: the same", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    await openCalendar(page);
    await earlier(page);
    expect(await todayBack(page)).toBe(2);
    await earlier(page);
    expect(await todayBack(page)).toBe(3);
    await backWhereItStood(page, top);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
    // The three entries of the calendar are still the ones after Today.
    await page.goForward();
    await atToday(page);
    await page.goForward();
    await atCalendar(page);
  });

  test("(c) two months turned, the browser's back once, then “‹ 今天”: Today where it stood", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    await openCalendar(page);
    await earlier(page);
    await earlier(page);
    // In the calendar the browser's back goes month by month, as before.
    await page.goBack();
    await atCalendar(page, /\/calendar\/\d{4}-\d{2}\?from=today$/);
    expect(await todayBack(page)).toBe(2);
    await backWhereItStood(page, top);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(d) the calendar opened by its address, “‹ 今天”: Today anew, from the top, and nothing went wrong", async ({ page, request }) => {
    await list(request);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await signIn(page, "/calendar?from=today");
    await atCalendar(page);
    expect(await todayBack(page)).toBeNull();
    // A month turned from an entry that says nothing says nothing.
    await earlier(page);
    expect(await todayBack(page)).toBeNull();
    const entries = await entriesOf(page);
    await backLink(page).click();
    await fromTheTop(page);
    // Today entered anew: an entry of its own.
    expect(await entriesOf(page)).toBe(entries + 1);
    expect(errors).toEqual([]);
  });

  test("(e) the calendar opened from Today, the page loaded again there, “‹ 今天”: Today from the top, and the browser's back does not lead to the calendar", async ({ page, request }) => {
    await todayMovedDown(page, request);
    await openCalendar(page);
    await page.reload();
    await atCalendar(page);
    await backLink(page).click();
    await fromTheTop(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(f) “‹ 今天” pressed twice at once: the browser stops at Today", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    await openCalendar(page);
    await earlier(page);
    // Both presses before the browser has taken the step (a double click's second press may land after it).
    await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('[data-testid="calendar-back"]')!;
      link.click();
      link.click();
    });
    await atToday(page);
    await expect.poll(async () => Math.abs((await topOf(page, CARD)) - top)).toBeLessThanOrEqual(1);
    await page.waitForLoadState("networkidle");
    await atToday(page);
    expect(await marked(page)).toBe(true);
    // One step was taken, of two entries: the calendar as it was opened is the next entry forward.
    await page.goForward();
    await atCalendar(page);
  });

  test("come back by “‹ 今天”, the calendar opened again and left again: each time Today where it stood, and no entry is added", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    const entries = await entriesOf(page);
    await openCalendar(page);
    await earlier(page);
    await backWhereItStood(page, top);
    // The two entries of the calendar are still after Today.
    expect(await entriesOf(page)).toBe(entries + 2);
    await openCalendar(page);
    await backWhereItStood(page, top);
    // Leaving Today for the calendar the second time cut those two off and added one.
    expect(await entriesOf(page)).toBe(entries + 1);
  });

  test("“‹ 今天” pressed with a key held is the browser's: this page stays where it is", async ({ page, request }) => {
    await todayMovedDown(page, request);
    await openCalendar(page);
    const entries = await entriesOf(page);
    await backLink(page).click({ modifiers: ["Shift"] });
    await page.waitForLoadState("networkidle");
    await atCalendar(page);
    expect(await entriesOf(page)).toBe(entries);
    // The link is a link to Today still.
    await expect(backLink(page)).toHaveAttribute("href", "/");
  });

  test("(h) every way to the calendar on Today says Today is the entry before it, and “‹ 今天” leads back to where Today stood", async ({ page, request }) => {
    const { top } = await todayMovedDown(page, request);
    const ways = await waysToCalendar(page);
    expect(ways).toContain("/calendar?from=today");
    for (let n = 0; n < ways.length; n++) {
      // A way in that cannot be pressed with the page where it stands fails here: this case is then to be looked at again.
      expect(await press(page, CALENDAR_LINKS, n), ways[n]).toBe(DOWN);
      await atCalendar(page, /\/calendar(\/\d{4}-\d{2})?\?(day=[\d-]+&)?from=today$/);
      expect(await todayBack(page), ways[n]).toBe(1);
      await backWhereItStood(page, top);
      expect(await waysToCalendar(page)).toEqual(ways);
    }
  });
});

/** Every link of the page that leads to the calendar and can be pressed, wherever on the page it is. */
const CALENDAR_LINKS = '.app a[href^="/calendar"]';
const calendarLinks = (page: Page) => page.locator(`${CALENDAR_LINKS}:visible`);
const waysToCalendar = (page: Page) => calendarLinks(page).evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));

test.describe("web#237, 1280 wide", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  /** Today on a wide screen, entered from Notes, with a mark a reload would wipe. Until web#285 the column beside the
   *  list had the month's card, a second way to the calendar; the column shows the open item now, and the one way is
   *  the calendar's icon in Today's heading (the row of dots until the third part of web#285). */
  async function wideToday(page: Page, request: APIRequestContext, seed: Record<string, unknown> = {}) {
    await list(request, seed);
    await signIn(page);
    await fromNotes(page);
    await expect(calendarLinks(page).first()).toBeVisible();
    await mark(page);
  }
  // The way is a round icon since web#285 (it was the row of the month's dots): pressed in its middle, its corners are not part of it.
  const toCalendar = (page: Page) => calendarLinks(page).first().click();
  /** "‹ 今天" is pressed: Today at its own address, not loaded again, and no entry added. */
  async function backToToday(page: Page) {
    const entries = await entriesOf(page);
    await backLink(page).click();
    await atToday(page);
    await expect(calendarLinks(page).first()).toBeVisible();
    expect(await marked(page)).toBe(true);
    expect(await entriesOf(page)).toBe(entries);
  }
  const chosenDay = /\/calendar(\/\d{4}-\d{2})?\?day=\d{4}-\d{2}-\d{2}&from=today$/;

  test("(g) the calendar opened from Today's heading, a day chosen, “‹ 今天”: Today at `/`, no entry added; the browser's back does not lead to the calendar", async ({ page, request }) => {
    await wideToday(page, request);
    await toCalendar(page);
    await atCalendar(page);
    expect(await todayBack(page)).toBe(1);
    await page.locator(".calendar-page a.cal-day[data-open]").first().click();
    await atCalendar(page, chosenDay);
    expect(await todayBack(page)).toBe(2);
    await backToToday(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(g) days chosen with the keyboard, the panel closed, a month turned: every entry the calendar made is counted", async ({ page, request }) => {
    // The day is one day whatever day the machine has (web#933): the month has days before it to open, which on
    // the first of a month it has not.
    await atNoon(page);
    await wideToday(page, request, { now: NOON });
    await toCalendar(page);
    await atCalendar(page);
    const first = page.locator(".calendar-page a.cal-day[data-open]").first();
    await first.click();
    await atCalendar(page, chosenDay);
    await first.press("ArrowDown");
    await expect(page.locator(".calendar-page a.cal-day[data-open]").nth(1)).toHaveAttribute("aria-current", "true");
    expect(await todayBack(page)).toBe(3);
    // "Close" in the day's panel: the month with nothing chosen, one more entry.
    await page.getByTestId("panel-close").click();
    await atCalendar(page);
    expect(await todayBack(page)).toBe(4);
    await earlier(page);
    expect(await todayBack(page)).toBe(5);
    await backToToday(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(h) every way to the calendar on Today: each says Today is the entry before it, and “‹ 今天” leads back to `/`", async ({ page, request }) => {
    await wideToday(page, request);
    const ways = await waysToCalendar(page);
    expect(ways).toContain("/calendar?from=today");
    const ways2 = ways.map((href, n) => ({ what: `link ${n}: ${href}`, go: () => calendarLinks(page).nth(n).click() }));
    for (const { what, go } of ways2) {
      await go();
      await atCalendar(page, /\/calendar(\/\d{4}-\d{2})?\?(day=[\d-]+&)?from=today$/);
      expect(await todayBack(page), what).toBe(1);
      await backToToday(page);
    }
  });

  test("the calendar opened from Notes is as it was: nothing is written on its entries, and “‹ 笔记” enters Notes anew", async ({ page, request }) => {
    await list(request);
    // The month's card of Notes is beside the deep-dive queue (web#285: beside the notes a note is open).
    await signIn(page, "/notes/queue");
    await page.locator('.split-panel a.month-card').click();
    await atCalendar(page, /\/calendar$/);
    expect(await page.evaluate(() => history.state)).toBeNull();
    await page.locator('nav.month-nav a[rel="prev"]').click();
    await expect(page).toHaveURL(/\/calendar\/\d{4}-\d{2}$/);
    expect(await page.evaluate(() => history.state)).toBeNull();
    const entries = await entriesOf(page);
    await expect(backLink(page)).toHaveText("‹ 笔记");
    await backLink(page).click();
    await expect(page).toHaveURL(/\/notes$/);
    expect(await entriesOf(page)).toBe(entries + 1);
  });
});

// Ticket 973 (KE v2 cto, ticket 254 c7529931199, places 1 and 2): two places of `src/today-back.ts` no case held.
//   1. A mark that says Today is as many entries back as the browser has, or more, is not believed: there is no such
//      entry, `history.go` would do nothing, and the link would be dead. It enters Today anew, as with no mark.
//   2. One press goes back once, and until the browser has got there another press does nothing. A page the browser
//      kept whole and shows again (`pageshow`) was left in the middle of such a step: the step is over, and the link
//      can be pressed again.
// The marks are planted by the case with `history.replaceState`, on the entry the browser is at.
test.describe("web#973, 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** The calendar opened from Today, which was entered from Notes: its entry says Today is the one before it. */
  async function calendarFromToday(page: Page, request: APIRequestContext) {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await mark(page);
    await page.locator("a.today-cal").click();
    await atCalendar(page);
    expect(await todayBack(page)).toBe(1);
  }
  /** The entry the browser is at says Today is `n` entries back. */
  const plant = (page: Page, n: number) => page.evaluate((n) => history.replaceState({ ...(history.state as object | null), todayBack: n }, ""), n);

  test("a mark that says Today is as many entries back as the browser has: “‹ 今天” enters Today anew, at `/`, with one entry more", async ({ page, request }) => {
    await calendarFromToday(page, request);
    const entries = await entriesOf(page);
    await plant(page, entries);
    expect(await todayBack(page)).toBe(entries);
    await backLink(page).click();
    await fromTheTop(page);
    expect(await marked(page)).toBe(true);
    expect(await entriesOf(page)).toBe(entries + 1);
    // The entry before this Today is the calendar: it was entered, not gone back to.
    await page.goBack();
    await atCalendar(page);
  });

  test("“‹ 今天” pressed and the browser went nowhere: another press does nothing, until the page is shown again as one the browser kept whole; then it goes back to Today", async ({ page, request }) => {
    await calendarFromToday(page, request);
    // Two months turned to, and the browser's back twice: the calendar's first entry again, with two entries after it.
    await earlier(page);
    await earlier(page);
    await page.goBack();
    await page.goBack();
    await atCalendar(page);
    expect(await todayBack(page)).toBe(1);
    const entries = await entriesOf(page);
    // A mark that is less than the entries the browser has, and more than there are before this one: it is believed,
    // and the browser, asked to go that far back, goes nowhere. The step is begun and never ends.
    await plant(page, entries - 1);
    await backLink(page).click();
    await page.waitForTimeout(300);
    await atCalendar(page);
    // The right mark again: a press does nothing while that step is not over.
    await plant(page, 1);
    await backLink(page).click();
    await page.waitForTimeout(300);
    await atCalendar(page);
    expect(await entriesOf(page)).toBe(entries);
    // The page is shown again as one kept whole: the step is over, and the press goes back to Today.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await backLink(page).click();
    await atToday(page);
    expect(await marked(page)).toBe(true);
    expect(await entriesOf(page)).toBe(entries);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });
});
