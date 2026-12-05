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
//
// The three things the head QA signed (ff5fccad) still let through, each with its own cases at the end of this file,
// and each of those cases fails on that head:
//  - what is put into the page while a sheet is up was in reach of a `focus()`, and Enter on it left the page
//    (internal-qa#105 7388780241);
//  - the page's own box, opened by an answer that came while a sheet was up, could be seen and not used (Project
//    7388620948 B, internal-qa#105 7388684767);
//  - after "Save from clipboard" in the first-run layer the focus was given back to where it had been before the
//    layer came, and stayed there (Project 7388698920).
//
// And what the next head (d486b3c5) was returned for, at the end of this file. Each says on which head it fails:
//  - the layer came over the box the user had open, and the box was put away until the layer was closed. Now the layer
//    waits for the box to be shut (Project 7390041935 ②; fails on ff5fccad);
//  - a refused clipboard read that opens no box, because a sheet is open, said "paste into the box" (Project 7390139114;
//    fails on d486b3c5);
//  - the group's name in the sentence about a mark could be pressed, and given the focus, while a sheet was open
//    (Project 7390149067 ①; fails on d486b3c5);
//  - a save from the clipboard emptied the box of the draft and the files the user had left in it (Project 7390149067 ③;
//    fails on d486b3c5).
// One case guards what already held: "Try again" under Today's unread calendar, on a wide screen, while Deep dive is
// open in the column beside it (Project 7390149067 ②).
import { expect, test, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed, its never-saved account and its state");

const LANGS = ["zh", "en"] as const;
type Lang = (typeof LANGS)[number];
const SAY = {
  zh: {
    close: "关闭",
    deepDive: "深挖",
    report: "看精读",
    dive: "开始深挖",
    paste: "把结果贴回来",
    remove: "移出队列",
    blocked: "这里读不了剪贴板，请粘贴到框里。",
    empty: "剪贴板里没有文字，也没有图片。",
    ask: "这段内容看起来像密码或凭据，还要存入吗？",
    dontSave: "不存入",
    blockedSaid: "这里读不了剪贴板。",
    never: "还没有存入过任何东西。",
    seen: "看过了",
    handled: "今天处理过的",
    restore: "挽回",
    queue: "加入深挖队列",
    installHelp: "装不上？",
  },
  en: {
    close: "Close",
    deepDive: "Deep dive",
    report: "See the deep read",
    dive: "Start a deep dive",
    paste: "Paste the result back",
    remove: "Remove from the queue",
    blocked: "The clipboard can't be read here. Paste into the box instead.",
    empty: "The clipboard holds no text or picture.",
    ask: "This looks like a password or a credential. Save it anyway?",
    dontSave: "Don't save",
    blockedSaid: "The clipboard can't be read here.",
    never: "Nothing has been saved yet.",
    seen: "Seen",
    handled: "Handled today",
    restore: "Restore",
    queue: "Add to the deep-dive queue",
    installHelp: "Can’t install it?",
  },
} as const;

declare global {
  interface Window {
    /** The clipboard in the test's hands (`holdClipboard`). */
    __clip: { give(text: string): void; refuse(): void };
    /** The control the user moved the focus to (the cases of Project 7388698920). */
    __moved: Element | null;
    /** How often the first-run layer was found on the page since the test began to look (Project 7390041935 ②). */
    __layerSeen: number;
  }
}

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

/**
 * The stops of the choice between Close and the link to Getting started. On a computer, the two ways. On an Android
 * phone the first way is the install card's own part, in the list itself: its button and its fold, and then this page.
 */
const waysOn = (isMobile: boolean, lang: Lang) => (isMobile ? ["install-android", `summary:${SAY[lang].installHelp}`, "way:web"] : ["way:web", "way:extension"]);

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
  } else if (on === "install-android") {
    await page.keyboard.press("Enter");
    // This browser has no prompt on offer: the fold opens with where the install is, in the layer, and the layer stays
    // on the choice. Nothing is gone into.
    await expect(layer(page).getByTestId("install-stuck")).toBeVisible();
    await expect(layer(page).getByTestId("install-help")).toHaveAttribute("open", "");
    await expect(layer(page)).toHaveAttribute("data-view", "choose");
    await expect(page.getByTestId("install-android")).toBeFocused();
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
      expect(await round(page, "Tab", "the choice")).toEqual([closeOf(lang), ...waysOn(isMobile, lang), "link:/start"]);
      await outOfReach(page, BEHIND_TODAY);
      await nothingBehindPressed(page, request, "/", 0);
    });

    test("choosing a way: Shift+Tab goes round them the other way, the first press to the last of them", async ({ page, request, isMobile }) => {
      await fresh(page, request, lang);
      expect(await round(page, "Shift+Tab", "the choice")).toEqual(["link:/start", ...waysOn(isMobile, lang).reverse(), closeOf(lang)]);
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
        // The choice: the round is Close, the ways, the link; the seventh Tab is that many steps on from where it began.
        const choice = [closeOf(lang), ...waysOn(info.project.name === "phone", lang), "link:/start"];
        expect(on).toBe(view === "the choice" ? choice[6 % choice.length] : "first-paste");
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
      // The box is opened, so the sentence sends the user to it, in the box itself (Project 7390139114: as it was).
      await expect(page.locator(".inbox-result")).toHaveText(SAY[lang].blocked);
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

// ---------------------------------------------------------------- what the head QA signed still let through
// Each case below fails on ff5fccad.

/**
 * The browser's clipboard in the test's hands. read() waits until the test gives it a text (an empty one: a clipboard
 * that holds nothing) or refuses it; a refused read is refused all the way, readText() too.
 */
async function holdClipboard(page: Page) {
  await page.addInitScript(() => {
    const waiting: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
    const refused = () => new DOMException("Read permission denied.", "NotAllowedError");
    let nothing = false;
    window.__clip = {
      give: (text) => {
        nothing = !text;
        waiting.pop()!.resolve(text ? [{ types: ["text/plain"], getType: async () => new Blob([text], { type: "text/plain" }) }] : []);
      },
      refuse: () => waiting.pop()!.reject(refused()),
    };
    const clipboard = {
      read: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })),
      readText: () => (nothing ? Promise.resolve("") : Promise.reject(refused())),
      writeText: () => Promise.reject(refused()),
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
  });
}

