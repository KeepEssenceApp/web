// web#285, second part: the two columns start at 1024 px; from 761 to 1023 px an item of Today slides in over the
// list from the right; and the columns beside the notes, the daily digest and the settings are what the drawing has:
// the newest note open with "Share" and "Download" at the column's foot, the day's summary and question with "Read.
// Good night" at the foot, the settings' sections as rows of one card.
// Chromium with a desktop's viewport and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { cameIn, dayAgo, FAKE, readWidth, reset, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const MIN = 60_000, HOUR = 60 * MIN;
const SHOTS = process.env.KE_SHOTS;
const an = (verdict: string, n: number) => ({ verdict, summary: `第 ${n} 条的概述：一句话说它讲了什么。`, key_fact: "文本，共47词。", points: ["要点一：先说结论。", "要点二：再说依据。"] });
const items = () => [
  { id: "s_new", title: "最新存入的这一条", url: "https://xhslink.com/a/1", age_ms: 2 * MIN, analysis: an("good_to_know", 1) },
  { id: "s_two", title: "第二条：值得深挖的", url: "https://devnotes.example/2", age_ms: 3 * HOUR, analysis: an("worth_deep_dive", 2) },
  ...Array.from({ length: 12 }, (_, n) => ({ id: `s_more${n}`, title: `再往下的第 ${n + 1} 条`, url: `https://more${n}.example/p`, age_ms: (7 + n) * HOUR, analysis: an("skippable", 4 + n) })),
];

/** `noon`: the fake core and the page stand at NOON (e2e/helpers.ts), for a case that reads a day. */
async function start(page: Page, request: APIRequestContext, opts: { lang?: "zh" | "en"; size: { width: number; height: number }; path?: string; noon?: boolean }) {
  const seed = opts.lang === "en" ? { account_lang: "en" } : {};
  if (opts.noon) await resetAtNoon(request, page, seed);
  else await reset(request, seed);
  expect((await request.post("/__test/today-items", { data: { items: items() } })).ok()).toBe(true);
  await page.setViewportSize(opts.size);
  await signIn(page, opts.path ?? "/");
}
const card = (page: Page, id: string) => page.locator(`li.today-row[data-item="${id}"]`);
const current = (page: Page) => page.locator('li.today-row:has(a.tcard[aria-current="true"])');
const panel = (page: Page) => page.getByTestId("panel");
const slide = (page: Page) => page.getByTestId("slide");
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const pageTop = (page: Page) => page.evaluate(() => Math.round(scrollY));
/**
 * Today's list is on the page and its rows have come in: only then is a card pressed and the page's place read
 * (web#462). With motion on a row is on its way for 260 ms of the list's first half second. A press that finds its
 * card moving is tried again by Playwright, and from the second try on Playwright itself first scrolls the card to
 * the foot, the middle or the top of the screen (in that order). The place read after such a press is where
 * Playwright put the page, not where the page kept it: 365 for 300 on the third try, 684 on the fourth.
 */
async function listCameIn(page: Page) {
  await expect(card(page, "s_new")).toBeVisible();
  await cameIn(page);
}
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
/** The buttons of the column's foot: all on one line, and none cut. */
async function oneLine(page: Page) {
  const row = page.locator(".panel-row").locator("a, button");
  const tops = await row.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)));
  expect(new Set(tops).size).toBe(1);
  expect(await row.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().height > 50).length)).toBe(0);
}

