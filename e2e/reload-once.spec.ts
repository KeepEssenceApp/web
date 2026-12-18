// public/reload-once.js asks for the page again, once, when one of the page's files under /assets/ does not load.
// It is a file of its own that the app's two pages load: no script is written into a page. Here, in a browser:
// where its tag stands in each page, what the server gives at its address, that a page is asked for again by this
// file and once, and that a page which cannot have the file is not asked for again at all.
// What it does when the files stay gone, or when the mark cannot be kept: e2e/qa-77.spec.ts, e2e/web-101.spec.ts.
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { reset } from "./helpers";

const ADDRESS = "/reload-once.js";
const SOURCE = fs.readFileSync(new URL("../public/reload-once.js", import.meta.url), "utf8");
const MARK = "ke.reloaded";
const SAID = "KeepEssence could not be loaded. Reload the page. / 页面没有载入，请刷新。";

/** The app's two pages, and what shows when each is drawn with nobody signed in. */
const PAGES = [
  { at: "/", drawn: (page: Page) => page.locator('input[type="email"]') },
  { at: "/save", drawn: (page: Page) => page.getByTestId("save-link") },
];

/** What a server says for a script file that is not there any more: 200 and a page, as the single-page fallback does. */
const GONE = { status: 200, contentType: "text/html", body: "<!doctype html>" };

/** Counts how often the page at `at` is fetched. */
function fetches(page: Page, at: string) {
  const seen = { n: 0 };
  page.on("request", (r) => void (r.isNavigationRequest() && r.frame() === page.mainFrame() && new URL(r.url()).pathname === at && seen.n++));
  return seen;
}

/** The page is fetched `n` times and no more: a page that asks again without end does so hundreds of times a second. */
async function fetchedExactly(page: Page, seen: { n: number }, n: number) {
  await expect.poll(() => seen.n).toBe(n);
  await page.waitForTimeout(1000);
  expect(seen.n, "times the page was fetched").toBe(n);
}

test.beforeEach(async ({ request }) => reset(request));

test("the server gives the file at one address, as a script, with the bytes of public/reload-once.js", async ({ request }) => {
  const answer = await request.get(ADDRESS);
  expect(answer.status()).toBe(200);
  expect(answer.headers()["content-type"]).toMatch(/^text\/javascript\b/);
  expect(await answer.text()).toBe(SOURCE);
});

for (const { at, drawn } of PAGES) {
  test.describe(`the page at ${at}`, () => {
    test("has no script written into it, and names the file in its head before every file under /assets/", async ({ page }) => {
      const answer = await page.goto(at);
      // as the server sent it: every <script> names a file
      const tags = (await answer!.text()).match(/<script\b[^>]*>/g) ?? [];
      expect(tags.length).toBeGreaterThanOrEqual(2);
      expect(tags.filter((tag) => !/\ssrc="[^"]+"/.test(tag))).toEqual([]);
      await expect(drawn(page)).toBeVisible();
      // and as the browser has it once the app is drawn
      const found = await page.evaluate((address) => {
        const scripts = [...document.scripts];
        const own = scripts.filter((s) => s.getAttribute("src") === address);
        const built = [...document.querySelectorAll('script[src*="/assets/"], link[href*="/assets/"]')];
        return {
          written: scripts.filter((s) => !s.hasAttribute("src")).length,
          own: own.map((s) => ({ inHead: s.parentElement === document.head, type: s.type, async: s.async, defer: s.defer })),
          built: built.length,
          builtAfterIt: built.every((el) => Boolean(own[0] && own[0].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)),
        };
      }, ADDRESS);
      expect(found.written).toBe(0);
      // one tag, a plain script: it has run before the browser goes on to the tags after it
      expect(found.own).toEqual([{ inHead: true, type: "", async: false, defer: false }]);
      expect(found.built).toBeGreaterThanOrEqual(2);
      expect(found.builtAfterIt).toBe(true);
    });

    test("a script under /assets/ fails once: the page is asked for again, once, and is drawn", async ({ page }) => {
      const seen = fetches(page, at);
      const given: number[] = [];
      page.on("response", (r) => void (new URL(r.url()).pathname === ADDRESS && given.push(r.status())));
      let failed = 0;
      await page.route("**/assets/*.js", (route) => (failed++ === 0 ? route.fulfill(GONE) : route.continue()));
      await page.goto(at, { waitUntil: "commit" });
      await expect(drawn(page)).toBeVisible();
      await fetchedExactly(page, seen, 2);
      // both copies of the page asked the server for the file and got it
      expect(given.length).toBeGreaterThanOrEqual(2);
      expect(given.filter((status) => status !== 200 && status !== 304)).toEqual([]);
      // the page that loaded whole takes the mark away
      await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), MARK).catch(() => "page busy")).toBeNull();
    });

    test("the asking again is the file's: a page that cannot have the file is fetched once and stays empty", async ({ page }) => {
      const seen = fetches(page, at);
      await page.route("**/assets/*.js", (route) => route.fulfill(GONE));
      await page.route(`**${ADDRESS}`, (route) => route.abort());
      await page.goto(at, { waitUntil: "commit" });
      await fetchedExactly(page, seen, 1);
      await expect(page.locator("#app")).toBeEmpty();
      expect(await page.evaluate((key) => sessionStorage.getItem(key), MARK)).toBeNull();

      // the same page with the file: fetched twice more, and it says that it could not be loaded
      await page.unroute(`**${ADDRESS}`);
      await page.goto(at, { waitUntil: "commit" });
      await expect(page.locator("#app")).toHaveText(SAID);
      await fetchedExactly(page, seen, 3);
    });
  });
}