/** Every layer that is drawn and cannot be used: a dialog under something that is out of reach. */
const unusable = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')].filter((el) => el.closest("[inert]")).map((el) => el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? el.className),
  );
const pathOf = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const inertCount = (page: Page) => page.evaluate(() => document.querySelectorAll("[inert]").length);
const waits = (page: Page) => page.getByTestId("inbox-paste");

// ---- B: the page's own box and a sheet over the page (Project 7388620948 B, internal-qa#105 7388684767)
for (const lang of LANGS)
  test.describe(`the page's own box while a sheet lies over the page (${lang})`, () => {
    const opener = (page: Page) => page.locator(".card.analysis").first().getByRole("button", { name: SAY[lang].deepDive, exact: true });
    /** "Deep dive" on a card, opened by the keyboard while the big button still waits. */
    async function openSheet(page: Page) {
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
      await opener(page).focus();
      await page.keyboard.press("Enter");
      await expect(sheet(page)).toBeFocused();
      await expect(sheet(page).locator('input[type="radio"]').first()).toBeVisible();
    }
    /** The big button is pressed and waits for the browser to hand over the clipboard. */
    async function pressed(page: Page, request: APIRequestContext) {
      await holdClipboard(page);
      await reset(request, { account_lang: lang });
      await signIn(page, "/");
      await waits(page).click();
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
    }
    /** The answer has come while the sheet is up: the sheet is as it was, and no box is drawn under it. */
    async function sheetAlone(page: Page) {
      await expect(waits(page)).toHaveAttribute("aria-busy", "false");
      expect(await unusable(page), "a layer that can be seen and not used").toEqual([]);
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect((await focusAt(page)).inside).toBe(true);
      await step(page, "Tab", "after the answer came");
      await outOfReach(page, ['[data-testid="inbox-paste"]', '[data-testid="inbox-open"]']);
    }

    for (const end of ["refused", "empty"] as const)
      test(`the clipboard read ends ${end} while the sheet is up: no box is drawn, the sentence is said over the sheet, and Escape closes the sheet alone and gives the focus back`, async ({ page, request }) => {
        await pressed(page, request);
        const items = (await state(request)).counts.items;
        await openSheet(page);
        await page.evaluate((how) => (how === "refused" ? window.__clip.refuse() : window.__clip.give("")), end);
        await sheetAlone(page);
        // No box is open, so the user is not sent to one, nor to any control: none of the page's is in reach
        // (Project 7390139114). An empty clipboard is said as it always is.
        await expect(page.locator(".said > span")).toHaveText(SAY[lang][end === "refused" ? "blockedSaid" : "empty"]);
        if (end === "refused") expect(await page.locator(".said").innerText()).not.toMatch(/框|box/i);
        // One Escape closes the sheet, and nothing else was there for it to close. The focus is the opener's (ruling 2).
        await page.keyboard.press("Escape");
        await expect(sheet(page)).toHaveCount(0);
        await expect(opener(page)).toBeFocused();
        await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
        expect(await inertCount(page)).toBe(0);
        expect((await state(request)).counts.items).toBe(items);
        expect(pathOf(page)).toBe("/");
        // The next press is as any other: the small button opens the box, the keyboard is the box's, and it saves.
        await page.getByTestId("inbox-open").focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(".inbox-box")).toBeFocused();
        expect(await unusable(page)).toEqual([]);
        await page.keyboard.type("https://example.com/after-the-sheet");
        await page.keyboard.press("Control+Enter");
        await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
        expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: "https://example.com/after-the-sheet" });
        expect((await state(request)).counts.items).toBe(items + 1);
      });

    test("the clipboard gives what looks like a password while the sheet is up: the question waits, and the box asks it, with the keyboard, once the sheet is closed", async ({ page, request }) => {
      await pressed(page, request);
      const items = (await state(request)).counts.items;
      await openSheet(page);
      await page.evaluate(() => window.__clip.give("password: hunter2-hunter2"));
      await sheetAlone(page);
      await tabTo(page, closeOf(lang));
      await page.keyboard.press("Enter");
      await expect(sheet(page)).toHaveCount(0);
      // Nothing was saved and nothing was dropped: the box is there with the text and the question, in reach.
      await expect(page.locator(".inbox-ask")).toContainText(SAY[lang].ask);
      await expect(page.locator(".inbox-box")).toHaveValue("password: hunter2-hunter2");
      await expect(page.locator(".inbox-box")).toBeFocused();
      expect(await unusable(page)).toEqual([]);
      expect(await inertCount(page)).toBe(0);
      expect((await state(request)).counts.items).toBe(items);
      await page.locator(".inbox-ask").getByRole("button", { name: SAY[lang].dontSave, exact: true }).click();
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect((await state(request)).counts.items).toBe(items);
    });

    test("a save from the clipboard fails while the sheet is up: what was not saved waits, and is in the box to be sent again once the sheet is closed", async ({ page, request }) => {
      await pressed(page, request);
      const items = (await state(request)).counts.items;
      // The save is sent and its answer is held back; while it is, the sheet is opened; then the save fails.
      let fail = () => {};
      const held = new Promise<void>((done) => (fail = done));
      await page.route("**/v1/items", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await held;
        await route.abort("failed");
      });
      const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/items");
      await page.evaluate(() => window.__clip.give("https://example.com/not-saved-the-first-time"));
      await sent;
      await openSheet(page);
      fail();
      await sheetAlone(page);
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      await expect(page.locator(".inbox-box")).toHaveValue("https://example.com/not-saved-the-first-time");
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(page.locator(".inbox-result")).not.toBeEmpty();
      expect(await unusable(page)).toEqual([]);
      expect(await inertCount(page)).toBe(0);
      expect((await state(request)).counts.items).toBe(items);
      await page.unroute("**/v1/items");
      await page.keyboard.press("Control+Enter");
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: "https://example.com/not-saved-the-first-time" });
      expect((await state(request)).counts.items).toBe(items + 1);
    });

    // The sheet is not closed by the user: it goes with its card, which leaves Today when it is queued from the sheet.
    // What waited for the sheet comes out all the same, and the keyboard is the box's, not a button's that is gone
    // (Project 7390041935 ①, point 2).
    test("the sheet goes with its card, queued from it, while a question waits: the box comes out with the question and has the keyboard", async ({ page, request }) => {
      await pressed(page, request);
      const items = (await state(request)).counts.items;
      await openSheet(page);
      await page.evaluate(() => window.__clip.give("password: hunter2-hunter2"));
      await sheetAlone(page);
      const cards = await page.locator(".card.analysis").count();
      await sheet(page).getByRole("button", { name: SAY[lang].queue, exact: true }).click();
      await expect(sheet(page)).toHaveCount(0);
      await expect(page.locator(".card.analysis")).toHaveCount(cards - 1);
      await expect(page.locator(".inbox-ask")).toContainText(SAY[lang].ask);
      await expect(page.locator(".inbox-box")).toHaveValue("password: hunter2-hunter2");
      await expect(page.locator(".inbox-box")).toBeFocused();
      expect(await unusable(page)).toEqual([]);
      expect(await inertCount(page)).toBe(0);
      expect((await state(request)).counts.items).toBe(items);
    });

    // The plain refusal, with no sheet and no layer: the box is opened, and the sentence in it sends the user to it.
    test("the clipboard read is refused with no sheet open: the box opens and its sentence says to paste into it", async ({ page, request }) => {
      await pressed(page, request);
      await page.evaluate(() => window.__clip.refuse());
      await expect(page.locator(".inbox-result")).toHaveText(SAY[lang].blocked);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(page.locator(".said")).toHaveCount(0);
    });
  });

