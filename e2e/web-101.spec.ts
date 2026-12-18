// web#101: a page whose script and style files are gone is asked for again once, and only once, whatever the server
// answers for a file that is not there (404, or 200 with the app's page), and also when the browser will not keep
// the mark that says "this tab has asked again".
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const MARK = "ke.reloaded";
const SAID = "KeepEssence could not be loaded. Reload the page. / 页面没有载入，请刷新。";

type Kind = "js" | "css";
/** What the server says for a file that is not there. The last one is whatever the server under test says itself (the fake: 404). */
type Answer = "404" | "200 with the app's page" | "the server's own answer";
const ANSWERS: Answer[] = ["404", "200 with the app's page", "the server's own answer"];

/**
 * Serves the app's page and counts how often it is fetched. `gone(n)` says which files the n-th copy names that are
 * not there: the page as a visitor has it who fetched it just before a new version went out, or as a broken build
 * or a cache in between keeps handing it out. `headers` are added to the page's answer.
 */
async function homePage(page: Page, gone: (n: number) => Kind[], headers: Record<string, string> = {}) {
  const fetched = { n: 0 };
  await page.route("/", async (route) => {
    const kinds = gone(++fetched.n);
    // A page that is asked for again goes on to its next load before this one is answered: then there is nobody to answer.
    const response = await route.fetch().catch(() => null);
    if (!response) return;
    let body = await response.text();
    for (const kind of kinds) {
      const named = new RegExp(`(/assets/[^"]+)\\.${kind}"`, "g");
      expect(body, `the app's page names a .${kind} file`).toMatch(named);
      body = body.replace(named, `$1-gone.${kind}"`);
    }
    await route.fulfill({ response, body, headers: { ...response.headers(), ...headers } }).catch(() => undefined);
  });
  return fetched;
}

/** The answer for the files that are not there. */
async function filesGone(page: Page, answer: Answer) {
  if (answer === "the server's own answer") return;
  const app = await (await page.request.get("/")).text();
  await page.route("**/assets/*-gone.*", (route) =>
    answer === "404"
      ? route.fulfill({ status: 404, contentType: "text/plain; charset=utf-8", body: "Not found" })
      : route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: app }),
  );
}

const BOTH: Kind[] = ["js", "css"];
const always = () => BOTH;
/** The copies whose numbers are listed name files that are gone; the others are the page as it is. */
const onlyCopies = (...stale: number[]) => (n: number) => (stale.includes(n) ? BOTH : []);

/** Opens the app's page. Not waiting for `load`: a page that asks for itself again goes on to the next load before that. */
const open = (page: Page) => page.goto("/", { waitUntil: "commit" });
/** The visitor reloads the page, as the sentence asks. */
const reloadByHand = (page: Page) => page.reload({ waitUntil: "commit" });
const mark = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), MARK);
/** The mark is taken away at the page's `load`, which comes after the app is drawn. */
const markIsGone = (page: Page) => expect.poll(() => mark(page).catch(() => "page busy")).toBeNull();
/** The app is drawn: with nobody signed in, that is the sign-in page. */
const appIsUp = (page: Page) => expect(page.locator('input[type="email"]')).toBeVisible();
const saysNotLoaded = (page: Page) => expect(page.locator("#app")).toHaveText(SAID);

/** The page is fetched `n` times and no more: a page that asks again without end does so hundreds of times a second. */
async function fetchedExactly(page: Page, fetched: { n: number }, n: number) {
  await expect.poll(() => fetched.n).toBe(n);
  await page.waitForTimeout(1000);
  expect(fetched.n, "times the app's page was fetched").toBe(n);
}

for (const answer of ANSWERS) {
  test.describe(`web#101: a file that is not there is answered with ${answer}`, () => {
    test("the page keeps naming files that are gone: it is fetched twice, then says it could not be loaded", async ({ page }) => {
      const fetched = await homePage(page, always);
      await filesGone(page, answer);
      await open(page);
      await saysNotLoaded(page);
      await fetchedExactly(page, fetched, 2);
      await saysNotLoaded(page);
      // The mark stays while the page is not whole. Reloading by hand, as the sentence asks, is one more fetch,
      // not two: no second try starts on its own.
      expect(await mark(page)).toBe("1");
      await reloadByHand(page);
      await saysNotLoaded(page);
      await fetchedExactly(page, fetched, 3);
    });

    test("a new version went out: the old page is fetched again once and the app is there", async ({ page }) => {
      const fetched = await homePage(page, onlyCopies(1));
      await filesGone(page, answer);
      await open(page);
      await appIsUp(page);
      await fetchedExactly(page, fetched, 2);
      await expect(page.locator("#app")).not.toContainText("could not be loaded");
      // The page loaded with all of its files: the mark is gone.
      await markIsGone(page);
    });

    test("after the app came up, the next new version under the same tab is again met with one more fetch", async ({ page }) => {
      // Copies 1 and 3 are old ones: the first visit, and a later load of the same tab after another version went out.
      const fetched = await homePage(page, onlyCopies(1, 3));
      await filesGone(page, answer);
      await open(page);
      await appIsUp(page);
      await fetchedExactly(page, fetched, 2);
      await reloadByHand(page);
      await appIsUp(page);
      await fetchedExactly(page, fetched, 4);
      await markIsGone(page);
    });

    test("after the page said it could not be loaded and was put right, a hand reload brings the app, and the next new version is met again", async ({ page }) => {
      // Copies 1 and 2 are broken, 3 is whole, 4 is an old one again, 5 is whole.
      const fetched = await homePage(page, onlyCopies(1, 2, 4));
      await filesGone(page, answer);
      await open(page);
      await saysNotLoaded(page);
      await fetchedExactly(page, fetched, 2);
      await reloadByHand(page);
      await appIsUp(page);
      await fetchedExactly(page, fetched, 3);
      await markIsGone(page);
      await reloadByHand(page);
      await appIsUp(page);
      await fetchedExactly(page, fetched, 5);
    });

    test("only the style sheet is gone: the page is fetched twice at most and the app is there without it", async ({ page }) => {
      const fetched = await homePage(page, () => ["css"]);
      await filesGone(page, answer);
      await open(page);
      await appIsUp(page);
      // Not always twice: Chromium takes a 200 with a page in it for a style sheet without an `error`, and then there
      // is nothing to ask again for.
      await page.waitForTimeout(1000);
      expect(fetched.n, "times the app's page was fetched").toBeLessThanOrEqual(2);
      await appIsUp(page);
    });

    test("only the script is gone: the page is fetched twice, then says it could not be loaded", async ({ page }) => {
      const fetched = await homePage(page, () => ["js"]);
      await filesGone(page, answer);
      await open(page);
      await saysNotLoaded(page);
      await fetchedExactly(page, fetched, 2);
    });
  });
}

