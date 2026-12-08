// web#230: on a phone, Today is taken off the page for an item and drawn again on the way back. The line that holds the
// older just-saved items ("还有 N 条在处理", web#139) is then as the reader left it, and the page is where it stood:
// the item that was opened is still on the screen. Only the reader shuts the line; Today entered anew, or the page
// loaded again, starts shut and from the top. What is asked is KE v2 用户体验's (web#223 c7508154747, first part).
// The same holds for every part of Today that opens and shut, so for the group of what was handled today too
// ("今天处理过的"), and whatever page the reader comes back from (用户体验 on web#233).
// The item's own way back ("‹ 今天") is the same way back as the browser's when the item was entered by pressing a row
// of Today, and enters Today anew when it was reached any other way (用户体验 and cto on web#233, cases (f) to (k)).
// Synthetic data only: the fake core's `/__test/today-list` makes the list.
//
// Not covered here: a real phone, and Safari's swipe back from the left edge (web#230 keeps those for the devices).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list and last-save hooks");

const group = (page: Page) => page.locator('.page.today [data-part="waiting"]');
const rows = (page: Page) => group(page).locator("li.waiting");
const more = (page: Page) => group(page).locator("details.more-waiting");
const row = (page: Page, id: string) => group(page).locator(`li.waiting[data-item="${id}"]`);
const at = (id: string) => `.page.today [data-part="waiting"] li.waiting[data-item="${id}"]`;

