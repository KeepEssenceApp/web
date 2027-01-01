// web#285, the third part: no screen has a rail. The four entries and the "+" are one floating row at every width:
// at the foot of the list's column from 1024 px (no wider than the column, on one line, clear of the last card), in
// the middle of the screen's foot from 761 to 1023, and as wide as the screen on a phone. The status bar is gone from
// every width: Today has one line under its title only when there is something to say, and none takes no height.
// The row is one and the same when a window is made narrower or wider, so what is being written in the box the "+"
// opened stays in the box.
// Chromium with a desktop's viewport and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { cameIn, FAKE, forgetHere, openInbox, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const MIN = 60_000, HOUR = 60 * MIN;
const an = (n: number) => ({ verdict: n % 2 ? "good_to_know" : "worth_deep_dive", summary: `第 ${n} 条的概述：一句话说它讲了什么，再多说半句好让它排到第二行去。`, key_fact: "文本，共47词。", points: ["要点一：先说结论。"] });
/** `bare`: nobody has analysed them yet, so they wait. */
const items = (count: number, bare = false) => Array.from({ length: count }, (_, i) => ({ id: `s3_${i + 1}`, title: `第 ${i + 1} 条：存入的一条`, url: `https://more.example/${i + 1}`, age_ms: (i + 1) * HOUR + 2 * MIN, ...(bare ? {} : { analysis: an(i + 1) }) }));
/**
 * Today's daily digest is not due yet. Every seed here says so: left unsaid, the fake goes by its own clock, and from
 * 21:00 in Asia/Shanghai (13:00 UTC) it says today's digest is due and missing, which takes the place of the line
 * about an unread one (the run of 2026-12-14 13:00 UTC on `main` was red for this alone).
 */
const QUIET = { no_digest_reason: "not_yet_time" };
const allRead = (request: APIRequestContext) => request.post("/__test/digest-history", { data: { total: 3, unread: "none" } });

async function start(page: Page, request: APIRequestContext, opts: { size: { width: number; height: number }; lang?: "zh" | "en"; count?: number; bare?: boolean; seed?: Record<string, unknown>; quiet?: boolean; path?: string }) {
  await reset(request, { ...(opts.lang === "en" ? { account_lang: "en" } : {}), ...QUIET, ...opts.seed });
  if (opts.quiet !== false) expect((await allRead(request)).ok()).toBe(true);
  expect((await request.post("/__test/today-items", { data: { items: items(opts.count ?? 8, opts.bare) } })).ok()).toBe(true);
  await page.setViewportSize(opts.size);
  await signIn(page, opts.path ?? "/");
}
const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  });
/** The row at the foot: the capsule, the "+", and whether each entry's word is whole and on one line. */
const row = async (page: Page) => ({
  capsule: await box(page, "nav.nav"),
  plus: await box(page, '[data-testid="dock-plus"]'),
  words: await page.locator("nav.nav .nav-text").evaluateAll((all) => all.map((el) => ({ text: el.textContent ?? "", cut: el.scrollWidth > el.clientWidth, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) }))),
});
const say = (line: string) => console.log(`[web#285 stage 3] ${line}`);

