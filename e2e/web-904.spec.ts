// web#904, the first part (user experience, c8236355609; design/digest-904-1231 `notes.md`, `copy.md`). The daily
// digest from 761 px wide:
//   - the day before and the day after are one day away, whether those days have a digest or not: forward as far as
//     today, back as far as the first digest; the left and right keys go where the two buttons go;
//   - a day with no dot in the month can be pressed, and a day that has not come cannot;
//   - a day with no digest to show has one sentence in the list's column and, beside it, the same sentence in large
//     type, one that says why, and something to press: a day that has none, today's not written yet (each reason its
//     own sentence), no digest at all, and a day that could not be read. The rules a digest is made by and the name
//     of a time zone are not on those screens;
//   - one line under the month says what the three kinds of day are; a history that could not be read is said in
//     the page's own words; a row ends with the name of the site its item came from.
//
// The fake core at noon on 16 December 2026 with the page's clock held there (`resetAtNoon`), so "today" is one
// day for both. Chromium with a desktop's viewport; no real screen was looked at. What is on the pages is made up.
//
//   - going to another day, the day's content comes in from the side that day is on and the solid ground in the
//     month goes over to it; with less motion asked for it only fades in;
//   - an item opened from a day's digest and deleted there: the person is at that day's digest again, not at Today,
//     whether the core's answer came in time or the page stopped waiting for it after twenty seconds (ticket 902).
//
// A file of its own with a step in the first leg of `e2e-today`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, NOON, credentialOf, dayAgo, reset, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

const TODAY = dayAgo(0);
const month = (page: Page) => page.getByTestId("digest-month");
const rows = (page: Page) => page.getByTestId("digest-rows");
const panel = (page: Page) => page.getByTestId("panel");
const prev = (page: Page) => page.getByTestId("day-prev");
const next = (page: Page) => page.getByTestId("day-next");
const now = (page: Page) => page.getByTestId("day-now");
const empty = (page: Page) => panel(page).getByTestId("digest-empty");
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
/** What none of the screens without a digest may say: the rules, a time zone's name, a status code, an error's own words. */
const UNSAID = /Asia\/|UTC|至多一份|404|not_found|没有记录|Not Found/;

/** `days`: the days that have a digest, as how many days before today each is. */
async function start(page: Page, request: APIRequestContext, opts: { path?: string; days?: number[]; size?: [number, number]; seed?: Record<string, unknown>; lang?: "en" } = {}) {
  await resetAtNoon(request, page, opts.lang ? { account_lang: opts.lang, ...opts.seed } : opts.seed);
  if (opts.days) expect((await request.post("/__test/digest-history", { data: { total: Math.max(0, ...opts.days), days: opts.days, unread: "none" } })).ok()).toBe(true);
  await page.setViewportSize({ width: opts.size?.[0] ?? 1280, height: opts.size?.[1] ?? 800 });
  await signIn(page, opts.path ?? "/digest");
}

