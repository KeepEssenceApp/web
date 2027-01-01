import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

export const FAKE = !process.env.BASE_URL || process.env.FAKE === "1";
export const EMAIL = process.env.LOGIN_EMAIL ?? "reader@example.com";

/** Put the fake back to its seed. Against a real core this does nothing. */
/**
 * KE_E2E_TODAY=<a moment, ISO>: the cases are run as on that day (web#933). A reset that names no moment of its own
 * stands the fake there, and a page that is signed in and was not stood anywhere by its case is stood there too. For
 * finding out by hand what a night will do (the first of a month, the first of January); nothing sets it otherwise.
 * A case that stands at a day of its own (`resetAtNoon`, `atNoon`) is not moved by it.
 */
const TODAY = process.env.KE_E2E_TODAY || null;
const stood = new WeakSet<Page>();
export async function reset(request: APIRequestContext, body: Record<string, unknown> = {}) {
  if (FAKE) expect((await request.post("/__test/reset", { data: TODAY && !("now" in body) ? { now: TODAY, ...body } : body })).ok()).toBe(true);
}

/**
 * The minute the cases that compare days stand at (web#464): 12:00 on 16 December 2026 where the seeded user lives
 * (Asia/Shanghai). A case that read the real clock for "yesterday" and let the fake read it again at its reset was a
 * day apart from the fake whenever midnight in Shanghai fell between the two: every night at 03:00 in Sydney, for
 * whichever case was running then. The 16th, so that the last six days are in the month that is on the page.
 */
