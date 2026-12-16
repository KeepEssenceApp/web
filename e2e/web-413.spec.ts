// web#413: Today, opened again, listed what the daily digest had already taken, and not what had come in since.
// Before: Today asked for its list when it was put on the page, at a refresh (a save or a mark made on this page), while
// an item waited for its analysis, and when the tab became visible again. A page that stays on the screen with every item
// analysed is at none of those: the digest took the day's items, something was saved elsewhere, and the page went on
// showing the list of the evening before, with its count. Pressing "Today" in the row of pages changed nothing (the
// address is the same, nothing is loaded), and neither did coming back to the window from another window, which on a
// desktop was visible all along. Saving a new item on the page read the list again, and then it was right.
// Now both are a coming back to Today: one quiet ask for the list each. Which items are on the list is the core's
// answer, as before.
// Synthetic data only: the fake core's `/__test/today-list` makes the list, `/__test/digest-today` is the digest being
// written (every item of today gets its day and leaves `state=today`), and what comes in since is saved with the page's
// own credential from outside the page and analysed by `/__test/analyse`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list and digest-today hooks");
test.beforeEach(async ({ request }) => reset(request));

const rows = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row[data-item]');
const ids = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
const head = (page: Page) => page.getByTestId("today-list-head");

/** Today holds two analysed items nobody has marked, and the page is open on it. */
async function open(page: Page, request: APIRequestContext) {
  // The page's timers are the test's to move.
  await page.clock.install();
  expect((await request.post("/__test/today-list", { data: { analysed: 2, waiting: 0, handled: false } })).ok()).toBe(true);
  await signIn(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(head(page)).toHaveText("新的在前 · 还有 2 条");
  expect(await ids(page)).toEqual(["it_a0001", "it_a0002"]);
}

/** How many times the page asks the core for today's list from now on. */
function listAsks(page: Page) {
  const seen = { list: 0 };
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (r.method() === "GET" && url.pathname === "/v1/items" && url.searchParams.get("state") === "today") seen.list++;
  });
  return seen;
}

/**
 * The daily digest is written and takes both items; after it one more is saved from another device and analysed. The
 * page is told nothing, and stays on the screen for a minute: it asks for nothing, and still shows the two.
 */
async function digestTakesThem(page: Page, request: APIRequestContext, seen: { list: number }) {
  expect(await (await request.post("/__test/digest-today")).json()).toMatchObject({ items: 2 });
  const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `web-413-${Date.now()}-${Math.random()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url: "https://example.org/web-413-saved-after-the-digest" } });
  expect(saved.ok()).toBe(true);
  const id = (await saved.json()).item_id as string;
  expect((await request.post("/__test/analyse", { data: { item_id: id } })).ok()).toBe(true);
  // What the core says now: the one new item, and neither of the two.
  const now = await (await request.get("/v1/items?state=today&limit=100", { headers: { Authorization: headers.Authorization } })).json();
  expect(now.items.map((i: { id: string }) => i.id)).toEqual([id]);
  await page.clock.fastForward(61000);
  expect(seen.list).toBe(0);
  expect(await ids(page)).toEqual(["it_a0001", "it_a0002"]);
  return id;
}

/** The list is the core's: the one item that came in since, counted as one, and the two the digest took are gone. Asked once, quietly. */
async function expectTheListOfNow(page: Page, id: string, seen: { list: number }) {
  await expect(rows(page)).toHaveCount(1);
  expect(await ids(page)).toEqual([id]);
  await expect(head(page)).toHaveText("新的在前 · 还有 1 条");
  expect(seen.list).toBe(1);
  // Nothing was loaded again, and nothing on the page said an error.
  await expect(page.locator('.page.today [role="alert"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { web413?: boolean }).web413)).toBe(true);
}

/** A mark a reload would wipe. */
const mark = (page: Page) => page.evaluate(() => void ((window as unknown as { web413: boolean }).web413 = true));

test("web#413: the digest took Today's items while the page stood open; pressing “Today” in the row of pages shows the list as it is now, with its count", async ({ page, request }) => {
  await open(page, request);
  await mark(page);
  const seen = listAsks(page);
  const id = await digestTakesThem(page, request, seen);

  await page.locator('a.nav-entry[data-entry="today"]').click();
  await expectTheListOfNow(page, id, seen);
  // One press is one ask: nothing goes on asking after it.
  await page.clock.fastForward(61000);
  expect(seen.list).toBe(1);
});

test("web#413: the digest took Today's items while the window stood behind another one; coming back to the window shows the list as it is now, with its count", async ({ page, request }) => {
  await open(page, request);
  await mark(page);
  const seen = listAsks(page);
  // Another window takes the keyboard. The tab is visible all along: the browser reports no `visibilitychange`.
  await page.evaluate(() => void window.dispatchEvent(new Event("blur")));
  const id = await digestTakesThem(page, request, seen);

  await page.evaluate(() => void window.dispatchEvent(new Event("focus")));
  await expectTheListOfNow(page, id, seen);
  // A window that is given the keyboard without having lost it was never away: nothing is asked for that.
  await page.evaluate(() => void window.dispatchEvent(new Event("focus")));
  await page.clock.fastForward(1500);
  expect(seen.list).toBe(1);
});

test("web#413: a tab that comes back is visible again and has the keyboard again, in either order: that is one coming back and one ask", async ({ page, request }) => {
  await open(page, request);
  const seen = listAsks(page);
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const keyboard = (has: boolean) => page.evaluate((h) => void window.dispatchEvent(new Event(h ? "focus" : "blur")), has);

  // Visible first, then the keyboard.
  await keyboard(false);
  await hide(true);
  await hide(false);
  await keyboard(true);
  await expect.poll(() => seen.list).toBe(1);
  await page.clock.fastForward(1500);
  expect(seen.list).toBe(1);

  // The keyboard first, then visible.
  await keyboard(false);
  await hide(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => seen.list).toBe(2);
  await page.clock.fastForward(1500);
  expect(seen.list).toBe(2);
});
