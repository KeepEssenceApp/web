// web#904, the second part (user experience, c8236355609; design/digest-904-1231 `notes.md` §5, `copy.md`). The daily
// digest on a phone, up to 760 px wide:
//   - under the page's name the week of the chosen day, seven days in a row; the button beside the name opens the
//     whole month, and a day chosen there closes it again; the two ways go a day at a time, as on a desk;
//   - on the first screen at 390 x 844 and at 360 x 780: the week, the two ways, the summary whole and the first card
//     worth a deep dive whole, all above the row at the foot;
//   - everything to press is at least 44 x 44 (a row of the rest 48 high), and nothing scrolls sideways from 320;
//   - the rest is open, a row to each, and a row opens its item; a card has the site its item came from;
//   - an item opened from a day's digest has that day's digest as the way back, by name, and what the digest says of
//     it over its title; back, the page is that day's and stands where it stood;
//   - deleted there, the person is at that day's digest, whether the core's answer came in time or not (ticket 902).
//
// The fake core at noon on 16 December 2026 with the page's clock held there. Chromium with a phone's viewport, set
// here; no real phone was looked at. What is on the pages is made up.
//
// A file of its own with a step in the first leg of `e2e-today`.
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { FAKE, NOON, dayAgo, reset, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

const phone = (page: Page) => page.getByTestId("digest-phone");
const week = (page: Page) => page.getByTestId("digest-week");
const month = (page: Page) => page.getByTestId("digest-month");
const toggle = (page: Page) => page.getByTestId("month-toggle");
const prev = (page: Page) => page.getByTestId("day-prev");
const next = (page: Page) => page.getByTestId("day-next");
const now = (page: Page) => page.getByTestId("day-now");
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const box = (page: Page, sel: string) => page.locator(sel).evaluateAll((all) => all.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => ((r) => ({ w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }))(el.getBoundingClientRect())));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function start(page: Page, request: APIRequestContext, opts: { path?: string; days?: number[]; size?: [number, number]; lang?: "en" } = {}) {
  await resetAtNoon(request, page, opts.lang ? { account_lang: opts.lang } : {});
  if (opts.days) expect((await request.post("/__test/digest-history", { data: { total: Math.max(0, ...opts.days), days: opts.days, unread: "none" } })).ok()).toBe(true);
  await page.setViewportSize({ width: opts.size?.[0] ?? 390, height: opts.size?.[1] ?? 844 });
  await signIn(page, opts.path ?? "/digest");
}

