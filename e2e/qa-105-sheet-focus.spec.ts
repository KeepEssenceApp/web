// web#87 / internal-qa#105: the shared Sheet keeps the keyboard, and the page behind it is out of reach.
//
// What was wrong (QA 7385995127 on web#87's e3973e5c, QA 7386261873 on main b7b87bf4): a sheet took the focus when it
// opened and gave it back when it closed, and that was all. Tab walked out of it. With the first-run layer up, the fifth
// Tab was on "Save from clipboard" behind it and Enter on the seventh opened the calendar; in the deep read on Notes the
// second Tab was on a note behind it and Enter opened that note.
//
// Now (Project 7386058898, 7386269169, internal-qa#105 7386315703): while a sheet is open, Tab and Shift+Tab go round
// its own controls, and the page behind it can be neither focused nor pressed. Escape, Close and a press beside it close
// it, and the focus goes back to what opened it. The sheet's own controls do their own jobs under Enter. One thing is
// apart: when the first-run layer makes way for the page's box or its clipboard button, the focus is the box's (or that
// button's), and nothing takes it back. The layer still opens without taking the keyboard (B5).
//
// Every case below runs on a wide screen and on a phone (the two projects), in Chinese and in English.
import { expect, test, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed, its never-saved account and its state");

const LANGS = ["zh", "en"] as const;
type Lang = (typeof LANGS)[number];
const SAY = {
  zh: { close: "关闭", deepDive: "深挖", report: "看精读", dive: "开始深挖", paste: "把结果贴回来", remove: "移出队列", blocked: "这里读不了剪贴板，请粘贴到框里。" },
  en: { close: "Close", deepDive: "Deep dive", report: "See the deep read", dive: "Start a deep dive", paste: "Paste the result back", remove: "Remove from the queue", blocked: "The clipboard can't be read here. Paste into the box instead." },
} as const;

const sheet = (page: Page) => page.locator('.scrim > [role="dialog"]');
const layer = (page: Page) => page.getByTestId("first-run");
const closeOf = (lang: Lang) => `button:${SAY[lang].close}`;

/** Where the focus is: in the open sheet or not, and a name for the control that has it. */
const focusAt = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement as HTMLElement | null;
    const open = document.querySelector<HTMLElement>('.scrim > [role="dialog"]');
    const own = (el: HTMLElement) => el.getAttribute("data-testid") ?? (el.hasAttribute("data-way") ? `way:${el.getAttribute("data-way")}` : el.getAttribute("href") ? `link:${el.getAttribute("href")}` : null);
    const plain = (el: HTMLElement) => `${el.tagName.toLowerCase()}${el.getAttribute("type") && el.tagName === "INPUT" ? `[${el.getAttribute("type")}]` : ""}:${(el.getAttribute("aria-label") ?? (el.tagName === "SELECT" || el.tagName === "TEXTAREA" ? "" : el.textContent) ?? "").trim().replace(/\s+/g, " ").slice(0, 48)}`;
    const name = !at || at === document.body ? "nothing" : at === open ? "the sheet itself" : (own(at) ?? plain(at));
    return { inside: !!open && !!at && open.contains(at), name };
  });

/** One press of Tab or Shift+Tab. The focus is in the sheet after it; the control it is on is given back. */
async function step(page: Page, key: "Tab" | "Shift+Tab", what: string): Promise<string> {
  await page.keyboard.press(key);
  const at = await focusAt(page);
  expect(at.inside, `${what}: the focus has left the sheet and is on "${at.name}"`).toBe(true);
  return at.name;
}

/**
 * From where the focus is, the key is pressed until the first stop has come round again, and once more. Every step is
 * in the sheet. Gives back one round, in the order it was walked.
 */
async function round(page: Page, key: "Tab" | "Shift+Tab", what: string): Promise<string[]> {
  const seen = [await step(page, key, `${what}, ${key} 1`)];
  for (let n = 2; ; n++) {
    const name = await step(page, key, `${what}, ${key} ${n}`);
    if (name === seen[0]) break;
    seen.push(name);
    expect(seen.length, `${what}: ${key} does not come round to "${seen[0]}"`).toBeLessThan(24);
  }
  expect(await step(page, key, `${what}, ${key} ${seen.length + 2} (one past the round)`), `${what}: one step past the round`).toBe(seen[1 % seen.length]);
  return seen;
}

