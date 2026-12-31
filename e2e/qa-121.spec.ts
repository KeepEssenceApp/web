// QA #121: what the page shows, and what can be pressed on it, while the core has not answered yet.
//   1. The daily digest of another day: the day that was left is not shown under the new address, nothing of it can be
//      pressed (no read is written for it), and an answer that comes late for a day already left changes nothing. The same
//      day asked again (a refresh) keeps what it shows, as before.
//      The page is two pages by width (web#350), and the group is written twice:
//        - to 760 px (the phone): one article, with "Earlier digest" and "Later digest" at its foot;
//        - from 761 px (the wide screen): a month, the day between "Previous day" and "Next day", and the day's rows in
//          the list's column; beside them the summary with "Read. Good night". What must not stay from the day that
//          was left is there the rows and what is beside them; the month and the two ways are not of one day and stay.
//   2. "Kept for" and "Given to" on an item: the value just chosen shows at once, with "Saving…"; the answer needs no
//      reload; a refusal brings the old value back and is said; one request for one change.
// Synthetic data only (the fake core's seed). The answers are the fake's own: a test holds one back (`route.fetch()` when the
// page asks, `route.fulfill()` when the test lets it go), so the page gets what was true when it asked. Both languages, the
// wide screen and the phone.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, credentialOf, dayAgo, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

// The seed has a digest for each of the last five days; only yesterday's is unread. The days are counted from the minute
// every case's reset puts the fake and the browser at (`resetAtNoon`, web#464), not from the real clock: read when this
// file was loaded, as they were, they were a day behind the fake's for a case whose reset fell after midnight in Shanghai.

const WORDS = {
  zh: { loading: "正在读取…", older: "更早的一份", newer: "更新的一份", button: "读了，晚安", unread: "还没读", read: "读了", done: "这份每日摘要你读过了。", saving: "正在保存…", days: (n: number) => `${n} 天`, never: "收藏（不过期）", failed: /出错了/, kept: (n: number) => new RegExp(`^保留 ${n} 天，到 .+ 删除。$`), given: /^交给 阿读。/ },
  en: { loading: "Loading…", older: "Earlier digest", newer: "Later digest", button: "Read. Good night", unread: "Unread", read: "Read", done: "You have read this daily digest.", saving: "Saving the change…", days: (n: number) => `${n} days`, never: "Never delete", failed: /Something went wrong/, kept: (n: number) => new RegExp(`^Kept for ${n} days, until .+\\.$`), given: /^Given to 阿读\./ },
} as const;

const digestPage = (page: Page) => page.locator(".page.digest");
const article = (page: Page) => digestPage(page).locator("article[data-day]");
const settle = (page: Page) => page.waitForTimeout(400);

/**
 * Holds the answers to the reads of one day's digest back from the page until `release()`. The core has answered each one
 * when the page asked; `asked()` is how many reads of that day the page has made.
 */
async function holdDigest(page: Page, day: string) {
  let holding = true;
  let asked = 0;
  const kept: (() => Promise<void>)[] = [];
  await page.route(new RegExp(`/v1/digests/${day}$`), async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    asked++;
    if (!holding) return route.continue();
    const response = await route.fetch();
    kept.push(() => route.fulfill({ response }));
  });
  return {
    asked: () => asked,
    kept: () => kept.length,
    release: async () => {
      holding = false;
      for (const give of kept.splice(0)) await give();
    },
  };
}

/**
 * Every state the digest page went through from now on, in order: the address, what is in the place of the article (a
 * day's article, the loading sentence, or something else), and whether "Read. Good night" is there. A state that lasts
 * one frame is in the list too.
 */