test.describe("web#904: the daily digest on a phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));

  for (const size of [[390, 844], [360, 780]] as [number, number][]) {
    test(`${size[0]} x ${size[1]}, the first screen: the week's seven days, the two ways, the summary whole and the first card worth a deep dive whole are above the row at the foot`, async ({ page, request }) => {
      await start(page, request, { size });
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      await expect(week(page).locator(".dcal-day")).toHaveCount(7);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const foot = await page.locator("nav.nav").evaluate((el) => el.getBoundingClientRect().top);
      for (const sel of ['[data-testid="digest-week"] .dcal-day', '[data-testid="day-prev"]', '[data-testid="day-next"]', '[data-part="summary"] .digest-summary', '[data-part="worth"] .card >> nth=0']) {
        const all = sel.includes(">>") ? [await page.locator(sel).evaluate((el) => ((r) => ({ top: r.top, bottom: r.bottom }))(el.getBoundingClientRect()))] : await box(page, sel);
        expect(all.length, sel).toBeGreaterThan(0);
        for (const b of all) expect(b.bottom, sel).toBeLessThanOrEqual(foot);
        for (const b of all) expect(b.top, sel).toBeGreaterThanOrEqual(0);
      }
      expect(await sideways(page)).toBe(0);
      // The three things to press on a card are on one row.
      const acts = await page.locator('[data-part="worth"] .card').first().locator("button").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(acts).toHaveLength(3);
      expect(new Set(acts).size).toBe(1);
    });
  }

  test("everything to press is at least 44 by 44: each day of the week, the month's button, each day of the whole month, the two ways, a row of the rest (48 high), the three on a card", async ({ page, request }) => {
    for (const size of [[390, 844], [360, 780]] as [number, number][]) {
      await start(page, request, { size });
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      const least = async (sel: string, h = 44) => {
        const all = await box(page, sel);
        expect(all.length, sel).toBeGreaterThan(0);
        for (const b of all) expect(Math.min(b.w, 44) >= 43.99 && b.h >= h - 0.01, `${sel} ${size[0]}: ${b.w} x ${b.h}`).toBe(true);
      };
      await least('[data-testid="digest-week"] .dcal-day');
      await least('[data-testid="month-toggle"]');
      await least('[data-testid="day-prev"]');
      await least('[data-testid="day-next"]');
      await least(".rest-row", 48);
      await least('[data-part="worth"] .card button');
      await toggle(page).click();
      await expect(month(page)).toBeVisible();
      await least('[data-testid="digest-month"] .dcal-day');
      await least('[data-testid="digest-month"] .dcal-turn');
      expect(await sideways(page)).toBe(0);
    }
  });

  test("nothing scrolls sideways at 320, 360 and 390 wide, with a digest, with the month open, and on a day with none", async ({ page, request }) => {
    for (const w of [320, 360, 390]) {
      await start(page, request, { size: [w, 700], days: [1, 2, 5] });
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      expect(await sideways(page), `${w} digest`).toBe(0);
      await toggle(page).click();
      await expect(month(page)).toBeVisible();
      expect(await sideways(page), `${w} month`).toBe(0);
      await month(page).locator(`a.dcal-day[data-day="${dayAgo(3)}"]`).click();
      await expect(page.getByTestId("digest-empty")).toHaveAttribute("data-kind", "day");
      expect(await sideways(page), `${w} none`).toBe(0);
    }
  });

  test("Previous day pressed seven times goes back seven days, one day each time, through the days with no digest, and stops at the first digest; Next day stops at today", async ({ page, request }) => {
    await start(page, request, { days: [1, 2, 5, 9] });
    for (let n = 2; n <= 8; n++) {
      await prev(page).click();
      await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(n)}`);
      await expect(page.locator('.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(n));
      if ([2, 5].includes(n)) await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(n));
      else await expect(page.getByTestId("digest-empty")).toHaveAttribute("data-kind", "day");
    }
    await prev(page).click();
    await expect(prev(page)).toHaveAttribute("aria-disabled", "true");
    expect(await prev(page).evaluate((el) => el.tagName)).toBe("SPAN");
    await page.goto(`/digest/${dayAgo(1)}`);
    await next(page).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(0)}`);
    await expect(page.getByTestId("digest-empty")).toHaveAttribute("data-kind", "today");
    await expect(next(page)).toHaveAttribute("aria-disabled", "true");
    await expect(now(page)).toHaveText("12月16日 周三");
  });

  test("the month's button: the week is what the page opens with; pressed, the whole month is there with as many dots as digests and its line of three kinds; a day chosen there closes it and is the day shown", async ({ page, request }) => {
    await start(page, request, { days: [1, 2, 5, 9, 20] });
    await expect(phone(page)).toHaveAttribute("data-calendar", "week");
    await expect(phone(page)).toHaveAttribute("data-digests", "5");
    await expect(phone(page)).toHaveAttribute("data-unread", "0");
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(toggle(page)).toHaveAccessibleName("打开月历");
    await expect(toggle(page)).toHaveText("12月");
    await expect(month(page)).toHaveCount(0);
    // The week of the 15th: Monday the 14th to Sunday the 20th; the days after today cannot be pressed.
    expect(await week(page).locator(".dcal-day").evaluateAll((all) => all.map((el) => el.getAttribute("data-day")))).toEqual([2, 1, 0, -1, -2, -3, -4].map((n) => dayAgo(n)));
    await expect(week(page).locator("a.dcal-day")).toHaveCount(3);
    await expect(week(page).locator("a.dcal-day[data-read]")).toHaveCount(2);
    await expect(week(page).locator("span.dcal-day.is-future")).toHaveCount(4);

    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
    await expect(toggle(page)).toHaveText("收起");
    await expect(week(page)).toHaveCount(0);
    await expect(month(page).locator("a.dcal-day[data-read]")).toHaveCount(4);
    await expect(page.getByTestId("month-legend")).toHaveText("还没读读了没有每日摘要");
    // A day with no dot: the month closes, and the page is that day's, which says there is none.
    await month(page).locator(`a.dcal-day[data-day="${dayAgo(7)}"]`).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(7)}`);
    await expect(phone(page)).toHaveAttribute("data-calendar", "week");
    await expect(week(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(7));
    const empty = page.getByTestId("digest-empty");
    await expect(empty.getByTestId("digest-none")).toHaveText("这一天没有每日摘要。");
    await expect(empty).not.toContainText(/Asia\/|UTC|至多一份|404|not_found/);
    await empty.locator("a.btn").first().click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(1)}`);
    // Open, then closed with the same button: the week again, the day unchanged.
    await toggle(page).click();
    await expect(month(page)).toBeVisible();
    await toggle(page).click();
    await expect(month(page)).toHaveCount(0);
    expect(await here(page)).toBe(`/digest/${dayAgo(1)}`);
  });

  test("the rest is open without a press, a row to each; a row ends with its site, or with what was done with the item; a card worth a deep dive has its site where the verdict stood", async ({ page, request }) => {
    await start(page, request);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
    await expect(page.locator('[data-part="rest"] details')).toHaveCount(0);
    await expect(page.locator('[data-part="rest"] h3')).toHaveText("其余的 · 4 条");
    await expect(page.locator(".rest-rows a.rest-row")).toHaveCount(4);
    for (const row of await page.locator(".rest-rows a.rest-row").all()) await expect(row).toBeVisible();
    await expect(page.locator(".rest-rows a.rest-row").first().getByTestId("row-site")).toHaveText(/^[a-z0-9.-]+\.[a-z]+$/);
    const marked = page.locator(".rest-rows .rest-line").filter({ has: page.getByTestId("rest-state") }).first();
    await expect(marked.getByTestId("rest-state")).toHaveText(/^你标的：/);
    await expect(marked.getByTestId("row-site")).toHaveCount(0);
    // What was done with an item can still be taken back from its row: the row then ends with its site again.
    const undo = marked.getByRole("button", { name: "撤销" });
    const size = (await undo.boundingBox())!;
    expect(size.width >= 44 && size.height >= 44).toBe(true);
    const id = await marked.getAttribute("data-item");
    await undo.click();
    await expect(page.locator(`.rest-line[data-item="${id}"] [data-testid="rest-state"]`)).toHaveCount(0);
    await expect(page.locator(`.rest-line[data-item="${id}"] button`)).toHaveCount(0);
    expect(await sideways(page)).toBe(0);
    const card = page.locator('[data-part="worth"] .card').first();
    await expect(card.getByTestId("row-site")).toHaveText(/^[a-z0-9.-]+\.[a-z]+$/);
    await expect(card).not.toContainText("值得深挖");
    // The old ways at the page's foot are gone: the two ways are above.
    await expect(page.locator("nav.pager")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/更早的一份|更新的一份/);
  });

  test("an item opened from a day's digest: its address is that day's, the way back names the day, what the digest says of it is over its title; back, the page is that day's and stands where it stood", async ({ page, request }) => {
    await start(page, request, { path: `/digest/${dayAgo(2)}` });
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(2));
    // A card worth a deep dive.
    const title = page.locator('[data-part="worth"] .card a.title-clip').first();
    const id = (await page.locator('[data-part="worth"] .card').first().getAttribute("data-item"))!;
    const line = await page.locator('[data-part="worth"] .card .summary').first().innerText();
    await title.click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}?item=${id}`);
    await expect(page.locator(`[data-open-item="${id}"] h1`)).toHaveCount(1);
    const back = page.locator("a.link.back");
    await expect(back).toHaveText("‹ 12月14日周一的每日摘要");
    await expect(page.getByTestId("digest-said")).toContainText("每日摘要里这样说");
    await expect(page.getByTestId("digest-said")).toContainText(line);
    await back.click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}`);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(2));

    // A row of the rest, with the page scrolled down to it: back, the page stands where it stood.
    const row = page.locator(".rest-rows a.rest-row").last();
    await row.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 40));
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBeGreaterThan(100);
    const rid = (await page.locator(".rest-rows .rest-line").last().getAttribute("data-item"))!;
    await row.click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}?item=${rid}`);
    await expect(page.locator(`[data-open-item="${rid}"] h1`)).toHaveCount(1);
    // An item of the rest has no sentence of the digest's.
    await expect(page.getByTestId("digest-said")).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.locator("a.link.back").click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}`);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(2));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
    // And with the browser's own Back the same.
    await row.click();
    await expect(page.locator(`[data-open-item="${rid}"] h1`)).toHaveCount(1);
    await page.goBack();
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(2));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
  });

  test("in English: the month's button, the two ways, the rest's heading and the way back from an item", async ({ page, request }) => {
    await start(page, request, { lang: "en", path: `/digest/${dayAgo(2)}` });
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(2));
    await expect(toggle(page)).toHaveText("Dec");
    await expect(toggle(page)).toHaveAccessibleName("Open the calendar");
    await expect(prev(page)).toHaveText("Previous day");
    await expect(next(page)).toHaveText("Next day");
    await expect(page.locator('[data-part="rest"] h3')).toHaveText(/^The rest · \d+$/);
    expect(await sideways(page)).toBe(0);
    await toggle(page).click();
    await expect(toggle(page)).toHaveText("Hide");
    await toggle(page).click();
    await page.locator('[data-part="worth"] .card a.title-clip').first().click();
    await expect(page.locator("a.link.back")).toHaveText("‹ Daily digest for Mon 14 December");
    await expect(page.getByTestId("digest-said")).toContainText("From the daily digest");
  });
});