/**
 * Hands the page its script file (public/reload-once.js) from here, with the file's own bytes. For a page served into
 * a sandbox: it has no origin of its own, and the browser refuses such a page every request to an address of this
 * machine, where the server under test is ("Permission was denied for this request to access the `loopback` address
 * space", Chromium 159), so the file would never reach it.
 */
const SCRIPT_FILE = fs.readFileSync(new URL("../public/reload-once.js", import.meta.url), "utf8");
const handsScriptFile = (page: Page) => page.route("**/reload-once.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: SCRIPT_FILE }));

// The browser will not keep the mark. Asking again would then have no end, so the page is not asked for again at all.
type Storage_ = { name: string; headers?: Record<string, string>; sandboxed?: boolean; script?: () => void; check: () => string };
const STORAGE: Storage_[] = [
  {
    // The browser's own refusal, not a stand-in: a page served into a sandbox has no storage of its own.
    name: "the page may not use storage, reading sessionStorage throws",
    headers: { "content-security-policy": "sandbox allow-scripts" },
    sandboxed: true,
    check: () => {
      try {
        return String(sessionStorage.getItem("ke.reloaded"));
      } catch (e) {
        return `read throws ${(e as Error).name}`;
      }
    },
  },
  {
    // The browser's own refusal again: storage filled to its limit, to the last character.
    name: "sessionStorage is full, the browser refuses the write",
    script: () => {
      let piece = "x".repeat(1 << 20);
      for (let i = 0; piece && i < 64; i++) {
        try {
          sessionStorage.setItem(`fill${i}`, piece);
        } catch {
          piece = piece.slice(0, piece.length >> 1);
        }
      }
    },
    check: () => {
      try {
        sessionStorage.setItem("ke.probe", "1");
        return "write kept";
      } catch (e) {
        return `write throws ${(e as Error).name}`;
      }
    },
  },
  {
    // No browser setting found that does this; written into the page.
    name: "a write to sessionStorage is dropped without an error",
    script: () => {
      Storage.prototype.setItem = function () {};
    },
    check: () => {
      sessionStorage.setItem("ke.probe", "1");
      return sessionStorage.getItem("ke.probe") === null ? "write dropped" : "write kept";
    },
  },
];
const REFUSED = ["read throws SecurityError", "write throws QuotaExceededError", "write dropped"];

for (const answer of ANSWERS.slice(0, 2)) {
  STORAGE.forEach((storage, i) => {
    test(`web#101: ${storage.name}; a file that is not there is answered with ${answer}: fetched once, says it could not be loaded`, async ({ page }) => {
      if (storage.script) await page.addInitScript(storage.script);
      if (storage.sandboxed) await handsScriptFile(page);
      const fetched = await homePage(page, always, storage.headers);
      await filesGone(page, answer);
      await open(page);
      await saysNotLoaded(page);
      await fetchedExactly(page, fetched, 1);
      await saysNotLoaded(page);
      // The case is what it says: this page's storage does refuse.
      expect(await page.evaluate(storage.check)).toBe(REFUSED[i]);
    });
  });
}

test("web#101: a tab that carries the mark the earlier script left (the address of a file) drops it once the page has loaded whole", async ({ page }) => {
  // The earlier script wrote the failed file's address and never took it away.
  const fetched = await homePage(page, onlyCopies(3));
  await filesGone(page, "404");
  await open(page);
  await appIsUp(page);
  await page.evaluate((key) => sessionStorage.setItem(key, `${location.origin}/assets/index-old.js`), MARK);
  await reloadByHand(page);
  await appIsUp(page);
  await markIsGone(page);
  // And the next new version is met with one more fetch.
  await reloadByHand(page);
  await appIsUp(page);
  await fetchedExactly(page, fetched, 4);
});