// ---- ruling 3: where the focus was before the layer came no longer counts once the user has chosen in it (Project 7388698920)
for (const lang of LANGS)
  test.describe(`the layer came while the small button had the focus, and the clipboard is saved from the layer (${lang})`, () => {
    /** The next visit of an account on the page's own way: the small button has the focus, then the layer comes. */
    async function layerOverTheSmallButton(page: Page, request: APIRequestContext) {
      await reset(request, { empty: true, account_lang: lang });
      await signIn(page, "/");
      await layer(page).locator('.first-way[data-way="web"]').click();
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/status", async (route) => {
        await held;
        await route.continue();
      });
      await page.reload();
      await page.getByTestId("inbox-open").focus();
      await expect(layer(page)).toHaveCount(0);
      answer();
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      await page.unroute("**/v1/status");
    }
    /** Every save the page sends. */
    const saves = (page: Page) => {
      let n = 0;
      page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/v1/items" && n++));
      return () => n;
    };
    /**
     * The user's own move: Tab, until the focus is on a control of the page that is not the one it was on. (From the last
     * control of the page the first Tab goes to no control at all, and the next one to the first.) It is remembered.
     */
    async function userMovesTheFocus(page: Page): Promise<string> {
      const from = await page.evaluateHandle(() => document.activeElement);
      let name = "nothing";
      for (let n = 0; n < 3 && name === "nothing"; n++) {
        await page.keyboard.press("Tab");
        name = await page.evaluate((was) => {
          const at = document.activeElement;
          const moved = at instanceof HTMLElement && at !== document.body && at !== was;
          window.__moved = moved ? at : null;
          return moved ? (at.getAttribute("data-testid") ?? at.getAttribute("href") ?? at.tagName) : "nothing";
        }, from);
      }
      expect(name, "Tab moves the focus to a control of the page").not.toBe("nothing");
      expect(name).not.toBe("inbox-paste");
      return name;
    }
    const stillThere = (page: Page) => page.evaluate(() => !!window.__moved && document.activeElement === window.__moved);

    test("nothing is pressed after Enter on the layer's clipboard button: one item, no box, the address as it was, and the focus on the page's big button", async ({ page, request, context }) => {
      await layerOverTheSmallButton(page, request);
      await context.grantPermissions(CLIPBOARD);
      const url = `https://example.com/saved-from-the-layer-${Date.now()}`;
      await page.evaluate((v) => navigator.clipboard.writeText(v), url);
      const sent = saves(page);
      await tabTo(page, "first-paste");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(page.getByTestId("inbox-paste")).toBeFocused();
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect(sent()).toBe(1);
      expect((await state(request)).counts.items).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url, entry: "web-inbox" });
      expect(pathOf(page)).toBe("/");
      // And it is not taken from there afterwards.
      await page.waitForTimeout(400);
      await expect(page.getByTestId("inbox-paste")).toBeFocused();
    });

    test("the user moves the focus while the clipboard is being read: it stays where the user put it", async ({ page, request }) => {
      await holdClipboard(page);
      await layerOverTheSmallButton(page, request);
      const sent = saves(page);
      await tabTo(page, "first-paste");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
      const on = await userMovesTheFocus(page);
      await page.evaluate(() => window.__clip.give("https://example.com/read-while-the-user-moved"));
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(waits(page)).toHaveAttribute("aria-busy", "false");
      await page.waitForTimeout(400);
      expect(await stillThere(page), `the focus is no longer on "${on}"`).toBe(true);
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect(sent()).toBe(1);
      expect((await state(request)).counts.items).toBe(1);
      expect(pathOf(page)).toBe("/");
    });

    test("the user moves the focus while the save is on its way: it stays where the user put it", async ({ page, request, context }) => {
      await layerOverTheSmallButton(page, request);
      await context.grantPermissions(CLIPBOARD);
      await page.evaluate((v) => navigator.clipboard.writeText(v), "https://example.com/saved-while-the-user-moved");
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/items", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await held;
        await route.continue();
      });
      const sent = saves(page);
      const asked = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/items");
      await tabTo(page, "first-paste");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await asked;
      const on = await userMovesTheFocus(page);
      answer();
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(waits(page)).toHaveAttribute("aria-busy", "false");
      await page.waitForTimeout(400);
      expect(await stillThere(page), `the focus is no longer on "${on}"`).toBe(true);
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect(sent()).toBe(1);
      expect((await state(request)).counts.items).toBe(1);
      expect(pathOf(page)).toBe("/");
    });
  });