test.describe("web#904: the daily digest's days, one at a time, and the days that have no digest", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "a desktop's layout"));

  test("Previous day pressed seven times goes back seven days, one day each time, through the days that have no digest; at the first digest it goes no further", async ({ page, request }) => {
    // Digests 1, 2, 5 and 9 days ago: the latest is yesterday's, the first is nine days back.
    await start(page, request, { days: [1, 2, 5, 9] });
    await expect(month(page).locator('a.dcal-day[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(1));
    const has = new Set([1, 2, 5, 9]);
    for (let n = 2; n <= 8; n++) {
      await expect(prev(page)).toHaveAttribute("href", `/digest/${dayAgo(n)}`);
      await prev(page).click();
      await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(n)}`);
      await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", dayAgo(n));
      // A day with a digest has its rows; a day without has the one sentence, and beside it why and a way on.
      if (has.has(n)) await expect(rows(page)).toHaveAttribute("data-day", dayAgo(n));
      else {
        await expect(rows(page).getByTestId("digest-none-short")).toHaveText("这一天没有每日摘要。");
        await expect(empty(page)).toHaveAttribute("data-kind", "day");
      }
    }
    // Seven presses from yesterday: eight days ago. One more is the first digest, and there the way back ends.
    expect(await here(page)).toBe(`/digest/${dayAgo(8)}`);
    await prev(page).click();
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(9));
    await expect(prev(page)).toHaveAttribute("aria-disabled", "true");
    expect(await prev(page).evaluate((el) => el.tagName)).toBe("SPAN");
    await expect(prev(page)).toHaveAttribute("title", "再往前没有每日摘要了");
    await prev(page).click({ force: true });
    expect(await here(page)).toBe(`/digest/${dayAgo(9)}`);
    await expect(next(page)).toHaveAttribute("href", `/digest/${dayAgo(8)}`);
  });

  test("Next day goes on to today, whose digest is not written, and no further; the left and right keys go where the two buttons go, and a button pressed keeps the keyboard", async ({ page, request }) => {
    await start(page, request, { days: [1, 3], seed: { no_digest_reason: "not_yet_time" } });
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    await expect(prev(page)).toContainText("上一天");
    await expect(next(page)).toContainText("下一天");
    await expect(prev(page).locator('svg[data-icon="left"]')).toHaveCount(1);
    await expect(next(page).locator('svg[data-icon="right"]')).toHaveCount(1);
    await next(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => here(page)).toBe(`/digest/${TODAY}`);
    await expect(next(page)).toHaveAttribute("aria-disabled", "true");
    await expect(next(page)).toHaveAttribute("title", "今天是最后一天");
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("今天的每日摘要还没写。");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    expect(await here(page)).toBe(`/digest/${TODAY}`);
    // The keys: back two days, the second one a day with no digest; forward one.
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(1)}`);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}`);
    await expect(empty(page)).toHaveAttribute("data-kind", "day");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(1)}`);
    // Pressed with the keyboard on it, Previous day still has the keyboard on the day it led to.
    await prev(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(2)}`);
    await expect(prev(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(3)}`);
  });

  test("the month: as many dots as digests, a day with no dot opens the screen that says there is none, a day that has not come opens nothing, and one line says what the three kinds are", async ({ page, request }) => {
    await start(page, request, { days: [1, 2, 5, 9] });
    await expect(month(page)).toHaveAttribute("data-digests", "4");
    await expect(month(page).locator(".dcal-dot")).toHaveCount(4);
    await expect(month(page).getByTestId("month-legend").locator("span")).toHaveText(["还没读", "读了", "没有每日摘要"]);
    // A day that has not come: not a link.
    const tomorrow = month(page).locator(`[data-day="2026-12-17"]`);
    expect(await tomorrow.evaluate((el) => el.tagName)).toBe("SPAN");
    await expect(tomorrow).toHaveAttribute("aria-disabled", "true");
    expect(await month(page).locator("a.dcal-day").count()).toBe(16);
    // Today can always be pressed.
    await expect(month(page).locator(`a.dcal-day[data-day="${TODAY}"]`)).toHaveCount(1);
    // A day with no dot.
    const none = month(page).locator(`a.dcal-day[data-day="${dayAgo(4)}"]`);
    await expect(none).toHaveAccessibleName(/没有每日摘要/);
    await expect(none.locator(".dcal-dot")).toHaveCount(0);
    await none.click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(4)}`);
    await expect(none).toHaveAttribute("aria-current", "true");
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("这一天没有每日摘要。");
    await expect(empty(page).getByTestId("digest-none")).toHaveText("这一天没有每日摘要。");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("不是每天都有。那天有解读好的条目，晚上才会写一份。");
    await expect(empty(page).locator("svg.digest-art")).toHaveCount(1);
    expect(await page.locator("#app, body").first().innerText()).not.toMatch(UNSAID);
    // One thing to press, and it goes to the latest digest.
    await expect(empty(page).locator(".btn")).toHaveCount(1);
    await expect(empty(page).locator(".btn")).toHaveText(/^看最近的一份：/);
    await empty(page).locator(".btn").click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(1)}`);
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
  });

  test("across the end of a month: Previous day from the 1st is the last day of the month before, and the month on the page is that one", async ({ page, request }) => {
    await start(page, request, { days: [1, 20], path: "/digest/2026-12-01" });
    await expect(now(page)).toHaveText(/12月1日/);
    await expect(month(page)).toHaveAttribute("data-month", "2026-12");
    await prev(page).click();
    await expect.poll(() => here(page)).toBe("/digest/2026-11-30");
    await expect(month(page)).toHaveAttribute("data-month", "2026-11");
    await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", "2026-11-30");
    await next(page).click();
    await expect.poll(() => here(page)).toBe("/digest/2026-12-01");
    await expect(month(page)).toHaveAttribute("data-month", "2026-12");
  });

  const TODAYS = [
    { name: "it is not time yet and five are analysed", seed: { no_digest_reason: "not_yet_time" }, analysed: true, big: "今天的每日摘要还没写。", why: /^每天 21:00 以后写。今天到现在解读好了 \d+ 条。$/, ways: [/^去「今天」看这 \d+ 条$/, /^看最近的一份：/] },
    { name: "it is not time yet and nothing is analysed", seed: { empty: true, no_digest_reason: "not_yet_time" }, analysed: false, big: "今天的每日摘要还没写。", why: /^每天 21:00 以后写。今天还没有解读好的条目。$/, ways: [/^去「今天」看今天的解读$/] },
    { name: "it is past the hour and nothing was analysed", seed: { empty: true, no_digest_reason: "nothing_analysed" }, analysed: false, big: "今天没有每日摘要。", why: /^今天没有解读好的条目，所以今晚不写。$/, ways: [/^去「今天」看今天的解读$/] },
    { name: "no assistant is set to write it", seed: { empty: true, no_digest_reason: "no_assistant" }, analysed: false, big: "今天的每日摘要还没写。", why: /^还没有指定写每日摘要的助手，所以不会写。指定一个就有了。$/, ways: [/^去设置$/, /^去「今天」看今天的解读$/] },
    { name: "it is past the hour and the assistant has not come", seed: { no_digest_reason: "waiting_for_assistant" }, analysed: true, big: "今天的每日摘要还没写。", why: /^已经过了 21:00，今天有 \d+ 条解读。.+下次来的时候写。$/, ways: [/^去「今天」看这 \d+ 条$/, /^看最近的一份：/] },
  ];
  for (const c of TODAYS) {
    test(`today's digest is not written, ${c.name}: one sentence in the list's column; beside it the sentence, why, and what to press`, async ({ page, request }) => {
      await start(page, request, { seed: c.seed, path: `/digest/${TODAY}` });
      await expect(now(page)).toHaveText(/12月16日/);
      await expect(month(page).locator(`a.dcal-day[data-day="${TODAY}"]`)).toHaveAttribute("aria-current", "true");
      await expect(rows(page).getByTestId("digest-none-short")).toHaveText(c.big);
      // The list's column has the one sentence and nothing to press under it.
      await expect(rows(page).locator("a, button")).toHaveCount(0);
      await expect(empty(page)).toHaveAttribute("data-kind", "today");
      await expect(empty(page).getByTestId("digest-none")).toHaveText(c.big);
      await expect(empty(page).getByTestId("digest-why")).toHaveText(c.why);
      await expect(empty(page).locator(".btn")).toHaveText(c.ways);
      await expect(empty(page).locator(".btn").first()).toHaveAttribute("href", c.ways[0].source.includes("去设置") ? "/assistants" : "/");
      expect(await page.locator("body").innerText()).not.toMatch(UNSAID);
      await expect(next(page)).toHaveAttribute("aria-disabled", "true");
    });
  }

  test("no digest at all: neither way goes anywhere, the month has no dot, and beside the one sentence is what a digest will be and the way to Today", async ({ page, request }) => {
    await start(page, request, { seed: { empty: true, no_digest_reason: "not_yet_time" } });
    await expect(month(page)).toHaveAttribute("data-digests", "0");
    await expect(month(page).locator(".dcal-dot")).toHaveCount(0);
    await expect(now(page)).toHaveText(/12月16日/);
    await expect(prev(page)).toHaveAttribute("aria-disabled", "true");
    await expect(next(page)).toHaveAttribute("aria-disabled", "true");
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("还没有每日摘要。");
    await expect(empty(page)).toHaveAttribute("data-kind", "all");
    await expect(empty(page).getByTestId("digest-none")).toHaveText("还没有每日摘要。");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("存进来的东西解读好以后，当天 21:00 以后会有第一份：一段总结、值得细看的几条，和一个睡前的问题。");
    await expect(empty(page).locator(".btn")).toHaveText(["去「今天」看看"]);
    await expect(empty(page).locator(".btn")).toHaveAttribute("href", "/");
    expect(await page.locator("body").innerText()).not.toMatch(UNSAID);
  });

  // What the first part of ticket 904 left written down and no case held (ticket 908). Whether no assistant is set is
  // in the core's status. Until that is read the page cannot know, and says what it says of an account that has one:
  // when the first digest comes. This holds what is there now; it is not a ruling that it is to be so.
  // Without the app's service worker: a page it serves sends its requests past `page.route` in WebKit (web#586), so
  // the status was not held there and the page had read it (web#946).
  test.describe(() => {
    test.use({ serviceWorkers: "block" });
    test("no digest at all, no assistant set, and the status not read yet: the page says when the first one comes, with the way to Today alone; once the status is read it says none will be written and leads to Settings", async ({ page, request }) => {
      await start(page, request, { seed: { empty: true, no_digest_reason: "no_assistant" }, path: "/" });
      let let_go = () => {};
      const held = new Promise<void>((r) => (let_go = r));
      let asked = 0;
      await page.route("**/v1/status", async (route) => {
        asked++;
        await held;
        await route.continue().catch(() => {});
      });
      await page.goto("/digest");
      await expect(empty(page)).toHaveAttribute("data-kind", "all");
      await expect(empty(page).getByTestId("digest-none")).toHaveText("还没有每日摘要。");
      await expect(empty(page).getByTestId("digest-why")).toHaveText("存进来的东西解读好以后，当天 21:00 以后会有第一份：一段总结、值得细看的几条，和一个睡前的问题。");
      expect(await empty(page).getAttribute("data-reason")).toBe(null);
      expect(await empty(page).locator("[data-way]").evaluateAll((all) => all.map((el) => [el.getAttribute("data-way"), el.textContent]))).toEqual([["today", "去「今天」看看"]]);
      expect(asked).toBeGreaterThan(0);

      let_go();
      await expect(empty(page)).toHaveAttribute("data-reason", "no_assistant");
      await expect(empty(page).getByTestId("digest-why")).toHaveText("还没有指定写每日摘要的助手，所以不会写。指定一个就有了。");
      expect(await empty(page).locator("[data-way]").evaluateAll((all) => all.map((el) => el.getAttribute("data-way")))).toEqual(["settings", "today"]);
      expect(await empty(page).getByText("第一份").count()).toBe(0);
    });
  });

  // Ticket 962, from the receipt of pull request 906 (c8240919002). The case above holds the status back and says
  // what is there meanwhile. This one holds nothing back: it notes what the page says of an account with no digest
  // and no assistant from the moment the page is opened, and for how long, and writes it to the log. It is a
  // reading for user experience to rule on, not a rule: only where the page ends is held.
  test("a reading, not a rule: no digest at all and no assistant set, the page opened as anyone opens it: what it says first and for how long before it says that none will be written", async ({ page, request }, info) => {
    await resetAtNoon(request, page, { empty: true, no_digest_reason: "no_assistant" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const seen: { at: number; why: string | null }[] = [];
      (window as unknown as { __why: typeof seen }).__why = seen;
      const look = () => {
        const why = document.querySelector('[data-testid="digest-empty"] [data-testid="digest-why"]')?.textContent ?? null;
        if (!seen.length || seen[seen.length - 1].why !== why) seen.push({ at: Math.round(performance.now()), why });
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await signIn(page, "/digest");
    await expect(empty(page)).toHaveAttribute("data-reason", "no_assistant");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("还没有指定写每日摘要的助手，所以不会写。指定一个就有了。");
    const seen = await page.evaluate(() => (window as unknown as { __why: { at: number; why: string | null }[] }).__why);
    const first = seen.findIndex((s) => s.why !== null && s.why.includes("第一份"));
    const said = first < 0 ? "the sentence about the first digest was not on the page at any moment that was looked at" : `the sentence about the first digest was on the page for ${seen[first + 1] ? seen[first + 1].at - seen[first].at : "?"} ms, from ${seen[first].at} ms after the page began`;
    const reading = `ticket 962, item 2, ${info.project.name}: ${said}; what stood under the big sentence, in turn: ${JSON.stringify(seen.map((s) => [s.at, s.why === null ? null : s.why.slice(0, 12)]))}`;
    console.log(reading);
    info.annotations.push({ type: "reading", description: reading });
  });

  test("no digest at all and no assistant set to write one: the page says none will be written and leads to Settings first, then to Today; a device that cannot change settings has the way to Today alone", async ({ page, request }) => {
    await start(page, request, { seed: { empty: true, no_digest_reason: "no_assistant" } });
    await expect(empty(page)).toHaveAttribute("data-kind", "all");
    await expect(empty(page)).toHaveAttribute("data-reason", "no_assistant");
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("还没有每日摘要。");
    await expect(empty(page).getByTestId("digest-none")).toHaveText("还没有每日摘要。");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("还没有指定写每日摘要的助手，所以不会写。指定一个就有了。");
    // Not the sentence about when the first one comes: none comes.
    await expect(empty(page)).not.toContainText("第一份");
    expect(await empty(page).locator("[data-way]").evaluateAll((all) => all.map((el) => [el.getAttribute("data-way"), el.classList.contains("quiet"), el.textContent]))).toEqual([
      ["settings", false, "去设置"],
      ["today", true, "去「今天」看看"],
    ]);
    await expect(empty(page).locator('[data-way="settings"]')).toHaveAttribute("href", "/assistants");
    expect(await page.locator("body").innerText()).not.toMatch(UNSAID);

    // The read tier: nothing here leads to settings it cannot change.
    const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
    expect((await page.request.post("/__test/set-tier", { headers, data: { tier: "read" } })).ok()).toBe(true);
    await page.goto("/digest");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("还没有指定写每日摘要的助手，所以不会写。指定一个就有了。");
    expect(await empty(page).locator("[data-way]").evaluateAll((all) => all.map((el) => [el.getAttribute("data-way"), el.classList.contains("quiet"), el.textContent]))).toEqual([["today", false, "去「今天」看看"]]);
  });

  // Without the app's service worker, as the case above that answers in the core's place (web#946): in WebKit the
  // history was read from the core, and nothing said it could not be.
  test.describe(() => {
    test.use({ serviceWorkers: "block" });
    test("in English the new sentences have the curled apostrophe: today's not written yet, and the history that could not be read", async ({ page, request }) => {
      await start(page, request, { lang: "en", days: [1, 2], path: `/digest/${TODAY}`, seed: { no_digest_reason: "not_yet_time" } });
      await expect(empty(page).getByTestId("digest-none")).toHaveText("Today’s daily digest isn’t written yet.");
      await expect(empty(page).getByTestId("digest-why")).toHaveText(/^It’s written after 21:00 each day\. /);
      await page.route(/\/v1\/digests\?/, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "" } }) }));
      await page.reload();
      await expect(page.getByTestId("month-error")).toHaveText("Couldn’t load which days have a digest. You can still open any day.");
      await page.route(/\/v1\/digests\/\d{4}-\d{2}-\d{2}$/, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "" } }) }));
      await page.goto(`/digest/${dayAgo(1)}`);
      await expect(empty(page).getByTestId("digest-none")).toHaveText("This day’s digest couldn’t be loaded.");
      expect(await page.locator("body").innerText()).not.toMatch(/(Today|It|isn|Couldn|couldn|day)'(s|t)\b/);
    });
  });

  test("a day that could not be read: said in the page's own words, with Try again, which reads it", async ({ page, request }) => {
    await start(page, request, { days: [1, 2] });
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    expect((await request.post("/__test/fail-next", { data: { method: "GET", path: `^/v1/digests/${dayAgo(2)}$` } })).ok()).toBe(true);
    await prev(page).click();
    await expect(rows(page).getByTestId("digest-none-short")).toHaveText("这一天的每日摘要没读出来。");
    await expect(empty(page)).toHaveAttribute("data-kind", "failed");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("内容没丢，再试一次就好。");
    expect(await page.locator("body").innerText()).not.toMatch(/出错了|500|server_error/);
    await expect(empty(page).locator(".btn")).toHaveText(["再试一次"]);
    await empty(page).locator(".btn").click();
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(2));
    await expect(page.getByTestId("digest-beside")).toHaveAttribute("data-day", dayAgo(2));
  });

  test("the history could not be read: the page says so in its own words, the days can still be pressed, and Previous day is not stopped", async ({ page, request }) => {
    await resetAtNoon(request, page);
    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/digests$", always: true } })).ok()).toBe(true);
    await signIn(page, "/digest");
    await expect(page.getByTestId("month-error")).toHaveText("哪天有每日摘要没读出来，日子照样能点。");
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    await expect(month(page).locator(`a.dcal-day[data-day="${dayAgo(10)}"]`)).toHaveCount(1);
    await expect(prev(page)).toHaveAttribute("href", `/digest/${dayAgo(2)}`);
  });

  test("a row ends with the name of the site its item came from; a row whose item was marked says the mark there instead", async ({ page, request }) => {
    await start(page, request);
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    const worth = rows(page).locator('[data-part="worth"] a.drow').first();
    await expect(worth.getByTestId("row-site")).toHaveText(/^[a-z0-9.-]+\.[a-z]+$/);
    const marked = rows(page).locator('[data-part="rest"] li').filter({ has: page.getByTestId("rest-state") }).first();
    await expect(marked.getByTestId("rest-state")).toHaveCount(1);
    await expect(marked.getByTestId("row-site")).toHaveCount(0);
    // The summary's row and the question's each have a picture before the words.
    await expect(rows(page).locator('a.drow[data-row="summary"] svg[data-icon="doc"]')).toHaveCount(1);
    await expect(rows(page).locator('a.drow[data-row="question"] svg[data-icon="moon"]')).toHaveCount(1);
  });

  test("in English: the two ways, the line under the month, and the screen of a day with no digest", async ({ page, request }) => {
    await start(page, request, { days: [1, 3], lang: "en", path: `/digest/${dayAgo(2)}` });
    await expect(prev(page)).toHaveText("Previous day");
    await expect(next(page)).toHaveText("Next day");
    await expect(month(page).getByTestId("month-legend").locator("span")).toHaveText(["Unread", "Read", "No daily digest"]);
    await expect(empty(page).getByTestId("digest-none")).toHaveText("There is no daily digest for this day.");
    await expect(empty(page).getByTestId("digest-why")).toHaveText("Not every day has one. A digest is written in the evening when that day has analysed items.");
    await expect(empty(page).locator(".btn")).toHaveText(/^Open the latest digest: /);
    await prev(page).click();
    await expect(prev(page)).toHaveAttribute("title", "No daily digests before this");
  });

  test("900 wide, where nothing is beside the list: a day with no digest has the sentence, why, and the way on in the list itself", async ({ page, request }) => {
    await start(page, request, { days: [1, 3], size: [900, 800], path: `/digest/${dayAgo(2)}` });
    const block = rows(page).getByTestId("digest-empty");
    await expect(block).toHaveAttribute("data-kind", "day");
    await expect(block.getByTestId("digest-none")).toHaveText("这一天没有每日摘要。");
    await expect(block.getByTestId("digest-why")).toHaveText("不是每天都有。那天有解读好的条目，晚上才会写一份。");
    await block.locator(".btn").click();
    await expect.poll(() => here(page)).toBe(`/digest/${dayAgo(1)}`);
  });
});