// web#913 (user experience on the phone part of ticket 904, c8242552042, its fourth and fifth point). In English on a
// phone the day between the two ways was written with the month whole ("Tue 15 December"): two lines at 390, and at
// 320 four, with December broken in the middle of the word. And a row of the rest that the person had marked said
// "You marked it: Not interested", which cut both the title and itself. The day has the month short, and such a row
// says the mark alone, the title before it. Chinese is as it was.
test.describe("web#913: in English on a phone, the day is short and a marked row of the rest keeps its title", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone" && info.project.name !== "webkit-phone", "a phone's layout"));
  // The day as it is written. WebKit writes a comma after the weekday ("Tue, 15 Dec"), which the user experience
  // took as it is (web#913): there the day is right with the comma or without. In Chromium it is as it was, no
  // comma. How many lines it stands on and that no word of it is broken are held alike in both.
  const written = (info: TestInfo, weekday: string, rest: string) => (info.project.name.startsWith("webkit") ? new RegExp(`^${weekday},? ${rest}$`) : `${weekday} ${rest}`);
  // How many lines the day stands on, and whether every word of it is on one line.
  const dayLines = (page: Page) =>
    now(page).evaluate((el) => {
      const node = el.firstChild as Text;
      const range = document.createRange();
      const tops = new Set<number>();
      let whole = true;
      for (const m of node.data.matchAll(/\S+/g)) {
        range.setStart(node, m.index!);
        range.setEnd(node, m.index! + m[0].length);
        const rects = [...range.getClientRects()];
        if (rects.length !== 1) whole = false;
        for (const r of rects) tops.add(Math.round(r.top));
      }
      return { lines: tops.size, whole, text: node.data };
    });
  // How much of what an element says does not fit in it, in px: its text as it would be laid out whole against the
  // room it has, to the part of a pixel (a title that lacks half a pixel is cut with an ellipsis all the same).
  const cut = (page: Page, sel: string) =>
    page.locator(sel).evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.style.cssText = "position:absolute;visibility:hidden;flex:none;width:max-content;max-width:none;overflow:visible";
      el.parentElement!.appendChild(copy);
      const need = copy.getBoundingClientRect().width;
      copy.remove();
      return Math.max(el.scrollWidth - el.clientWidth, need - el.getBoundingClientRect().width);
    });
  const marked = (id: string) => `.rest-line[data-item="${id}"] .rest-row`;

  for (const [width, height, lines] of [[390, 844, 1], [360, 780, 1], [320, 640, 2]] as [number, number, number][]) {
    test(`${width} wide: the day is "Tue 15 Dec" on ${lines === 1 ? "one line" : "two lines at the most"}, no word of it broken; a marked row says Not interested or Seen alone and whole, and its title has the room that is left`, async ({ page, request }, info) => {
      await start(page, request, { lang: "en", size: [width, height] });
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      await expect(now(page)).toHaveText(written(info, "Tue", "15 Dec"));
      const day = await dayLines(page);
      expect(day.whole, JSON.stringify(day)).toBe(true);
      expect(day.lines, JSON.stringify(day)).toBeLessThanOrEqual(lines);
      // The day before, a Monday, and today, which has no digest yet: the same.
      await prev(page).click();
      await expect(now(page)).toHaveText(written(info, "Mon", "14 Dec"));
      expect((await dayLines(page)).lines).toBeLessThanOrEqual(lines);
      expect((await dayLines(page)).whole).toBe(true);
      await page.goto(`/digest/${dayAgo(0)}`);
      await expect(now(page)).toHaveText(written(info, "Wed", "16 Dec"));
      expect((await dayLines(page)).lines).toBeLessThanOrEqual(lines);
      // Today's screen with no digest is no wider than the screen, at 320 as well (ticket 970: it was 13 px wider
      // there in English, by the button to the latest digest, whose words now go to a second line).
      await expect(page.getByTestId("digest-empty").locator('[data-way="latest"]')).toBeVisible();
      expect(await sideways(page)).toBe(0);
      expect(await page.getByTestId("digest-empty").locator(".btn").evaluateAll((all) => all.every((el) => el.getBoundingClientRect().right <= document.documentElement.clientWidth - 15))).toBe(true);
      expect(await page.locator(".day-pager").evaluate((el) => Math.round(el.getBoundingClientRect().right) <= document.documentElement.clientWidth)).toBe(true);

      // Yesterday's rest: the third the person marked Not interested, the fourth Seen.
      await page.goto(`/digest/${dayAgo(1)}`);
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      for (const [id, title, said] of [["d1_r3", "键盘布局的简短历史", "Not interested"], ["d1_r4", "周末做的一个小工具", "Seen"]]) {
        const row = page.locator(marked(id));
        await expect(row.locator(".rest-title"), id).toHaveText(title);
        await expect(row.getByTestId("rest-state"), id).toHaveText(said);
        expect(await row.getByText("You marked it").count()).toBe(0);
        // What the row says is whole at every width (ticket 970: at 360 and 320 it was cut to "Not i…"), and the
        // title has the room that is left: whole where it fits, and cut at its end where it does not.
        expect(await cut(page, `${marked(id)} [data-testid="rest-state"]`), `${id} said`).toBeLessThanOrEqual(0.01);
        if (width === 390) expect(await cut(page, `${marked(id)} .rest-title`), `${id} title`).toBeLessThanOrEqual(0.01);
        expect(await row.locator(".rest-title").evaluate((el) => el.getBoundingClientRect().width), `${id} title`).toBeGreaterThan(60);
        // The row is one line, 48 high, and the way to take the mark back is beside it.
        expect(await row.evaluate((el) => Math.round(el.getBoundingClientRect().height)), id).toBe(48);
        await expect(page.locator(`.rest-line[data-item="${id}"] .rest-undo`)).toHaveText("Undo");
      }
      // A row nobody marked ends with its site, as before.
      await expect(page.locator(`${marked("d1_r1")} [data-testid="row-site"]`)).toHaveText("read.example.com");
      expect(await sideways(page)).toBe(0);
    });
  }

  // Ticket 980 (kept from the look at pull request 971 afterwards, ticket 970 c8281613461, follow-up 2): the titles
  // of the marked rows above are short, and at 390 and 360 the mark was whole before ticket 970 too. With a long
  // title it is the title that is cut, at every width, and the mark is whole. The title is the case's: it is put in
  // the core's answer.
  // The answer is rewritten in the core's place. In WebKit a request that the app's service worker stands before
  // cannot be answered so (ticket 586): these two are opened without it, in every browser alike, and run in WebKit
  // too (ticket 993; ci.yml, the second leg).
  const LONG = "键盘布局的简短历史：从打字机到今天的每一种排法，以及它们为什么留了下来";
  test.describe("the answer rewritten", () => {
    test.use({ serviceWorkers: "block" });
    for (const [width, height] of [[390, 844], [360, 780]] as [number, number][]) {
      test(`${width} wide, a marked row whose title is long: Not interested is whole, and it is the title that is cut`, async ({ page, request }) => {
        await page.route(/\/v1\/digests(\/|\?|$)/, async (route) => {
          if (route.request().method() !== "GET") return route.fallback();
          const answer = await route.fetch();
          await route.fulfill({ response: answer, body: (await answer.text()).replaceAll("键盘布局的简短历史", LONG) });
        });
        await start(page, request, { lang: "en", size: [width, height], path: `/digest/${dayAgo(1)}` });
        await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
        const row = page.locator(marked("d1_r3"));
        await expect(row.locator(".rest-title")).toHaveText(LONG);
        await expect(row.getByTestId("rest-state")).toHaveText("Not interested");
        expect(await cut(page, `${marked("d1_r3")} [data-testid="rest-state"]`), "said").toBeLessThanOrEqual(0.01);
        expect(await cut(page, `${marked("d1_r3")} .rest-title`), "title").toBeGreaterThan(20);
        expect(await row.locator(".rest-title").evaluate((el) => el.getBoundingClientRect().width), "title").toBeGreaterThan(60);
        expect(await row.evaluate((el) => Math.round(el.getBoundingClientRect().height))).toBe(48);
        expect(await sideways(page)).toBe(0);
      });
    }
  });

  test("Chinese is as it was: the day with its month and weekday, and a marked row says who marked it", async ({ page, request }) => {
    await start(page, request);
    await expect(now(page)).toHaveText("12月15日 周二");
    await expect(page.locator(`${marked("d1_r3")} [data-testid="rest-state"]`)).toHaveText("你标的：不感兴趣");
    await expect(page.locator(`${marked("d1_r4")} [data-testid="rest-state"]`)).toHaveText("你标的：看过了");
  });

  // Ticket 985 (user experience, ticket 970 c8281928623): the same line for Chinese. At 360 and 320 wide the
  // sentence "你标的：…" was the one cut; it is said whole, and the title is cut in the room that is left.
  for (const [width, height] of [[360, 780], [320, 640]] as [number, number][]) {
    test(`${width} wide in Chinese, ticket 985: a marked row says "你标的：…" whole, and it is the title that is cut`, async ({ page, request }) => {
      await start(page, request, { size: [width, height] });
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      for (const [id, said] of [["d1_r3", "你标的：不感兴趣"], ["d1_r4", "你标的：看过了"]] as const) {
        const row = page.locator(marked(id));
        await expect(row.getByTestId("rest-state"), id).toHaveText(said);
        expect(await cut(page, `${marked(id)} [data-testid="rest-state"]`), `${id} said`).toBeLessThanOrEqual(0.01);
        expect(await row.locator(".rest-title").evaluate((el) => el.getBoundingClientRect().width), `${id} title`).toBeGreaterThan(40);
        expect(await row.evaluate((el) => Math.round(el.getBoundingClientRect().height)), id).toBe(48);
      }
      expect(await sideways(page)).toBe(0);
    });
  }

  // Ticket 985 (the same comment): the day in the button that leads to the latest digest, on a day that has none,
  // is written as the row that turns the days writes it, the month short.
  test("390 wide in English, ticket 985: on a day with no digest the button to the latest one names its day as the row above does, \"Tue 15 Dec\"", async ({ page, request }, info) => {
    await start(page, request, { lang: "en", path: `/digest/${dayAgo(0)}` });
    const way = page.getByTestId("digest-empty").locator('[data-way="latest"]');
    await expect(way).toHaveText(info.project.name.startsWith("webkit") ? /^Open the latest digest: Tue,? 15 Dec$/ : "Open the latest digest: Tue 15 Dec");
    await expect(now(page)).toHaveText(written(info, "Wed", "16 Dec"));
    expect(await sideways(page)).toBe(0);
  });
});