export const NOON = "2026-12-16T04:00:00.000Z";
/** The day `n` days before NOON, where the seeded user lives. Only for an account that was put there by `resetAtNoon`. */
export const dayAgo = (n: number) => new Date(Date.parse(NOON) + 8 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
/**
 * The day it is in Asia/Shanghai, where the cases' account lives, with the page's clock held at the instant it was
 * read (its timers run as ever): the page's "today" is then this day for as long as the case runs, whatever the
 * real clock does meanwhile. Midnight there falls inside the nightly run (as in ticket 464). Asked again for the same
 * page, the same day. The fake core stays on the real clock: nothing these cases read from it goes by its day.
 */
const heldToday = new WeakMap<Page, string>();
export async function todayHeld(page: Page): Promise<string> {
  const had = heldToday.get(page);
  if (had) return had;
  const at = new Date();
  await page.clock.setFixedTime(at);
  const day = new Date(at.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  heldToday.set(page, day);
  return day;
}
/**
 * The fake back to its seed with its clock at NOON (`now` of `/__test/reset`, web#353; it runs on from there), and the
 * browser's clock held at the same minute (its timers run as ever), so the core's days, the page's and the case's
 * (`dayAgo`) are counted from one minute, whatever the hour of the run. Before the page is opened: a reset signs
 * every device out. The next `reset` without `now` puts the fake back on the real clock.
 */
export async function resetAtNoon(request: APIRequestContext, page: Page, body: Record<string, unknown> = {}) {
  await reset(request, { now: NOON, ...body });
  await atNoon(page);
}
/** The page's clock stood at NOON, for a case that resets the fake there itself (`{ now: NOON }`). `ahead`: so long after it. */
export async function atNoon(page: Page, ahead = 0) {
  stood.add(page);
  await page.clock.setFixedTime(new Date(Date.parse(NOON) + ahead));
}
/**
 * As `resetAtNoon`, for a case that reads how long ago something was in minutes ("8 分钟前"). The fake's clock goes
 * on from NOON while the page's stands, so with the page at NOON itself what the fake put "8 minutes ago" a second
 * later is 7 minutes and 59 seconds ago on the page. The page stands half a minute after NOON instead: whatever
 * the fake puts within that half minute is as many whole minutes ago on the page as the case gave it.
 */
export async function resetJustAfterNoon(request: APIRequestContext, page: Page, body: Record<string, unknown> = {}) {
  await reset(request, { now: NOON, ...body });
  await atNoon(page, 30e3);
}

/** The sign-in code: fixed in the fake; from the environment or the admin interface otherwise. */
export async function loginCode(request: APIRequestContext): Promise<string> {
  if (FAKE) return "246810";
  if (process.env.LOGIN_CODE) return process.env.LOGIN_CODE;
  // The core's operator interface (not part of the contract): invite, then mint a code.
  const headers = { Authorization: `Bearer ${process.env.ADMIN_SECRET ?? ""}` };
  // ADMIN_URL: the core itself, when BASE_URL is a dev server that does not forward /admin.
  const admin = (process.env.ADMIN_URL ?? "").replace(/\/$/, "");
  await request.post(`${admin}/admin/invites`, { headers, data: { email: EMAIL } });
  const res = await request.post(`${admin}/admin/login-codes`, { headers, data: { email: EMAIL } });
  expect(res.ok(), "set LOGIN_CODE or ADMIN_SECRET to sign in against a real core").toBe(true);
  return (await res.json()).code;
}

/** The address of the fake's second account (web#604): who signs in with it is someone else. Only the fake has it. */
export const SECOND_EMAIL = "second-reader@example.com";

export async function signIn(page: Page, path = "/", email = EMAIL) {
  if (TODAY && !stood.has(page)) await page.clock.setFixedTime(new Date(TODAY));
  await page.goto(path);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('button[type="submit"]').click();
  // The page's own request makes a fresh code. Wait until it has answered (the code field is
  // shown) before fetching the code the operator would pass on, or the page's request can land
  // second and replace it.
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toHaveCount(0);
}

/**
 * The storage emptied under a page that is open and signed in, and that page at the sign-in form for it.
 * A page whose credential is gone loads itself again the next time it asks the core for something (`pageStands`,
 * src/session.ts). When that is, is the page's own business: a `goto` that meets it ends as "interrupted by another
 * navigation" or `net::ERR_ABORTED` (web#619, web#676). So it is not left to chance here: the page is told to load
 * itself again in the same breath as the storage goes, and the form is waited for. A `signIn` after this finds a page
 * that stands still.
 */
export async function forgetHere(page: Page) {
  await page.evaluate(() => {
    localStorage.clear();
    setTimeout(() => location.reload(), 0);
  });
  await expect(page.locator('input[type="email"]')).toBeVisible();
}

export const credentialOf = (page: Page) => page.evaluate(() => localStorage.getItem("ke.credential") ?? "");

export async function state(request: APIRequestContext) {
  return (await request.get("/__test/state")).json();
}

/**
 * As long as a hand takes to press another mark where it has just pressed one. For half a second after a mark is
 * pressed with the pointer or a finger, a press at that place does nothing when what is there now is another mark,
 * or the same mark of another item (src/second-press.ts, ticket 824): a case that marks an item and then presses
 * the mark that came to that place waits this long first, as a person who has looked at what came does.
 */
export const aHandLater = (page: Page) => page.waitForTimeout(600);

/** A real finger swipe through the browser's touch input. */
export async function swipe(page: Page, selector: string, dx: number) {
  await page.locator(selector).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await page.locator(selector).first().boundingBox())!;
  const y = box.y + Math.min(60, box.height / 2);
  const x0 = box.x + box.width / 2;
  const cdp = await page.context().newCDPSession(page);
  const point = (x: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x0) });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x0 + (dx * i) / 8) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/**
 * The box to type or paste into. The row at the foot of every page has one "+" (web#283 on a phone; every width since
 * web#285): it reads the clipboard, and with nothing there it says so and offers "写一段", which opens the box. Only
 * the page that only saves has the small round button beside "Save from clipboard", which opens it at once.
 *
 * So that the "+" never asks the machine this runs on for its clipboard, a stand-in with nothing on it is put in its
 * place in the open document first, it is checked to be there before anything is pressed and again once the press
 * has been taken (a page that had changed in between would have its own clipboard back), and it is taken away again
 * once the layer is open. A case that presses the "+" itself is another matter: its file names the clipboard and is
 * left out on a Mac.
 *
 * tests/e2e-clipboard.test.ts lets four lines of this function through, word for word and one after the other: the
 * stand-in put, seen, the press, seen again. Nothing may be put between them, and every other line here is held to
 * the rule the other shared files are held to. Change those four lines and that test has to be changed with them.
 */