// ---- ruling 1: what is put into the page while a sheet is up is behind it like the rest (internal-qa#105 7388780241)
// Notes in one column: the queue has answered and the calendar has not, so the month card under the notes is not there
// yet when the sheet opens. It arrives while the sheet is up.
for (const lang of LANGS)
  for (const entry of ["report", "dive", "paste"] as const)
    test(`Notes in one column, ${SAY.en[entry]} (${lang}): the month card that arrives while the sheet is up is behind it, and is the page's again once the sheet is closed`, async ({ page, request, isMobile }) => {
      await reset(request, { account_lang: lang });
      if (!isMobile) await page.setViewportSize({ width: 850, height: 950 });
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/calendar*", async (route) => {
        await held;
        await route.continue();
      });
      await signIn(page, "/notes");
      await expect(page.locator(ROW)).toBeVisible();
      const card = page.locator("a.month-card");
      await expect(card).toHaveCount(0);
      const opener = page.locator(ROW).getByRole("button", { name: SAY[lang][entry], exact: true });
      await openWithEnter(page, opener, entry);
      answer();
      await expect(card).toHaveCount(1);

      // 1. It is out of reach, like what was there when the sheet opened.
      expect(await card.evaluate((el) => !!el.closest("[inert]")), "the month card that came late is out of reach").toBe(true);
      // 2. Given the focus, it does not take it: the focus is where it was, in the sheet.
      await card.evaluate((el: HTMLElement) => el.focus());
      expect(await focusAt(page)).toEqual({ inside: true, name: "the sheet itself" });
      // 3. Enter goes to nothing behind the sheet: the address is the same and the sheet is still open.
      await page.keyboard.press("Enter");
      await expect(sheet(page)).toBeVisible();
      expect(pathOf(page)).toBe("/notes");
      // The same from a control of the sheet that goes nowhere by itself: Enter does that control's own job, here Close.
      await tabTo(page, closeOf(lang));
      await card.evaluate((el: HTMLElement) => el.focus());
      expect(await focusAt(page)).toEqual({ inside: true, name: closeOf(lang) });
      await page.keyboard.press("Enter");
      await expect(sheet(page)).toHaveCount(0);
      await expect(opener).toBeFocused();
      expect(pathOf(page)).toBe("/notes");
      // 4. The sheet is closed: the card is the page's again, Tab comes to it, and Enter on it opens the calendar.
      expect(await card.evaluate((el) => !!el.closest("[inert]"))).toBe(false);
      expect(await inertCount(page)).toBe(0);
      let reached = false;
      for (let n = 0; n < 120 && !reached; n++) {
        await page.keyboard.press("Tab");
        reached = await card.evaluate((el) => el === document.activeElement);
      }
      expect(reached, "Tab reaches the month card once the sheet is closed").toBe(true);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/calendar/);
    });