// web#911 (user experience, c8243374173). With the whole month open, Previous day and Next day used to close it: the
// row of the two ways then stood some 200 px higher, and the second press of someone going back a few days fell on a
// card. The month stays open under the two ways; only a day chosen in it, or its own button, closes it.
test.describe("web#911: the whole month stays open under Previous day and Next day", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));
  const place = (page: Page, id: string) => page.getByTestId(id).evaluate((el) => ((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)])(el.getBoundingClientRect()));
  const mark = (page: Page) => month(page).locator(".dcal-mark").evaluate((el) => [el.style.getPropertyValue("--day-col"), el.style.getPropertyValue("--day-row")]);

  test("390 wide, the month open, Previous day pressed three times: each time the button is where it was, the day is one day earlier, the month is still open with that day chosen; a day chosen in the month closes it, and so does its button", async ({ page, request }) => {
    // Digests 1, 2, 5 and 9 days ago: the 15th and the 14th have one, the 13th and the 12th have none.
    await start(page, request, { days: [1, 2, 5, 9] });
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
    await toggle(page).click();
    await expect(month(page)).toBeVisible();
    const at = await place(page, "day-prev");
    const names = ["12月15日 周二", "12月14日 周一", "12月13日 周日", "12月12日 周六"];
    // Monday first, the 1st a Tuesday: the 15th is the second of the third row.
    const cells = [["1", "2"], ["0", "2"], ["6", "1"], ["5", "1"]];
    await expect(now(page)).toHaveText(names[0]);
    expect(await mark(page)).toEqual(cells[0]);
    for (let n = 2; n <= 4; n++) {
      await prev(page).click();
      await expect.poll(() => here(page), `press ${n - 1}`).toBe(`/digest/${dayAgo(n)}`);
      await expect(now(page)).toHaveText(names[n - 1]);
      await expect(phone(page), `press ${n - 1}`).toHaveAttribute("data-calendar", "month");
      await expect(month(page), `press ${n - 1}`).toBeVisible();
      expect(await week(page).count()).toBe(0);
      await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(n));
      expect(await mark(page), `press ${n - 1}`).toEqual(cells[n - 1]);
      await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
      expect(await place(page, "day-prev"), `press ${n - 1}`).toEqual(at);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    // Next day as well: the month is open, the button where it was.
    const nextAt = await place(page, "day-next");
    await next(page).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(3)}`);
    await expect(phone(page)).toHaveAttribute("data-calendar", "month");
    expect(await place(page, "day-next")).toEqual(nextAt);
    expect(await sideways(page)).toBe(0);

    // A day chosen in the month closes it, as before.
    await month(page).locator(`a.dcal-day[data-day="${dayAgo(5)}"]`).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(5)}`);
    await expect(phone(page)).toHaveAttribute("data-calendar", "week");
    await expect(month(page)).toHaveCount(0);
    // Open again, a way pressed, and the month's own button closes it; the day is the one the way led to.
    await toggle(page).click();
    await prev(page).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(6)}`);
    await expect(month(page)).toBeVisible();
    await toggle(page).click();
    await expect(month(page)).toHaveCount(0);
    await expect(week(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(6));
  });

  test("over the end of a month: Previous day on the 1st leaves the month open and it is the month before, with its last day chosen; Next day brings the month back", async ({ page, request }) => {
    // Digests yesterday, on 30 November (16 days ago) and on 26 November.
    await start(page, request, { days: [1, 16, 20], path: `/digest/${dayAgo(15)}` });
    await expect(now(page)).toHaveText("12月1日 周二");
    await toggle(page).click();
    await expect(month(page)).toHaveAttribute("data-month", "2026-12");
    await prev(page).click();
    await expect.poll(() => here(page)).toBe("/digest/2026-11-30");
    await expect(now(page)).toHaveText("11月30日 周一");
    await expect(phone(page)).toHaveAttribute("data-calendar", "month");
    await expect(month(page)).toHaveAttribute("data-month", "2026-11");
    await expect(month(page).locator(".dcal-name")).toHaveText("2026年11月");
    await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", "2026-11-30");
    await expect(month(page).locator('a.dcal-day[data-read]')).toHaveCount(2);
    // November 2026 begins on a Sunday: six rows, the 30th the first of the sixth.
    expect(await mark(page)).toEqual(["0", "5"]);
    expect(await sideways(page)).toBe(0);
    await next(page).click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(15)}`);
    await expect(phone(page)).toHaveAttribute("data-calendar", "month");
    await expect(month(page)).toHaveAttribute("data-month", "2026-12");
    await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(15));
    expect(await mark(page)).toEqual(["1", "0"]);
  });
});