test.describe("web#904: what moves when the day is changed", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "a desktop's layout"));

  /** The name and the length of what the first thing in a block is moved by, and the block's own word for the side. */
  const moved = (page: Page, block: string) =>
    page.locator(block).evaluate((el) => {
      const first = el.firstElementChild!;
      const cs = getComputedStyle(first);
      return { from: el.getAttribute("data-from"), name: cs.animationName.replace(/-again$/, ""), ms: Math.round(parseFloat(cs.animationDuration) * 1000) };
    });
  /** How far the middle of the month's solid ground is from the middle of the chosen day, in px. */
  const off = (page: Page) =>
    page.evaluate(() => {
      const mid = (el: Element) => ((r) => [r.left + r.width / 2, r.top + r.height / 2])(el.getBoundingClientRect());
      const [a, b] = [mid(document.querySelector(".dcal-mark")!), mid(document.querySelector('.dcal-day[aria-current="true"]')!)];
      return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    });

  test("with motion: an earlier day's content comes in from the left and a later day's from the right, over 260 ms, the list's and what is beside it alike; the day opened first does not move; the month's solid ground ends on the chosen day", async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await start(page, request, { days: [1, 2, 3, 6] });
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    expect((await moved(page, '[data-testid="digest-rows"]')).from).toBeNull();
    expect((await moved(page, '[data-testid="digest-beside"]')).from).toBeNull();
    await expect.poll(() => off(page)).toBeLessThan(1);

    // Back a day, twice: from the left each time, and the second time it moves again.
    for (const n of [2, 3]) {
      await prev(page).click();
      await expect(rows(page)).toHaveAttribute("data-day", dayAgo(n));
      expect(await moved(page, '[data-testid="digest-rows"]')).toEqual({ from: "before", name: "ke-day-before", ms: 260 });
      await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-day", dayAgo(n));
      expect(await moved(page, '[data-testid="digest-beside"]')).toEqual({ from: "before", name: "ke-day-before", ms: 260 });
      await expect.poll(() => off(page)).toBeLessThan(1);
    }
    const turns = await page.evaluate(() => document.querySelector('[data-testid="digest-rows"]')!.getAttribute("data-turn"));
    // A day with no digest: what says so comes in the same way, in the list and beside it.
    await prev(page).click();
    await expect(empty(page)).toHaveAttribute("data-kind", "day");
    expect(await moved(page, '[data-testid="digest-rows"]')).toEqual({ from: "before", name: "ke-day-before", ms: 260 });
    expect(await moved(page, '[data-testid="panel-none"]')).toEqual({ from: "before", name: "ke-day-before", ms: 260 });
    expect(await page.evaluate(() => document.querySelector('[data-testid="digest-rows"]')!.getAttribute("data-turn"))).not.toBe(turns);
    await expect.poll(() => off(page)).toBeLessThan(1);

    // Forward: from the right.
    await next(page).click();
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(3));
    expect(await moved(page, '[data-testid="digest-rows"]')).toEqual({ from: "after", name: "ke-day-after", ms: 260 });
    expect(await moved(page, '[data-testid="digest-beside"]')).toEqual({ from: "after", name: "ke-day-after", ms: 260 });
    await expect.poll(() => off(page)).toBeLessThan(1);
    // Nothing is left wider than its column by what came in from the right, once it has come.
    await expect.poll(() => rows(page).evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await rows(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test("with less motion asked for: another day's content only fades in, within 120 ms, and the month's solid ground is on the chosen day at once", async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await start(page, request, { days: [1, 2, 3] });
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
    await prev(page).click();
    await expect(rows(page)).toHaveAttribute("data-day", dayAgo(2));
    expect(await moved(page, '[data-testid="digest-rows"]')).toEqual({ from: "before", name: "ke-fade", ms: 120 });
    expect(await moved(page, '[data-testid="digest-beside"]')).toEqual({ from: "before", name: "ke-fade", ms: 120 });
    expect(await off(page)).toBeLessThan(1);
    expect(await page.locator(".dcal-mark").evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  });
});

