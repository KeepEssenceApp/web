// Internal QA #138 / web#66: Today's empty list said "Nothing saved today yet" on a day whose totals line, a few lines
// above it, counted saves. The list is also empty when what was saved today has left it and no digest took it (deleted,
// say), and the day's count is not lowered by that. Three days are told apart, in both languages, on a wide screen and
// on a phone: (a) saved today, the list empty, no digest; (b) nothing saved today; (c) today's digest is written.
// The number that tells (a) from (b) is the status call's `saved_today`, and it has to have answered for this load.
// There is no totals line on the page any more (web#282 on a phone, every width since web#285): the count is not shown,
// and what is held is the sentence it decides.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";
import { emptyTodayList, noSavesToday } from "./today-empty";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const COPY = {
  zh: {
    noneLeft: "现在这里没有等着处理的条目。",
    // The sentence names the bottom row's "+" (web#283 on a phone, every width since web#285). From 1024 px, where a
    // press on it opens the box, it has words of its own (`nothingDesk`).
    nothing: /^今天还没存东西。复制一个链接或一段话，再点下面的「\+」，就存进来了。$/,
    nothingDesk: /^今天还没存东西。点左下角的「\+」，贴一个链接或写一段。$/,
    inDigest: /^今天的每日摘要已经出了。/,
    openDigest: "看每日摘要",
    unknown: /没读到今天的每日摘要/,
  },
  en: {
    noneLeft: "Nothing here is waiting to be dealt with right now.",
    nothing: /^Nothing saved today yet\. Copy a link or some text, then tap “\+” below, and it’s saved\.$/,
    nothingDesk: /^Nothing saved today yet\. Click “\+” at the bottom left to paste a link or write something\.$/,
    inDigest: /^Today's daily digest is written\./,
    openDigest: "Open the daily digest",
    unknown: /could not be read/,
  },
} as const;
// What must not be said on a day with saves, in either language. (The fake's seed counts seven saves for today.)
const NOTHING_SAVED = /今天还没存东西|Nothing saved today yet/;

/** Every text the empty-list sentences take, from the first paint on. */
async function watchEmptyTexts(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __empty: string[] }).__empty = seen;
    const look = () => {
      for (const el of document.querySelectorAll("[data-testid^='today-empty']")) {
        const text = `${(el as HTMLElement).dataset.testid}: ${el.textContent?.trim()}`;
        if (seen[seen.length - 1] !== text) seen.push(text);
      }
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  });
}
const emptyTexts = (page: Page) => page.evaluate(() => (window as unknown as { __empty: string[] }).__empty);

/** Holds every status answer until `release()`; the answers themselves are the fake core's own. */
async function holdStatus(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let asked!: () => void;
  const arrived = new Promise<void>((r) => (asked = r));
  await page.route("**/v1/status", async (route: Route) => {
    asked();
    await held;
    await route.continue();
  });
  return { release, arrived };
}

const sentence = (page: Page) => page.getByTestId("today-empty");
/**
 * Every request has answered, the count among them. No width has a status bar (web#282 on a phone, every width since
 * web#285), and so no totals line: the count is not on the page, and what is held is that the sentence under test
 * stands once the count is in.
 */