// Ticket 957, from the look after ticket 911 (c8245432519, follow-up 1). What closes the whole month is a press on
// a day that can be chosen in it. The other half was held by no case: a press in the month that is not on such a day
// leaves it open; and so do the left and right keys, and Back and Forward.
test.describe("web#911: the whole month is closed by a day chosen in it, and by nothing else in it", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone" && info.project.name !== "webkit-phone", "a phone's layout"));

  test("the month open, and pressed where there is no day to choose (‹ and ›, the month's name, the letters of the weekdays, a day that has not come, the line of the three kinds): it stays open, and the day is the one it was", async ({ page, request }) => {
    // Digests 1, 2, 5, 9 and 20 days ago: the earliest is in November, so ‹ can be pressed.
    await start(page, request, { days: [1, 2, 5, 9, 20] });
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
    await toggle(page).click();
    await expect(month(page)).toHaveAttribute("data-month", "2026-12");
    const at = await here(page);
    const stillOpen = async (after: string, of = "2026-12") => {
      await expect(month(page), after).toHaveAttribute("data-month", of);
      expect(await phone(page).getAttribute("data-calendar"), after).toBe("month");
      expect(await week(page).count(), after).toBe(0);
      expect(await toggle(page).getAttribute("aria-expanded"), after).toBe("true");
      expect(await here(page), after).toBe(at);
      expect(await now(page).textContent(), after).toBe("12月15日 周二");
    };
    await month(page).locator("button.dcal-turn").first().click();
    await stillOpen("‹", "2026-11");
    await month(page).locator("button.dcal-turn").last().click();
    await stillOpen("›");
    await month(page).locator(".dcal-name").click();
    await stillOpen("the month's name");
    await month(page).locator(".dcal-week").nth(2).click();
    await stillOpen("a weekday's letter");
    // The 17th is tomorrow: it is there, and it is not a way to a day.
    const tomorrow = month(page).locator(`span.dcal-day.is-future[data-day="${dayAgo(-1)}"]`);
    await expect(tomorrow).toHaveCount(1);
    await tomorrow.click();
    await stillOpen("a day that has not come");
    for (const n of [0, 1, 2]) {
      await page.getByTestId("month-legend").locator("> span").nth(n).click();
      await stillOpen(`the line of the three kinds, ${n + 1}`);
    }
    // And a day chosen closes it, as it did.
    await month(page).locator(`a.dcal-day[data-day="${dayAgo(2)}"]`).click();
    await expect(phone(page)).toHaveAttribute("data-calendar", "week");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}`);
  });

  test("the month open, the left and right keys, then Back and Forward: the day goes with each, and the month stays open with that day chosen", async ({ page, request }) => {
    await start(page, request, { days: [1, 2, 5, 9] });
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
    await toggle(page).click();
    await expect(month(page)).toBeVisible();
    // The day first, by the address; then whether the month is open, looked at once: closed, that is what is
    // said, not that a day of it was waited for in vain (ticket 962).
    const openAt = async (n: number, after: string) => {
      await expect.poll(() => here(page), after).toBe(`/digest/${dayAgo(n)}`);
      expect(await phone(page).getAttribute("data-calendar"), after).toBe("month");
      await expect(month(page).locator('[aria-current="true"]'), after).toHaveAttribute("data-day", dayAgo(n));
      expect(await week(page).count(), after).toBe(0);
      expect(await toggle(page).getAttribute("aria-expanded"), after).toBe("true");
    };
    await page.keyboard.press("ArrowLeft");
    await openAt(2, "left");
    await page.keyboard.press("ArrowLeft");
    await openAt(3, "left, twice");
    await page.keyboard.press("ArrowRight");
    await openAt(2, "right");
    // The two ways make entries to go back through: the 13th, then the 12th.
    await prev(page).click();
    await openAt(3, "Previous day");
    await prev(page).click();
    await openAt(4, "Previous day, twice");
    await page.goBack();
    await openAt(3, "Back");
    await page.goBack();
    await openAt(2, "Back, twice");
    await page.goForward();
    await openAt(3, "Forward");
    expect(await here(page)).toBe(`/digest/${dayAgo(3)}`);
  });
});

test.describe("web#904: a day in the address that has not come", () => {
  // The thirteenth line (user experience, c8239621631). Only a hand can write such an address.
  for (const [name, size] of [["a phone, 390 wide", [390, 844]], ["a desk, 1280 wide", [1280, 860]]] as [string, [number, number]][]) {
    test(`${name}: it is taken as today: the address is today's in place of the one written, the month has today chosen, and the page is today's`, async ({ page, request }, info) => {
      test.skip(info.project.name !== (size[0] < 761 ? "phone" : "desktop"), "each width in its own project");
      await resetAtNoon(request, page, { no_digest_reason: "not_yet_time" });
      await page.setViewportSize({ width: size[0], height: size[1] });
      await signIn(page, "/");
      const before = await page.evaluate(() => history.length);
      await page.goto("/digest/2027-01-05");
      await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(0)}`);
      await expect(page.locator('.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(0));
      await expect(now(page)).toHaveText("12月16日 周三");
      const empty = page.getByTestId("digest-empty").last();
      await expect(empty).toHaveAttribute("data-kind", "today");
      await expect(empty.getByTestId("digest-none")).toHaveText("今天的每日摘要还没写。");
      await expect(page.locator("body")).not.toContainText("这一天没有每日摘要");
      await expect(next(page)).toHaveAttribute("aria-disabled", "true");
      // In place of the entry that was written: one step back is where the person was before.
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
    });
  }
});

