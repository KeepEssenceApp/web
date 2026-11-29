// QA #121: what the page shows, and what can be pressed on it, while the core has not answered yet.
//   1. The daily digest of another day: the day that was left is not shown under the new address, nothing of it can be
//      pressed (no read is written for it), and an answer that comes late for a day already left changes nothing. The same
//      day asked again (a refresh) keeps its article, as before.
//   2. "Kept for" and "Given to" on an item: the value just chosen shows at once, with "Saving…"; the answer needs no
//      reload; a refusal brings the old value back and is said; one request for one change.
// Synthetic data only (the fake core's seed). The answers are the fake's own: a test holds one back (`route.fetch()` when the
// page asks, `route.fulfill()` when the test lets it go), so the page gets what was true when it asked. Both languages, the
// wide screen and the phone.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

/** The seeded user lives in Asia/Shanghai. The seed has a digest for each of the last five days; only yesterday's is unread. */
const dayAgo = (n: number) => new Date(Date.now() + 8 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);

const WORDS = {
  zh: { loading: "正在读取…", older: "更早的一份", newer: "更新的一份", button: "读了，晚安", unread: "还没读", read: "读了", done: "这份每日摘要你读过了。", saving: "正在保存…", days: (n: number) => `${n} 天`, never: "收藏（不过期）", failed: /出错了/, kept: (n: number) => new RegExp(`^保留 ${n} 天，到 .+ 删除。$`), given: /^交给 阿读。/ },
  en: { loading: "Loading…", older: "Earlier digest", newer: "Later digest", button: "Read. Good night", unread: "Unread", read: "Read", done: "You have read this daily digest.", saving: "Saving the change…", days: (n: number) => `${n} days`, never: "Never delete", failed: /Something went wrong/, kept: (n: number) => new RegExp(`^Kept for ${n} days, until .+\\.$`), given: /^Given to 阿读\./ },
} as const;

const digestPage = (page: Page) => page.locator(".page.digest");
const article = (page: Page) => digestPage(page).locator("article[data-day]");
const marked = (page: Page) => page.getByTestId("panel").locator(".digest-dates a[aria-current]");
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
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    test.describe("the daily digest of another day", () => {
      test("twice to the earlier day: until the day asked for answers, the day that was left is not on the page; then the article, the address and the list of dates say the same day", async ({ page, isMobile }) => {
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
          if (!isMobile) await expect(marked(page)).toHaveAttribute("data-day", to);
          // It stays so for as long as the answer takes.
          await settle(page);
          await expect(article(page)).toHaveCount(0);
          await expect(page.locator(`article[data-day="${from}"]`)).toHaveCount(0);

          await held.release();
          await expect(article(page)).toHaveAttribute("data-day", to);
          await expect(page).toHaveURL(new RegExp(`/digest/${to}$`));
          if (!isMobile) {
            await expect(marked(page)).toHaveCount(1);
            await expect(marked(page)).toHaveAttribute("data-day", to);
          }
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

      test("the same, from the list of dates: two rows pressed one after the other", async ({ page, isMobile }) => {
        test.skip(isMobile, "the list of dates is beside the digest on a wide screen");
        await signIn(page, "/digest");
        await expect(article(page)).toHaveAttribute("data-day", D1);
        const rows = page.getByTestId("panel").locator(".digest-dates a");
        await expect(rows).toHaveCount(5);
        await watch(page, w.button);

        const held = await holdDigest(page, D2);
        await rows.and(page.locator(`[data-day="${D2}"]`)).click();
        await expect(page).toHaveURL(new RegExp(`/digest/${D2}$`));
        await expect.poll(held.kept).toBe(1);
        await expect(article(page)).toHaveCount(0);
        await expect(marked(page)).toHaveAttribute("data-day", D2);
        await rows.and(page.locator(`[data-day="${D3}"]`)).click();
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await expect(marked(page)).toHaveAttribute("data-day", D3);

        const late = page.waitForResponse((r) => new URL(r.url()).pathname === `/v1/digests/${D2}`);
        await held.release();
        await late;
        await settle(page);
        await expect(article(page)).toHaveAttribute("data-day", D3);
        await expect(page).toHaveURL(new RegExp(`/digest/${D3}$`));
        await expect(marked(page)).toHaveAttribute("data-day", D3);
        const states = await seen(page);
        expectNoOtherDay(states, D1);
        expect(states.filter((s) => s.split("|")[1] === D2)).toEqual([]);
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
