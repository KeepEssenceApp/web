// web#137: each time Today comes back to the front it asks for its list once, quietly.
// Before: with a list on the page in which nothing waited, nothing asked again. What was saved from another app while the
// page was behind it was not on the list until the page was loaded again.
// Synthetic data only: the fake core's `/__test/today-list` makes the list, and the "other app" is a save made with the
// page's own credential from outside the page. Going behind another app and coming back is the browser's
// `visibilitychange`, given to the page by hand. A real phone (its browser, and the page kept on its main screen) is
// the tester's check.
// Since web#245 Today is one list, newest saved first: what was saved elsewhere is the first card of it and says "just
// in" (刚收到), where there used to be a group "just saved" above the analyses. The cards with an analysis and the ones
// nobody has analysed yet are told apart here by their mark.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, openInbox, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list hook");
test.beforeEach(async ({ request }) => reset(request));

const rows = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row[data-item]');
const row = (page: Page, id: string) => page.locator(`.page.today [data-part="list"] li.today-row[data-item="${id}"]`);
/** The cards that carry an analysis. */
const cards = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row[data-item]:not([data-mark="received"]):not([data-mark="working"])');
/** The cards of items nobody has analysed yet: "just in" for the first ten minutes, "not analysed yet" after. */
const waitingRows = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row[data-item]:is([data-mark="received"], [data-mark="working"])');
/** The card is the first of the list, and says "just in". */
async function expectFirstJustIn(page: Page, id: string) {
  await expect(row(page, id)).toBeVisible();
  await expect(row(page, id)).toHaveAttribute("data-mark", "received");
  await expect(row(page, id).getByTestId("mark")).toHaveText("已收到");
  await expect(rows(page).first()).toHaveAttribute("data-item", id);
}

/** Today holds `analysed` analyses nobody has marked and `waiting` items not analysed yet, and the page is open on it. */
async function open(page: Page, request: APIRequestContext, analysed: number, waiting: number) {
  // The page's timers are the test's to move: the status line's look once a minute does not run on its own.
  await page.clock.install();
  expect((await request.post("/__test/today-list", { data: { analysed, waiting, handled: false } })).ok()).toBe(true);
  await signIn(page);
  await expect(cards(page)).toHaveCount(analysed);
  await expect(waitingRows(page)).toHaveCount(waiting);
  await page.waitForLoadState("networkidle");
}

/** What the page asks the core for from now on: the list of today's items, the status and the calendar. */
function asks(page: Page) {
  const seen = { list: 0, status: 0, calendar: 0 };
  page.on("request", (r) => {
    if (r.method() !== "GET") return;
    const url = new URL(r.url());
    if (url.pathname === "/v1/items" && url.searchParams.get("state") === "today") seen.list++;
    if (url.pathname === "/v1/status") seen.status++;
    if (url.pathname === "/v1/calendar") seen.calendar++;
  });
  return seen;
}

/**
 * What the page has asked the core for from now on and has no answer to yet. `none()` waits until there is nothing.
 * `waitForLoadState("networkidle")` does not say that on this page: the page was idle once, when it was loaded, and
 * from then on that wait is over at once, whatever is on its way (web#326).
 */
function onTheirWay(page: Page) {
  const going = new Set<unknown>();
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/v1/")) going.add(r);
  });
  page.on("requestfinished", (r) => going.delete(r));
  page.on("requestfailed", (r) => going.delete(r));
  return { none: () => expect.poll(() => going.size).toBe(0) };
}

/** The page goes behind another app (`hidden`) or comes back to the front, as the browser tells it. */
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
/** Away and back. The page hears that it was away, so this is a coming back of its own however soon after the last one. */
async function comeBack(page: Page) {
  await hide(page, true);
  await hide(page, false);
}

