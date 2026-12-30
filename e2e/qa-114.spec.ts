// QA #114: the daily digest's page counts the whole history, not the newest 60.
// From 761 px wide the history is the month in the list's column (web#350): a day with a digest is a link with a dot, and
// once the history has been read whole the month says how many digests there are and how many are not read
// (`data-digests`, `data-unread`); a read that failed is said under the month (`month-error`) and the month says no number.
// The digest that is open is the rows under the month, and beside them its summary with "Read. Good night" at the foot.
// Synthetic data only: the fake core's `/__test/digest-history` makes N digests of no content, one a day, and says which are
// unread. At 1440 × 900, in each language, in a session of its own. The real core (e1f578f) is the tester's check.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, dayAgo, resetAtNoon, signIn, state } from "./helpers";

test.skip(!FAKE, "relies on the fake's digest history hook");


const WORDS = {
  zh: { unread: "还没读", read: "读了", button: "读了，晚安", prevMonth: "上个月", nextMonth: "下个月", none: "还没有每日摘要。", failed: "哪天有每日摘要没读出来，日子照样能点。" },
  en: { unread: "Unread", read: "Read", button: "Read. Good night", prevMonth: "Previous month", nextMonth: "Next month", none: "No daily digest yet.", failed: "Couldn't load which days have a digest. You can still open any day." },
} as const;
type Lang = keyof typeof WORDS;

const panel = (page: Page) => page.getByTestId("panel");
const month = (page: Page) => page.getByTestId("digest-month");
/** The rows of the digest that is open, under the month. */
const rows = (page: Page) => page.getByTestId("digest-rows");
/** What the summary's row says: read or not. */
const readState = (page: Page) => rows(page).getByTestId("digest-read-state");
/** The chosen day of the month on the page. It is there only while its own month is the one on the page. */
const current = (page: Page) => month(page).locator('a.dcal-day[aria-current="true"]');
const monthError = (page: Page) => page.getByTestId("month-error");
/** The whole history as the month says it: how many digests, how many of them not read. */
async function totals(page: Page, digests: number, unread: number) {
  await expect(month(page)).toHaveAttribute("data-digests", String(digests));
  await expect(month(page)).toHaveAttribute("data-unread", String(unread));
}
/** The month says no number: the history is not read, or its read failed. */
const noTotals = (page: Page) => expect(month(page)).not.toHaveAttribute("data-digests", /.*/);
/** The day's link in the month, after the month is turned to the one the day is in (turning asks the core nothing). */
async function dot(page: Page, lang: Lang, day: string): Promise<Locator> {
  const want = day.slice(0, 7);
  for (let turns = 0; turns < 12; turns++) {
    const at = (await month(page).getAttribute("data-month"))!;
    if (at === want) break;
    await month(page).getByRole("button", { name: at > want ? WORDS[lang].prevMonth : WORDS[lang].nextMonth, exact: true }).click();
    await expect(month(page)).not.toHaveAttribute("data-month", at);
  }
  await expect(month(page)).toHaveAttribute("data-month", want);
  return month(page).locator(`a.dcal-day[data-day="${day}"]`);
}
/** The digest of this day is the open one: the rows are its rows, and its day is the chosen one of its month, and only it. */
async function isOpen(page: Page, lang: Lang, day: string) {
  await expect(rows(page)).toHaveAttribute("data-day", day);
  await dot(page, lang, day);
  await expect(current(page)).toHaveCount(1);
  await expect(current(page)).toHaveAttribute("data-day", day);
}

/** The account has `total` digests now (one a day, yesterday back); the request log starts again. The device stays signed in. */
async function changeHistory(request: APIRequestContext, total: number, unread: "oldest" | "none" | "newest" = "oldest") {
  expect((await request.post("/__test/digest-history", { data: { total, unread } })).ok()).toBe(true);
}
/**
 * A new account in this language, with `total` digests. (A reset signs every device out: do it before signing in.)
 * The fake and the browser stand at one fixed minute (`resetAtNoon`, web#464): the days here (`dayAgo`) are counted from it.
 */
async function history(request: APIRequestContext, page: Page, lang: Lang, total: number, unread: "oldest" | "none" | "newest" = "oldest") {
  await resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {});
  await changeHistory(request, total, unread);
}
/** The reads of the history the page made (the digest entry's own dot asks for one digest, `limit=1`). */
const listRequests = async (request: APIRequestContext) =>
  ((await state(request)).digest_list_requests as { limit: string | null; cursor: string | null }[]).filter((r) => r.limit === "100");