test.describe("web#904: an item opened from a day's digest and deleted there, on a phone 390 wide", () => {
  test.use({ serviceWorkers: "block" });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));

  const DAY = dayAgo(2);
  const DELETED = "已删除。";
  const said = (page: Page) => page.locator(".said").filter({ visible: true });

  async function opened(page: Page, request: APIRequestContext) {
    await reset(request, { now: NOON });
    await page.clock.install({ time: new Date(NOON) });
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, `/digest/${DAY}`);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
    const id = (await page.locator('[data-part="worth"] .card').first().getAttribute("data-item"))!;
    await page.locator('[data-part="worth"] .card a.title-clip').first().click();
    await expect(page.locator(`[data-open-item="${id}"] h1`)).toHaveCount(1);
    return id;
  }
  async function press(page: Page, id: string) {
    const question = page.getByRole("alertdialog");
    await page.locator("button.btn.quiet.danger").click();
    await expect(question).toHaveCount(1);
    const sent = page.waitForRequest((r) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${id}`);
    await question.locator("button").first().click();
    await sent;
  }
  async function backAtTheDay(page: Page, id: string) {
    await expect(said(page)).toHaveText(DELETED);
    expect(await page.getByText(DELETED).count()).toBe(1);
    expect(await here(page)).toBe(`/digest/${DAY}`);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
    await expect(week(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", DAY);
    // The digest is what was written that day: the item's card stays in it, said as deleted, and opens nothing.
    const card = page.locator(`[data-item="${id}"]`);
    await expect(card).toContainText("这一条已删除");
    await expect(card.locator("a")).toHaveCount(0);
  }

  test("the core's answer comes in time: that day's digest is in front again, not Today and not the latest digest, and Deleted is said once", async ({ page, request }) => {
    const id = await opened(page, request);
    await press(page, id);
    await backAtTheDay(page, id);
  });

  test("the answer never comes, and the item, gone back to meanwhile, is no longer at the core: after twenty seconds that day's digest is in front again and Deleted is said once", async ({ page, request }) => {
    const id = await opened(page, request);
    let done = () => {};
    const deletedAtCore = new Promise<void>((open) => (done = open));
    await page.route(new RegExp(`/v1/items/${id}$`), async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      await route.fetch();
      done();
    });
    await press(page, id);
    await deletedAtCore;
    // Away to the digest and back to the item: its read is answered by the core's own "no such item".
    await page.goBack();
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
    await page.goForward();
    await expect.poll(() => here(page)).toBe(`/digest/${DAY}?item=${id}`);
    await page.clock.runFor(14_000);
    expect(await page.getByText(DELETED).count()).toBe(0);
    for (let at = 14_000; at < 30_000 && !(await said(page).count()); at += 1000) {
      await page.clock.runFor(1000);
      await page.waitForTimeout(60);
    }
    await backAtTheDay(page, id);
  });
});

// web#908: the fifth line of the design's measure on a phone, which had no case of its own.
test.describe("web#904: the gold dots on a phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));

  // The fifth line of the design's measure, the phone's half (ticket 908): as many gold dots as digests not read.
  test("as many gold dots as digests not read, in the week and in the whole month: one while yesterday's is not read, none once it is said read; a read day's dot is not gold", async ({ page, request }) => {
    // The fake's own digests: the five days before today, yesterday's not read.
    await start(page, request);
    await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
    const gold = (root: ReturnType<typeof week>) => root.locator('a.dcal-day[data-read="false"]');
    const colour = (root: ReturnType<typeof week>, day: string) => root.locator(`a.dcal-day[data-day="${day}"] .dcal-dot`).evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(phone(page)).toHaveAttribute("data-digests", "5");
    await expect(phone(page)).toHaveAttribute("data-unread", "1");
    // The week of the 15th has two of the five: the 14th, read, and the 15th, not read.
    await expect(week(page).locator("a.dcal-day[data-read]")).toHaveCount(2);
    await expect(gold(week(page))).toHaveCount(1);
    await expect(gold(week(page))).toHaveAttribute("data-day", dayAgo(1));
    await expect(gold(week(page)).locator(".dcal-dot")).toHaveCount(1);
    const unread = await colour(week(page), dayAgo(1));
    expect(await colour(week(page), dayAgo(2))).not.toBe(unread);

    await toggle(page).click();
    await expect(month(page).locator("a.dcal-day[data-read]")).toHaveCount(5);
    await expect(gold(month(page))).toHaveCount(1);
    await expect(gold(month(page))).toHaveAttribute("data-day", dayAgo(1));
    expect(await colour(month(page), dayAgo(1))).toBe(unread);
    for (const n of [2, 3, 4, 5]) expect(await colour(month(page), dayAgo(n)), `${n} days ago`).not.toBe(unread);
    await toggle(page).click();
    await expect(week(page)).toBeVisible();

    // Said read: no gold dot is left, in the week or in the month, and the count is none.
    await page.getByRole("button", { name: "读了，晚安" }).click();
    await expect(phone(page)).toHaveAttribute("data-unread", "0");
    await expect(week(page).locator("a.dcal-day[data-read]")).toHaveCount(2);
    expect(await gold(week(page)).count()).toBe(0);
    expect(await colour(week(page), dayAgo(1))).not.toBe(unread);
    await toggle(page).click();
    await expect(month(page).locator("a.dcal-day[data-read]")).toHaveCount(5);
    expect(await gold(month(page)).count()).toBe(0);
  });
});

// Ticket 970 (d): the built-in assistant's name goes with the language of the page. The core names it once, in the
// account's language at the time ("内置助手" or "Built-in assistant"), and the page wrote that name as it came: English
// pages said "Daily digest by 内置助手", and a Chinese page of an account made in English said the English name. The
// page says it in its own words now, the two the dictionaries have for it. Every other assistant's name is as it is.
test.describe("web#970: the built-in assistant is named in the language of the page", () => {
  // The core's answers are rewritten in its place. In WebKit a request that the app's service worker stands before
  // cannot be answered so (ticket 586): the pages are opened without it, in every browser alike, and the cases run
  // in WebKit too (ticket 993; ci.yml, the second leg).
  test.use({ serviceWorkers: "block" });
  /** What the core answers, with the built-in assistant named as an account made in English has it. */
  const namedInEnglish = (page: Page) =>
    page.route(/\/v1\/(digests|items|assistants|status|settings)(\/|\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const answer = await route.fetch();
      const text = await answer.text();
      await route.fulfill({ response: answer, body: text.replaceAll("内置助手", "Built-in assistant") });
    });
  for (const [lang, core, word, by, analysis] of [["en", "zh", "Built-in assistant", "Daily digest by Built-in assistant", "Analysis by Built-in assistant"], ["zh", "en", "内置助手", "内置助手 汇总", "内置助手 解读"]] as const) {
    test(`${lang}, the core's name for it in ${core}: the daily digest and an item's analysis are signed "${word}", and "Given to" offers it by that name`, async ({ page, request }) => {
      if (core === "en") await namedInEnglish(page);
      await start(page, request, lang === "en" ? { lang: "en" } : {});
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", dayAgo(1));
      await expect(page.getByTestId("digest-signed")).toHaveText(by);
      expect(await page.getByText(lang === "en" ? "内置助手" : "Built-in assistant").count()).toBe(0);
      // An item the built-in assistant analysed, on its own page.
      await page.goto("/item/it_worth");
      await expect(page.getByTestId("analysis-signed")).toHaveText(analysis);
      const given = page.getByTestId("analysed-by");
      await expect(given.locator("option", { hasText: word })).toHaveCount(1);
      expect(await given.locator("option", { hasText: lang === "en" ? "内置助手" : "Built-in assistant" }).count()).toBe(0);
    });
  }

  // Ticket 976 (kept from the look at pull request 971 afterwards, ticket 970 c8281613461): two places of the item's
  // page still said the core's name. The sentence that says where an item not analysed yet is ("Waiting for …"), and
  // the assistant that has the item when it is not among those to choose from, which is put into "Given to" as it is.
  /** What the core answers: the item "it_triaged" given to the built-in assistant; with `unlisted`, no built-in assistant among the assistants; with `english`, its name as an account made in English has it. */
  const coreSays = (page: Page, how: { english: boolean; unlisted?: boolean }) =>
    page.route(/\/v1\/(items|assistants)(\/|\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const answer = await route.fetch();
      let text = (await answer.text()).replaceAll('{"id":"as_adu","name":"阿读"}', '{"id":"as_builtin","name":"内置助手"}');
      if (how.unlisted && new URL(route.request().url()).pathname === "/v1/assistants") {
        const all = JSON.parse(text) as { assistants: { built_in: boolean }[] };
        text = JSON.stringify({ ...all, assistants: all.assistants.filter((a) => !a.built_in) });
      }
      await route.fulfill({ response: answer, body: how.english ? text.replaceAll("内置助手", "Built-in assistant") : text });
    });
  for (const [lang, core, word, waiting] of [["en", "zh", "Built-in assistant", "Waiting for Built-in assistant"], ["zh", "en", "内置助手", "等 内置助手 解读"]] as const) {
    const other = lang === "en" ? "内置助手" : "Built-in assistant";
    test(`${lang}, the core's name for it in ${core}: an item not analysed yet that it has says "${waiting}"`, async ({ page, request }) => {
      await coreSays(page, { english: core === "en" });
      await start(page, request, { path: "/item/it_triaged", ...(lang === "en" ? { lang: "en" as const } : {}) });
      await expect(page.getByTestId("item-stage")).toHaveText(waiting);
      await expect(page.getByTestId("analysed-by").locator("option:checked")).toHaveText(word);
      expect(await page.getByText(other).count()).toBe(0);
    });
    test(`${lang}, the core's name for it in ${core}, and it is not among the assistants to choose from: "Given to" has it by the name "${word}", and the sentence says "${waiting}"`, async ({ page, request }) => {
      await coreSays(page, { english: core === "en", unlisted: true });
      await start(page, request, { path: "/item/it_triaged", ...(lang === "en" ? { lang: "en" as const } : {}) });
      const given = page.getByTestId("analysed-by");
      await expect(given).toBeEnabled();
      await expect(given.locator('option[value="as_builtin"]')).toHaveText(word);
      await expect(given.locator("option:checked")).toHaveText(word);
      await expect(page.getByTestId("item-stage")).toHaveText(waiting);
      expect(await page.getByText(other).count()).toBe(0);
    });
  }
});