test.describe("web#285: the row at the foot of the list's column, and one line at its top", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a desktop's layout"));

  for (const lang of ["zh", "en"] as const) {
    for (const [width, height, column] of [[1024, 768, 360], [1280, 800, 420], [1440, 900, 420]] as const) {
      test(`${lang}, ${width} x ${height}: there is no rail; the row stands at the foot of the list's column, no wider than it, each word whole on one line`, async ({ page, request }) => {
        await start(page, request, { size: { width, height }, lang });
        await expect(page.locator("li.today-row")).toHaveCount(8);
        // No rail, no logo, no status bar: the list's column starts at the screen's left edge.
        await expect(page.locator(".nav-logo, .account-link-rail, .help-links-rail, .status")).toHaveCount(0);
        const list = await box(page, '[data-testid="split-list"]');
        expect(list.left).toBe(0);
        expect(Math.round(list.width)).toBe(column);
        const r = await row(page);
        say(`${lang} ${width} x ${height}: capsule ${r.capsule.left}–${r.capsule.right}, "+" ${r.plus.left}–${r.plus.right}, column 0–${list.right}; words ${r.words.map((w) => `${w.text}${w.cut ? " (cut)" : ""}`).join(" / ")}`);
        // Inside the column, 12 clear of both its edges, the "+" 8 right of the capsule; the foot is 12 above the screen's.
        expect(r.capsule.left).toBe(12);
        expect(r.plus.left - r.capsule.right).toBe(8);
        expect(r.plus.right).toBe(column - 12);
        expect(r.capsule.bottom).toBe(height - 12);
        expect(r.plus.bottom).toBe(height - 12);
        expect(r.capsule.height).toBe(56);
        // Four entries, their own names (the daily digest's is not shortened here: the word list), none cut, none on two lines.
        expect(r.words.map((w) => w.text)).toEqual(lang === "zh" ? ["今天", "每日摘要", "笔记", "设置"] : ["Today", "Daily digest", "Notes", "Settings"]);
        for (const w of r.words) expect(w, w.text).toMatchObject({ cut: false, lines: 1 });
        // The page cannot be moved sideways.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });
    }
  }

  for (const [width, height] of [[1024, 768], [1440, 900]] as const) {
    test(`${width} x ${height}: with the list moved to its end the last card is whole and ends at least 24 above the row`, async ({ page, request }) => {
      await start(page, request, { size: { width, height }, count: 12 });
      await expect(page.locator("li.today-row")).toHaveCount(12);
      await page.getByTestId("split-list").evaluate((el) => el.scrollTo(0, el.scrollHeight));
      // With motion on the rows come in one after another and the last is the latest: until it has come it is drawn
      // 8 px under its place, and measured then it ends 16 above the row (web#394). So the case measures where the
      // rows stand once they have all come. With less motion none of them moves and there is nothing to wait for.
      await cameIn(page);
      const last = await box(page, "li.today-row:last-child");
      const r = await row(page);
      say(`${width} x ${height}, list at its end: the last card ends at ${last.bottom}, the row begins at ${r.capsule.top}: ${r.capsule.top - last.bottom} px between`);
      expect(last.top).toBeGreaterThanOrEqual(0);
      expect(r.capsule.top - last.bottom).toBeGreaterThanOrEqual(24);
      expect(r.plus.top - last.bottom).toBeGreaterThanOrEqual(24);
    });
  }

  test("nothing to say: no line under Today's title, and it takes no height; something to say: one line", async ({ page, request }) => {
    await start(page, request, { size: { width: 1024, height: 768 } });
    await expect(page.locator("li.today-row")).toHaveCount(8);
    await expect(page.getByTestId("panel-foot")).toBeVisible();
    await expect(page.getByTestId("today-line")).toHaveCount(0);
    await expect(page.getByTestId("today-no-digest")).toHaveCount(0);
    // The head is its title's line and nothing else: as high as the title's row.
    const head = await box(page, ".page-head-today");
    const title = await box(page, ".page-head-today .page-title");
    expect(head.height).toBe(title.height);
    expect(await page.locator(".page-head-today").evaluate((el) => el.children.length)).toBe(1);
    const first = await box(page, "li.today-row:first-child");
    say(`1024 x 768, nothing to say: the head is ${head.height} px high, the first card starts at ${first.top}`);

    // A daily digest is unread: the one line is there, under the title, in the list's column.
    await start(page, request, { size: { width: 1024, height: 768 }, quiet: false });
    // The page is open and signed in, and still reading what the column holds: see `forgetHere` (web#676).
    await forgetHere(page);
    await signIn(page, "/");
    const line = page.getByTestId("today-line");
    await expect(line).toHaveCount(1);
    await expect(line).toHaveAttribute("data-line", "digest");
    const at = await box(page, '[data-testid="today-line"]');
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.right).toBeLessThanOrEqual(360);
    const lower = await box(page, "li.today-row:first-child");
    say(`1024 x 768, a digest unread: the line is ${at.height} px high, the first card starts at ${lower.top}`);
    expect(lower.top).toBeGreaterThan(first.top);
  });

  // The hour, named (the red run of web#353, mended in web#354). Yesterday's daily digest is unread and today's is
  // not written. Until 21:00 where the user lives (Asia/Shanghai in the fake) today's is not due and the line is the
  // unread one's. From 21:00 to midnight there today's is due and not there: the line says why instead, and the
  // unread one keeps its dot on the digest's entry (`todayLine`, the second of its three). After midnight there it
  // is a new day, whose digest is not due, and the line is the unread one's again. 21:00 in Shanghai is midnight in
  // Sydney in summer, so a run on a machine in Sydney changed at its own midnight. The fake (`now` of
  // `/__test/reset`) and the page are both stood at the minute, and the fake is left to work out by that clock
  // whether today's digest is due (`no_digest_reason` is taken out of the seed: a key without a value is not sent).
  // Where the browser is makes no difference, and each minute is looked at from both places.
  for (const zone of ["Asia/Shanghai", "Australia/Sydney"] as const) {
    test.describe(`the browser in ${zone}`, () => {
      test.use({ timezoneId: zone });
      for (const [what, at, due] of [
        ["five minutes before midnight in Sydney (20:55 in Shanghai)", "2026-12-14T12:55:00Z", false],
        ["five minutes after midnight in Sydney (21:05 in Shanghai)", "2026-12-14T13:05:00Z", true],
        ["five minutes before midnight in Shanghai (02:55 in Sydney)", "2026-12-14T15:55:00Z", true],
        ["five minutes after midnight in Shanghai (03:05 in Sydney)", "2026-12-14T16:05:00Z", false],
      ] as const) {
        test(`${what}: ${due ? "today's digest is due and not there, the line says why and the unread one keeps its dot" : "the line is the unread digest's"}`, async ({ page, request }) => {
          await page.clock.setFixedTime(new Date(at));
          await start(page, request, { size: { width: 1024, height: 768 }, quiet: false, seed: { now: at, no_digest_reason: undefined } });
          await expect(page.locator("li.today-row")).toHaveCount(8);
          expect(await page.evaluate(() => new Date().toISOString())).toBe(new Date(at).toISOString());
          await expect(page.getByTestId("digest-unread")).toBeVisible();
          if (due) {
            await expect(page.getByTestId("today-no-digest")).toHaveAttribute("data-reason", "waiting_for_assistant");
            await expect(page.getByTestId("today-line")).toHaveCount(0);
          } else {
            await expect(page.getByTestId("today-line")).toHaveAttribute("data-line", "digest");
            await expect(page.getByTestId("today-no-digest")).toHaveCount(0);
          }
        });
      }
    });
  }

  test("the assistants are in trouble: the line says so at the top of the list's column, and the settings' entry in the row carries the red mark", async ({ page, request }) => {
    await start(page, request, { size: { width: 1280, height: 800 }, seed: { all_quiet: true }, bare: true, quiet: false });
    const line = page.getByTestId("today-line");
    await expect(line).toHaveAttribute("data-line", "trouble");
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toBeVisible();
    await expect(page.locator(".status")).toHaveCount(0);
  });

  test("a window drawn from 1024 down past 760 and back: the row goes from the list's column to a phone's foot and back, and what is being written stays in the box", async ({ page, request }) => {
    await start(page, request, { size: { width: 1024, height: 768 } });
    await expect(page.locator("li.today-row")).toHaveCount(8);
    await openInbox(page);
    const sheet = page.getByTestId("inbox-sheet");
    const words = "写到一半的一段话，窗口变窄再变宽也还在。";
    await sheet.locator("textarea").fill(words);
    const wide = await row(page);
    expect(wide.plus.right).toBe(348);
    // The box grows into its place: it is measured once it has stopped.
    const sheetBox = () => box(page, '[data-testid="inbox-sheet"]');
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const before = await sheetBox();
    // Beside the "+": above it, and over it.
    expect(before.bottom).toBeLessThanOrEqual(wide.plus.top);
    expect(before.left).toBeLessThan(wide.plus.left);
    expect(before.right).toBeGreaterThan(wide.plus.right);

    for (const width of [900, 760, 700]) {
      await page.setViewportSize({ width, height: 768 });
      await expect(sheet).toBeVisible();
      await expect(sheet.locator("textarea")).toHaveValue(words);
    }
    // A phone's row: as wide as the screen, the "+" at its right; the box is the layer at the top. Where the row
    // stands is the style sheet's doing and is so at once; its words are the page's (it draws them again when the
    // width has crossed 760, a frame or more later). So the words are waited for and the row is read then: read at
    // once, it had the row in its place with "每日摘要" still on it (web#389, run 52989082629).
    await expect(page.locator("nav.nav .nav-text")).toHaveText(["今天", "摘要", "笔记", "设置"]);
    const phone = await row(page);
    expect(phone.capsule.left).toBe(12);
    expect(phone.plus.right).toBe(700 - 12);
    expect(phone.words.map((w) => w.text)).toEqual(["今天", "摘要", "笔记", "设置"]);
    await expect.poll(async () => (await sheetBox()).top).toBeLessThan(40);
    await expect(sheet.locator("textarea")).toBeFocused();

    for (const width of [761, 1023, 1024]) {
      await page.setViewportSize({ width, height: 768 });
      await expect(sheet).toBeVisible();
      await expect(sheet.locator("textarea")).toHaveValue(words);
    }
    // The same on the way back: the row is as wide as its words, so it is read once they are a desktop's again.
    await expect(page.locator("nav.nav .nav-text")).toHaveText(wide.words.map((w) => w.text));
    const back = await row(page);
    expect(back.capsule).toEqual(wide.capsule);
    expect(back.plus).toEqual(wide.plus);
    // The box is beside the "+" again, where it was.
    await expect.poll(sheetBox).toEqual(before);
    // And what was written is saved from it as it stands.
    await page.getByTestId("inbox-save").click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("li.today-row")).toHaveCount(9);
  });

  test("900 wide, one column: the row is in the middle of the screen's foot, and an item's own page keeps its actions above it", async ({ page, request }) => {
    await start(page, request, { size: { width: 900, height: 700 } });
    await expect(page.locator("li.today-row")).toHaveCount(8);
    await expect(page.locator(".nav-logo, .status")).toHaveCount(0);
    const r = await row(page);
    expect(Math.round(r.capsule.left)).toBe(450 - 210);
    expect(Math.round(r.plus.right)).toBe(450 + 210);
    expect(r.capsule.bottom).toBe(700 - 12);
    for (const w of r.words) expect(w, w.text).toMatchObject({ cut: false, lines: 1 });
    // The page stands in the middle too.
    const pageBox = await box(page, ".page.today");
    expect(Math.round(pageBox.left)).toBe(Math.round(900 - pageBox.right));
    // An item that is not Today's to slide in: its own page, the actions above the row.
    await page.goto("/notes/queue");
    await expect(page.locator("nav.nav")).toBeVisible();
    expect((await row(page)).capsule).toEqual(r.capsule);
  });
});