export async function openInbox(page: Page) {
  const sheet = page.getByTestId("inbox-sheet");
  if (await sheet.isVisible()) return;
  // Right after a load neither control may be drawn yet. Which of the two this page has is known once one is there:
  // looked for too early, a phone's "+" would be taken for missing and the wide screen's button waited for in vain.
  await expect(saveControl(page)).toBeVisible();
  const plus = page.getByTestId("dock-plus");
  if (await plus.isVisible()) {
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { standIn: true, read: async () => [], readText: async () => "" } }));
    expect(await page.evaluate(() => (navigator.clipboard as unknown as { standIn?: boolean }).standIn)).toBe(true);
    await plus.click();
    expect(await page.evaluate(() => (navigator.clipboard as unknown as { standIn?: boolean }).standIn)).toBe(true);
    // Below 1024 px the press read the (empty) clipboard and said so, with "Write something"; from 1024 px the press
    // itself opened the box and read nothing.
    // Which of the two it is is told by the width, not by what is on the screen: a notice of an earlier save has a
    // "Write something" of its own, and it would be pressed in the moment before the box is drawn.
    if (!wide(page)) await page.getByTestId("said-write").click();
    await expect(sheet).toBeVisible();
    // The navigator's own is on its prototype: taking the stand-in off the object gives it back.
    await page.evaluate(() => delete (navigator as unknown as { clipboard?: unknown }).clipboard);
    return;
  }
  await page.getByTestId("inbox-open").click();
  await expect(sheet).toBeVisible();
}

/** The page is on the screen and ready to save from: the "+" of the row at its foot (web#283, web#285); the bar's small button on the page that only saves. */
export const saveControl = (page: Page) => page.locator('[data-testid="inbox-open"], [data-testid="dock-plus"]');

/**
 * The sentence of the notice at the top. After a save on a phone the notice also holds what can be pressed, "Undo" and
 * "Write something" (web#283): this is its sentence without their words. A notice that has no such row is the whole
 * notice, as it always was, so a case that held a notice to one sentence and nothing else still does.
 */
export const saidSentence = (page: Page) => page.locator(".said:not(.acts), .said.acts > span:not(.said-acts)");

/** The original of an item is shut when there is a reading to start from: open it, the way a user does. */
export async function openOriginal(page: Page) {
  const d = page.locator("details.original");
  if ((await d.getAttribute("open")) === null) await d.locator("> summary").click();
  await expect(d).toHaveAttribute("open", "");
}

/**
 * What the site published about the iPhone shortcut (`/ios/latest.json`), as a test needs it: the committed file with
 * `way` taken out, then `change` put in. Without `way` it is the shortcut that saves by itself, which is what every
 * test that does not say otherwise is about, whichever kind the committed file names at the time.
 *
 * An answer given this way is slower than the site's own: it goes through this process and back. Today's list is
 * asked for a moment after the file and would often be on the page first, which the site's own answer is not; and the
 * card that asks someone to install is not put in once the list is there (web#429). So while such an answer is on its
 * way, the answer to Today's list is held back until it has been given: the order is the one a visit has, every run.
 * A case that answers for the file itself is not held to any order: that is how a late answer is made.
 */
const onTheirWay = new WeakMap<Page, Set<Promise<void>>>();
export async function publishedAs(page: Page, change: Record<string, unknown> = {}) {
  let going = onTheirWay.get(page);
  if (!going) {
    onTheirWay.set(page, (going = new Set()));
    const waited = going;
    await page.route(
      (url) => url.pathname === "/v1/items",
      async (route) => {
        if (route.request().method() === "GET") await Promise.all([...waited]);
        await route.fallback();
      },
    );
  }
  const answers = going;
  await page.route("**/ios/latest.json", async (route) => {
    let given!: () => void;
    const answer = new Promise<void>((done) => void (given = done));
    answers.add(answer);
    try {
      const res = await route.fetch();
      const { way: _way, ...rest } = (await res.json()) as Record<string, unknown>;
      await route.fulfill({ response: res, json: { ...rest, ...change } });
    } finally {
      answers.delete(answer);
      given();
    }
  });
}