/** Tab is pressed until the focus is on this control of the sheet. */
async function tabTo(page: Page, name: string) {
  for (let n = 1; n <= 24; n++) if ((await step(page, "Tab", `on the way to "${name}", Tab ${n}`)) === name) return;
  throw new Error(`Tab never reaches "${name}" in the sheet`);
}

/** These controls of the page behind the sheet are out of reach: none of them takes the focus when it is given to it. */
async function outOfReach(page: Page, selectors: string[]) {
  const found = await page.evaluate((list) => {
    const before = document.activeElement as HTMLElement | null;
    const out = list.map((sel) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return `${sel}: not on the page`;
      el.focus();
      return document.activeElement === el ? `${sel}: took the focus` : el.closest("[inert]") ? "out of reach" : `${sel}: not inert`;
    });
    before?.focus();
    return out;
  }, selectors);
  expect(found).toEqual(selectors.map(() => "out of reach"));
}

/** Nothing behind a sheet was pressed: the address is the same, the page's own box is shut, and the core has what it had. */
async function nothingBehindPressed(page: Page, request: APIRequestContext, path: string, items: number) {
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(items);
}

// ---------------------------------------------------------------- the first-run layer
const BEHIND_TODAY = ['[data-testid="inbox-paste"]', '[data-testid="inbox-open"]', "a.today-cal", "nav.nav a"];
const CLIPBOARD = ["clipboard-read", "clipboard-write"];

/** A never-saved account opens Today, and the layer comes by itself. */
async function fresh(page: Page, request: APIRequestContext, lang: Lang) {
  await reset(request, { empty: true, account_lang: lang });
  await signIn(page, "/");
  await expect(layer(page)).toHaveAttribute("data-view", "choose");
  await expect(sheet(page)).toBeFocused();
}

/** The layer as it comes back by itself at the next visit, on the steps of the page's own way. */
async function freshOnWeb(page: Page, request: APIRequestContext, lang: Lang) {
  await fresh(page, request, lang);
  await layer(page).locator('.first-way[data-way="web"]').click();
  await page.reload();
  await expect(layer(page)).toHaveAttribute("data-way", "web");
  await expect(sheet(page)).toBeFocused();
}

const waysOn = (isMobile: boolean) => ["way:web", isMobile ? "way:android_share" : "way:extension"];

/**
 * Enter on a control of the layer does that control's own job (Project 7386269169, point 4), and nothing behind the
 * layer is pressed (point 5).
 */