/** A new account whose Today has six analyses nobody has marked and five items being read: `it_w0001` is the newest. */
async function list(request: APIRequestContext) {
  await reset(request);
  expect((await request.post("/__test/today-list", { data: { analysed: 6, waiting: 5, handled: false } })).ok()).toBe(true);
}
const handled = (page: Page) => page.locator('.page.today [data-part="handled"] details.handled');
const handledAt = (id: string) => `.page.today [data-part="handled"] li[data-handled="${id}"]`;
/** A new account whose Today has five items being read and fourteen the reader has marked seen: one group of each. */
async function listWithHandled(request: APIRequestContext) {
  await reset(request);
  expect((await request.post("/__test/today-list", { data: { analysed: 14, waiting: 5, handled: true } })).ok()).toBe(true);
}
async function openHandled(page: Page) {
  await expect(handled(page).locator("li[data-handled]")).toHaveCount(14);
  await expect(handled(page)).not.toHaveAttribute("open", "");
  await handled(page).locator("> summary").click();
  await expect(handled(page)).toHaveAttribute("open", "");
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
/** The page is moved as a finger moves it, and has said so. */
async function scrollTo(page: Page, y: number) {
  await page.evaluate((to) => new Promise<void>((done) => {
    window.addEventListener("scroll", () => done(), { once: true });
    window.scrollTo(0, to);
  }), y);
  expect(await scrollY(page)).toBe(y);
}
async function openLine(page: Page) {
  await expect(rows(page)).toHaveCount(5);
  await expect(more(page)).not.toHaveAttribute("open", "");
  await more(page).locator("> summary").click();
  await expect(more(page)).toHaveAttribute("open", "");
}
/** The item's own page is what is on the screen: Today is not drawn. */
async function openItem(page: Page, id: string) {
  await row(page, id).locator("a.title-clip").click();
  await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
  await expect(page.locator(".page.today")).toHaveCount(0);
}
async function back(page: Page) {
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(rows(page)).toHaveCount(5);
}

/** The item page's own way back, at its top left. */
const backLink = (page: Page) => page.locator(".item-top a.back");
/** Today entered from Notes by the bar at the foot: the entry before it is Notes. */
async function fromNotes(page: Page) {
  await page.locator('.nav a[data-entry="notes"]').click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator('.nav a[data-entry="today"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(rows(page)).toHaveCount(5);
}
/** Today is on the page again, at its own address. */
async function atToday(page: Page) {
  await expect(page).toHaveURL(/\/$/);
  await expect(rows(page)).toHaveCount(5);
}
/** (f): from Notes into Today, the line opened, the page at 180, the fifth item opened, "‹ 今天" pressed. */
async function leftAndBackByTheLink(page: Page) {
  await fromNotes(page);
  await openLine(page);
  await scrollTo(page, 180);
  const top = await topOf(page, at("it_w0005"));
  await mark(page);
  await openItem(page, "it_w0005");
  const entries = await page.evaluate(() => history.length);
  await backLink(page).click();
  await atToday(page);
  return { top, entries };
}

test.describe("web#230, 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("(a) the line opened, the fifth item opened, back: the line is open and the fifth item is on the screen where it was, and the page was not loaded again", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await scrollTo(page, 180);
    expect(await onScreen(page, at("it_w0005"))).toBe(true);
    const top = await topOf(page, at("it_w0005"));
    await mark(page);
    await openItem(page, "it_w0005");
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await expect.poll(() => onScreen(page, at("it_w0005"))).toBe(true);
    // More than was asked (the item on the screen): it is where the finger left it.
    expect(Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
    expect(await scrollY(page)).toBe(180);
    expect(await marked(page)).toBe(true);
    // It stays so: the next quiet ask and the parts that answer late do not move it.
    await page.waitForLoadState("networkidle");
    await expect(more(page)).toHaveAttribute("open", "");
    expect(Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
  });

  test("(a) a line above the list that answers after the list does not push the item away: it is still where it was", async ({ page, request }) => {
    await list(request);
    // What the account's last save from another device became: a line at the top of Today, read on its own (web#224).
    expect((await request.post("/__test/last-save", { data: { last_save: { result: "refused", kind: "image", reason: "no_room" }, ago_ms: 60000 } })).ok()).toBe(true);
    await signIn(page);
    await expect(page.getByTestId("last-save")).toBeVisible();
    await openLine(page);
    await scrollTo(page, 240);
    const top = await topOf(page, at("it_w0005"));
    await openItem(page, "it_w0005");
    // On the way back the devices answer late: the list is drawn first, the line above it after.
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/v1/devices", async (route) => {
      await held;
      await route.continue();
    });
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await expect(page.getByTestId("last-save")).toHaveCount(0);
    release();
    await expect(page.getByTestId("last-save")).toBeVisible();
    await expect.poll(async () => Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
    expect(await onScreen(page, at("it_w0005"))).toBe(true);
  });

  test("(b) the line opened, one of the first three opened, back: the line is still open", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await mark(page);
    await openItem(page, "it_w0002");
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    expect(await onScreen(page, at("it_w0002"))).toBe(true);
    expect(await marked(page)).toBe(true);
  });

  test("(c) the line opened and shut again by the reader, an item opened, back: the line is shut", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await more(page).locator("> summary").click();
    await expect(more(page)).not.toHaveAttribute("open", "");
    await openItem(page, "it_w0001");
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    await expect(row(page, "it_w0005")).toBeHidden();
  });

  test("(c) come back to open, shut by the reader, left by the browser's forward with nothing pressed, back: the line is shut", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await openItem(page, "it_w0005");
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await more(page).locator("> summary").click();
    await expect(more(page)).not.toHaveAttribute("open", "");
    await page.goForward();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
  });

  test("(d) the line opened, another page, Today pressed in the bar: shut, from the top. The page loaded again: shut, from the top", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await scrollTo(page, 180);
    await page.locator('.nav a[data-entry="notes"]').click();
    await expect(page).toHaveURL(/\/notes$/);
    await page.locator('.nav a[data-entry="today"]').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(5);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);

    // Loaded again with the line open, at the entry that kept it open.
    await openLine(page);
    await scrollTo(page, 180);
    await page.reload();
    await expect(rows(page)).toHaveCount(5);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");

    // An item opened and the page loaded again there: the way back finds Today shut, as a Today loaded anew is.
    await openLine(page);
    await openItem(page, "it_w0004");
    await page.reload();
    await expect(page).toHaveURL(/\/item\/it_w0004$/);
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
  });

  test("(d) the line opened at one Today and not at the next: each way back finds its own", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await openItem(page, "it_w0005");
    // A second Today, entered anew from the item's page: shut, and left shut for an item.
    await page.locator('.nav a[data-entry="today"]').click();
    await expect(rows(page)).toHaveCount(5);
    await expect(more(page)).not.toHaveAttribute("open", "");
    await openItem(page, "it_w0001");
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    // Back past the first item to the first Today: open, as it was left.
    await page.goBack();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
  });

  test("the group of what was handled opened, one of its items opened, back: the group is open and that item is on the screen where it was", async ({ page, request }) => {
    await listWithHandled(request);
    await signIn(page);
    await openHandled(page);
    await scrollTo(page, 200);
    expect(await onScreen(page, handledAt("it_a0004"))).toBe(true);
    const top = await topOf(page, handledAt("it_a0004"));
    await mark(page);
    await page.locator(`${handledAt("it_a0004")} a.title-clip`).click();
    await expect(page).toHaveURL(/\/item\/it_a0004$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    await back(page);
    await expect(handled(page)).toHaveAttribute("open", "");
    await expect.poll(() => onScreen(page, handledAt("it_a0004"))).toBe(true);
    expect(Math.abs((await topOf(page, handledAt("it_a0004"))) - top)).toBeLessThanOrEqual(1);
    // Only what was opened is open.
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await marked(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect(handled(page)).toHaveAttribute("open", "");
    expect(Math.abs((await topOf(page, handledAt("it_a0004"))) - top)).toBeLessThanOrEqual(1);
  });

  test("both opened, another page, the browser's back: both are open and the page is where it stood. Today pressed in the bar: both shut, from the top", async ({ page, request }) => {
    await listWithHandled(request);
    await signIn(page);
    await openLine(page);
    await openHandled(page);
    await scrollTo(page, 200);
    await mark(page);
    await page.locator('.nav a[data-entry="notes"]').click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await expect(handled(page)).toHaveAttribute("open", "");
    await expect.poll(() => scrollY(page)).toBe(200);
    expect(await marked(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).toHaveAttribute("open", "");
    await expect(handled(page)).toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(200);

    await page.locator('.nav a[data-entry="notes"]').click();
    await expect(page).toHaveURL(/\/notes$/);
    await page.locator('.nav a[data-entry="today"]').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(5);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    await expect(handled(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);
  });

  test("both opened, the group of what was handled shut again by the reader, an item opened, back: the line is open and the group is shut", async ({ page, request }) => {
    await listWithHandled(request);
    await signIn(page);
    await openLine(page);
    await openHandled(page);
    await handled(page).locator("> summary").click();
    await expect(handled(page)).not.toHaveAttribute("open", "");
    await openItem(page, "it_w0005");
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).toHaveAttribute("open", "");
    await expect(handled(page)).not.toHaveAttribute("open", "");
  });

  test("the group of what was handled come back to open, shut by the reader, left by the browser's forward with nothing pressed, back: the group is shut", async ({ page, request }) => {
    await listWithHandled(request);
    await signIn(page);
    await openHandled(page);
    await page.locator(`${handledAt("it_a0004")} a.title-clip`).click();
    await expect(page).toHaveURL(/\/item\/it_a0004$/);
    await back(page);
    await expect(handled(page)).toHaveAttribute("open", "");
    await handled(page).locator("> summary").click();
    await expect(handled(page)).not.toHaveAttribute("open", "");
    await page.goForward();
    await expect(page).toHaveURL(/\/item\/it_a0004$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    await back(page);
    await page.waitForLoadState("networkidle");
    await expect(handled(page)).not.toHaveAttribute("open", "");
  });

  test("(f) the line opened, the fifth item opened, the item's own way back pressed: as the browser's back, and no entry is added", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    const { top, entries } = await leftAndBackByTheLink(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await expect.poll(async () => Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
    expect(await onScreen(page, at("it_w0005"))).toBe(true);
    expect(await marked(page)).toBe(true);
    expect(await page.evaluate(() => history.length)).toBe(entries);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).toHaveAttribute("open", "");
    expect(Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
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
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
  });

  test("(h) an item opened by its address, its own way back pressed: Today shut, from the top, and nothing went wrong", async ({ page, request }) => {
    await list(request);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await signIn(page, "/item/it_w0005");
    await expect(backLink(page)).toBeVisible();
    await backLink(page).click();
    await atToday(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("(i) the line open, a notification pressed opens an item, its own way back pressed: Today shut, from the top", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await scrollTo(page, 180);
    // What `public/sw.js` tells the open page when a notification is pressed (`main.tsx`).
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "open", url: "/item/it_w0005" } })));
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    const entries = await page.evaluate(() => history.length);
    await backLink(page).click();
    await atToday(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);
    // Today entered anew: an entry of its own.
    expect(await page.evaluate(() => history.length)).toBe(entries + 1);
  });

  test("(j) an item opened from a row, the page loaded again there, its own way back pressed: Today shut, from the top, and the browser's back does not lead to the item", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await openLine(page);
    await scrollTo(page, 180);
    await openItem(page, "it_w0005");
    await page.reload();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await expect(backLink(page)).toBeVisible();
    await backLink(page).click();
    await atToday(page);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test("(k) the item's own way back pressed twice at once: one step, to Today", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await openLine(page);
    await openItem(page, "it_w0005");
    // Both presses before the browser has taken the step (a double click's second press may land after it).
    await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>(".item-top a.back")!;
      link.click();
      link.click();
    });
    await atToday(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(5);
    // One step was taken: the item is the next entry forward.
    await page.goForward();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
  });

  test("an item opened from a row and deleted there: Today in its place, shut, from the top, as before; the mark went with the item's entry", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await fromNotes(page);
    await openLine(page);
    await scrollTo(page, 180);
    await openItem(page, "it_w0005");
    const entries = await page.evaluate(() => history.length);
    await page.getByRole("button", { name: "删除" }).click();
    await page.locator(".confirm").getByRole("button", { name: "删除" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(4);
    await page.waitForLoadState("networkidle");
    await expect(more(page)).not.toHaveAttribute("open", "");
    expect(await scrollY(page)).toBe(0);
    // The item's entry was replaced, not stepped back from: nothing is left to go forward to, and what is written on
    // the entry now is Today's name only.
    expect(await page.evaluate(() => history.length)).toBe(entries);
    expect(await page.evaluate(() => "fromToday" in (history.state ?? {}))).toBe(false);
  });

  test("come back to, the page moved by the reader, a line above the list answers late: the page is not pulled back", async ({ page, request }) => {
    await list(request);
    expect((await request.post("/__test/last-save", { data: { last_save: { result: "refused", kind: "image", reason: "no_room" }, ago_ms: 60000 } })).ok()).toBe(true);
    await signIn(page);
    await expect(page.getByTestId("last-save")).toBeVisible();
    await openLine(page);
    await scrollTo(page, 240);
    const top = await topOf(page, at("it_w0005"));
    await openItem(page, "it_w0005");
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/v1/devices", async (route) => {
      await held;
      await route.continue();
    });
    await back(page);
    await expect(more(page)).toHaveAttribute("open", "");
    await expect.poll(async () => Math.abs((await topOf(page, at("it_w0005"))) - top)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("last-save")).toHaveCount(0);
    // The reader moves the page on: from here the place is theirs.
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 300);
    await expect.poll(async () => (await topOf(page, at("it_w0005"))) - top).toBeLessThan(-250);
    release();
    await expect(page.getByTestId("last-save")).toBeVisible();
    await page.waitForLoadState("networkidle");
    // Held, the row would be back where it was at the leaving (`top`); it is where the reader put it, give or take
    // the height of the line that arrived above it.
    expect((await topOf(page, at("it_w0005"))) - top).toBeLessThan(-150);
  });
});

test.describe("web#230, 1280 wide", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("beside the panel the list is not taken away: the line stays as it is through an item opened and the way back, and a reload shuts it", async ({ page, request }) => {
    await list(request);
    await signIn(page);
    await openLine(page);
    await mark(page);
    await row(page, "it_w0005").locator("a.title-clip").click();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await expect(more(page)).toHaveAttribute("open", "");
    // Nothing is written on the history entries of this layout.
    expect(await page.evaluate(() => history.state)).toBeNull();
    // "Close" in the panel is as it was: a new entry at Today, nothing read from or written on the entries.
    const entries = await page.evaluate(() => history.length);
    await page.getByTestId("panel-close").click();
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => history.length)).toBe(entries + 1);
    expect(await page.evaluate(() => history.state)).toBeNull();
    await expect(more(page)).toHaveAttribute("open", "");
    await page.goBack();
    await expect(page).toHaveURL(/\/item\/it_w0005$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(more(page)).toHaveAttribute("open", "");
    expect(await page.evaluate(() => history.state)).toBeNull();
    expect(await marked(page)).toBe(true);
    await page.reload();
    await expect(rows(page)).toHaveCount(5);
    await expect(more(page)).not.toHaveAttribute("open", "");
  });
});