test.describe("web#904: an item opened from a day's digest and deleted there, 1280 wide", () => {
  test.use({ serviceWorkers: "block" });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "a desktop's layout"));

  const DAY = dayAgo(2);
  const DELETED = "已删除。";
  // That a sentence is said is looked at while it is there; how many times, at that moment.
  const said = (page: Page) => page.locator(".said").filter({ visible: true });

  /** The digest of two days ago with its first item worth a deep dive open beside it; the page's clock is a made-up one. */
  async function opened(page: Page, request: APIRequestContext) {
    await reset(request, { now: NOON });
    await page.clock.install({ time: new Date(NOON) });
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, `/digest/${DAY}`);
    await expect(rows(page)).toHaveAttribute("data-day", DAY);
    const row = rows(page).locator('[data-part="worth"] a.drow').first();
    const id = (await row.getAttribute("data-item"))!;
    await row.click();
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toHaveCount(1);
    expect(await here(page)).toContain(`/digest/${DAY}`);
    return { id, row: rows(page).locator(`[data-item="${id}"]`) };
  }
  /** Delete, then the question's Delete: the deletion is on its way to the core. */
  async function press(page: Page, id: string) {
    const question = panel(page).getByRole("alertdialog");
    await panel(page).locator("button.btn.quiet.danger").click();
    await expect(question).toHaveCount(1);
    const sent = page.waitForRequest((r) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${id}`);
    await question.locator("button").first().click();
    await sent;
  }
  /** That day's digest is what is in front, without the item's row, and Deleted was said. */
  async function backAtTheDay(page: Page, id: string) {
    await expect(said(page)).toHaveText(DELETED);
    expect(await page.getByText(DELETED).count()).toBe(1);
    expect(await here(page)).toBe(`/digest/${DAY}`);
    await expect(rows(page)).toHaveAttribute("data-day", DAY);
    await expect(month(page).locator('[aria-current="true"]')).toHaveAttribute("data-day", DAY);
    // The digest is what was written that day: the item's line stays in it, said as deleted, and opens nothing.
    await expect(rows(page).locator(`a[data-item="${id}"]`)).toHaveCount(0);
    await expect(rows(page).locator(`span.drow.is-gone[data-item="${id}"]`)).toContainText("这一条已删除");
    await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-day", DAY);
  }

  test("the core's answer comes in time: that day's digest is in front again, not Today and not the latest digest; the item's line stays, said as deleted, and Deleted is said once", async ({ page, request }) => {
    const { id } = await opened(page, request);
    await press(page, id);
    await backAtTheDay(page, id);
  });

  test("the answer never comes, and the item, gone back to meanwhile, is no longer at the core: after twenty seconds that day's digest is in front again, the item's line stays, said as deleted, and Deleted is said once", async ({ page, request }) => {
    const { id, row } = await opened(page, request);
    // The core is asked and deletes the item; its answer is kept from the page.
    let done = () => {};
    const deletedAtCore = new Promise<void>((open) => (done = open));
    await page.route(new RegExp(`/v1/items/${id}$`), async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      await route.fetch();
      done();
    });
    await press(page, id);
    await deletedAtCore;
    // Away to the day's summary and back to the item: its read is answered by the core's own "no such item".
    await rows(page).locator('a.drow[data-row="summary"]').click();
    await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-day", DAY);
    await row.click();
    await page.clock.runFor(14_000);
    expect(await page.getByText(DELETED).count()).toBe(0);
    // A second at a time: a sentence goes by itself five seconds after it is said.
    for (let at = 14_000; at < 30_000 && !(await said(page).count()); at += 1000) {
      await page.clock.runFor(1000);
      await page.waitForTimeout(60);
    }
    await backAtTheDay(page, id);
  });
});