async function enterDoesItsJob(page: Page, request: APIRequestContext, context: BrowserContext, lang: Lang, on: string) {
  const items = (await state(request)).counts.items;
  if (on === closeOf(lang)) {
    await page.keyboard.press("Enter");
    await expect(layer(page)).toHaveCount(0);
    // It came by itself: nothing had the focus before it, and nothing has it now.
    expect((await focusAt(page)).name).toBe("nothing");
    await nothingBehindPressed(page, request, "/", items);
  } else if (on.startsWith("way:")) {
    await page.keyboard.press("Enter");
    await expect(layer(page)).toHaveAttribute("data-view", "way");
    await expect(layer(page)).toHaveAttribute("data-way", on.slice(4));
    await expect(sheet(page)).toBeFocused();
    await nothingBehindPressed(page, request, "/", items);
  } else if (on === "first-other") {
    await page.keyboard.press("Enter");
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(sheet(page)).toBeFocused();
    await nothingBehindPressed(page, request, "/", items);
  } else if (on === "first-type") {
    await page.keyboard.press("Enter");
    // The layer makes way, and the keyboard is the box's: what is typed next goes into it, and is saved from it.
    await expect(layer(page)).toHaveCount(0);
    await expect(page.locator(".inbox-box")).toBeFocused();
    await page.keyboard.type("第一条 the first one");
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    await expect(page.locator(".waiting")).toHaveCount(1);
    expect((await state(request)).last_saved).toMatchObject({ kind: "text", text: "第一条 the first one", entry: "web-inbox" });
    expect(new URL(page.url()).pathname).toBe("/");
  } else if (on === "first-paste") {
    await context.grantPermissions(CLIPBOARD);
    const url = `https://example.com/first-by-keyboard-${Date.now()}`;
    await page.evaluate((v) => navigator.clipboard.writeText(v), url);
    await page.keyboard.press("Enter");
    // The layer makes way, the page's own big button does the save, and the focus is on that button afterwards.
    await expect(layer(page)).toHaveCount(0);
    await expect(page.locator(".waiting")).toHaveCount(1);
    expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
    await expect(page.getByTestId("inbox-paste")).toBeFocused();
    await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/");
  } else if (on.startsWith("link:/")) {
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${on.slice(5).replace(/[/?]/g, "\\$&")}$`));
    expect((await state(request)).counts.items).toBe(items);
  } else if (on.startsWith("link:http")) {
    // A link out of the app opens in a tab of its own; this page and the layer stay as they are.
    await context.route(on.slice(5), (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>elsewhere</title>" }));
    const [tab] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
    expect(tab.url()).toBe(on.slice(5));
    await tab.close();
    await expect(layer(page)).toBeVisible();
    await nothingBehindPressed(page, request, "/", items);
  } else throw new Error(`no job is known for "${on}"`);
  // Whatever it was: the calendar behind the layer was not opened.
  expect(new URL(page.url()).pathname).not.toMatch(/^\/calendar/);
}

/** QA's path: seven Tabs from the layer as it opened. Every one is in the layer; the seventh stop is given back. */
async function sevenTabs(page: Page, what: string): Promise<string[]> {
  const stops: string[] = [];
  for (let n = 1; n <= 7; n++) stops.push(await step(page, "Tab", `${what}, Tab ${n}`));
  return stops;
}

for (const lang of LANGS) {
  test.describe(`the first-run layer (${lang})`, () => {
    test("choosing a way: Tab goes round the layer's own controls from the moment it opens", async ({ page, request, isMobile }) => {
      await fresh(page, request, lang);
      expect(await round(page, "Tab", "the choice")).toEqual([closeOf(lang), ...waysOn(isMobile), "link:/start"]);
      await outOfReach(page, BEHIND_TODAY);
      await nothingBehindPressed(page, request, "/", 0);
    });

    test("choosing a way: Shift+Tab goes round them the other way, the first press to the last of them", async ({ page, request, isMobile }) => {
      await fresh(page, request, lang);
      expect(await round(page, "Shift+Tab", "the choice")).toEqual(["link:/start", ...waysOn(isMobile).reverse(), closeOf(lang)]);
      await outOfReach(page, BEHIND_TODAY);
      await nothingBehindPressed(page, request, "/", 0);
    });

    test("the steps of a picked way: Tab goes round the layer's own controls", async ({ page, request }) => {
      await freshOnWeb(page, request, lang);
      expect(await round(page, "Tab", "the page's own way")).toEqual([closeOf(lang), "first-paste", "first-type", "first-other", "link:/start"]);
      await outOfReach(page, BEHIND_TODAY);
      await nothingBehindPressed(page, request, "/", 0);
    });

    test("the steps of a picked way: Shift+Tab goes round them the other way", async ({ page, request }) => {
      await freshOnWeb(page, request, lang);
      expect(await round(page, "Shift+Tab", "the page's own way")).toEqual(["link:/start", "first-other", "first-type", "first-paste", closeOf(lang)]);
      await outOfReach(page, BEHIND_TODAY);
      await nothingBehindPressed(page, request, "/", 0);
    });

    // QA's path (7385995127), as Project set it (7386269169): seven Tabs, each in the layer; where the seventh is, is
    // written down; Enter does that control's own job; nothing behind the layer is pressed.
    for (const view of ["the choice", "the page's own way"] as const) {
      test(`seven Tabs from the layer as it opens on ${view}, then a round back with Shift+Tab: the focus is in the layer at every step`, async ({ page, request }) => {
        await (view === "the choice" ? fresh : freshOnWeb)(page, request, lang);
        const stops = await sevenTabs(page, view);
        // Fewer stops than presses: Tab has come round to the first of them on the way.
        const size = new Set(stops).size;
        expect(size).toBeLessThan(7);
        expect(stops[size]).toBe(stops[0]);
        // And back: as many presses as there are stops, one of which goes from the first of them to the last.
        const back: string[] = [];
        for (let n = 1; n <= size; n++) back.push(await step(page, "Shift+Tab", `${view}, Shift+Tab ${n} after seven Tabs`));
        expect(back.at(-1)).toBe(stops[6]);
        expect(new Set(back).size).toBe(size);
        await nothingBehindPressed(page, request, "/", 0);
      });

      test(`seven Tabs from the layer as it opens on ${view}, then Enter: the control the focus is on does its own job`, async ({ page, request, context }, info) => {
        await (view === "the choice" ? fresh : freshOnWeb)(page, request, lang);
        const on = (await sevenTabs(page, view))[6];
        info.annotations.push({ type: "the seventh Tab is on", description: on });
        console.log(`[seventh Tab] ${info.project.name}, ${lang}, ${view}: ${on}`);
        expect(on).toBe(view === "the choice" ? waysOn(info.project.name === "phone")[1] : "first-paste");
        await enterDoesItsJob(page, request, context, lang, on);
      });
    }

    test("Close, by the keyboard: the layer is gone, the page behind it is reached with Tab again, and the first save is made from it", async ({ page, request }) => {
      await fresh(page, request, lang);
      await tabTo(page, closeOf(lang));
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await nothingBehindPressed(page, request, "/", 0);
      // What was out of reach is the page's again: Tab comes to the small round button, and Enter opens its box.
      let reached = false;
      for (let n = 0; n < 40 && !reached; n++) {
        await page.keyboard.press("Tab");
        reached = await page.getByTestId("inbox-open").evaluate((el) => el === document.activeElement);
      }
      expect(reached, "Tab reaches the page's own button once the layer is closed").toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type("关掉之后存的第一条");
      await page.keyboard.press("Control+Enter");
      await expect(page.locator(".waiting")).toHaveCount(1);
      // Closed is closed, and what was saved is there, after a reload as well.
      await page.reload();
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(layer(page)).toHaveCount(0);
    });

    test("Escape closes the layer wherever the focus is in it, and after a reload the list is empty and the layer stays away", async ({ page, request }) => {
      await fresh(page, request, lang);
      await tabTo(page, "link:/start");
      await page.keyboard.press("Escape");
      await expect(layer(page)).toHaveCount(0);
      await nothingBehindPressed(page, request, "/", 0);
      expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0);
      await page.reload();
      await expect(page.getByTestId("today-empty")).toBeVisible();
      await expect(page.locator(".waiting")).toHaveCount(0);
      await expect(layer(page)).toHaveCount(0);
    });

    test("typing, by the keyboard: the layer makes way and the keyboard is the box's at once", async ({ page, request, context }) => {
      await freshOnWeb(page, request, lang);
      await tabTo(page, "first-type");
      await enterDoesItsJob(page, request, context, lang, "first-type");
      await page.reload();
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(layer(page)).toHaveCount(0);
    });

    test("the clipboard cannot be read: the layer makes way, the page's box opens and has the keyboard", async ({ page, request }) => {
      await page.addInitScript(() => {
        const refuse = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: refuse, readText: refuse, writeText: refuse } });
      });
      await freshOnWeb(page, request, lang);
      await tabTo(page, "first-paste");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.getByTestId("inbox-sheet")).toContainText(SAY[lang].blocked);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type("https://example.com/typed-after-a-refusal");
      await page.keyboard.press("Control+Enter");
      await expect(page.locator(".waiting")).toHaveCount(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: "https://example.com/typed-after-a-refusal" });
    });

    test("another way and back, by the keyboard: the view changes, the layer stays, and the focus stays in it", async ({ page, request, context }) => {
      await freshOnWeb(page, request, lang);
      await tabTo(page, "first-other");
      await enterDoesItsJob(page, request, context, lang, "first-other");
      // In the new view Tab starts at its first control again.
      expect(await step(page, "Tab", "after picking again")).toBe(closeOf(lang));
    });

    test("the link to Getting started, by the keyboard: it goes there, and coming back the layer is up and holds the keyboard again", async ({ page, request, context }) => {
      await fresh(page, request, lang);
      await tabTo(page, "link:/start");
      await enterDoesItsJob(page, request, context, lang, "link:/start");
      // Leaving took the layer down with the page: nothing of the app is left out of reach.
      expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0);
      await page.goBack();
      await expect(layer(page)).toHaveAttribute("data-view", "choose");
      await expect(sheet(page)).toBeFocused();
      expect(await step(page, "Shift+Tab", "back on Today")).toBe("link:/start");
    });

    test("the extension's steps, by the keyboard: its two links are in the round, and the one out of the app opens a tab of its own", async ({ page, request, context, isMobile }) => {
      test.skip(isMobile, "the extension is offered on a computer only");
      await fresh(page, request, lang);
      await tabTo(page, "way:extension");
      await enterDoesItsJob(page, request, context, lang, "way:extension");
      const out = "link:https://github.com/KeepEssenceApp/extension/releases/latest";
      expect(await round(page, "Tab", "the extension's steps")).toEqual([closeOf(lang), out, "link:/assistants/devices", "first-other", "link:/start"]);
      await tabTo(page, out);
      await enterDoesItsJob(page, request, context, lang, out);
      await tabTo(page, "link:/assistants/devices");
      await enterDoesItsJob(page, request, context, lang, "link:/assistants/devices");
    });

    test("a press where a control of the page shows beside the layer closes the layer and presses nothing behind it", async ({ page, request }) => {
      await fresh(page, request, lang);
      const box = (await sheet(page).boundingBox())!;
      // A control of the page that the layer does not cover.
      const spot = await page.evaluate(
        ({ list, layerBox }) => {
          for (const sel of list)
            for (const el of document.querySelectorAll<HTMLElement>(sel)) {
              const r = el.getBoundingClientRect();
              const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
              const shows = r.width > 0 && x > 0 && y > 0 && x < innerWidth && y < innerHeight;
              const covered = x >= layerBox.x && x <= layerBox.x + layerBox.width && y >= layerBox.y && y <= layerBox.y + layerBox.height;
              if (shows && !covered) return { x, y, sel };
            }
          return null;
        },
        { list: BEHIND_TODAY, layerBox: box },
      );
      expect(spot, "a control of the page shows beside the layer").not.toBeNull();
      await page.mouse.click(spot!.x, spot!.y);
      await expect(layer(page)).toHaveCount(0);
      await nothingBehindPressed(page, request, "/", 0);
    });

    // Rulings 2 and 3 with something to give the focus back to: the layer comes while the focus is on a control of the page.
    test("the layer comes while a control of the page has the focus: closing gives it back to that control, and making way for the box does not", async ({ page, request }) => {
      await reset(request, { empty: true, account_lang: lang });
      await signIn(page, "/");
      await layer(page).locator('.first-way[data-way="web"]').click();
      // The next visit: the core's word on whether the account has saved is held back, so the page is there before the layer.
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/status", async (route) => {
        await held;
        await route.continue();
      });
      await page.reload();
      await page.getByTestId("inbox-paste").focus();
      await expect(layer(page)).toHaveCount(0);
      answer();
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      await outOfReach(page, BEHIND_TODAY);

      // Making way for the box: the focus is the box's, and is not taken back to where it was before the layer came.
      await tabTo(page, "first-type");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type("x");
      await expect(page.locator(".inbox-box")).toHaveValue("x");
      await expect(page.locator(".inbox-box")).toBeFocused();

      // Closing: the focus goes back to the control that had it before the layer came.
      await page.unroute("**/v1/status");
      let again = () => {};
      const heldAgain = new Promise<void>((done) => (again = done));
      await page.route("**/v1/status", async (route) => {
        await heldAgain;
        await route.continue();
      });
      await page.reload();
      await page.getByTestId("inbox-open").focus();
      again();
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.getByTestId("inbox-open")).toBeFocused();
      expect((await state(request)).counts.items).toBe(0);
    });
  });
}

// A device that is offered the page only: no choice, so the seventh Tab is on another control than above.
test.describe("the first-run layer where there is one way only", () => {
  const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0";
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  // Each case brings its own browser profile, so one project is enough.
  test.beforeEach(({ isMobile }) => test.skip(isMobile, "the device is set by the case itself"));

  for (const lang of LANGS)
    for (const device of [
      { name: "a computer whose browser is not offered the extension, 1280 px", userAgent: FIREFOX, viewport: { width: 1280, height: 860 }, phone: false },
      { name: "an iPhone, 390 px", userAgent: IPHONE, viewport: { width: 390, height: 844 }, phone: true },
    ])
      test(`${device.name} (${lang}): Tab and Shift+Tab go round, and Enter after seven Tabs is on the layer's own "type" button and opens the box`, async ({ browser, request, baseURL }, info) => {
        await reset(request, { empty: true, account_lang: lang });
        const context = await browser.newContext({ baseURL, locale: "zh-CN", timezoneId: "Asia/Shanghai", userAgent: device.userAgent, viewport: device.viewport, isMobile: device.phone, hasTouch: device.phone });
        const page = await context.newPage();
        await signIn(page, "/");
        await expect(layer(page)).toHaveAttribute("data-way", "web");
        await expect(sheet(page)).toBeFocused();
        const stops = [closeOf(lang), "first-paste", "first-type", "link:/start"];
        expect(await round(page, "Tab", device.name)).toEqual(stops);
        await page.reload();
        await expect(sheet(page)).toBeFocused();
        expect(await round(page, "Shift+Tab", device.name)).toEqual([...stops].reverse());
        await outOfReach(page, ['[data-testid="inbox-paste"]', '[data-testid="inbox-open"]', "nav.nav a"]);
        await page.reload();
        await expect(sheet(page)).toBeFocused();
        const on = (await sevenTabs(page, device.name))[6];
        info.annotations.push({ type: "the seventh Tab is on", description: on });
        console.log(`[seventh Tab] ${device.name}, ${lang}: ${on}`);
        expect(on).toBe("first-type");
        await enterDoesItsJob(page, request, context, lang, on);
        await context.close();
      });
});