/**
 * Presses a card of Today and gets to the item's whole page. On a phone the card first brings the item's
 * sheet up over the list (web#284), and the sheet's last row leads on to the whole page; on a wider screen
 * the card opens the item itself.
 */
export async function pressCard(page: Page, card: Locator, how: "click" | "tap" = "click") {
  await card[how]();
  if ((page.viewportSize()?.width ?? 1280) > 760) return;
  const whole = page.getByTestId("item-sheet-full");
  await expect(whole).toBeVisible();
  await whole[how]();
}

/**
 * What is pressed to open an item of Today: its card, or, when it was dealt with, its line under "handled" at the foot
 * of the list (web#368). That line is opened first when it is shut.
 */
export async function todayLink(page: Page, id: string): Promise<Locator> {
  const row = page.locator(`.page.today li.today-row[data-item="${id}"]`);
  await expect(row).toHaveCount(1);
  const line = page.locator('[data-testid="today-handled"] > button');
  if ((await row.locator("a.tdone").count()) > 0 && (await line.getAttribute("aria-expanded")) === "false") await line.click();
  return row.locator("a");
}
/** The page's order with `handled` under the line "handled" (web#368): `all` is the list as saved, newest first. */
export const handledLast = (all: readonly string[], ...handled: string[]) => [...all.filter((id) => !handled.includes(id)), ...all.filter((id) => handled.includes(id))];

/** From this width a list has a column beside it (the app's `WIDE`), and Today's column always has an item open (web#285). */
/**
 * The rows of the list on the page have come in (web#384): none is on its way any more. With motion on
 * (KE_E2E_MOTION=1, web#386) a list's rows come in over half a second, each from 8 px lower: a case that measures
 * where a row stands, to compare it with where it stands later, waits for this first. With less motion asked for
 * nothing comes in, and this is over at once.
 */
export const cameIn = (page: Page) => expect.poll(() => page.evaluate(() => document.querySelectorAll(".enters").length)).toBe(0);
/**
 * How wide what is read beside a list may be at a screen's width (`--ke-read-width`, web#427): three quarters of
 * the column beside the list, 640 at the least and 800 at the most. The list is 360 below 1180, 420 to 1920, then 480.
 */
export const readWidth = (screen: number) => Math.min(800, Math.max(640, (screen - (screen >= 1921 ? 480 : screen >= 1180 ? 420 : 360)) * 0.75));
export const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;
/**
 * The row of an item's actions with what stands around it: the bar at the foot of the item's own page, or, beside a
 * list on a wide screen, the foot of the column (web#285).
 */
export const actionBar = (page: Page) => page.locator('.actionbar, [data-testid="panel-foot"]');
/** The card of Today's list that is open in the column beside it (a wide screen). */
export const openCard = (page: Page) => page.locator('li.today-row:has(a.tcard[aria-current="true"])');
/** The page as a list has it: on a wide screen the list's own column, since the column beside it shows an item (web#285). */
export const listColumn = (page: Page) => page.locator(wide(page) ? '[data-testid="split-list"]' : "main");

/** web#285: on a wide screen an item marked seen or not interested in the column beside Today's list gives the column to
 *  the next one. A case that goes on looking at the marked item opens it again from its card; on a narrow screen the
 *  item is a page of its own and stays. */
export async function openAgain(page: Page, id: string) {
  if (!wide(page)) return;
  await expect(page.locator(`[data-open-item="${id}"]`)).toHaveCount(0);
  await page.locator(`li.today-row[data-item="${id}"] a.tcard`).click();
  await expect(page.locator(`[data-open-item="${id}"]`)).toBeVisible();
}

/**
 * From 761 px wide a daily digest is rows in the list's column, and what the open row holds is beside them (from
 * 1024) or slides in over them (web#350). Narrower, it is one page: cards, and under them the lines of the rest.
 */