async function countAnswered(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".status")).toHaveCount(0);
}
/** Kept only when asked for (`QA138_SHOTS=<folder>`): the page as it stands, for the record of a run. */
async function shot(page: Page, name: string) {
  if (process.env.QA138_SHOTS) await page.screenshot({ path: `${process.env.QA138_SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
}

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  const copy = COPY[lang];
  test.describe(`web#66 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("(a) saved today, the list now empty, no digest: 'nothing here is waiting', and never 'nothing saved today yet'", async ({ page, request }) => {
      await signIn(page);
      await emptyTodayList(page, request);
      await watchEmptyTexts(page);
      await page.goto("/");
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      // The count of today's saves is in (seven in the seed), and the sentence still stands.
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      await expect(page.locator("main")).not.toContainText(NOTHING_SAVED);
      await expect(page.getByTestId("today-empty-pending")).toHaveCount(0);
      await expect(page.getByTestId("today-empty-unknown")).toHaveCount(0);
      // Nothing about a digest: none is written, and no link to one.
      await expect(sentence(page)).not.toContainText(/摘要|digest/i);
      await expect(sentence(page).locator("a")).toHaveCount(0);
      // From the first paint to the end the false sentence was never there.
      expect((await emptyTexts(page)).some((x) => NOTHING_SAVED.test(x))).toBe(false);
      await shot(page, `${lang}-a-saved-list-empty`);
    });

    test("(b) nothing saved today, earlier saves, no digest: 'nothing saved today yet' stays", async ({ page, request, isMobile }) => {
      await signIn(page);
      await emptyTodayList(page, request);
      await noSavesToday(page, request, { calendar: true });
      await page.goto("/");
      await expect(sentence(page)).toHaveText(isMobile ? copy.nothing : copy.nothingDesk);
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(isMobile ? copy.nothing : copy.nothingDesk);
      await expect(page.locator("main")).not.toContainText(copy.noneLeft);
      await shot(page, `${lang}-b-nothing-saved`);
    });

    test("(c) today's digest is written: 'in the digest' with its link, whatever the count", async ({ page, request }) => {
      expect((await request.post("/__test/digest-today")).ok()).toBe(true);
      await watchEmptyTexts(page);
      await signIn(page);
      await expect(sentence(page)).toHaveText(copy.inDigest);
      await expect(sentence(page).getByRole("link", { name: copy.openDigest })).toHaveAttribute("href", "/digest");
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(copy.inDigest);
      await expect(page.locator("main")).not.toContainText(copy.noneLeft);
      const texts = await emptyTexts(page);
      expect(texts.some((x) => NOTHING_SAVED.test(x) || x.includes(copy.noneLeft))).toBe(false);
      await shot(page, `${lang}-c-digest-written`);
    });

    test("(c) a digest is in the digest even while the count has not answered, and when it says nothing was saved", async ({ page, request }) => {
      expect((await request.post("/__test/digest-today")).ok()).toBe(true);
      await signIn(page);
      // The count is held: the calendar alone says the digest is written.
      const status = await holdStatus(page);
      await page.goto("/");
      await status.arrived;
      await expect(sentence(page)).toHaveText(copy.inDigest);
      await expect(page.getByTestId("today-empty-pending")).toHaveCount(0);
      status.release();
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(copy.inDigest);
      // And with a count of 0 (a digest written from earlier days' items): still the digest's sentence.
      await page.unroute("**/v1/status");
      await noSavesToday(page, request);
      await page.goto("/");
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(copy.inDigest);
    });

    test("the count is still on its way for this load: 'loading', not either sentence; then the answer decides", async ({ page, request }) => {
      await signIn(page);
      await emptyTodayList(page, request);
      await watchEmptyTexts(page);
      const status = await holdStatus(page);
      const items = page.waitForResponse((r) => r.url().includes("/v1/items?state=today") && r.ok());
      const calendar = page.waitForResponse((r) => r.url().includes("/v1/calendar") && r.ok());
      await page.goto("/");
      await status.arrived;
      await items;
      await calendar;
      // The list is in and empty and the calendar says no digest; the count has not answered: nothing is said about what was saved.
      await expect(page.getByTestId("today-empty-pending")).toBeVisible();
      await expect(sentence(page)).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(NOTHING_SAVED);
      status.release();
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      await expect(page.getByTestId("today-empty-pending")).toHaveCount(0);
      // Only "loading" and then the true sentence were ever there.
      const texts = await emptyTexts(page);
      expect(texts.map((x) => x.split(":")[0])).toEqual(["today-empty-pending", "today-empty"]);
      expect(texts.some((x) => NOTHING_SAVED.test(x))).toBe(false);
    });

    test("the count could not be read: that is said, not 'nothing saved today yet'; trying again shows the real answer", async ({ page, request }) => {
      await signIn(page);
      await emptyTodayList(page, request);
      await watchEmptyTexts(page);
      let fail = true;
      await page.route("**/v1/status", (route) => (fail ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "down" } }) }) : route.continue()));
      await page.goto("/");
      await expect(page.getByTestId("today-empty-unknown")).toContainText(copy.unknown);
      await expect(sentence(page)).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(NOTHING_SAVED);
      fail = false;
      await page.getByTestId("today-empty-unknown").getByRole("button").click();
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      await expect(page.getByTestId("today-empty-unknown")).toHaveCount(0);
      expect((await emptyTexts(page)).some((x) => NOTHING_SAVED.test(x))).toBe(false);
    });

    test("a save while the page is open: the list fills; deleting it again leaves 'nothing here is waiting', with the count of this load", async ({ page, request }) => {
      // A new account, so the day starts with no save at all and the count is this test's own.
      await reset(request, { empty: true });
      await signIn(page);
      await expect(page.getByTestId("today-empty")).toHaveCount(0);
      const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `qa138-${lang}-${test.info().project.name}` };
      const saved = await request.post("/v1/items", { headers, data: { kind: "text", text: "qa138 probe" } });
      expect(saved.ok()).toBe(true);
      await page.goto("/");
      await expect(page.locator(".page.today li.today-row")).toHaveCount(1);
      await expect(sentence(page)).toHaveCount(0);
      await emptyTodayList(page, request);
      await page.goto("/");
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      await countAnswered(page);
      await expect(sentence(page)).toHaveText(copy.noneLeft);
      await expect(page.locator("main")).not.toContainText(NOTHING_SAVED);
    });
  });
}