// Ticket 982 (ticket 976 c8283057878): every place of the item's page that writes an assistant's name tells the
// built-in one by its id among the assistants the page read, as the two places of ticket 976 do, and by the name only
// when the id is not among them. An assistant of the user's own that was given one of the built-in one's two names
// is written by that name in every place; the built-in one is written in the page's own word in every place.
test.describe("web#982: every place of the item's page names an assistant by who it is", () => {
  // The core's answers are rewritten in its place. In WebKit a request that the app's service worker stands before
  // cannot be answered so (ticket 586): the pages are opened without it, in every browser alike, and the cases run
  // in WebKit too (ticket 993; ci.yml, the second leg).
  test.use({ serviceWorkers: "block" });
  /** What the core answers, whatever is asked of it: the user's own assistant "阿读" named `own`, and with `english` the built-in one named as an account made in English has it. */
  const coreNames = (page: Page, how: { own?: string; english?: boolean }) =>
    page.route(/\/v1\/(items|assistants)(\/|\?|$)/, async (route) => {
      const answer = await route.fetch();
      let text = await answer.text();
      if (how.english) text = text.replaceAll('"name":"内置助手"', '"name":"Built-in assistant"');
      if (how.own) text = text.replaceAll('"name":"阿读"', `"name":${JSON.stringify(how.own)}`);
      await route.fulfill({ response: answer, body: text });
    });
  const WORDS = {
    zh: { word: "内置助手", signed: (n: string) => `${n} 解读`, waiting: (n: string) => `等 ${n} 解读`, given: (n: string) => `交给 ${n}。` },
    en: { word: "Built-in assistant", signed: (n: string) => `Analysis by ${n}`, waiting: (n: string) => `Waiting for ${n}`, given: (n: string) => `Given to ${n}.` },
  };
  const opened = (lang: "zh" | "en", path: string) => ({ path, ...(lang === "en" ? { lang: "en" as const } : {}) });

  for (const [lang, own] of [["zh", "Built-in assistant"], ["en", "内置助手"]] as const) {
    test(`${lang}, an assistant of the user's own is named "${own}": the sentence that says an item waits, "Given to", what is said when the item is given to it, and the analysis it signed all say "${own}"`, async ({ page, request }) => {
      const w = WORDS[lang];
      await coreNames(page, { own });
      // An item it has and has not analysed yet.
      await start(page, request, opened(lang, "/item/it_triaged"));
      const given = page.getByTestId("analysed-by");
      await expect(given).toBeEnabled();
      await expect(page.getByTestId("item-stage")).toHaveText(w.waiting(own));
      await expect(given.locator('option[value="as_adu"]')).toHaveText(own);
      await expect(given.locator("option:checked")).toHaveText(own);
      // The built-in one is there too, in the page's word: the two are not the same name on this page.
      await expect(given.locator('option[value="as_builtin"]')).toHaveText(w.word);
      // Given to the built-in one and back: what is said names each as the list does.
      await given.selectOption("as_builtin");
      await expect(page.locator(".said")).toContainText(w.given(w.word));
      await expect(given).toBeEnabled();
      await given.selectOption("as_adu");
      await expect(page.locator(".said")).toContainText(w.given(own));
      await expect(page.getByTestId("item-stage")).toHaveText(w.waiting(own));
      // An item it analysed.
      await page.goto("/item/it_queued");
      await expect(page.getByTestId("analysis-signed")).toHaveText(w.signed(own));
      await expect(page.getByTestId("analysed-by").locator("option:checked")).toHaveText(own);
    });
  }

  for (const [lang, core] of [["en", "zh"], ["zh", "en"]] as const) {
    const w = WORDS[lang];
    const other = WORDS[core].word;
    test(`${lang}, the core's name for the built-in assistant in ${core}: the analysis it signed, "Given to", what is said when an item is given to it, and the sentence that says the item waits all say "${w.word}"`, async ({ page, request }) => {
      await coreNames(page, { english: core === "en" });
      // An item it analysed.
      await start(page, request, opened(lang, "/item/it_worth"));
      await expect(page.getByTestId("analysis-signed")).toHaveText(w.signed(w.word));
      await expect(page.getByTestId("analysed-by").locator("option:checked")).toHaveText(w.word);
      expect(await page.getByText(other).count()).toBe(0);
      // An item not analysed yet, given to it here.
      await page.goto("/item/it_triaged");
      const given = page.getByTestId("analysed-by");
      await expect(given).toBeEnabled();
      await expect(given.locator('option[value="as_builtin"]')).toHaveText(w.word);
      await given.selectOption("as_builtin");
      await expect(page.locator(".said")).toContainText(w.given(w.word));
      await expect(page.getByTestId("item-stage")).toHaveText(w.waiting(w.word));
      await expect(given.locator("option:checked")).toHaveText(w.word);
      expect(await page.getByText(other).count()).toBe(0);
    });

    // The assistants not read (the look at pull request 978 afterwards, ticket 976 c8283231552): the id has nothing
    // to be found among, and the built-in one is told by its name, as before. Nothing more is said for it.
    test(`${lang}, the core's name for the built-in assistant in ${core}, and the core answers 500 for the assistants: the analysis and "Given to" say "${w.word}", and the page says nothing is wrong`, async ({ page, request }) => {
      await coreNames(page, { english: core === "en" });
      let asked = 0;
      await page.route(/\/v1\/assistants(\?|$)/, (route) => {
        asked += 1;
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "made up" } }) });
      });
      await start(page, request, opened(lang, "/item/it_worth"));
      await expect(page.getByTestId("analysis-signed")).toHaveText(w.signed(w.word));
      await expect(page.getByTestId("analysed-by").locator("option:checked")).toHaveText(w.word);
      await expect.poll(() => asked).toBeGreaterThan(0);
      expect(await page.getByText(other).count()).toBe(0);
      expect(await page.locator('[role="alert"]').count()).toBe(0);
      expect(await page.locator(".sentence.bad").count()).toBe(0);
    });
  }
});

