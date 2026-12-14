// web#230: on a phone, Today is taken off the page for an item and drawn again on the way back. The page is then where
// it stood: the card that was pressed is on the screen where the finger left it. Today entered anew, or the page loaded
// again, starts from the top. What is asked is KE v2 用户体验's (web#223 c7508154747, first part), and the second half
// of gate 7 of web#245 ("点进去再返回，列表停在原来的位置").
// Today is one list of like cards (web#245): nothing on it opens and shuts, so the place is all that is kept.
// The item's own way back ("‹ 今天") is the same way back as the browser's when the item was entered by pressing a card
// of Today, and enters Today anew when it was reached any other way (用户体验 and cto on web#233, cases (f) to (k)).
// Synthetic data only: the fake core's `/__test/today-list` makes the list.
//
// Not covered here: a real phone, and Safari's swipe back from the left edge (web#230 keeps those for the devices).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, pressCard } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list and last-save hooks");

const WAITING = 12;
const ANALYSED = 14;
const CARDS = WAITING + ANALYSED;
const cards = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row');
const at = (id: string) => `.page.today [data-part="list"] li.today-row[data-item="${id}"]`;
/** Far down the list, not analysed: the tenth card. */
const FAR = "it_w0010";
/** Farther down, analysed and not handled (a card that can be swiped): the twentieth card. */
const FARTHER = "it_a0008";

/**
 * A new account whose Today is one list of twenty-six cards, more than three screens of a phone: twelve items not yet
 * analysed (`it_w0001` is the newest, the first card), then fourteen analyses nobody has marked.
 */
async function list(request: APIRequestContext) {
  await reset(request);
  expect((await request.post("/__test/today-list", { data: { analysed: ANALYSED, waiting: WAITING, handled: false } })).ok()).toBe(true);
}
/** A mark a reload of the page would wipe. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { web230: boolean }).web230 = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { web230?: boolean }).web230 === true);
/** The whole of the element is on the screen as the page stands, and it is what a finger would meet at its middle. */
const onScreen = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (el === hit || el.contains(hit) || hit.contains(el));
  }, selector);
const topOf = (page: Page, selector: string) => page.evaluate((s) => document.querySelector(s)!.getBoundingClientRect().top, selector);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const entriesOf = (page: Page) => page.evaluate(() => history.length);
/** The page is moved as a finger moves it, and has said so. */
async function scrollTo(page: Page, y: number) {
  await page.evaluate((to) => new Promise<void>((done) => {
    window.addEventListener("scroll", () => done(), { once: true });
    window.scrollTo(0, to);
  }), y);
  expect(await scrollY(page)).toBe(y);
}
/**
 * The row under Today's title is there, and everything has answered. That row comes with the status (and, for an
 * unread daily digest, with the digest asked after it, each time Today is drawn), which may answer after the list is
 * drawn. It is 64 px with the room under it, so a place measured before it came is 64 px off once it has (web#326,
 * web#357). This account always has one: its latest daily digest is unread, or today's is due and missing (the fake
 * core goes by the hour).
 * The row is waited for by name: "networkidle" alone returns at once when the page has been quiet for half a second
 * at any time since it was loaded (a slow sign-in; any Today come back to), with the row still on its way.
 */
async function allAnswered(page: Page) {
  await expect(page.locator('[data-testid="today-line"], [data-testid="today-no-digest"]')).toBeVisible();
  await page.waitForLoadState("networkidle");
}
/** Today is all there: the list, and the row under the title. A place on the page is measured only after this. */
async function arrived(page: Page) {
  await expect(cards(page)).toHaveCount(CARDS);
  await allAnswered(page);
}
/** The page is moved until the card is `top` below the top of the screen: far from where a page starts. */
async function bring(page: Page, id: string, top = 200) {
  await arrived(page);
  const y = Math.round((await topOf(page, at(id))) + (await scrollY(page)) - top);
  expect(y).toBeGreaterThan(400);
  await scrollTo(page, y);
  expect(await onScreen(page, at(id))).toBe(true);
  return { y, top: await topOf(page, at(id)) };
}
/** The card is pressed; the item's own page is what is on the screen: Today is not drawn. */
async function openItem(page: Page, id: string) {
  await pressCard(page, page.locator(`${at(id)} a.tcard`));
  await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
  await expect(page.locator(".page.today")).toHaveCount(0);
}
/** Today is on the page again, at its own address. */
async function atToday(page: Page, n = CARDS) {
  await expect(page).toHaveURL(/\/$/);
  await expect(cards(page)).toHaveCount(n);
}
async function back(page: Page) {
  await page.goBack();
  await atToday(page);
}
/** The card is where it was at the leaving, to the pixel, and stays there once everything has answered. */
async function whereItWas(page: Page, id: string, top: number) {
  await expect.poll(async () => Math.abs((await topOf(page, at(id))) - top)).toBeLessThanOrEqual(1);
  expect(await onScreen(page, at(id))).toBe(true);
  // It stays so: the next quiet ask and the parts that answer late (the row under the title is asked for again) do
  // not move it.
  await allAnswered(page);
  expect(Math.abs((await topOf(page, at(id))) - top)).toBeLessThanOrEqual(1);
}
/** Today drawn anew: from the top. */
async function fromTheTop(page: Page) {
  await allAnswered(page);
  expect(await scrollY(page)).toBe(0);
}