// ---------------------------------------------------------------- the other sheets
// The same Sheet, opened by the user: the deep read of a queue entry, "Start a deep dive" and "Paste the result back" on
// Notes (QA 7386261873), and "Deep dive" on a card of Today. The seed's queue entry with a deep read has all three.
const ROW = '.queue-row[data-item="d2_q1"]';
// Each project at its own width (1280 px with the list beside its panel, and a phone), and the width QA found it at:
// one column, and still wide enough for the sheet to be in the middle of the screen.
const WIDTHS = [
  { name: "the project's own width", size: null },
  { name: "850 px, one column", size: { width: 850, height: 950 } },
] as const;
type Entry = "report" | "dive" | "paste";
/** The round each of them has, once what it shows has loaded. */
const ROUND: Record<Entry, (lang: Lang) => string[]> = {
  // A deep read is text: Close is the one stop, and Tab stays on it.
  report: (lang) => [closeOf(lang)],
  dive: (lang) => [closeOf(lang), "input[radio]:", `button:${SAY[lang].dive}`],
  // Save is held back until there is a title and a text, so it is no stop yet.
  paste: (lang) => [closeOf(lang), "input[text]:", "textarea:", "select:"],
};

/** Opened the way the keyboard opens it, so that the opener is what had the focus; and what it shows has loaded. */
async function openWithEnter(page: Page, opener: Locator, entry: Entry) {
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(sheet(page)).toBeFocused();
  await expect(sheet(page).locator('[aria-busy="true"]')).toHaveCount(0);
  if (entry === "dive") await expect(sheet(page).locator('input[type="radio"]').first()).toBeVisible();
  if (entry === "paste") await expect(sheet(page).locator("select")).toBeVisible();
}