export const digestRows = (page: Page) => (page.viewportSize()?.width ?? 0) > 760;
/** An item of a daily digest where the digest lists it: its row from 761 px wide; narrower, its card or its line of the rest. */
export const digestLine = (page: Page, id: string) =>
  page.locator(digestRows(page) ? `[data-testid="digest-rows"] a.drow[data-item="${id}"]` : `.card.worth[data-item="${id}"], .rest-line[data-item="${id}"]`);
/** From 1024 px wide: the item of a daily digest's row is opened beside the rows, where its actions are (the column's foot). */
export async function openDigestItem(page: Page, id: string) {
  await digestLine(page, id).click();
  await expect(page.locator(`[data-open-item="${id}"]`)).toBeVisible();
}
/** From 1024 px wide: the summary's row is opened again, with the digest's header beside the rows. */
export async function openDigestSummary(page: Page) {
  await page.locator('[data-testid="digest-rows"] a.drow[data-row="summary"]').click();
  await expect(page.getByTestId("digest-beside")).toHaveAttribute("data-shows", "summary");
}

/**
 * The row under Today's title is there, and everything has answered. That row comes with the status (and, for an
 * unread daily digest, with the digest asked after it, each time Today is drawn), which may answer after the list is
 * drawn. It is 64 px with the room under it, so a place measured before it came is 64 px off once it has (web#326,
 * web#357, web#366). The fake core's account always has one after `reset`, with or without `/__test/today-list`: its
 * latest daily digest is unread, or today's is due and missing (the fake core goes by the hour). A seed of
 * another kind that leaves no such row cannot use this.
 * The row is waited for by name: "networkidle" alone returns at once when the page has been quiet for half a second
 * at any time since it was loaded (a slow sign-in; any Today come back to), with the row still on its way.
 */
export async function allAnswered(page: Page) {
  await expect(page.locator('[data-testid="today-line"], [data-testid="today-no-digest"]')).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/**
 * How a sentence in a card says that what was asked did not go through (web#531): in the red of what went wrong,
 * which is not the colour of the words that explain, after a "!", as a notice does.
 */
export async function saidAsWrong(page: Page, testid: string) {
  const [colour, red, plain, mark] = await page.getByTestId(testid).evaluate((el) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--ke-danger)";
    const danger = getComputedStyle(probe).color;
    probe.remove();
    const explains = el.parentElement!.querySelector(".key-sheet-words:not(.bad), .key-kind-words > span");
    return [getComputedStyle(el).color, danger, explains ? getComputedStyle(explains).color : "", getComputedStyle(el, "::before").content];
  });
  expect(colour).toBe(red);
  expect(colour).not.toBe(plain);
  expect(mark).toBe('"!"');
}

/**
 * Hung before a press on an item's control; what it gives back is awaited after the press. It is over when the core
 * has answered the read of the item that follows the press (`GET /v1/items/<id>`), every request to the core that
 * was on its way with it has ended, and a moment more has passed: what the page draws when the item is read again
 * is on the page then. `waitForLoadState("networkidle")` does not wait for this: once the page has loaded it comes
 * back at once, while the read is still on its way (web#817, measured on web#681 c8179917765).
 */
export function readAgainAfterPress(page: Page, id: string) {
  const core = (url: string) => new URL(url).pathname.startsWith("/v1/");
  const onTheirWay = new Set<unknown>();
  const went = (r: { url(): string }) => void (core(r.url()) && onTheirWay.add(r));
  const ended = (r: unknown) => void onTheirWay.delete(r);
  page.on("request", went);
  page.on("requestfinished", ended);
  page.on("requestfailed", ended);
  const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${id}`);
  return async () => {
    expect((await read).ok()).toBe(true);
    await expect.poll(() => onTheirWay.size, { timeout: 10_000 }).toBe(0);
    await page.waitForTimeout(200);
    page.off("request", went);
    page.off("requestfinished", ended);
    page.off("requestfailed", ended);
  };
}