/** A link saved from another app with this device's credential: the page is not told. */
async function saveElsewhere(page: Page, request: APIRequestContext, url: string) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `web-137-${Date.now()}-${Math.random()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url } });
  expect(saved.ok()).toBe(true);
  return (await saved.json()).item_id as string;
}

/**
 * From now on the page keeps count of what would show the owner that it is reading or that a read failed, inside Today's
 * own page (the status line above it is not Today's list): the "loading" sentence, the sentence for a list that is empty
 * and not yet understood, and an error. Also a mark that a reload would wipe.
 */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { web137: { loading: number; error: number; stayed: boolean } };
    w.web137 = { loading: 0, error: 0, stayed: true };
    const look = () => {
      if (document.querySelector('.page.today > [aria-busy="true"], .page.today [data-testid="today-empty-pending"]')) w.web137.loading++;
      if (document.querySelector('.page.today [role="alert"]')) w.web137.error++;
    };
    look();
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy", "role"] });
  });
const watched = (page: Page) => page.evaluate(() => (window as unknown as { web137?: { loading: number; error: number; stayed: boolean } }).web137);
const QUIET = { loading: 0, error: 0, stayed: true };

/** A phone has no status line since web#282: what it says of the day is the list itself. */
const onPhone = () => test.info().project.name === "phone";
/** The status line's "N waiting" (not on a phone). Until web#285 a wide screen said the same number in the column beside
 *  the list too; that column shows the open item now. */
async function expectWaiting(page: Page, n: number, _wide: boolean) {
  if (!onPhone()) await expect(page.locator(".status").first()).toContainText(`${n} 条在等`);
}

test("web#137: Today is open with nothing waiting, a link is saved from another app, and coming back shows it: no reload, nothing says “loading”, what was typed stays", async ({ page, request, isMobile }) => {
  await open(page, request, 2, 0);
  await expectWaiting(page, 0, !isMobile);
  await openInbox(page);
  await page.locator(".inbox-box").fill("写到一半的话");
  await watch(page);
  const seen = asks(page);

  // In front, with nothing waiting: the page asks for nothing. A minute passes; only the status line takes its look.
  await page.clock.fastForward(61000);
  await page.waitForLoadState("networkidle");
  expect(seen.list).toBe(0);

  // Behind another app. Something is saved there. Nothing is asked while the page is behind it.
  await hide(page, true);
  const id = await saveElsewhere(page, request, "https://example.org/web-137-saved-from-another-app");
  await page.clock.fastForward(61000);
  expect(seen.list).toBe(0);
  await expect(waitingRows(page)).toHaveCount(0);

  // Back in front: the new item is on the list, and the rest of the page says the same.
  await hide(page, false);
  await expectFirstJustIn(page, id);
  await expect(waitingRows(page)).toHaveCount(1);
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByTestId("today-list-head")).toHaveText("新的在前 · 共 3 条");
  await expectWaiting(page, 1, !isMobile);
  await page.waitForLoadState("networkidle");
  // The same page, not loaded again; nothing on it said it was reading; what was typed is still there.
  expect(await watched(page)).toEqual(QUIET);
  await expect(page.locator(".inbox-box")).toHaveValue("写到一半的话");
  await expect(page.locator(".said")).toHaveCount(0);
});

test("web#137: coming back with no network leaves the list as it was and shows no error; the next coming back, with the network, shows what was saved meanwhile", async ({ page, request, context, isMobile }) => {
  await open(page, request, 2, 0);
  const before = await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-item")));
  await watch(page);
  const seen = asks(page);

  await hide(page, true);
  const id = await saveElsewhere(page, request, "https://example.org/web-137-saved-while-offline");
  await context.setOffline(true);
  const failed = page.waitForEvent("requestfailed", (r) => new URL(r.url()).pathname === "/v1/items");
  await hide(page, false);
  await failed;
  // The one ask was made and got no answer. The page is as it was: the same cards, no error, nothing said, nothing "loading".
  expect(seen.list).toBe(1);
  await page.clock.fastForward(500);
  await expect(cards(page)).toHaveCount(2);
  expect(await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-item")))).toEqual(before);
  await expect(waitingRows(page)).toHaveCount(0);
  await expect(page.locator('.page.today [role="alert"]')).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
  expect(await watched(page)).toEqual(QUIET);
  // It does not go on asking by itself: the failed ask started nothing.
  await page.clock.fastForward(31000);
  expect(seen.list).toBe(1);

  // The network is back, and so is the page, a second time: now it shows the item.
  await context.setOffline(false);
  await comeBack(page);
  await expectFirstJustIn(page, id);
  await expectWaiting(page, 1, !isMobile);
  expect(await watched(page)).toEqual(QUIET);
});

test("web#137: a core that answers the ask with an error changes nothing on the page either", async ({ page, request }) => {
  await open(page, request, 2, 0);
  await watch(page);
  const seen = asks(page);
  expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items$" } })).ok()).toBe(true);
  const failed = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items" && r.status() === 500);
  await comeBack(page);
  await failed;
  await page.clock.fastForward(500);
  expect(seen.list).toBe(1);
  await expect(cards(page)).toHaveCount(2);
  await expect(page.locator('.page.today [role="alert"]')).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
  expect(await watched(page)).toEqual(QUIET);
});

test("web#137: one coming back is one ask for the list and nothing else when the list is the same; a page loaded again asks as a page that opens does", async ({ page, request }) => {
  await open(page, request, 2, 0);
  await watch(page);
  const seen = asks(page);

  // Nothing changed on the core: one request for the list, none for the status or the calendar, and the page is as it was.
  await comeBack(page);
  await expect.poll(() => seen.list).toBe(1);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual({ list: 1, status: 0, calendar: 0 });
  // The browser reports one coming back twice when it brings a kept page back: it was told it is hidden and left, and is
  // told it is shown again (`pageshow`) and visible (`visibilitychange`). Right after the coming back above, with no time
  // between: it was away, so it is a coming back of its own, and its two reports are one ask.
  await page.evaluate(() => {
    const state = (hidden: boolean) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    };
    state(true);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    state(false);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => seen.list).toBe(2);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual({ list: 2, status: 0, calendar: 0 });
  // The same two reports with nothing before them that said the page had gone anywhere (a going away the browser did not
  // report), again with no time between: they count, and are still one ask.
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => seen.list).toBe(3);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual({ list: 3, status: 0, calendar: 0 });
  // Only that pair is one. Two reports of the same kind are two comings back, even in the same moment and with no going
  // away between them: nothing is passed over on the clock alone, and one ask too many does no harm.
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => seen.list).toBe(5);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual({ list: 5, status: 0, calendar: 0 });
  // The showing of a page that was loaded (`pageshow`, not kept) is not a coming back: that page has just asked.
  await page.evaluate(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })));
  await page.clock.fastForward(500);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual({ list: 5, status: 0, calendar: 0 });
  expect(await watched(page)).toEqual(QUIET);
  await expect(cards(page)).toHaveCount(2);

  // The system took the page away and it is opened again: it loads as it always did, one read of the list, no ask on top
  // of it. (Until web#285 the column beside the list on a wide screen read the list a second time; it shows the open item now.)
  seen.list = 0;
  await page.reload();
  await expect(cards(page)).toHaveCount(2);
  await page.waitForLoadState("networkidle");
  await page.clock.fastForward(500);
  expect(seen.list).toBe(1);
});

test("web#137: with an item waiting, the list's own ask at a coming back is the only one, and a read that fails is shown as before (QA #116)", async ({ page, request }) => {
  await open(page, request, 1, 1);
  const seen = asks(page);
  await comeBack(page);
  await expect.poll(() => seen.list).toBe(1);
  await page.waitForLoadState("networkidle");
  expect(seen.list).toBe(1);
  await expect(waitingRows(page)).toHaveCount(1);

  // That ask is not the quiet one of web#137: when it fails, the list is taken away and the error is shown, as it was.
  expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items$" } })).ok()).toBe(true);
  await comeBack(page);
  await expect(page.locator('.page.today [role="alert"]')).toBeVisible();
  await expect(waitingRows(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- KE QA's return on web#140 (comment 7438729914)
// Both start from Today with a list on it and nothing in it waiting, and nothing in them ever waits: the asks of QA #116
// (an item waiting, a read that failed) are never on.

/** From now on only the first read of today's list is answered: every one after it gets a 503. Counts them. */
async function onlyFirstListRead(page: Page) {
  const reads = { n: 0 };
  await page.route(
    (url) => url.pathname === "/v1/items" && url.searchParams.get("state") === "today",
    (route) =>
      route.request().method() !== "GET" || ++reads.n === 1
        ? route.continue()
        : route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "Service Unavailable" } }) }),
  );
  return reads;
}

test("web#137 (QA on web#140): the list a coming back has read is not read again for the refresh it raises; a read of the list that fails right after it takes nothing away, shows no error and starts no asking", async ({ page, request, isMobile }) => {
  await open(page, request, 2, 0);
  // The count of today's saves, as the core says it: the status line shows it, and a phone has no status line.
  const savedBefore = Number((await (await request.get("/v1/status", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).json()).saved_today);
  expect(savedBefore).toBeGreaterThan(0);
  await watch(page);
  const seen = asks(page);
  const going = onTheirWay(page);

  // Behind another app. A link is saved there and its analysis lands: three analyses on the core, nothing waiting.
  await hide(page, true);
  const id = await saveElsewhere(page, request, "https://example.org/web-140-read-once");
  expect((await request.post("/__test/analyse", { data: { item_id: id } })).ok()).toBe(true);
  // QA's case: the first read of the list after the coming back is answered, the one right after it is not. Here: none after it is.
  const reads = await onlyFirstListRead(page);
  await hide(page, false);

  // The new analysis is on the list, and the rest of the page says the same: the status line, and on a wide screen the
  // column beside the list, whose count of analyses is of the list that was read.
  // It was saved last, so it is the first card; it has its analysis already, so it says the verdict and not "just in".
  await expect(row(page, id)).toBeVisible();
  await expect(row(page, id)).toHaveAttribute("data-mark", "good_to_know");
  await expect(rows(page).first()).toHaveAttribute("data-item", id);
  await expect(cards(page)).toHaveCount(3);
  if (!onPhone()) await expect(page.locator(".status").first()).toContainText(`今天存入了 ${savedBefore + 1} 条`);
  // The refresh the list raised comes a frame after the cards, and a phone has no status line to wait on: wait for the
  // refresh's own asks, and for every answer, before saying what it did not do (it was counted too soon, web#326).
  await expect.poll(() => seen.status).toBeGreaterThan(0);
  await expect.poll(() => seen.calendar).toBeGreaterThan(0);
  await going.none();
  // The list that was read is still there, and nothing on the page says a read failed.
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator(".said")).toHaveCount(0);
  expect(await watched(page)).toEqual(QUIET);
  // One read of the list for the whole page, and the status and the calendar were asked for.
  expect(reads.n).toBe(1);
  expect(seen.list).toBe(1);
  expect(seen.status).toBeGreaterThan(0);
  expect(seen.calendar).toBeGreaterThan(0);

  // In front for 16 seconds: nothing asks for the list again by itself, and the page is as it was.
  await page.clock.fastForward(16000);
  await going.none();
  expect(reads.n).toBe(1);
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  expect(await watched(page)).toEqual(QUIET);
  if (!isMobile) await expect(page.getByTestId("panel")).toBeVisible();
});

test("web#137 (QA on web#140): behind another app and back again 650 ms after the last coming back is a coming back of its own: what was saved meanwhile shows at that one, not at the one after", async ({ page, request, isMobile }) => {
  await open(page, request, 2, 0);
  await watch(page);
  const seen = asks(page);
  // When the page is told it is visible, by its own clock. The clock's time is held by the test, so the two comings back
  // are 650 ms apart whatever the machine's speed; its timers go on.
  await page.evaluate(() => {
    const w = window as unknown as { web137Fronts: number[] };
    w.web137Fronts = [];
    document.addEventListener("visibilitychange", () => void (document.visibilityState === "visible" && w.web137Fronts.push(Date.now())));
  });
  const at = (await page.evaluate(() => Date.now())) + 5000;

  // The first coming back: nothing changed, one ask, answered.
  await page.clock.setFixedTime(at);
  await comeBack(page);
  await expect.poll(() => seen.list).toBe(1);
  await page.waitForLoadState("networkidle");
  await expect(waitingRows(page)).toHaveCount(0);

  // Behind another app again. A link is saved there. Back in front 650 ms after the first time.
  await hide(page, true);
  const id = await saveElsewhere(page, request, "https://example.org/web-140-back-within-the-second");
  await page.clock.setFixedTime(at + 650);
  await hide(page, false);
  expect(await page.evaluate(() => (window as unknown as { web137Fronts: number[] }).web137Fronts)).toEqual([at, at + 650]);

  // This coming back asked, and shows the item: no third one is needed.
  await expectFirstJustIn(page, id);
  await expect(waitingRows(page)).toHaveCount(1);
  await expectWaiting(page, 1, !isMobile);
  await page.waitForLoadState("networkidle");
  expect(seen.list).toBe(2);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  expect(await watched(page)).toEqual(QUIET);
});