// ---------------------------------------------------------------- what the next head (d486b3c5) was returned for

/** Every save the page sends. */
const savesOf = (page: Page) => {
  let n = 0;
  page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/v1/items" && n++));
  return () => n;
};
const DRAFT = "typed before the layer was due";
const NOTE = { name: "left-in-the-box.txt", mimeType: "text/plain", buffer: Buffer.from("a file the user left in the box") };

// ---- the layer waits for the box the user has open (Project 7390041935 ②). Each case fails on ff5fccad.
for (const lang of LANGS)
  test.describe(`the first-run layer and the box the user has open (${lang})`, () => {
    /**
     * The next visit of a never-saved account on the page's own way. The core's word on whether the account has saved is
     * held back; meanwhile the user opens the box and types. Then the core answers: the list says the account has never
     * saved, which is the moment the layer is due. From here on every drawing of the layer is counted.
     */
    async function boxOpenWhenTheLayerIsDue(page: Page, request: APIRequestContext) {
      await reset(request, { empty: true, account_lang: lang });
      await signIn(page, "/");
      await layer(page).locator('.first-way[data-way="web"]').click();
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/status", async (route) => {
        await held;
        await route.continue();
      });
      await page.reload();
      await page.getByTestId("inbox-open").click();
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type(DRAFT);
      await expect(layer(page)).toHaveCount(0);
      await page.evaluate(() => {
        window.__layerSeen = 0;
        new MutationObserver(() => void (document.querySelector('[data-testid="first-run"]') && window.__layerSeen++)).observe(document.body, { childList: true, subtree: true });
      });
      answer();
      await expect(page.getByTestId("today-empty")).toHaveText(SAY[lang].never);
      await page.unroute("**/v1/status");
    }
    const layerSeen = (page: Page) => page.evaluate(() => window.__layerSeen);

    test("the box is open with a draft when the layer is due: no layer comes, the draft and the keyboard stay in the box, the save from it is the first save, and no layer comes after it", async ({ page, request }) => {
      const sent = savesOf(page);
      await boxOpenWhenTheLayerIsDue(page, request);
      // No layer, and nothing drawn that cannot be used: the box is as the user left it.
      await expect(layer(page)).toHaveCount(0);
      await expect(sheet(page)).toHaveCount(0);
      expect(await unusable(page), "a layer that can be seen and not used").toEqual([]);
      expect(await inertCount(page)).toBe(0);
      await expect(page.locator(".inbox-box")).toHaveValue(DRAFT);
      await expect(page.locator(".inbox-box")).toBeFocused();
      // It stays so, and the user goes on typing where they were.
      await page.waitForTimeout(400);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type(", and after");
      await expect(page.locator(".inbox-box")).toHaveValue(`${DRAFT}, and after`);
      expect(await layerSeen(page)).toBe(0);
      // The save from the box: one request, one row, and the first run is over without the layer having come.
      await page.keyboard.press("Control+Enter");
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      expect(sent()).toBe(1);
      expect((await state(request)).counts.items).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "text", text: `${DRAFT}, and after`, entry: "web-inbox" });
      await page.waitForTimeout(400);
      expect(await layerSeen(page), "the layer was drawn at some moment").toBe(0);
      await expect(layer(page)).toHaveCount(0);
      expect(pathOf(page)).toBe("/");
      // Nor at the next visit.
      await page.reload();
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(layer(page)).toHaveCount(0);
      expect(sent()).toBe(1);
    });

    test("the box is shut with Escape, nothing saved: the layer comes then as it always comes, with the page behind it out of reach, and closing it gives the focus back", async ({ page, request }) => {
      await boxOpenWhenTheLayerIsDue(page, request);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(layer(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      // As it comes by itself at any other visit: up, the keyboard in it, and no field in it to type into (B5).
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      expect(await unusable(page), "a layer that can be seen and not used").toEqual([]);
      await expect(layer(page).locator("input, textarea")).toHaveCount(0);
      await outOfReach(page, BEHIND_TODAY);
      await step(page, "Tab", "the layer that came once the box was shut");
      expect((await state(request)).counts.items).toBe(0);
      // Closing it gives the focus back to where it was when the layer came: the small button, where shutting the box left it.
      await page.keyboard.press("Escape");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.getByTestId("inbox-open")).toBeFocused();
      expect(await inertCount(page)).toBe(0);
      // What was typed is still the user's: the box opens with it.
      await page.keyboard.press("Enter");
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(page.locator(".inbox-box")).toHaveValue(DRAFT);
      expect((await state(request)).counts.items).toBe(0);
    });

    test("the box is shut with its Close button, nothing saved: the layer comes then, and makes way for the box again with the draft still in it", async ({ page, request }) => {
      const sent = savesOf(page);
      await boxOpenWhenTheLayerIsDue(page, request);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(layer(page)).toHaveCount(0);
      await page.getByTestId("inbox-sheet").getByRole("button", { name: SAY[lang].close, exact: true }).click();
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      expect(await unusable(page), "a layer that can be seen and not used").toEqual([]);
      await outOfReach(page, BEHIND_TODAY);
      // The layer's own "type" button: the layer makes way, and the box is the user's again, with what they had typed.
      await tabTo(page, "first-type");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(page.locator(".inbox-box")).toBeFocused();
      await expect(page.locator(".inbox-box")).toHaveValue(DRAFT);
      expect(await unusable(page)).toEqual([]);
      await page.keyboard.press("Control+Enter");
      await expect(page.locator(".waiting")).toHaveCount(1);
      expect(sent()).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "text", text: DRAFT });
      await expect(layer(page)).toHaveCount(0);
    });
  });