for (const lang of LANGS)
  for (const width of WIDTHS)
    for (const entry of ["report", "dive", "paste"] as const) {
      test.describe(`Notes, ${SAY.en[entry]} (${lang}, ${width.name})`, () => {
        test.beforeEach(async ({ page, request, isMobile }) => {
          test.skip(isMobile && !!width.size, "850 px is a width of the computer's");
          // Beside its panel the deep read opens in the panel, not in a sheet.
          test.skip(!isMobile && !width.size && entry === "report", "no sheet at 1280 px: the deep read opens in the panel");
          await reset(request, { account_lang: lang });
          if (width.size) await page.setViewportSize(width.size);
          await signIn(page, "/notes");
          await expect(page.locator(ROW)).toBeVisible();
        });
        const openerOf = (page: Page) => page.locator(ROW).getByRole("button", { name: SAY[lang][entry], exact: true });
        // What QA's Tab and Shift+Tab came to behind the sheet: the notes below the queue, and the row's own controls.
        const behind = [`${ROW} .queue-title`, `${ROW} .row button`, "nav.nav a", ".notes input.find"];

        test("Tab goes round the sheet's own controls", async ({ page, request }) => {
          await openWithEnter(page, openerOf(page), entry);
          expect(await round(page, "Tab", SAY.en[entry])).toEqual(ROUND[entry](lang));
          await outOfReach(page, behind);
          await nothingBehindPressed(page, request, "/notes", (await state(request)).counts.items);
          await expect(page.locator(ROW)).toBeVisible();
        });

        test("Shift+Tab goes round them the other way", async ({ page, request }) => {
          await openWithEnter(page, openerOf(page), entry);
          expect(await round(page, "Shift+Tab", SAY.en[entry])).toEqual([...ROUND[entry](lang)].reverse());
          await outOfReach(page, behind);
          await nothingBehindPressed(page, request, "/notes", (await state(request)).counts.items);
          await expect(page.locator(ROW)).toBeVisible();
        });

        // What QA saw kept on the old code, and is kept: both ways out by the keyboard give the focus back to the opener.
        test("Escape and Close each close it and give the focus back to the button that opened it", async ({ page }) => {
          const opener = openerOf(page);
          await openWithEnter(page, opener, entry);
          await step(page, "Tab", "before Escape");
          await page.keyboard.press("Escape");
          await expect(sheet(page)).toHaveCount(0);
          await expect(opener).toBeFocused();

          await openWithEnter(page, opener, entry);
          await tabTo(page, closeOf(lang));
          await page.keyboard.press("Enter");
          await expect(sheet(page)).toHaveCount(0);
          await expect(opener).toBeFocused();
          expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/notes");
          await expect(page.locator(ROW)).toBeVisible();
          expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0);
        });

        // The pointer, found while writing these cases, on main b7b87bf4 as well. The row the sheet was opened from took
        // a press on the sheet for a press on itself: beside its panel (1280 px) a press on the sheet's heading opened
        // the row's deep read in the panel behind the sheet; in one column a press beside the sheet closed it and
        // opened the row's deep read in its place, so the deep read's own sheet could not be closed that way at all.
        test("a press on the sheet's own ground opens nothing behind it, and a press beside it closes it and gives the focus back", async ({ page }) => {
          const opener = openerOf(page);
          const title = SAY.en[entry];
          await openWithEnter(page, opener, entry);
          const name = await sheet(page).getAttribute("aria-label");
          await sheet(page).locator(".sheet-head h2").click();
          await expect(sheet(page)).toHaveAttribute("aria-label", name!);
          expect(new URL(page.url()).pathname + new URL(page.url()).search, `${title}: a press on the sheet's heading`).toBe("/notes");

          await page.mouse.click(3, 3);
          await expect(sheet(page), `${title}: a press beside the sheet`).toHaveCount(0);
          await expect(opener).toBeFocused();
          expect(new URL(page.url()).pathname + new URL(page.url()).search, `${title}: a press beside the sheet`).toBe("/notes");
          await expect(page.locator(ROW)).toBeVisible();
          expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0);
        });
      });
    }

for (const lang of LANGS)
  test(`Today, Deep dive on a card (${lang}): Tab and Shift+Tab go round the sheet, and Escape and Close give the focus back to the card's button`, async ({ page, request }) => {
    await reset(request, { account_lang: lang });
    await signIn(page, "/");
    const opener = page.locator(".card.analysis").first().getByRole("button", { name: SAY[lang].deepDive, exact: true });
    const open = async () => {
      await opener.focus();
      await page.keyboard.press("Enter");
      await expect(sheet(page)).toBeFocused();
      await expect(sheet(page).locator('input[type="radio"]').first()).toBeVisible();
    };
    await open();
    const forward = await round(page, "Tab", "Deep dive on a card");
    expect(forward[0]).toBe(closeOf(lang));
    expect(forward.length).toBeGreaterThanOrEqual(4);
    await outOfReach(page, ['[data-testid="inbox-paste"]', '[data-testid="inbox-open"]', "nav.nav a", ".card.analysis .actions button"]);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(opener).toBeFocused();

    await open();
    expect(await round(page, "Shift+Tab", "Deep dive on a card")).toEqual([...forward].reverse());
    await tabTo(page, closeOf(lang));
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(new URL(page.url()).pathname).toBe("/");
  });