/**
 * The order in which the answers of one refresh come back (QA #114, the refresh counter-example). `hold("detail")` keeps the
 * answer to the open digest back, `hold("list")` the history's pages, until `release()`. The history's pages are counted from
 * the page's first: the first `allowed` pass, every further one is answered 503. So a read that the refresh did not need is a
 * request log that is too long and a load error under the month, as it was in QA's run (the sixth request failed).
 */
async function controlOrder(page: Page, day: string, allowed: number) {
  let holding: "list" | "detail" | null = null;
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  let lists = 0;
  await page.route(/\/v1\/digests\?.*limit=100/, async (route) => {
    lists++;
    if (lists > allowed) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "" } }) });
    if (holding === "list") await gate;
    await route.continue();
  });
  await page.route(new RegExp(`/v1/digests/${day}(\\?.*)?$`), async (route) => {
    if (holding === "detail") await gate;
    await route.continue();
  });
  return {
    hold: (what: "list" | "detail") => void (holding = what),
    release: () => {
      holding = null;
      open();
    },
    /** How many list requests the page has made, passed or not. */
    lists: () => lists,
  };
}
/** What the service worker sends when a notification arrives while the page is open: the app's ordinary refresh. */
const refreshApp = (page: Page) => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
const kept = (page: Page) => page.evaluate(() => (window as unknown as { __kept?: number }).__kept);