/** The item page's own way back, at its top left. */
const backLink = (page: Page) => page.locator(".item-top a.back");
/** Today entered from Notes by the bar at the foot: the entry before it is Notes. */
async function fromNotes(page: Page) {
  await page.locator('.nav a[data-entry="notes"]').click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator('.nav a[data-entry="today"]').click();
  await atToday(page);
}
/** (f): from Notes into Today, the tenth card brought up and opened, "‹ 今天" pressed. */
async function leftAndBackByTheLink(page: Page) {
  await fromNotes(page);
  const { y, top } = await bring(page, FAR);
  await mark(page);
  await openItem(page, FAR);
  const entries = await entriesOf(page);
  await backLink(page).click();
  await atToday(page);
  return { y, top, entries };
}
/** A line above the list (what became of the last save, web#224) that is read on its own. */
async function lastSaveLine(request: APIRequestContext) {
  expect((await request.post("/__test/last-save", { data: { last_save: { result: "refused", kind: "image", reason: "no_room" }, ago_ms: 60000 } })).ok()).toBe(true);
}
/** From now the devices answer only when the returned function is called: the list is drawn first, the line above it after. */
async function holdTheLine(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/v1/devices", async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

test.describe("web#230, 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("(a) a card far down the list opened, back: the card is on the screen where it was, and the page was not loaded again", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { y, top } = await bring(page, FAR);
    await mark(page);
    await openItem(page, FAR);
    await back(page);
    await whereItWas(page, FAR, top);
    expect(await scrollY(page)).toBe(y);
    expect(await marked(page)).toBe(true);
  });

  test("(a) an analysed card farther down opened, back: the card is on the screen where it was", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { y, top } = await bring(page, FARTHER, 420);
    await mark(page);
    await openItem(page, FARTHER);
    await back(page);
    await whereItWas(page, FARTHER, top);
    expect(await scrollY(page)).toBe(y);
    expect(await marked(page)).toBe(true);
  });

  test("(a) a line above the list that answers after the list does not push the card away: it is still where it was", async ({ page, request }) => {
    await list(request);
    await lastSaveLine(request);
    await signIn(page);
    await expect(page.getByTestId("last-save")).toBeVisible();
    const { top } = await bring(page, FAR, 260);
    await openItem(page, FAR);
    const release = await holdTheLine(page);
    await back(page);
    await expect(page.getByTestId("last-save")).toHaveCount(0);
    release();
    await expect(page.getByTestId("last-save")).toBeVisible();
    await whereItWas(page, FAR, top);
  });

  test("(b) the first card opened with the page at its top, back: the page is at its top", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await arrived(page);
    const top = await topOf(page, at("it_w0001"));
    await mark(page);
    await openItem(page, "it_w0001");
    await back(page);
    await whereItWas(page, "it_w0001", top);
    expect(await scrollY(page)).toBe(0);
    expect(await marked(page)).toBe(true);
  });

  test("(c) the page moved, another page from the bar, the browser's back: the page is where it stood", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { y, top } = await bring(page, FARTHER);
    await mark(page);
    await page.locator('.nav a[data-entry="notes"]').click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    await back(page);
    await expect.poll(() => scrollY(page)).toBe(y);
    await whereItWas(page, FARTHER, top);
    expect(await scrollY(page)).toBe(y);
    expect(await marked(page)).toBe(true);
  });

  test("(d) the page moved, another page, Today pressed in the bar: from the top. The page loaded again: from the top", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await bring(page, FAR);
    await fromNotes(page);
    await fromTheTop(page);

    // Loaded again far down, at the entry that kept the place: what is kept does not outlive the page. (The browser
    // puts a reloaded page back by itself; a card opened from it and come back to shows what this page has kept.)
    await bring(page, FAR);
    await openItem(page, FAR);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
    await expect(backLink(page)).toBeVisible();
    await back(page);
    await fromTheTop(page);
  });

  test("(d) the page far down at one Today and at its top at the next: each way back finds its own", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const first = await bring(page, FARTHER);
    await openItem(page, FARTHER);
    // A second Today, entered anew from the item's page: from the top, and left a little way down for an item.
    await page.locator('.nav a[data-entry="today"]').click();
    await atToday(page);
    await fromTheTop(page);
    const second = await bring(page, "it_w0008");
    expect(second.y).not.toBe(first.y);
    await openItem(page, "it_w0008");
    await back(page);
    await whereItWas(page, "it_w0008", second.top);
    expect(await scrollY(page)).toBe(second.y);
    // Back past the first item to the first Today: where that one was left.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/item/${FARTHER}$`));
    await back(page);
    await whereItWas(page, FARTHER, first.top);
    expect(await scrollY(page)).toBe(first.y);
  });

  test("(f) a card far down opened, the item's own way back pressed: as the browser's back, and no entry is added", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { y, top, entries } = await leftAndBackByTheLink(page);
    await whereItWas(page, FAR, top);
    expect(await scrollY(page)).toBe(y);
    expect(await marked(page)).toBe(true);
    expect(await entriesOf(page)).toBe(entries);
  });

  test("(g) after the item's own way back, the browser's back leads to Notes, not to the item", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await leftAndBackByTheLink(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(g) after the item's own way back, the browser's forward leads to the item", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await leftAndBackByTheLink(page);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
    await expect(page.locator(".page.today")).toHaveCount(0);
  });

  test("(h) an item opened by its address, its own way back pressed: Today from the top, and nothing went wrong", async ({ page, request }) => {
    await list(request);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await signIn(page, `/item/${FAR}`);
    await expect(backLink(page)).toBeVisible();
    const entries = await entriesOf(page);
    await backLink(page).click();
    await atToday(page);
    await fromTheTop(page);
    // Today entered anew: an entry of its own.
    expect(await entriesOf(page)).toBe(entries + 1);
    expect(errors).toEqual([]);
  });

  test("(i) the page far down, a notification pressed opens an item, its own way back pressed: Today anew, from the top", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await bring(page, FAR);
    // What `public/sw.js` tells the open page when a notification is pressed (`main.tsx`).
    await page.evaluate((url) => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "open", url } })), `/item/${FAR}`);
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
    await expect(page.locator(".page.today")).toHaveCount(0);
    const entries = await entriesOf(page);
    await backLink(page).click();
    await atToday(page);
    await fromTheTop(page);
    // Today entered anew: an entry of its own.
    expect(await entriesOf(page)).toBe(entries + 1);
  });

  test("(j) an item opened from a card, the page loaded again there, its own way back pressed: Today from the top, and the browser's back does not lead to the item", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await bring(page, FAR);
    await openItem(page, FAR);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
    await expect(backLink(page)).toBeVisible();
    await backLink(page).click();
    await atToday(page);
    await fromTheTop(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(k) the item's own way back pressed twice at once: one step, to Today", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    const { top } = await bring(page, FAR);
    await openItem(page, FAR);
    // Both presses before the browser has taken the step (a double click's second press may land after it).
    await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>(".item-top a.back")!;
      link.click();
      link.click();
    });
    await atToday(page);
    await whereItWas(page, FAR, top);
    await atToday(page);
    // One step was taken: the item is the next entry forward.
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
  });

  test("(l) come back by the item's own way back, another card opened, its own way back pressed again: Today again, where it was, and no entry is added either time", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { entries } = await leftAndBackByTheLink(page);
    // The second time on the same page, with no load between: the link is not spent by the first.
    const { y, top } = await bring(page, FARTHER, 420);
    await openItem(page, FARTHER);
    expect(await entriesOf(page)).toBe(entries);
    await backLink(page).click();
    await atToday(page);
    await whereItWas(page, FARTHER, top);
    expect(await scrollY(page)).toBe(y);
    expect(await entriesOf(page)).toBe(entries);
    expect(await marked(page)).toBe(true);
    // And a third, by the same card.
    await openItem(page, FARTHER);
    await backLink(page).click();
    await atToday(page);
    await whereItWas(page, FARTHER, top);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  // "ControlOrMeta" is Control on Linux and Windows and Command on a Mac: there Chromium takes a press with Control held
  // for the secondary button, and nothing opens apart (docs/pitfalls.md, "端到端").
  for (const key of ["ControlOrMeta", "Shift"] as const) {
    const held = key === "Shift" ? "Shift" : "Control (Command on a Mac)";
    test(`(m) the item's own way back pressed with ${held} held is the browser's: Today opens apart, and this page stays at the item`, async ({ page, request }) => {
      await list(request);
      await signIn(page);
      await fromNotes(page);
      await bring(page, FAR);
      await openItem(page, FAR);
      const entries = await entriesOf(page);
      const [apart] = await Promise.all([page.context().waitForEvent("page"), backLink(page).click({ modifiers: [key] })]);
      await expect(apart).toHaveURL(/\/$/);
      await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
      await expect(page.locator(".page.today")).toHaveCount(0);
      expect(await entriesOf(page)).toBe(entries);
      await apart.close();
      // Nothing was spent: pressed plainly, the link still goes the one step back.
      await backLink(page).click();
      await atToday(page);
      expect(await entriesOf(page)).toBe(entries);
    });

    test(`(m) a card pressed with ${held} held is the browser's: the item opens apart with no mark, and this page stays at Today where it stood`, async ({ page, request }) => {
      await list(request);
      await signIn(page);
      const { y } = await bring(page, FAR);
      const entries = await entriesOf(page);
      const [apart] = await Promise.all([page.context().waitForEvent("page"), page.locator(`${at(FAR)} a.tcard`).click({ modifiers: [key] })]);
      await expect(apart).toHaveURL(new RegExp(`/item/${FAR}$`));
      await expect(page).toHaveURL(/\/$/);
      await expect(cards(page)).toHaveCount(CARDS);
      expect(await scrollY(page)).toBe(y);
      expect(await entriesOf(page)).toBe(entries);
      // The item apart was not entered from a Today before it: no mark, and its way back enters Today anew.
      await expect(apart.locator(".item-top a.back")).toBeVisible();
      expect(await apart.evaluate(() => !!history.state && "fromToday" in history.state)).toBe(false);
      const before = await apart.evaluate(() => history.length);
      await apart.locator(".item-top a.back").click();
      await expect(apart).toHaveURL(/\/$/);
      expect(await apart.evaluate(() => history.length)).toBe(before + 1);
      await apart.close();
    });
  }

  test("an item opened from a card and deleted there: Today in its place, from the top, as before; the mark went with the item's entry", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await bring(page, FAR);
    await openItem(page, FAR);
    const entries = await entriesOf(page);
    await page.getByRole("button", { name: "删除" }).click();
    await page.locator(".confirm").getByRole("button", { name: "删除" }).click();
    await atToday(page, CARDS - 1);
    await fromTheTop(page);
    // The item's entry was replaced, not stepped back from: nothing is left to go forward to, and what is written on
    // the entry now is Today's name only.
    expect(await entriesOf(page)).toBe(entries);
    expect(await page.evaluate(() => "fromToday" in (history.state ?? {}))).toBe(false);
  });

  test("come back to, the page moved by the reader, a line above the list answers late: the page is not pulled back", async ({ page, request }) => {
    await list(request);
    await lastSaveLine(request);
    await signIn(page);
    await expect(page.getByTestId("last-save")).toBeVisible();
    const { top } = await bring(page, FAR, 260);
    await openItem(page, FAR);
    const release = await holdTheLine(page);
    await back(page);
    await expect.poll(async () => Math.abs((await topOf(page, at(FAR))) - top)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("last-save")).toHaveCount(0);
    // The reader moves the page on: from here the place is theirs.
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 300);
    await expect.poll(async () => (await topOf(page, at(FAR))) - top).toBeLessThan(-250);
    release();
    await expect(page.getByTestId("last-save")).toBeVisible();
    await page.waitForLoadState("networkidle");
    // Held, the card would be back where it was at the leaving (`top`); it is where the reader put it, give or take
    // the height of the line that arrived above it.
    expect((await topOf(page, at(FAR))) - top).toBeLessThan(-150);
  });
});

test.describe("web#230, 1280 wide", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("beside the panel the list is not taken away, and nothing is written on the history entries: a card opened, the browser's back", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await expect(cards(page)).toHaveCount(CARDS);
    await mark(page);
    await page.locator(`${at(FAR)} a.tcard`).click();
    await expect(page).toHaveURL(new RegExp(`/item/${FAR}$`));
    await expect(cards(page)).toHaveCount(CARDS);
    // Nothing is written on the history entries of this layout.
    expect(await page.evaluate(() => history.state)).toBeNull();
    // web#285: the column beside Today's list always shows an item, so it has no "Close". The card made one entry, and
    // the browser's back takes it away.
    await expect(page.getByTestId("panel-close")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(cards(page)).toHaveCount(CARDS);
    expect(await page.evaluate(() => history.state)).toBeNull();
    expect(await marked(page)).toBe(true);
  });
});