// Ticket 985 (user experience, ticket 970 c8281254039 and ticket 982 c8284585196): the four other places that
// write an assistant's name tell the built-in one as the item's page does (tickets 976 and 982, the same function):
// by its id among the assistants the page has, and by the name only where the page has none to look among (a note).
// The list of assistants in the settings, the two lists of the queue's entry (the layer that leads to another
// assistant, and "paste the result back"), and a note.
test.describe("web#985: the assistants in the settings, the queue's entry and a note name an assistant by who it is", () => {
  // The core's answers are rewritten in its place: opened without the service worker, in every browser alike, as the
  // two describes above (ticket 993).
  test.use({ serviceWorkers: "block" });
  const WORD = { zh: "内置助手", en: "Built-in assistant" } as const;
  /**
   * What the core answers. `own`: the user's own assistant "阿读" has that name. `english`: the built-in one is named
   * as an account made in English has it. `dives`: the built-in one can deep dive too, the preview of the opening
   * line is its own, and the note "n1" is signed by it. The preview of the opening line always has an address to
   * open and an entry of the assistant's, made up (ticket 993): the fake core's has the one or the other, never
   * both, and for the built-in one the sentence over the entry was never drawn.
   */
  const coreNames = (page: Page, how: { own?: string; english?: boolean; dives?: boolean }) =>
    page.route(/\/v1\/(assistants|settings|status|notes\/n1|deep-dive-requests\/preview)(\/|\?|$)/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const answer = await route.fetch();
      let text = await answer.text();
      const path = new URL(route.request().url()).pathname;
      if (how.dives && path === "/v1/assistants") {
        const all = JSON.parse(text) as { assistants: { built_in: boolean; steps: string[] }[] };
        for (const a of all.assistants) if (a.built_in) a.steps.push("deep_dive");
        text = JSON.stringify(all);
      }
      if (how.dives && path !== "/v1/assistants") text = text.replaceAll('"id":"as_ashen","name":"阿深"', '"id":"as_builtin","name":"内置助手"');
      if (path === "/v1/deep-dive-requests/preview" && answer.ok()) text = JSON.stringify({ ...(JSON.parse(text) as object), open_url: "https://assistant.example/made-up-open", entry: "https://assistant.example/made-up-entry" });
      if (how.english) text = text.replaceAll('"name":"内置助手"', '"name":"Built-in assistant"');
      if (how.own) text = text.replaceAll('"name":"阿读"', `"name":${JSON.stringify(how.own)}`);
      await route.fulfill({ response: answer, body: text });
    });
  const opened = (lang: "zh" | "en", path: string) => ({ path, size: [1280, 860] as [number, number], ...(lang === "en" ? { lang: "en" as const } : {}) });
  const names = (page: Page) => page.getByTestId("dive-elsewhere").locator("label.option > span:not(.quiet)");

  for (const [lang, own] of [["zh", "Built-in assistant"], ["en", "内置助手"]] as const) {
    test(`${lang}, an assistant of the user's own is named "${own}": the settings' list and its steps, the layer that leads to another assistant and "paste the result back" all say "${own}"`, async ({ page, request }) => {
      await coreNames(page, { own });
      await start(page, request, opened(lang, "/assistants"));
      await expect(page.locator('li[data-assistant="as_adu"] summary b')).toHaveText(own);
      await expect(page.locator('li[data-assistant="as_builtin"] summary b')).toHaveText(WORD[lang]);
      await expect(page.locator('select[data-role="deep_read"] option[value="as_adu"]')).toHaveText(own);
      // The queue's entry of an item the person went to another assistant with.
      await page.goto("/notes/queue?read=d2_q1");
      await page.getByTestId("entry-elsewhere").click();
      await expect(names(page)).toHaveText([own, "阿深"]);
      // The two sentences of the layer that name the one chosen (ticket 993): the user's own, by the name it has.
      const layer = page.getByTestId("dive-elsewhere");
      await layer.locator("label.option", { hasText: own }).locator("input").check();
      await expect(layer.getByTestId("opening-open")).toHaveText(lang === "zh" ? `打开 ${own}` : `Open ${own}`);
      await expect(layer.getByText(lang === "zh" ? `${own} 给的入口` : `Entry given by ${own}`, { exact: true })).toHaveCount(1);
      await expect(layer.getByTestId("opening-entry")).toHaveText("https://assistant.example/made-up-entry");
      await page.goto("/notes/queue?read=d2_q1");
      await page.getByTestId("entry-paste").click();
      await expect(page.locator('select option[value="as_adu"]')).toHaveText(own);
    });
  }

  for (const [lang, core] of [["en", "zh"], ["zh", "en"]] as const) {
    const word = WORD[lang];
    const other = WORD[core];
    test(`${lang}, the core's name for the built-in assistant in ${core}: the settings' list and its steps, the layer that leads to another assistant, "paste the result back" and a note it signed all say "${word}"`, async ({ page, request }) => {
      await coreNames(page, { english: core === "en", dives: true });
      await start(page, request, opened(lang, "/assistants"));
      const row = page.locator('li[data-assistant="as_builtin"] summary');
      await expect(row.locator("b")).toHaveText(word);
      // Its kind is that same word, and is not said a second time beside it.
      expect(await row.getByText(word, { exact: true }).count()).toBe(1);
      await expect(page.locator('select[data-role="analysis"] option[value="as_builtin"]')).toHaveText(word);
      expect(await page.getByText(other).count()).toBe(0);
      // The layer that leads to another assistant: those to choose from, and the three places that name the one chosen.
      await page.goto("/notes/queue?read=d2_q1");
      await page.getByTestId("entry-elsewhere").click();
      const layer = page.getByTestId("dive-elsewhere");
      await expect(names(page).filter({ hasText: word })).toHaveCount(1);
      await expect(layer.getByTestId("opening-line")).toBeVisible();
      await expect(layer.getByText(lang === "zh" ? `把这句话发给 ${word}。` : `Send this line to ${word}.`)).toHaveCount(1);
      // "Open …" and "Entry given by …", each looked at itself (ticket 993; before, only the line below held them,
      // and the second was not on the page).
      await expect(layer.getByTestId("opening-open")).toHaveText(lang === "zh" ? `打开 ${word}` : `Open ${word}`);
      await expect(layer.getByText(lang === "zh" ? `${word} 给的入口` : `Entry given by ${word}`, { exact: true })).toHaveCount(1);
      expect(await layer.getByText(other).count()).toBe(0);
      // "Paste the result back".
      await page.goto("/notes/queue?read=d2_q1");
      await page.getByTestId("entry-paste").click();
      await expect(page.locator('select option[value="as_builtin"]')).toHaveText(word);
      expect(await page.getByText(other).count()).toBe(0);
      // A note it signed.
      await page.goto("/notes/n1");
      await expect(page.locator("article.note header .quiet.small").first()).toContainText(` · ${word}`);
      expect(await page.getByText(other).count()).toBe(0);
    });
  }
});