test.describe("QA #114 at 1440 × 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "the month and what is beside the rows are for wide screens");

  for (const lang of ["zh", "en"] as const) {
    const w = WORDS[lang];
    test.describe(`in ${lang === "zh" ? "Chinese" : "English"}`, () => {
      // The browser speaks the account's language: a browser in another one makes the app mount again when it signs in
      // (the language changes), which would ask for the list twice for a reason that has nothing to do with this.
      test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

      test("61 digests, only the oldest unread: 61 and 1; the oldest opens from its day in the month and from the earlier day's link, and reading it makes 61 and 0 with no reload", async ({ page, request }) => {
        await history(request, page, lang, 61);
        await signIn(page, "/digest");
        await totals(page, 61, 1);
        // The open one, the latest, is the chosen day, and only it; it is read.
        await isOpen(page, lang, dayAgo(1));
        await expect(current(page)).toHaveAttribute("data-read", "true");
        await expect(readState(page)).toHaveText(w.read);
        // One request: the page is the largest the contract allows, and the history is shorter.
        expect(await listRequests(request)).toEqual([{ limit: "100", cursor: null }]);

        // The oldest is in the month it belongs to, the first the month can be turned back to, and it is the one not read.
        const oldest = dayAgo(61);
        const oldestDot = await dot(page, lang, oldest);
        await expect(month(page).getByRole("button", { name: w.prevMonth, exact: true })).toBeDisabled();
        await expect(oldestDot).toHaveAttribute("data-read", "false");
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(1);
        await expect(month(page).locator("a.dcal-day[data-read]").first()).toHaveAttribute("data-day", oldest);
        // Turned away from the open one's month, no day is the chosen one.
        if (oldest.slice(0, 7) !== dayAgo(1).slice(0, 7)) await expect(current(page)).toHaveCount(0);

        // From its day in the month.
        await oldestDot.click();
        await expect(page).toHaveURL(new RegExp(`/digest/${oldest}$`));
        await expect(readState(page)).toHaveText(w.unread);
        await isOpen(page, lang, oldest);
        await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-day", oldest);
        // Opening another digest from the month does not read the history again.
        expect(await listRequests(request)).toHaveLength(1);

        // From the link to the earlier day, from the one next to it.
        await page.goto(`/digest/${dayAgo(60)}`);
        await totals(page, 61, 1);
        await isOpen(page, lang, dayAgo(60));
        await expect(page.getByTestId("day-prev")).toHaveAttribute("href", `/digest/${oldest}`);
        await page.getByTestId("day-prev").click();
        await expect(page).toHaveURL(new RegExp(`/digest/${oldest}$`));
        await expect(readState(page)).toHaveText(w.unread);
        await isOpen(page, lang, oldest);
        // There is no earlier day than the oldest.
        await expect(page.getByTestId("day-prev")).toHaveAttribute("aria-disabled", "true");
        // The reload of the page was one read; the link to the earlier day none.
        await page.waitForTimeout(300);
        expect(await listRequests(request)).toHaveLength(2);

        // Read, good night: the month and the rows follow with no reload.
        await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
        await panel(page).getByRole("button", { name: w.button }).click();
        await totals(page, 61, 0);
        await expect(current(page)).toHaveAttribute("data-day", oldest);
        await expect(current(page)).toHaveAttribute("data-read", "true");
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(0);
        await expect(readState(page)).toHaveText(w.read);
        await expect(panel(page).getByTestId("digest-read-done")).toBeVisible();
        await expect(panel(page).getByRole("button", { name: w.button })).toHaveCount(0);
        expect(await kept(page)).toBe(1);
        // Reading it asked for the history once more, and only once.
        await page.waitForTimeout(500);
        expect(await listRequests(request)).toHaveLength(3);
      });

      test("60 digests: all read is 60 and 0, only the 60th unread is 60 and 1, one list request each", async ({ page, request }) => {
        await history(request, page, lang, 60, "none");
        await signIn(page, "/digest");
        await totals(page, 60, 0);
        expect(await listRequests(request)).toHaveLength(1);

        await changeHistory(request, 60, "oldest");
        await page.goto("/digest");
        await totals(page, 60, 1);
        await expect(await dot(page, lang, dayAgo(60))).toHaveAttribute("data-read", "false");
        await expect(month(page).locator("a.dcal-day[data-read]").first()).toHaveAttribute("data-day", dayAgo(60));
        expect(await listRequests(request)).toHaveLength(1);
      });

      test("100 digests are one request; 101, with the 101st unread, are two, 101 and 1, and the 101st is a day of its month", async ({ page, request }) => {
        await history(request, page, lang, 100);
        await signIn(page, "/digest");
        await totals(page, 100, 1);
        expect(await listRequests(request)).toEqual([{ limit: "100", cursor: null }]);

        await changeHistory(request, 101);
        await page.goto("/digest");
        await totals(page, 101, 1);
        await expect(current(page)).toHaveCount(1);
        // The 101st, from the second page: the month can be turned back to its month and no farther, and it is not read.
        const last = await dot(page, lang, dayAgo(101));
        await expect(last).toHaveAttribute("data-read", "false");
        await expect(month(page).locator("a.dcal-day[data-read]").first()).toHaveAttribute("data-day", dayAgo(101));
        await expect(month(page).getByRole("button", { name: w.prevMonth, exact: true })).toBeDisabled();
        // The second request is the first one's next page.
        expect(await listRequests(request)).toEqual([
          { limit: "100", cursor: null },
          { limit: "100", cursor: "100" },
        ]);
        // How long it took is recorded, not judged (#60 tracks speed).
        const took = await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => /\/v1\/digests\?.*limit=100/.test(e.name)).map((e) => Math.round(e.duration)));
        test.info().annotations.push({ type: "101 digests", description: `${took.length} list requests in the load of the page: ${took.join(" ms, ")} ms (fake core, no network)` });
      });

      test("no digests: the sentence it always had, under the month and beside it; the month has no day with a digest and says 0 and 0", async ({ page, request }) => {
        await history(request, page, lang, 0);
        await signIn(page, "/digest");
        await expect(rows(page).getByTestId("digest-none-short")).toHaveText(w.none);
        await expect(panel(page).getByTestId("panel-none")).toHaveAttribute("data-why", "all");
        // Beside it the same sentence, in large type over what a digest will be (ticket 904).
        await expect(panel(page).getByTestId("digest-none")).toHaveText(w.none);
        // The history was read whole and is empty: that is a number (none), not a number that is missing.
        await totals(page, 0, 0);
        await expect(month(page).locator("a.dcal-day[data-read]")).toHaveCount(0);
        await expect(rows(page).locator(".drow")).toHaveCount(0);
        await expect(monthError(page)).toHaveCount(0);
        expect(await listRequests(request)).toHaveLength(1);
      });

      // QA's counter-example on 499bc41: the data changes in the same session, with no reload of the page. The rows (one digest) and
      // the month (all of them) must say the same thing about the digest that is open.
      test("a newer digest arrives in the same session and the app goes back to /digest with no reload: rows and month agree, 102 and 1, only the new one is open, one more read of the history", async ({ page, request }) => {
        await history(request, page, lang, 101, "none");
        await signIn(page, `/digest/${dayAgo(60)}`);
        await totals(page, 101, 0);
        await isOpen(page, lang, dayAgo(60));
        expect(await listRequests(request)).toHaveLength(2);

        // Today's digest is written, unread. The page is not reloaded.
        const today = dayAgo(0);
        expect((await request.post("/__test/digest-today")).ok()).toBe(true);
        await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
        await page.locator('nav a[href="/digest"]').click();
        await expect(page).toHaveURL(/\/digest$/);
        await expect(rows(page)).toHaveAttribute("data-day", today);
        await expect(readState(page)).toHaveText(w.unread);

        // The month says what the rows say.
        await totals(page, 102, 1);
        await isOpen(page, lang, today);
        await expect(current(page)).toHaveAttribute("data-read", "false");
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(1);
        // The day before it is the one that was the newest, read.
        await expect(page.getByTestId("day-prev")).toHaveAttribute("href", `/digest/${dayAgo(1)}`);
        await expect(page.getByTestId("day-next")).toHaveAttribute("aria-disabled", "true");
        expect(await kept(page)).toBe(1);
        // The history was read again once (two pages of it), not once for every thing the page did.
        await page.waitForTimeout(500);
        expect(await listRequests(request)).toHaveLength(4);

        // Reading it: both numbers follow with one more read of the history, and the open one is still only the new one.
        await panel(page).getByRole("button", { name: w.button }).click();
        await totals(page, 102, 0);
        await expect(readState(page)).toHaveText(w.read);
        await expect(panel(page).getByTestId("digest-read-done")).toBeVisible();
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(0);
        await isOpen(page, lang, today);
        await expect(current(page)).toHaveAttribute("data-read", "true");
        await page.waitForTimeout(500);
        expect(await listRequests(request)).toHaveLength(6);
        expect(await kept(page)).toBe(1);
      });

      test("the open digest was changed elsewhere (the newest is unread, the history in this page says the oldest is): going back to /digest with no reload, the month says what the rows say", async ({ page, request }) => {
        await history(request, page, lang, 61, "oldest");
        await signIn(page, `/digest/${dayAgo(30)}`);
        await totals(page, 61, 1);
        await expect(await dot(page, lang, dayAgo(61))).toHaveAttribute("data-read", "false");
        await expect(await dot(page, lang, dayAgo(1))).toHaveAttribute("data-read", "true");
        expect(await listRequests(request)).toHaveLength(1);

        await changeHistory(request, 61, "newest");
        await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
        await page.locator('nav a[href="/digest"]').click();
        await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
        await expect(readState(page)).toHaveText(w.unread);
        // Still one unread of 61, and it is the newest now: the oldest is read, which only a history read again says.
        await totals(page, 61, 1);
        await expect(await dot(page, lang, dayAgo(61))).toHaveAttribute("data-read", "true");
        await isOpen(page, lang, dayAgo(1));
        await expect(current(page)).toHaveAttribute("data-read", "false");
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(1);
        expect(await kept(page)).toBe(1);
        await page.waitForTimeout(500);
        // The hook above started the log again: this one read is the whole history asked for once more.
        expect(await listRequests(request)).toHaveLength(1);
      });

      test("the history read that follows a newer digest fails on its second page: the load error and no count, never the first page's; reading the digest then shows 102 and 0", async ({ page, request }) => {
        await history(request, page, lang, 101, "none");
        await signIn(page, `/digest/${dayAgo(60)}`);
        await totals(page, 101, 0);
        expect((await request.post("/__test/digest-today")).ok()).toBe(true);
        const second = /\/v1\/digests\?.*cursor=/;
        await page.route(second, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "" } }) }));
        await page.locator('nav a[href="/digest"]').click();
        await expect(rows(page)).toHaveAttribute("data-day", dayAgo(0));
        await expect(monthError(page)).toHaveText(w.failed);
        await expect(monthError(page)).toHaveAttribute("role", "alert");
        await noTotals(page);
        // No dot of the first page: the only day with one is the open digest's own, which the digest itself says.
        await expect(month(page).locator(`a.dcal-day[data-read]:not([data-day="${dayAgo(0)}"])`)).toHaveCount(0);

        // The page answers again; the next thing the page changes (reading this digest) asks for the history again.
        await page.unroute(second);
        await panel(page).getByRole("button", { name: w.button }).click();
        await totals(page, 102, 0);
        await expect(monthError(page)).toHaveCount(0);
        await isOpen(page, lang, dayAgo(0));
      });

      // QA's counter-example on f3b6acc: the open digest (unread) is read on another device and the app refreshes once, in the ordinary way.
      // The history of that refresh is let through whole, the digest of that refresh later. The history of this refresh was compared with the
      // digest of the one before (still unread on the page), found "disagreeing", and read again; that read, the page's third (the sixth
      // with 101 digests), failed, the digest then answered "read", and there was a load error and no count. Only this refresh's digest says
      // what this refresh's history is to say, so nothing is compared before it has answered, and when it has, the two agree and nothing is read.
      for (const total of [61, 101]) {
        const pages = total > 100 ? 2 : 1;
        test(`${total} digests, the open one read elsewhere, one ordinary refresh, its history answered before its digest: no extra read of the history, ${total} and 0, no load error, only the open one marked`, async ({ page, request }) => {
          await history(request, page, lang, total, "oldest");
          const oldest = dayAgo(total);
          const order = await controlOrder(page, oldest, 2 * pages);
          await signIn(page, `/digest/${oldest}`);
          await totals(page, total, 1);
          await isOpen(page, lang, oldest);
          await expect(readState(page)).toHaveText(w.unread);
          expect(await listRequests(request)).toHaveLength(pages);

          // Read on another device: the page knows nothing of it. (The hook starts the request log again.)
          await changeHistory(request, total, "none");
          await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
          order.hold("detail");
          await refreshApp(page);
          // This refresh's history is whole; this refresh's digest has not answered, the rows still say what they said.
          await expect.poll(() => order.lists()).toBe(2 * pages);
          await page.waitForTimeout(500);
          await expect(readState(page)).toHaveText(w.unread);
          // The month says what this refresh's history says, of the open day too: what the rows still hold was read
          // for the refresh before, and does not go over a later history (`DigestDesk`).
          await totals(page, total, 0);
          await expect(current(page)).toHaveAttribute("data-read", "true");
          // Nothing was read for the sake of a comparison with the page of the refresh before: the first read and this refresh's.
          // (`lists()` counts every request the page made, also the ones answered 503, which the fake's own log never sees.)
          expect(order.lists()).toBe(2 * pages);
          expect(await listRequests(request)).toHaveLength(pages);
          await expect(monthError(page)).toHaveCount(0);

          // Its digest answers: read. Both say the same, and nothing more is asked.
          order.release();
          await expect(readState(page)).toHaveText(w.read);
          await totals(page, total, 0);
          await expect(panel(page).getByTestId("digest-read-done")).toBeVisible();
          await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(0);
          await expect(monthError(page)).toHaveCount(0);
          await isOpen(page, lang, oldest);
          await expect(current(page)).toHaveAttribute("data-read", "true");
          await page.waitForTimeout(500);
          expect(await listRequests(request)).toHaveLength(pages);
          // The page's own count of what it asked: the first read, the refresh's, and no other.
          expect(order.lists()).toBe(2 * pages);
          expect(await kept(page)).toBe(1);
        });
      }

      test("101 digests, the same refresh the other way round (its digest answers first, its history later): still no extra read, and the month has its numbers when its history answers", async ({ page, request }) => {
        await history(request, page, lang, 101, "oldest");
        const oldest = dayAgo(101);
        const order = await controlOrder(page, oldest, 4);
        await signIn(page, `/digest/${oldest}`);
        await totals(page, 101, 1);
        await expect(readState(page)).toHaveText(w.unread);

        await changeHistory(request, 101, "none");
        await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
        order.hold("list");
        await refreshApp(page);
        // The digest of this refresh says read. The month still has the history of the refresh before (101), and of the open
        // day it says what the digest says of itself, so nothing is left unread; the history of this refresh has not answered.
        await expect(readState(page)).toHaveText(w.read);
        await page.waitForTimeout(500);
        await totals(page, 101, 0);
        await expect(current(page)).toHaveAttribute("data-read", "true");
        expect(await listRequests(request)).toHaveLength(0);
        await expect(monthError(page)).toHaveCount(0);

        order.release();
        await expect.poll(() => listRequests(request).then((all) => all.length)).toBe(2);
        await totals(page, 101, 0);
        await expect(month(page).locator('a.dcal-day[data-read="false"]')).toHaveCount(0);
        await isOpen(page, lang, oldest);
        await page.waitForTimeout(500);
        expect(await listRequests(request)).toHaveLength(2);
        expect(order.lists()).toBe(4);
        await expect(monthError(page)).toHaveCount(0);
        expect(await kept(page)).toBe(1);
      });

      // What the check is for: when this refresh's digest and this refresh's history really disagree, the history is read once more.
      test("this refresh's digest and this refresh's history really disagree (a newer digest was written between the two): the history is read once more, 62 and 1, the open one marked", async ({ page, request }) => {
        await history(request, page, lang, 61, "none");
        await signIn(page, "/digest");
        await totals(page, 61, 0);
        await isOpen(page, lang, dayAgo(1));
        expect(await listRequests(request)).toHaveLength(1);

        // A newer digest is written and the app refreshes. The digest of that refresh is today's; the first read of the history of
        // that refresh is answered as it was before today's digest was written (the two requests were answered a moment apart).
        const today = dayAgo(0);
        expect((await request.post("/__test/digest-today")).ok()).toBe(true);
        await page.evaluate(() => ((window as unknown as { __kept: number }).__kept = 1));
        let stale = true;
        await page.route(/\/v1\/digests\?.*limit=100/, async (route) => {
          if (!stale) return route.continue();
          stale = false;
          const body = await (await route.fetch()).json();
          await route.fulfill({ json: { ...body, digests: body.digests.filter((d: { day: string }) => d.day !== today) } });
        });
        await refreshApp(page);
        await expect(rows(page)).toHaveAttribute("data-day", today);
        await totals(page, 62, 1);
        await isOpen(page, lang, today);
        await expect(current(page)).toHaveAttribute("data-read", "false");
        await page.waitForTimeout(500);
        // The first load, this refresh's read, and the one more for the disagreement: three, not a fourth. (The month counts the
        // open digest's own day whether the history has it or not, so it is this number that says the history was read again.)
        expect(await listRequests(request)).toHaveLength(3);
        expect(await kept(page)).toBe(1);
      });

      test("going from one day to another in the month reads the history no more than once", async ({ page, request }) => {
        await history(request, page, lang, 61, "none");
        await signIn(page, "/digest");
        await totals(page, 61, 0);
        for (const n of [2, 10, 61]) {
          await (await dot(page, lang, dayAgo(n))).click();
          await expect(page).toHaveURL(new RegExp(`/digest/${dayAgo(n)}$`));
          await isOpen(page, lang, dayAgo(n));
        }
        await page.locator('nav a[href="/digest"]').click();
        await isOpen(page, lang, dayAgo(1));
        await totals(page, 61, 0);
        await page.waitForTimeout(500);
        expect(await listRequests(request)).toHaveLength(1);
      });

      test("the second page fails with a 5xx: the load error, never a count of the first page; a reload with the page answering shows 101 and 1", async ({ page, request }) => {
        await history(request, page, lang, 101);
        // Every number of digests the month ever said on the page, from the first paint.
        await page.addInitScript(() => {
          const seen: string[] = [];
          (window as unknown as { __counts: string[] }).__counts = seen;
          const look = () => {
            const said = document.querySelector('[data-testid="digest-month"]')?.getAttribute("data-digests");
            if (said != null) seen.push(said);
          };
          new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
        });
        const second = /\/v1\/digests\?.*cursor=/;
        await page.route(second, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "" } }) }));
        await signIn(page, "/digest");
        // The digest itself, the rows and what is beside them, is fine; under the month is what failed.
        await expect(rows(page)).toHaveAttribute("data-day", dayAgo(1));
        await expect(panel(page).getByTestId("digest-beside")).toHaveAttribute("data-day", dayAgo(1));
        await expect(monthError(page)).toHaveText(w.failed);
        await expect(monthError(page)).toHaveAttribute("role", "alert");
        await noTotals(page);
        await expect(month(page).locator(`a.dcal-day[data-read]:not([data-day="${dayAgo(1)}"])`)).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as { __counts: string[] }).__counts)).toEqual([]);

        await page.unroute(second);
        await page.reload();
        await totals(page, 101, 1);
        await expect(monthError(page)).toHaveCount(0);
        await expect(await dot(page, lang, dayAgo(101))).toHaveAttribute("data-read", "false");
      });
    });
  }
});