async function watch(page: Page, button: string) {
  await page.evaluate((label) => {
    const seen: string[] = [];
    const note = () => {
      const scope = document.querySelector(".page.digest");
      const a = scope?.querySelector("article[data-day]");
      const what = a ? a.getAttribute("data-day") : scope?.querySelector('[aria-busy="true"]') ? "loading" : "other";
      const press = [...(scope?.querySelectorAll("button") ?? [])].some((b) => b.textContent?.trim() === label);
      const now = `${location.pathname}|${what}|${press ? "button" : "-"}`;
      if (seen[seen.length - 1] !== now) seen.push(now);
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    note();
    (window as unknown as { __seen: string[]; __note: () => void }).__seen = seen;
    (window as unknown as { __note: () => void }).__note = note;
  }, button);
}
/** The states so far. The state of this moment is noted first: a change of address alone is not a change of the page. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __seen: string[]; __note: () => void };
    w.__note();
    return [...w.__seen];
  });
/** No state showed the article of a day under the address of another day (`latest`: the day `/digest` leads to). */
function expectNoOtherDay(states: string[], latest: string) {
  for (const s of states) {
    const [path, what] = s.split("|");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(what)) continue;
    expect(path === "/digest" ? latest : path.replace("/digest/", ""), `the page showed ${s}`).toBe(what);
  }
}
/** What the service worker sends when a notification arrives while the page is open: the app's ordinary refresh. */
const refreshApp = (page: Page) => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
/** The page was not loaded again since `mark()`. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { __kept?: number }).__kept = 1));
const stillMarked = (page: Page) => page.evaluate(() => (window as unknown as { __kept?: number }).__kept === 1);
/** The requests that mark a digest read, by day. */
function readWrites(page: Page) {
  const days: string[] = [];
  page.on("request", (r) => {
    const m = /\/v1\/digests\/([^/]+)\/read$/.exec(new URL(r.url()).pathname);
    if (m && r.method() === "POST") days.push(m[1]);
  });
  return days;
}
/** What the core has for a digest, asked apart from the page. */
async function coreDigest(page: Page, day: string): Promise<{ day: string; read: boolean }> {
  const res = await page.request.get(`/v1/digests/${day}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  expect(res.ok()).toBe(true);
  return res.json();
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  const D1 = dayAgo(1);
  const D2 = dayAgo(2);
  const D3 = dayAgo(3);

  test.describe(`QA #121 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language: in another one the app mounts again when it signs in.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request, page }) => resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {}));

    test.describe("the daily digest of another day", () => {
      // To 760 px wide: the digest is one article. From 761 it is the group after this one.
      test.beforeEach(({ isMobile }) => test.skip(!isMobile, "the one-page digest is the phone's; the wide screen has the group below"));

      test("twice to the earlier day: until the day asked for answers, the day that was left is not on the page; then the article and the address say the same day", async ({ page }) => {
        await signIn(page, "/digest");
        await expect(article(page)).toHaveAttribute("data-day", D1);
        await mark(page);
        await watch(page, w.button);

        for (const [from, to] of [[D1, D2], [D2, D3]]) {
          const held = await holdDigest(page, to);
          await page.getByRole("link", { name: new RegExp(w.older) }).click();
          await expect(page).toHaveURL(new RegExp(`/digest/${to}$`));
          await expect.poll(held.kept).toBe(1);
          // The core has answered and the page has not been given the answer: nothing of the day that was left is shown.
          await expect(article(page)).toHaveCount(0);
          await expect(digestPage(page).locator('[aria-busy="true"]')).toHaveText(w.loading);
          await expect(digestPage(page)).not.toContainText(w.button);
          // It stays so for as long as the answer takes.
          await settle(page);
          await expect(article(page)).toHaveCount(0);
          await expect(page.locator(`article[data-day="${from}"]`)).toHaveCount(0);

          await held.release();
          await expect(article(page)).toHaveAttribute("data-day", to);
          await expect(page).toHaveURL(new RegExp(`/digest/${to}$`));
          expect(held.asked()).toBe(1);
        }
        expectNoOtherDay(await seen(page), D1);
        expect(await stillMarked(page)).toBe(true);
      });

      test("an answer that comes late, for a day already left, changes nothing: back to the day before and on to the one before that, the first answer let go after the second", async ({ page }) => {
        // Three days in the browser's history, by the page's own links.
        await signIn(page, `/digest/${D3}`);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await page.getByRole("link", { name: new RegExp(w.newer) }).click();
        await expect(article(page)).toHaveAttribute("data-day", D2);
        await page.getByRole("link", { name: new RegExp(w.newer) }).click();
        await expect(article(page)).toHaveAttribute("data-day", D1);
        await mark(page);
        await watch(page, w.button);

        const held = await holdDigest(page, D2);
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`/digest/${D2}$`));
        await expect.poll(held.kept).toBe(1);
        await expect(article(page)).toHaveCount(0);
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`/digest/${D3}$`));
        await expect(article(page)).toHaveAttribute("data-day", D3);

        // The answer for the day that was left arrives now.
        const late = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/digests/${D2}`);
        await held.release();
        await late;
        await settle(page);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await expect(page).toHaveURL(new RegExp(`/digest/${D3}$`));
        const states = await seen(page);
        expectNoOtherDay(states, D1);
        // The day whose answer was late was never shown: not under its own address either.
        expect(states.filter((s) => s.split("|")[1] === D2)).toEqual([]);
        expect(await stillMarked(page)).toBe(true);
      });

      test("the same day asked again (a refresh) keeps its article until the answer, and asks once", async ({ page }) => {
        await signIn(page, `/digest/${D3}`);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await watch(page, w.button);
        const held = await holdDigest(page, D3);
        await refreshApp(page);
        await expect.poll(held.kept).toBe(1);
        await settle(page);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await held.release();
        await settle(page);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        expect(held.asked()).toBe(1);
        // The article was there the whole time: the page never went to the loading sentence.
        expect(await seen(page)).toEqual([`/digest/${D3}|${D3}|-`]);
      });

      test("while the day asked for has not answered, nothing of the day that was left can be pressed: no read is written for it, and it is still unread when it is opened again", async ({ page }) => {
        await signIn(page, "/digest");
        await expect(article(page)).toHaveAttribute("data-day", D1);
        await expect(article(page).locator("header .state")).toHaveText(w.unread);
        const button = page.getByRole("button", { name: w.button });
        await expect(button).toBeVisible();
        const was = (await button.boundingBox())!;
        const writes = readWrites(page);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });
        expect(await coreDigest(page, D2)).toMatchObject({ day: D2, read: true });

        const held = await holdDigest(page, D2);
        await page.getByRole("link", { name: new RegExp(w.older) }).click();
        await expect(page).toHaveURL(new RegExp(`/digest/${D2}$`));
        await expect.poll(held.kept).toBe(1);
        // What QA did on 6e2a6b04: press "Read. Good night" on the screen that is up while the answer is held back, if it is
        // there. Then where the button was, and with the keyboard.
        if (await button.count()) await button.first().click();
        await page.mouse.click(was.x + was.width / 2, was.y + was.height / 2);
        await page.keyboard.press("Enter");
        await settle(page);
        expect(writes).toEqual([]);
        await expect(button).toHaveCount(0);
        await expect(article(page)).toHaveCount(0);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });

        // The day asked for answers: it is the one that was read before, and it has no such button.
        await held.release();
        await expect(article(page)).toHaveAttribute("data-day", D2);
        await expect(page.getByTestId("digest-read-done")).toHaveText(w.done);
        await expect(button).toHaveCount(0);
        expect(writes).toEqual([]);

        // The day that was left, opened again: still unread, on the page and in the core.
        await page.getByRole("link", { name: new RegExp(w.newer) }).click();
        await expect(article(page)).toHaveAttribute("data-day", D1);
        await expect(article(page).locator("header .state")).toHaveText(w.unread);
        await expect(button).toBeVisible();
        expect(writes).toEqual([]);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });

        // The same button on the day it belongs to still writes, once, for that day (and these counts would have seen it).
        await button.click();
        await expect(page.getByTestId("digest-read-done")).toHaveText(w.done);
        expect(writes).toEqual([D1]);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: true });
      });

      test("paging with the keyboard goes on: the link of the same direction has the keyboard on the day it led to", async ({ page }) => {
        await signIn(page, "/digest");
        await expect(article(page)).toHaveAttribute("data-day", D1);
        await page.getByRole("link", { name: new RegExp(w.older) }).focus();
        await page.keyboard.press("Enter");
        await expect(article(page)).toHaveAttribute("data-day", D2);
        await expect(article(page).locator('nav.pager a[rel="prev"]')).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await expect(article(page).locator('nav.pager a[rel="prev"]')).toBeFocused();
      });
    });

    test.describe("the daily digest of another day, from 761 px wide", () => {
      test.beforeEach(({ isMobile }) => test.skip(isMobile, "the month, the rows and what is beside them are the wide screen's"));

      const month = (page: Page) => page.getByTestId("digest-month");
      const chosen = (page: Page) => month(page).locator('a.dcal-day[aria-current="true"]');
      const rows = (page: Page) => page.getByTestId("digest-rows");
      const panel = (page: Page) => page.getByTestId("panel");
      const beside = (page: Page) => page.getByTestId("digest-beside");
      const prev = (page: Page) => page.getByTestId("day-prev");
      const next = (page: Page) => page.getByTestId("day-next");
      const button = (page: Page) => page.getByRole("button", { name: w.button });
      const at = (day: string) => new RegExp(`/digest/${day}$`);

      /** The day's digest is on the page: its rows in the list's column, its summary beside them, its day chosen in the month. */
      async function expectDay(page: Page, day: string) {
        await expect(rows(page)).toHaveAttribute("data-day", day);
        await expect(rows(page).locator('a.drow[data-row="summary"]')).toHaveCount(1);
        await expect(beside(page)).toHaveAttribute("data-day", day);
        await expect(beside(page)).toHaveAttribute("data-shows", "summary");
        await expect(chosen(page)).toHaveCount(1);
        await expect(chosen(page)).toHaveAttribute("data-day", day);
      }
      /**
       * The day in the address has not answered: no day's rows and nothing of a day beside them, only the loading sentence
       * in both places, and no "Read. Good night" anywhere. The month already has the day asked for as the chosen one.
       */
      async function expectWaiting(page: Page, day: string) {
        await expect(rows(page)).not.toHaveAttribute("data-day", /./);
        await expect(rows(page).locator(".drow")).toHaveCount(0);
        await expect(rows(page).locator('[aria-busy="true"]')).toHaveText(w.loading);
        await expect(beside(page)).toHaveCount(0);
        await expect(panel(page).getByTestId("panel-none")).toHaveAttribute("data-why", "wait");
        await expect(panel(page).getByTestId("panel-none")).toHaveText(w.loading);
        await expect(panel(page).locator("[data-day], .digest-summary, .digest-question")).toHaveCount(0);
        await expect(button(page)).toHaveCount(0);
        await expect(page.getByTestId("digest-read-done")).toHaveCount(0);
        await expect(chosen(page)).toHaveAttribute("data-day", day);
      }
      /** A day pressed in the month; the month is turned to the day's first when it is another one (a run early in a month). */
      async function pressDay(page: Page, day: string) {
        for (let i = 0; i < 3 && (await month(page).getAttribute("data-month"))! > day.slice(0, 7); i++) await month(page).locator(".dcal-turn").first().click();
        await month(page).locator(`a.dcal-day[data-day="${day}"]`).click();
      }
      /**
       * Every state the page went through from now on, in order: the address | the day of the rows in the list's column
       * (or "loading", or "stray": rows with no day said; or "other") | the day of what is beside them (or "wait", or
       * "other") | whether "Read. Good night" is anywhere on the page | the day chosen in the month. A state that lasts
       * one frame is in the list too.
       */
      async function watchDesk(page: Page) {
        await page.evaluate((label) => {
          const seen: string[] = [];
          const q = (s: string) => document.querySelector(s);
          const note = () => {
            const r = q('[data-testid="digest-rows"]');
            const rowsOf = r?.getAttribute("data-day") ?? (r?.querySelector(".drow") ? "stray" : r?.querySelector('[aria-busy="true"]') ? "loading" : "other");
            const b = q('[data-testid="panel"] [data-testid="digest-beside"]');
            const besideOf = b?.getAttribute("data-day") ?? (q('[data-testid="panel"] [data-testid="panel-none"][data-why="wait"]') ? "wait" : "other");
            const press = [...document.querySelectorAll("button")].some((x) => x.textContent?.trim() === label);
            const mark = q('[data-testid="digest-month"] a.dcal-day[aria-current="true"]')?.getAttribute("data-day") ?? "-";
            const now = `${location.pathname}|${rowsOf}|${besideOf}|${press ? "button" : "-"}|${mark}`;
            if (seen[seen.length - 1] !== now) seen.push(now);
          };
          new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
          note();
          (window as unknown as { __seen: string[]; __note: () => void }).__seen = seen;
          (window as unknown as { __note: () => void }).__note = note;
        }, w.button);
      }
      /**
       * No state had, under the address of one day, the rows of another day, another day's summary beside them, another
       * day chosen in the month, or rows that say no day; and "Read. Good night" was only ever there beside the digest
       * of the day in the address (`latest`: the day `/digest` leads to).
       */
      function expectNoOtherDayWide(states: string[], latest: string) {
        for (const s of states) {
          const [path, rowsOf, besideOf, press, mark] = s.split("|");
          const day = path === "/digest" ? latest : path.replace("/digest/", "");
          for (const what of [rowsOf, besideOf, mark]) if (/^\d{4}-\d{2}-\d{2}$/.test(what)) expect(what, `the page showed ${s}`).toBe(day);
          expect(rowsOf, `the page showed ${s}`).not.toBe("stray");
          if (press === "button") expect(besideOf, `the page showed ${s}`).toBe(day);
        }
      }
      /** The states in which the rows or what is beside them were of `day`. */
      const statesOf = (states: string[], day: string) => states.filter((s) => s.split("|").slice(1, 3).includes(day));

      test("twice to the previous day: until the day asked for answers, the day that was left is not on the page (neither its rows nor its summary beside them); then the rows, what is beside them, the address and the month say the same day", async ({ page }) => {
        await signIn(page, "/digest");
        await expectDay(page, D1);
        await mark(page);
        await watchDesk(page);

        for (const [from, to, before] of [[D1, D2, D3], [D2, D3, dayAgo(4)]]) {
          const held = await holdDigest(page, to);
          await prev(page).click();
          await expect(page).toHaveURL(at(to));
          await expect.poll(held.kept).toBe(1);
          // The core has answered and the page has not been given the answer: nothing of the day that was left is shown.
          await expectWaiting(page, to);
          await expect(page.locator(`[data-testid="digest-rows"] [data-day="${from}"], [data-testid="digest-rows"][data-day="${from}"], [data-testid="panel"] [data-day="${from}"]`)).toHaveCount(0);
          // The ways to the days beside it are from the whole history: they are of the day asked for already.
          await expect(prev(page)).toHaveAttribute("href", `/digest/${before}`);
          await expect(next(page)).toHaveAttribute("href", `/digest/${from}`);
          // It stays so for as long as the answer takes.
          await settle(page);
          await expectWaiting(page, to);

          await held.release();
          await expectDay(page, to);
          await expect(page).toHaveURL(at(to));
          expect(held.asked()).toBe(1);
        }
        expectNoOtherDayWide(await seen(page), D1);
        expect(await stillMarked(page)).toBe(true);
      });

      test("an answer that comes late, for a day already left, changes nothing: back to the day before and on to the one before that, the first answer let go after the second", async ({ page }) => {
        // Three days in the browser's history, by the page's own "Next day".
        await signIn(page, `/digest/${D3}`);
        await expectDay(page, D3);
        await next(page).click();
        await expectDay(page, D2);
        await next(page).click();
        await expectDay(page, D1);
        await mark(page);
        await watchDesk(page);

        const held = await holdDigest(page, D2);
        await page.goBack();
        await expect(page).toHaveURL(at(D2));
        await expect.poll(held.kept).toBe(1);
        await expectWaiting(page, D2);
        await page.goBack();
        await expect(page).toHaveURL(at(D3));
        await expectDay(page, D3);

        // The answer for the day that was left arrives now.
        const late = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/digests/${D2}`);
        await held.release();
        await late;
        await settle(page);
        await expectDay(page, D3);
        await expect(page).toHaveURL(at(D3));
        const states = await seen(page);
        expectNoOtherDayWide(states, D1);
        // The day whose answer was late was never shown: not under its own address either.
        expect(statesOf(states, D2)).toEqual([]);
        expect(await stillMarked(page)).toBe(true);
      });

      test("the same, from the month: two days pressed one after the other", async ({ page }) => {
        await signIn(page, "/digest");
        await expectDay(page, D1);
        await expect(month(page)).toHaveAttribute("data-digests", "5");
        await watchDesk(page);

        const held = await holdDigest(page, D2);
        await pressDay(page, D2);
        await expect(page).toHaveURL(at(D2));
        await expect.poll(held.kept).toBe(1);
        await expectWaiting(page, D2);
        await pressDay(page, D3);
        await expect(page).toHaveURL(at(D3));
        await expectDay(page, D3);

        const late = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/digests/${D2}`);
        await held.release();
        await late;
        await settle(page);
        await expectDay(page, D3);
        await expect(page).toHaveURL(at(D3));
        const states = await seen(page);
        expectNoOtherDayWide(states, D1);
        expect(statesOf(states, D2)).toEqual([]);
      });

      test("the same day asked again (a refresh) keeps its rows and what is beside them until the answer, and asks once", async ({ page }) => {
        await signIn(page, `/digest/${D3}`);
        await expectDay(page, D3);
        await expect(page.getByTestId("digest-read-done")).toHaveText(w.done);
        await watchDesk(page);
        const held = await holdDigest(page, D3);
        await refreshApp(page);
        await expect.poll(held.kept).toBe(1);
        await settle(page);
        await expectDay(page, D3);
        await held.release();
        await settle(page);
        await expectDay(page, D3);
        expect(held.asked()).toBe(1);
        // The rows and the summary were there the whole time: neither place went to the loading sentence.
        expect(await seen(page)).toEqual([`/digest/${D3}|${D3}|${D3}|-|${D3}`]);
      });

      test("while the day asked for has not answered, nothing of the day that was left can be pressed: no read is written for it, and it is still unread when it is opened again", async ({ page }) => {
        await signIn(page, "/digest");
        await expectDay(page, D1);
        await expect(rows(page).getByTestId("digest-read-state")).toHaveText(w.unread);
        await expect(chosen(page)).toHaveAttribute("data-read", "false");
        await expect(beside(page).getByRole("button", { name: w.button })).toBeVisible();
        const was = (await button(page).boundingBox())!;
        const writes = readWrites(page);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });
        expect(await coreDigest(page, D2)).toMatchObject({ day: D2, read: true });

        const held = await holdDigest(page, D2);
        await prev(page).click();
        await expect(page).toHaveURL(at(D2));
        await expect.poll(held.kept).toBe(1);
        // What QA did on 6e2a6b04: press "Read. Good night" on the screen that is up while the answer is held back, if it is
        // there. Then where the button was (beside the rows, at the foot), and with the keyboard, which is nowhere after
        // that press (on "Previous day" it would have gone a day on).
        if (await button(page).count()) await button(page).first().click();
        await page.mouse.click(was.x + was.width / 2, was.y + was.height / 2);
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
        await page.keyboard.press("Enter");
        await settle(page);
        expect(writes).toEqual([]);
        await expect(page).toHaveURL(at(D2));
        await expectWaiting(page, D2);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });

        // The day asked for answers: it is the one that was read before, and it has no such button.
        await held.release();
        await expectDay(page, D2);
        await expect(beside(page).getByTestId("digest-read-done")).toHaveText(w.done);
        await expect(button(page)).toHaveCount(0);
        expect(writes).toEqual([]);

        // The day that was left, opened again: still unread, in the rows, in the month and in the core.
        await next(page).click();
        await expectDay(page, D1);
        await expect(rows(page).getByTestId("digest-read-state")).toHaveText(w.unread);
        await expect(chosen(page)).toHaveAttribute("data-read", "false");
        await expect(button(page)).toBeVisible();
        expect(writes).toEqual([]);

        // The same with the keyboard on the button itself: the left key goes to the previous day, and Enter and Space,
        // pressed at once on what had the keyboard, write nothing.
        const again = await holdDigest(page, D2);
        await button(page).focus();
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("Enter");
        await page.keyboard.press("Space");
        await expect(page).toHaveURL(at(D2));
        await expect.poll(again.kept).toBe(1);
        await settle(page);
        await expectWaiting(page, D2);
        expect(writes).toEqual([]);
        await again.release();
        await expectDay(page, D2);
        await page.keyboard.press("ArrowRight");
        await expectDay(page, D1);
        await expect(button(page)).toBeVisible();
        expect(writes).toEqual([]);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: false });

        // The same button on the day it belongs to still writes, once, for that day (and these counts would have seen it).
        await button(page).click();
        await expect(beside(page).getByTestId("digest-read-done")).toHaveText(w.done);
        await expect(rows(page).getByTestId("digest-read-state")).toHaveText(w.read);
        expect(writes).toEqual([D1]);
        expect(await coreDigest(page, D1)).toMatchObject({ day: D1, read: true });
      });

      test("paging with the keyboard goes on: \"Previous day\" has the keyboard on the day it led to, as far as the first day with a digest", async ({ page }) => {
        const D4 = dayAgo(4);
        const D5 = dayAgo(5);
        await signIn(page, "/digest");
        await expectDay(page, D1);
        await prev(page).focus();
        // The ways are not made again for another day: it is the same link, with another address in it.
        await prev(page).evaluate((el) => void ((el as unknown as { __same?: number }).__same = 1));
        const same = () => page.evaluate(() => (document.activeElement as unknown as { __same?: number } | null)?.__same === 1);
        for (const [to, before] of [[D2, D3], [D3, D4], [D4, D5]]) {
          // The day asked for is held back: the keyboard is on the link before its digest is there.
          const held = await holdDigest(page, to);
          await page.keyboard.press("Enter");
          await expect(page).toHaveURL(at(to));
          await expect.poll(held.kept).toBe(1);
          await expect(prev(page)).toBeFocused();
          await expect(prev(page)).toHaveAttribute("href", `/digest/${before}`);
          await held.release();
          await expectDay(page, to);
          await expect(prev(page)).toBeFocused();
          expect(await same()).toBe(true);
        }
        // The first day with a digest: there is no day before it, and "Previous day" is words that cannot be pressed (a
        // <span>, not the link that had the keyboard). The keyboard is then on nothing: not on another control, which
        // Enter would press.
        await page.keyboard.press("Enter");
        await expectDay(page, D5);
        await expect(prev(page)).toHaveAttribute("aria-disabled", "true");
        expect(await prev(page).evaluate((el) => `${el.tagName} ${(el as HTMLElement).tabIndex}`)).toBe("SPAN -1");
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
        await page.keyboard.press("Enter");
        await settle(page);
        await expect(page).toHaveURL(at(D5));
        // Paging with the keyboard goes on all the same: the left and right keys go through the days, and Tab goes on
        // from where the link was, to "Next day". (Enter on it from this day: the case below.)
        await page.keyboard.press("ArrowRight");
        await expectDay(page, D4);
        await page.keyboard.press("ArrowLeft");
        await expectDay(page, D5);
        await page.keyboard.press("Tab");
        await expect(next(page)).toBeFocused();
      });

      test("paging with the keyboard goes on, towards today: \"Next day\" has the keyboard on the day it led to", async ({ page }) => {
        const D4 = dayAgo(4);
        await signIn(page, `/digest/${D4}`);
        await expectDay(page, D4);
        await next(page).focus();
        await next(page).evaluate((el) => void ((el as unknown as { __same?: number }).__same = 1));
        const same = () => page.evaluate(() => (document.activeElement as unknown as { __same?: number } | null)?.__same === 1);
        for (const to of [D3, D2]) {
          await page.keyboard.press("Enter");
          await expectDay(page, to);
          await expect(next(page)).toBeFocused();
          expect(await same()).toBe(true);
        }
        // The newest digest, and from it today, which has none (ticket 904: the days go one at a time, as far as
        // today): "Next day" cannot be pressed there, and the keyboard is on nothing.
        await page.keyboard.press("Enter");
        await expectDay(page, D1);
        await expect(next(page)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(new RegExp(`/digest/${dayAgo(0)}$`));
        await expect(next(page)).toHaveAttribute("aria-disabled", "true");
        expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      });

      // On the oldest day with a digest "Previous day" is plain words and "Next day" a link; one day on, both are
      // links. Each side keeps its own element then (`key`, src/pages/DigestDesk.tsx): without it the link that was
      // "Next day" was made into "Previous day", and the keyboard, which was on it, was on nothing afterwards.
      test("paging with the keyboard goes on, from the first day with a digest: \"Next day\" has the keyboard on the day it led to", async ({ page }) => {
        const D4 = dayAgo(4);
        const D5 = dayAgo(5);
        await signIn(page, `/digest/${D5}`);
        await expectDay(page, D5);
        await expect(prev(page)).toHaveAttribute("aria-disabled", "true");
        await next(page).focus();
        await next(page).evaluate((el) => void ((el as unknown as { __same?: number }).__same = 1));
        await page.keyboard.press("Enter");
        await expectDay(page, D4);
        await expect(next(page)).toBeFocused();
        // The link that was pressed is still "Next day", and is not "Previous day" now.
        expect(await next(page).evaluate((el) => (el as unknown as { __same?: number }).__same === 1)).toBe(true);
        expect(await prev(page).evaluate((el) => (el as unknown as { __same?: number }).__same === 1)).toBe(false);
        await page.keyboard.press("Enter");
        await expectDay(page, D3);
        await expect(next(page)).toBeFocused();
      });
    });

    test.describe("an item's two choices", () => {
      const keptFor = (page: Page) => page.getByTestId("kept-for");
      const givenTo = (page: Page) => page.getByTestId("analysed-by");
      const shownOption = (page: Page, testid: string) => page.getByTestId(testid).evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent?.trim());
      const said = (page: Page) => page.locator(".said");

      /** Holds the answer to a change of the item back; `answer` replaces the core's (a refusal). `bodies` is what the page sent. */
      async function holdChange(page: Page, method: "PATCH" | "PUT", path: RegExp, answer?: (route: Route) => Promise<void>) {
        const bodies: unknown[] = [];
        const kept: (() => Promise<void>)[] = [];
        await page.route(path, async (route) => {
          if (route.request().method() !== method) return route.continue();
          bodies.push(route.request().postDataJSON());
          if (answer) return void kept.push(() => answer(route));
          const response = await route.fetch();
          kept.push(() => route.fulfill({ response }));
        });
        return {
          bodies,
          kept: () => kept.length,
          release: async () => {
            for (const give of kept.splice(0)) await give();
          },
        };
      }
      /** The item's page with its two controls ready (the assistants and the choices of days have been read). */
      async function open(page: Page) {
        await signIn(page, "/item/it_skip");
        await expect(keptFor(page)).toBeEnabled();
        await expect(keptFor(page)).toHaveValue("7");
        await mark(page);
      }
      /** While the answer is held back: the choice shows, with "Saving…", and none of the item's controls can be used. */
      async function expectSaving(page: Page, value: string, text: string) {
        await expect(keptFor(page)).toHaveValue(value);
        expect(await shownOption(page, "kept-for")).toBe(text);
        await expect(keptFor(page)).toHaveAttribute("aria-busy", "true");
        await expect(keptFor(page)).toBeDisabled();
        await expect(givenTo(page)).toBeDisabled();
        await expect(page.getByTestId("retention-saving")).toHaveText(w.saving);
        await expect(page.getByTestId("retention-saving")).toBeVisible();
      }
      async function expectSettled(page: Page, value: string, text: string) {
        await expect(keptFor(page)).toHaveValue(value);
        expect(await shownOption(page, "kept-for")).toBe(text);
        await expect(keptFor(page)).toHaveAttribute("aria-busy", "false");
        await expect(keptFor(page)).toBeEnabled();
        await expect(givenTo(page)).toBeEnabled();
        await expect(page.getByTestId("retention-saving")).toHaveCount(0);
      }

      test("Kept for, 7 to 30 and back: the choice shows at once with \"Saving…\", the answer needs no reload, and each change is one request", async ({ page }) => {
        await open(page);
        const held = await holdChange(page, "PATCH", /\/v1\/items\/it_skip$/);

        await keptFor(page).selectOption("30");
        await expect.poll(held.kept).toBe(1);
        await expectSaving(page, "30", w.days(30));
        // For as long as the answer takes.
        await settle(page);
        await expectSaving(page, "30", w.days(30));
        await held.release();
        await expectSettled(page, "30", w.days(30));
        await expect(said(page)).toHaveText(w.kept(30));

        await keptFor(page).selectOption("7");
        await expect.poll(held.kept).toBe(1);
        await expectSaving(page, "7", w.days(7));
        await settle(page);
        await expectSaving(page, "7", w.days(7));
        await held.release();
        await expectSettled(page, "7", w.days(7));
        await expect(said(page)).toHaveText(w.kept(7));

        expect(held.bodies).toEqual([{ expiry_days: 30 }, { expiry_days: 7 }]);
        expect(await stillMarked(page)).toBe(true);
        // A reload agrees.
        await page.reload();
        await expect(keptFor(page)).toBeEnabled();
        await expect(keptFor(page)).toHaveValue("7");
      });

      test("Kept for, refused: the choice shows while it is on its way, then the old value is back and the refusal is said; one request", async ({ page }) => {
        await open(page);
        const held = await holdChange(page, "PATCH", /\/v1\/items\/it_skip$/, (route) =>
          route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "" } }) }),
        );
        await keptFor(page).selectOption("30");
        await expect.poll(held.kept).toBe(1);
        await expectSaving(page, "30", w.days(30));
        await held.release();
        await expectSettled(page, "7", w.days(7));
        await expect(page.locator(".said.bad")).toHaveText(w.failed);
        await expect(page.locator(".said.bad")).toBeVisible();
        expect(held.bodies).toEqual([{ expiry_days: 30 }]);
        expect(await stillMarked(page)).toBe(true);
        // The control works again, and the next change is taken.
        await page.unroute(/\/v1\/items\/it_skip$/);
        await keptFor(page).selectOption("30");
        await expectSettled(page, "30", w.days(30));
      });

      test("Kept for, \"never\": the choice shows at once with \"Saving…\" (this one is not a PATCH)", async ({ page }) => {
        await open(page);
        const patches: string[] = [];
        page.on("request", (r) => void (r.method() === "PATCH" && patches.push(r.url())));
        const held = await holdChange(page, "PUT", /\/v1\/items\/it_skip\/pin$/);
        await keptFor(page).selectOption("never");
        await expect.poll(held.kept).toBe(1);
        await expectSaving(page, "never", w.never);
        await held.release();
        await expectSettled(page, "never", w.never);
        expect(patches).toEqual([]);
      });

      test("Given to: the assistant just chosen shows at once with \"Saving…\"; one request", async ({ page }) => {
        await open(page);
        await expect(givenTo(page)).toHaveValue("as_builtin");
        const held = await holdChange(page, "PATCH", /\/v1\/items\/it_skip$/);
        await givenTo(page).selectOption("as_adu");
        await expect.poll(held.kept).toBe(1);
        await expect(givenTo(page)).toHaveValue("as_adu");
        expect(await shownOption(page, "analysed-by")).toBe("阿读");
        await expect(givenTo(page)).toHaveAttribute("aria-busy", "true");
        await expect(givenTo(page)).toBeDisabled();
        await expect(keptFor(page)).toBeDisabled();
        await expect(page.getByTestId("assistant-saving")).toHaveText(w.saving);
        await settle(page);
        await expect(givenTo(page)).toHaveValue("as_adu");
        await held.release();
        await expect(givenTo(page)).toBeEnabled();
        await expect(givenTo(page)).toHaveValue("as_adu");
        await expect(page.getByTestId("assistant-saving")).toHaveCount(0);
        await expect(said(page)).toHaveText(w.given);
        expect(held.bodies).toEqual([{ dispatch_to: "as_adu" }]);
        expect(await stillMarked(page)).toBe(true);
      });
    });
  });
}