// Ticket 970 (user experience, internal-qa 225 c8262114052): the row at the foot floats over every page, and a page
// scrolled to its end has its last line and its last button whole above that row, with some room between. Every
// page, not only the calendar and Today. What is held: with every place that scrolls at its end, nothing that has
// words of its own or can be pressed lies under the capsule or the "+", and what is nearest over them is 8 px clear
// at the least. On main this was so already when the ticket was taken up; these cases keep it so.
test.describe("web#970: a page scrolled to its end has nothing under the row at the foot", () => {
  /** What lies under the row with every place that scrolls at its end, and how far over it the nearest thing ends. */
  const atTheEnd = (page: Page) =>
    page.evaluate(async () => {
      const scrollers = [document.scrollingElement as HTMLElement, ...[...document.querySelectorAll<HTMLElement>("*")].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)];
      for (const s of scrollers) s.scrollTop = s.scrollHeight;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const bars = [...document.querySelectorAll<HTMLElement>('nav.nav, [data-testid="dock-plus"]')].map((el) => el.getBoundingClientRect());
      const floats = (el: Element | null): boolean => !!el && (/fixed|sticky/.test(getComputedStyle(el).position) || floats(el.parentElement));
      const under: string[] = [];
      let clear = Infinity;
      for (const el of document.querySelectorAll<HTMLElement>("body *")) {
        if (el.closest('nav.nav, [data-testid="dock-plus"], [data-testid="said"], [aria-hidden="true"]') || floats(el)) continue;
        const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
        if (!words && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) continue;
        const r = el.getBoundingClientRect();
        // Not what is not drawn: the lines inside a fold that is closed have a place and are not on the page.
        if (!r.width || !r.height || !el.checkVisibility()) continue;
        for (const b of bars) {
          if (r.right <= b.left || r.left >= b.right) continue;
          if (Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0) under.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 20)}"`);
          else if (r.bottom <= b.top) clear = Math.min(clear, b.top - r.bottom);
        }
      }
      return { bars: bars.length, under: [...new Set(under)], clear };
    });
  const PAGES = ["/", "/digest", "/notes", "/notes/queue", "/calendar", "/assistants", "/assistants/devices", "/assistants/notify", "/account", "/start", "/feedback", "an item"];
  for (const [width, height] of [[390, 844], [900, 700], [1280, 860]] as const) {
    for (const lang of ["zh", "en"] as const) {
      test(`${width} by ${height}, ${lang}: Today, an item open, the daily digest, the calendar, the notes, the queue, the settings, the account, Getting started and Feedback`, async ({ page, request }) => {
        test.setTimeout(90_000);
        await reset(request, lang === "en" ? { account_lang: "en" } : {});
        await page.setViewportSize({ width, height });
        await signIn(page, "/");
        for (const at of PAGES) {
          if (at === "an item") {
            await page.goto("/");
            await page.locator("li.today-row").first().click();
            await expect(page).toHaveURL(/item/);
          } else await page.goto(at);
          await expect(page.locator("nav.nav")).toBeVisible();
          await page.waitForLoadState("networkidle");
          const found = await atTheEnd(page);
          expect(found.bars, at).toBe(2);
          expect(found.under, at).toEqual([]);
          expect(found.clear, at).toBeGreaterThanOrEqual(8);
        }
      });
    }
  }
});