// ---- the group's name in the sentence is not pressed while a sheet is open (Project 7390149067 ①). Fails on d486b3c5.
for (const lang of LANGS)
  test(`the sentence about a mark while a sheet is open (${lang}): the group's name is plain words in it, out of reach of a press and of the focus, the way back stays, and the name is a button again once the sheet is closed`, async ({ page, request }) => {
    await reset(request, { account_lang: lang });
    await signIn(page, "/");
    const name = page.getByTestId("said-place");
    const words = page.locator(".said > span");
    const handled = page.locator('[data-part="handled"] details');
    const wayBack = page.locator(".said").getByRole("button", { name: SAY[lang].restore, exact: true });
    // "Seen" on one card: the sentence names the group the item is in now, and the name is pressed there.
    await page.locator('.card[data-item="it_know"] .actions button', { hasText: SAY[lang].seen }).click();
    await expect(name).toHaveText(SAY[lang].handled);
    const whole = await words.innerText();
    expect(whole).toContain(SAY[lang].handled);
    // While the sentence is there, Deep dive is opened on another card.
    const opener = page.locator('.card[data-item="it_worth"]').getByRole("button", { name: SAY[lang].deepDive, exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toBeFocused();

    // Given the focus, the name does not take it out of the sheet.
    await page.evaluate(() => (document.querySelector<HTMLElement>('[data-testid="said-place"]') ?? document.querySelector<HTMLElement>(".said > span"))?.focus());
    expect.soft((await focusAt(page)).inside, "the group's name took the focus out of the sheet").toBe(true);
    await sheet(page).focus();
    // It is no button: the sentence is whole, read out as before, and its way back is the one control in it.
    await expect(name).toHaveCount(0, { timeout: 2000 });
    await expect(words).toHaveText(whole);
    await expect(page.locator(".said")).toHaveAttribute("aria-live", "polite");
    expect(await page.locator(".said").evaluate((el) => !!el.closest("[inert]"))).toBe(false);
    await expect(wayBack).toBeVisible();
    await expect(page.locator(".said button")).toHaveCount(1);
    // A press on the words of the name does nothing: the address, the group behind the sheet, the sheet, the focus.
    const spot = await page.evaluate((label) => {
      const walker = document.createTreeWalker(document.querySelector(".said")!, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = (node.textContent ?? "").indexOf(label);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + label.length);
        const box = range.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }
      return null;
    }, SAY[lang].handled);
    expect(spot, "the group's name is in the sentence").not.toBeNull();
    await page.mouse.click(spot!.x, spot!.y);
    await page.waitForTimeout(300);
    expect(pathOf(page)).toBe("/");
    expect(await handled.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
    await expect(page.locator("[data-found]")).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    expect((await focusAt(page)).inside, "the press took the focus out of the sheet").toBe(true);
    await step(page, "Tab", "after a press on the group's name");

    // The sheet is closed and the sentence is still there: the name is a button again, and does its job.
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(name).toHaveText(SAY[lang].handled);
    await expect(wayBack).toBeVisible();
    await name.click();
    await expect(page.locator('[data-handled="it_know"]')).toHaveAttribute("data-found", "");
    expect(await handled.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(true);
    expect(pathOf(page)).toBe("/");
  });

// ---- a wide screen: "Try again" in the list and Deep dive in the column beside it (Project 7390149067 ②). A guard: this
// held on ff5fccad already. The two are on the screen together; what counts is that the button cannot be reached.
for (const lang of LANGS)
  test(`a wide screen, an item open beside Today (${lang}): "Try again" under Today's unread calendar is out of reach of Tab, of the focus and of a press while Deep dive is open beside it, and in reach again once it is closed`, async ({ page, request }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1100, "the column beside the list is for wide screens");
    await reset(request, { account_lang: lang });
    // Today has nothing to list and its calendar cannot be read: the list says so, with a button to ask again.
    let calendar = 0;
    await page.route("**/v1/calendar*", async (route) => {
      calendar++;
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "The calendar could not be read." } }) });
    });
    await page.route(/\/v1\/items\?[^#]*state=today/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], next_cursor: null }) }));
    await signIn(page, "/item/it_worth");
    const retry = page.getByTestId("today-empty-unknown").getByRole("button");
    await expect(retry).toBeVisible();
    const opener = page.getByTestId("panel").locator(".actions").getByRole("button", { name: SAY[lang].deepDive, exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toBeFocused();
    await expect(sheet(page).locator('input[type="radio"]').first()).toBeVisible();
    // Both are on the screen at once: the sheet in the column, the button in the list.
    await expect(retry).toBeVisible();
    expect(await retry.evaluate((el) => !!el.closest(".split-list[inert]")), "the whole list beside the sheet is out of reach").toBe(true);

    // 1. Tab and Shift+Tab go round the sheet, every step in it: the button is no stop of theirs.
    const forward = await round(page, "Tab", "Deep dive beside Today");
    const backward = await round(page, "Shift+Tab", "Deep dive beside Today");
    expect([...backward].sort()).toEqual([...forward].sort());
    expect(forward.length).toBeGreaterThanOrEqual(4);
    // 2. Given the focus, it does not take it.
    await outOfReach(page, ['[data-testid="today-empty-unknown"] button', '[data-testid="inbox-paste"]']);
    expect((await focusAt(page)).inside).toBe(true);
    // 3. A press where it shows does not ask the calendar again. (It is a press beside the sheet, and closes it.)
    const asked = calendar;
    const box = (await retry.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(400);
    expect(calendar, "the calendar was asked again from behind the sheet").toBe(asked);
    expect(pathOf(page)).toBe("/item/it_worth");
    await expect(retry).toBeVisible();

    // The sheet is closed: the button is the page's again, for Tab, for the focus and for a press.
    if (await sheet(page).count()) await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    expect(await inertCount(page)).toBe(0);
    await retry.evaluate((el: HTMLElement) => el.focus());
    await expect(retry).toBeFocused();
    await page.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let reached = false;
    for (let n = 0; n < 200 && !reached; n++) {
      await page.keyboard.press("Tab");
      reached = await retry.evaluate((el) => el === document.activeElement);
    }
    expect(reached, "Tab reaches the button once the sheet is closed").toBe(true);
    await retry.click();
    await expect.poll(() => calendar, { message: "a press on the button asks the calendar again" }).toBe(asked + 1);
  });

// ---- what the user left in the box is not what a save from the clipboard saves, and stays (Project 7390149067 ③, the
// save that goes through). Each case fails on d486b3c5.
for (const lang of LANGS)
  test.describe(`a draft and a file left in the box, and a save from the clipboard (${lang})`, () => {
    const CLIP = "https://example.com/what-the-clipboard-held";
    const files = (page: Page) => page.locator(".inbox-files li");
    /** The user types and adds a file in the box. */
    async function draftInTheBox(page: Page) {
      await page.getByTestId("inbox-open").click();
      await expect(page.locator(".inbox-box")).toBeFocused();
      await page.keyboard.type(DRAFT);
      await page.getByTestId("inbox-file").setInputFiles(NOTE);
      await expect(files(page)).toHaveCount(1);
    }
    /** The box holds what the user left in it, and nothing else. */
    async function draftIsThere(page: Page) {
      await expect(page.locator(".inbox-box")).toHaveValue(DRAFT);
      await expect(files(page)).toHaveCount(1);
      await expect(files(page)).toContainText(NOTE.name);
    }

    test("the box is shut on them, the layer comes and the clipboard is saved from it: one save, of what the clipboard held, and the draft and the file are in the box when it is opened again", async ({ page, request }) => {
      await holdClipboard(page);
      await reset(request, { empty: true, account_lang: lang });
      await signIn(page, "/");
      await layer(page).locator('.first-way[data-way="web"]').click();
      // The next visit. The box is opened, filled and shut before the core has said that the account never saved.
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route("**/v1/status", async (route) => {
        await held;
        await route.continue();
      });
      await page.reload();
      await draftInTheBox(page);
      await page.locator(".inbox-box").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      answer();
      await expect(layer(page)).toHaveAttribute("data-way", "web");
      await expect(sheet(page)).toBeFocused();
      await page.unroute("**/v1/status");
      const sent = savesOf(page);
      await tabTo(page, "first-paste");
      await page.keyboard.press("Enter");
      await expect(layer(page)).toHaveCount(0);
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
      await page.evaluate((text) => window.__clip.give(text), CLIP);
      await expect(page.locator(".waiting")).toHaveCount(1);
      await expect(waits(page)).toHaveAttribute("aria-busy", "false");
      // One save, and it is the clipboard's. The box stayed shut.
      expect(sent()).toBe(1);
      expect((await state(request)).counts.items).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: CLIP, entry: "web-inbox" });
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      // The small button opens the box: what the user left in it is there.
      await page.getByTestId("inbox-open").click();
      await expect(page.locator(".inbox-box")).toBeFocused();
      await draftIsThere(page);
      expect(sent()).toBe(1);
    });

    test("the box is shut on them and the page's big button saves the clipboard: one save, of what the clipboard held, and the draft and the file are in the box when it is opened again", async ({ page, request }) => {
      await holdClipboard(page);
      await reset(request, { account_lang: lang });
      await signIn(page, "/");
      const items = (await state(request)).counts.items;
      await draftInTheBox(page);
      await page.locator(".inbox-box").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      const sent = savesOf(page);
      await waits(page).click();
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
      await page.evaluate((text) => window.__clip.give(text), CLIP);
      await expect(waits(page)).toHaveAttribute("aria-busy", "false");
      await expect.poll(async () => (await state(request)).counts.items).toBe(items + 1);
      expect(sent()).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: CLIP, entry: "web-inbox" });
      await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
      await page.getByTestId("inbox-open").click();
      await expect(page.locator(".inbox-box")).toBeFocused();
      await draftIsThere(page);
      expect(sent()).toBe(1);
    });

    test("the box is open on them and the big button, reached with the keyboard, saves the clipboard: one save, of what the clipboard held, and the box stays open with the draft and the file", async ({ page, request }) => {
      await holdClipboard(page);
      await reset(request, { account_lang: lang });
      await signIn(page, "/");
      const items = (await state(request)).counts.items;
      await draftInTheBox(page);
      const sent = savesOf(page);
      await waits(page).focus();
      await page.keyboard.press("Enter");
      await expect(waits(page)).toHaveAttribute("aria-busy", "true");
      await page.evaluate((text) => window.__clip.give(text), CLIP);
      await expect.poll(async () => (await state(request)).counts.items).toBe(items + 1);
      await expect(waits(page)).toBeEnabled();
      expect(sent()).toBe(1);
      expect((await state(request)).last_saved).toMatchObject({ kind: "link", url: CLIP, entry: "web-inbox" });
      // The box was not shut and not emptied.
      await expect(page.getByTestId("inbox-sheet")).toBeVisible();
      await draftIsThere(page);
      expect(await unusable(page)).toEqual([]);
    });
  });