test.describe("web#285, second part: 1024 px, the item that slides in, and the other three columns", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a desktop's layout"));

  test("at 1024 wide there are two columns: the list is 360 against the screen's left edge, the column beside it reaches the right edge, and its row of buttons is on one line", async ({ page, request }) => {
    await start(page, request, { size: { width: 1024, height: 768 } });
    await expect(current(page)).toHaveAttribute("data-item", "s_new");
    const col = (await page.getByTestId("split-list").boundingBox())!;
    expect(Math.round(col.width)).toBe(360);
    // No rail (the third part): the list starts at the screen's edge, and the column beside it is 664 wide.
    expect(Math.round(col.x)).toBe(0);
    const p = (await panel(page).boundingBox())!;
    expect(Math.round(p.x + p.width)).toBe(1024);
    await oneLine(page);
    // Every entry of the row at the list's foot says its word.
    await expect(page.locator(".nav-entry .nav-text")).toHaveText(["今天", "每日摘要", "笔记", "设置"]);
    for (const text of await page.locator(".nav-entry .nav-text").all()) await expect(text).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "today-zh-1024");
  });

  test("in English at 1024 wide the row of buttons is on one line and uncut, with the conversation's way in said short", async ({ page, request }) => {
    await start(page, request, { lang: "en", size: { width: 1024, height: 768 } });
    await expect(current(page)).toHaveAttribute("data-item", "s_new");
    const words = await page.locator(".panel-row").locator("a, button").allTextContents();
    expect(words.slice(-3)).toEqual(["Not interested", "Seen", "Deep dive"]);
    expect(words).toContain("Chat");
    await oneLine(page);
    await shot(page, "today-en-1024");
  });

  test("at 1023 wide there is one column and nothing is open; a card pressed slides its item in from the right, min(560, 45 %) wide, and the list stays where it stood", async ({ page, request }) => {
    await start(page, request, { size: { width: 1023, height: 768 } });
    await listCameIn(page);
    await expect(panel(page)).toHaveCount(0);
    await expect(slide(page)).toHaveCount(0);
    await expect(current(page)).toHaveCount(0);
    await shot(page, "today-zh-1023");
    await page.mouse.wheel(0, 420);
    await expect.poll(() => pageTop(page)).toBe(420);
    await card(page, "s_more3").locator("a.tcard").click();
    await expect(slide(page)).toBeVisible();
    await expect(slide(page).locator("h1")).toContainText("再往下的第 4 条");
    expect(await here(page)).toBe("/item/s_more3");
    expect(await pageTop(page)).toBe(420);
    // Its card says it is the one that is open.
    await expect(current(page)).toHaveAttribute("data-item", "s_more3");
    await expect.poll(async () => Math.round((await slide(page).boundingBox())!.x + (await slide(page).boundingBox())!.width)).toBe(1023);
    const box = (await slide(page).boundingBox())!;
    expect(Math.abs(box.width - 1023 * 0.45)).toBeLessThanOrEqual(1);
    expect(Math.round(box.height)).toBe(768);
    // It is a dialog with a name, and the keyboard is in it.
    await expect(slide(page)).toHaveAttribute("role", "dialog");
    await expect(slide(page)).toHaveAttribute("aria-label", "打开的这一条");
    expect(await page.evaluate(() => document.querySelector('[data-testid="slide"]')!.contains(document.activeElement))).toBe(true);
    // The sentence about what just happened is not in it: on one column it is said at the top of the screen.
    expect(await slide(page).locator(".said").count()).toBe(0);
    await shot(page, "slide-zh-1023");
  });

  test("the item that slid in is closed by Escape, by a press outside it and by its \"Close\": each time the address is Today's again, the list is where it stood, and the browser's back does not open it again", async ({ page, request }) => {
    await start(page, request, { size: { width: 900, height: 768 } });
    await listCameIn(page);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => pageTop(page)).toBe(300);
    const entries = await page.evaluate(() => history.length);
    const open = async () => {
      await card(page, "s_more2").locator("a.tcard").click();
      await expect(slide(page)).toBeVisible();
      expect(await pageTop(page)).toBe(300);
    };
    const shut = async () => {
      await expect(slide(page)).toHaveCount(0);
      expect(await here(page)).toBe("/");
      expect(await pageTop(page)).toBe(300);
      await expect(card(page, "s_more2")).toBeInViewport({ ratio: 1 });
      // Closing went one entry back: the entries are as many as before, and nothing was added on top.
      expect(await page.evaluate(() => history.length)).toBe(entries + 1);
    };
    await open();
    await page.keyboard.press("Escape");
    await shut();
    // The keyboard is back on the card that was pressed.
    expect(await page.evaluate(() => document.activeElement?.closest("li.today-row")?.getAttribute("data-item"))).toBe("s_more2");
    await open();
    // Outside it: what is left of Today, at the left.
    await page.mouse.click(300, 400);
    await shut();
    await open();
    await slide(page).getByTestId("panel-close").click();
    await shut();
  });

  test("the item that slid in, with the window made wider, is the item in the column beside the list; made narrow again it is the one slid in; an address that names an item opens it slid in over Today", async ({ page, request }) => {
    await start(page, request, { size: { width: 1000, height: 768 } });
    await card(page, "s_two").locator("a.tcard").click();
    await expect(slide(page).locator("h1")).toContainText("第二条");
    await page.setViewportSize({ width: 1280, height: 768 });
    await expect(slide(page)).toHaveCount(0);
    await expect(panel(page).locator("h1")).toContainText("第二条");
    await expect(current(page)).toHaveAttribute("data-item", "s_two");
    expect(await here(page)).toBe("/item/s_two");
    await page.setViewportSize({ width: 1000, height: 768 });
    await expect(panel(page)).toHaveCount(0);
    await expect(slide(page).locator("h1")).toContainText("第二条");
    // Opened by its address, with no Today before it: Today is under it all the same, and closing leaves Today's address.
    await page.goto("/item/s_more1");
    await expect(slide(page).locator("h1")).toContainText("再往下的第 2 条");
    await expect(card(page, "s_new")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(slide(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await expect(card(page, "s_new")).toBeVisible();
  });

  test("\"seen\" in the item that slid in closes it: the card under it has the mark, and the sentence at the top of the screen takes it back", async ({ page, request }) => {
    await start(page, request, { size: { width: 900, height: 768 } });
    await card(page, "s_two").locator("a.tcard").click();
    await expect(slide(page)).toBeVisible();
    await slide(page).getByRole("button", { name: "看过了" }).click();
    await expect(slide(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await expect(card(page, "s_two")).toHaveAttribute("data-handled", "");
    const said = page.locator(".said");
    await expect(said).toHaveCount(1);
    await expect(said).not.toHaveAttribute("data-at", "panel");
    await said.getByRole("button").click();
    await expect(card(page, "s_two")).not.toHaveAttribute("data-handled", "");
  });

  test("at 768 wide the item slides in too; on a phone's width it does not", async ({ page, request }) => {
    await start(page, request, { size: { width: 768, height: 900 } });
    await card(page, "s_new").locator("a.tcard").click();
    await expect(slide(page)).toBeVisible();
    await expect.poll(async () => Math.round((await slide(page).boundingBox())!.x + (await slide(page).boundingBox())!.width)).toBe(768);
    expect(Math.abs((await slide(page).boundingBox())!.width - 768 * 0.45)).toBeLessThanOrEqual(1);
    await shot(page, "slide-zh-768");
    await page.keyboard.press("Escape");
    await expect(slide(page)).toHaveCount(0);
    await page.setViewportSize({ width: 760, height: 900 });
    await card(page, "s_new").locator("a.tcard").click();
    await expect(page.getByTestId("item-sheet")).toBeVisible();
    await expect(slide(page)).toHaveCount(0);
  });

  test("Notes: with no note named the newest one is open beside the list, its card marked and the address left as it is; \"Share\" and \"Download\" are at the column's foot, and nothing closes the column", async ({ page, request }) => {
    await start(page, request, { size: { width: 1440, height: 900 }, path: "/notes" });
    const first = page.locator("li.note-item").first();
    const title = (await first.locator("h3, .tcard-title").first().textContent())!.trim();
    await expect(first.locator('[aria-current="true"]')).toHaveCount(1);
    await expect(panel(page).locator("h1")).toHaveText(title);
    expect(await here(page)).toBe("/notes");
    await expect(panel(page).getByTestId("panel-close")).toHaveCount(0);
    const foot = page.getByTestId("panel-foot");
    await expect(foot.locator("button")).toHaveText(["分享", "下载", "删除"]);
    // The foot stands at the bottom of the column and reaches both of its edges; the buttons are not in the note's head any more.
    const p = (await panel(page).boundingBox())!;
    const f = (await foot.boundingBox())!;
    expect(Math.round(f.y + f.height)).toBe(Math.round(p.y + p.height));
    expect(Math.abs(f.width - p.width)).toBeLessThanOrEqual(16);
    await expect(panel(page).locator("article header button")).toHaveCount(0);
    // The reading is at most as wide as its width says at 1440 (765, web#427).
    expect((await panel(page).locator("article h1").boundingBox())!.width).toBeLessThanOrEqual(readWidth(1440));
    await shot(page, "notes-zh-1440");
    // Another note pressed: the address names it. Down and up move from note to note without filling the history.
    const second = page.locator("li.note-item").nth(1);
    await second.locator("a").first().click();
    await expect(second.locator('[aria-current="true"]')).toHaveCount(1);
    expect(await here(page)).toBe(`/notes/${await second.getAttribute("data-note")}`);
    const entries = await page.evaluate(() => history.length);
    await page.keyboard.press("ArrowUp");
    await expect(first.locator('[aria-current="true"]')).toHaveCount(1);
    expect(await page.evaluate(() => history.length)).toBe(entries);
    // Escape closes nothing: the column still has a note.
    await page.keyboard.press("Escape");
    await expect(panel(page).locator("article[data-note]")).toBeVisible();
  });

  test("the daily digest: the column beside it has the day's summary whole and the question, with \"Read. Good night\" at its foot; the list has neither, and is rows of one line each (web#350)", async ({ page, request }) => {
    await start(page, request, { size: { width: 1440, height: 900 }, path: "/digest" });
    const beside = page.getByTestId("digest-beside");
    await expect(beside.locator("h1")).toContainText("的每日摘要");
    const list = page.getByTestId("split-list");
    await expect(beside.getByTestId("beside-summary")).not.toBeEmpty();
    await expect(beside.locator('[data-part="question"] p')).not.toBeEmpty();
    // The list has the summary and the question as rows to open, not their words; and no button.
    await expect(list.locator(".digest-summary, .digest-question")).toHaveCount(0);
    await expect(list.getByRole("button", { name: "读了，晚安" })).toHaveCount(0);
    // The rest: nothing to unfold, one line a row.
    await expect(list.locator("details")).toHaveCount(0);
    const lines = list.locator('[data-part="rest"] a.drow');
    expect(await lines.count()).toBeGreaterThan(0);
    expect(await lines.evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height > 60).length)).toBe(0);
    await shot(page, "digest-zh-1440");
    // A line pressed puts its item in the column; Escape brings the summary back.
    await lines.first().click();
    await expect(panel(page).locator("[data-open-item]")).toBeVisible();
    await expect(beside).toHaveCount(0);
    await shot(page, "digest-item-zh-1440");
    await page.keyboard.press("Escape");
    await expect(beside).toBeVisible();
    // "Read. Good night" at the foot marks the day read, here and in the list.
    const foot = beside.getByTestId("panel-foot");
    const p = (await panel(page).boundingBox())!;
    const f = (await foot.boundingBox())!;
    expect(Math.round(f.y + f.height)).toBe(Math.round(p.y + p.height));
    await foot.getByRole("button", { name: "读了，晚安" }).click();
    await expect(foot.getByTestId("digest-read-done")).toBeVisible();
    await expect(foot.getByRole("button")).toHaveCount(0);
    await expect(list.getByTestId("digest-read-state")).toHaveText("读了");
    // The core was told: the page read again says the same.
    await page.reload();
    await expect(page.getByTestId("digest-beside").getByTestId("digest-read-done")).toBeVisible();
  });

  test("the daily digest: Escape pressed the moment an item is back in the column, after Today and the browser's back, shuts the item (web#330)", async ({ page, request }) => {
    await start(page, request, { size: { width: 1440, height: 900 }, path: "/digest" });
    const beside = page.getByTestId("digest-beside");
    await page.getByTestId("split-list").locator('[data-part="rest"] a.drow').first().click();
    await expect(panel(page).locator("[data-open-item]")).toBeVisible();
    await expect(beside).toHaveCount(0);
    expect(await here(page)).toMatch(/^\/digest\?item=/);
    // Today, then the browser's back: the two columns stay on the page and only now have somewhere to close to.
    await page.evaluate(() => {
      history.pushState(null, "", "/");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.locator("li.today-row").first()).toBeVisible();
    // One Escape, from inside the page, as soon as the digest's item is in the column again: sooner than a frame,
    // sooner than any hand.
    await page.evaluate(() => {
      new MutationObserver((_, watch) => {
        // The digest's list is back on the page, and with it the column for the item its address names. (Beside the
        // rows the item has no "Close" of its own since web#350, which is what this waited for before.)
        if (!document.querySelector('[data-testid="split-list"] [data-testid="digest-desk"]')) return;
        watch.disconnect();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        (window as unknown as { web330: boolean }).web330 = true;
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
    });
    await page.goBack();
    await expect.poll(() => page.evaluate(() => (window as unknown as { web330?: boolean }).web330 === true)).toBe(true);
    await expect(beside).toBeVisible();
    expect(await here(page)).toBe("/digest");
    await expect(panel(page).locator("[data-open-item]")).toHaveCount(0);
  });

  test("the calendar: Escape pressed the moment the calendar is back on the page with a day chosen, after Today and the browser's back, clears the choice (web#330)", async ({ page, request }) => {
    // The day stands at NOON, the 16th of a month (web#942): read from the machine's clock, yesterday was a day of
    // the month before on every 1st, which the month on the page does not have.
    await start(page, request, { size: { width: 1440, height: 900 }, path: "/calendar", noon: true });
    const yesterday = dayAgo(1);
    await page.getByTestId("split-list").locator(`.cal-large [data-day="${yesterday}"]`).click();
    await expect(page.getByTestId("day-panel")).toHaveAttribute("data-day", yesterday);
    expect(await here(page)).toBe(`/calendar?day=${yesterday}`);
    // Today, then the browser's back: the calendar's two columns are put on the page anew, with a day in the address.
    await page.evaluate(() => {
      history.pushState(null, "", "/");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.locator("li.today-row").first()).toBeVisible();
    // One Escape, from inside the page, as soon as they are there: sooner than a frame, sooner than any hand.
    await page.evaluate(() => {
      new MutationObserver((_, watch) => {
        if (!document.querySelector('[data-testid="split-list"] .calendar-page')) return;
        watch.disconnect();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        (window as unknown as { web330: boolean }).web330 = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.goBack();
    await expect.poll(() => page.evaluate(() => (window as unknown as { web330?: boolean }).web330 === true)).toBe(true);
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByTestId("split-list").locator(".cal-large [aria-current]")).toHaveCount(0);
  });

  test("Settings: the sections are rows of one card with no \"›\", \"Connect an assistant\" among them, and under it the account's rows; the open one is marked, and a row pressed opens beside the list", async ({ page, request }) => {
    await start(page, request, { size: { width: 1440, height: 900 }, path: "/assistants" });
    const list = page.getByTestId("split-list");
    await expect(list.locator("nav.set-list").first().locator("a")).toHaveText(["助手", "接入一个助手", "规则", "设备", "我的月历", "通知"]);
    await expect(list.getByTestId("set-account-rows").locator("a")).toHaveText(["reader@example.com", "开始用", "反馈"]);
    expect(await list.textContent()).not.toContain("›");
    // No row draws one either.
    expect(await list.locator("nav.set-list a").evaluateAll((els) => els.filter((el) => getComputedStyle(el, "::after").content !== "none").length)).toBe(0);
    await expect(list.locator('nav.set-list a[aria-current="page"]')).toHaveText("助手");
    await shot(page, "settings-zh-1440");
    await list.getByRole("link", { name: "规则" }).click();
    await expect(list.locator('nav.set-list a[aria-current="page"]')).toHaveText("规则");
    await expect(panel(page).locator('[data-section="rules"]')).toBeVisible();
    await list.getByRole("link", { name: "reader@example.com" }).click();
    await expect(panel(page).locator('[data-section="account"]')).toBeVisible();
    await expect(list.locator('nav.set-list a[aria-current="page"]')).toHaveText("reader@example.com");
    await list.getByRole("link", { name: "接入一个助手" }).click();
    await expect(panel(page).locator('[data-section="connect"]')).toBeVisible();
    await expect(list.locator('nav.set-list a[aria-current="page"]')).toHaveText("接入一个助手");
  });
});
