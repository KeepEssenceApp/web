// web#282: on a phone Today's head is its title, the search's icon and the calendar's icon. The status bar that stood
// on every page is gone from phones, and with it the "3 ●" mark beside the other pages' titles. Under Today's title
// there is one line only when there is something to say: the assistants are in trouble, today's daily digest is due
// and is not there (why, in one sentence), or a daily digest is unread. While the assistants are in trouble the
// settings' entry carries a red "!", and the card of the assistant it is about is first on the settings page.
// A screen wider than a phone kept its status bar and the month's dots until web#285; it has the same one line now.
// While the assistants are in trouble, the sentence that says the last save sent from another device is saved is not
// put on the page, at any width, and counts as shown (KE v2 用户体验, web#282 c7676979305): the row says that what is
// saved is kept, and the item is the first card of the list. The rule itself is in `tests/last-save.test.ts`.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saveControl, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and its hooks");

const line = (page: Page) => page.getByTestId("today-line");
const why = (page: Page) => page.getByTestId("today-no-digest");
/** No daily digest is unread: the seed's newest one is, and its row would stand where these cases look. */
const allRead = (request: Parameters<typeof reset>[0]) => request.post("/__test/digest-history", { data: { total: 3, unread: "none" } });

/** The fake put back to a seed in the middle of a case: its devices go with the rest, so the page signs in anew. */
async function seedAgain(page: Page, request: Parameters<typeof reset>[0], seed: Record<string, unknown>, path = "/") {
  await reset(request, seed);
  await page.evaluate(() => localStorage.clear());
  await signIn(page, path);
}

/** How many cards of Today's list are whole on the first screen: below the head, above the row at the foot (web#283: one row, no bar that saves above it). */
const wholeCards = (page: Page) =>
  page.evaluate(() => {
    const foot = Math.min(innerHeight, document.querySelector("nav.nav")!.getBoundingClientRect().top);
    return [...document.querySelectorAll(".page.today li.today-row")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.top >= 0 && r.bottom <= foot;
    }).length;
  });

/**
 * The row under the title with no more than two lines of words in it, in px: its padding and line (26), two lines
 * of 20, and the 4 above the words that lead on when they have a line of their own. Three lines are 86 or more.
 */
const TWO_LINES = 70;

/**
 * How the row under the title is laid out, in px: the lines its sentence takes and where the last of them ends, where
 * the words that lead on stand (the words themselves, not the box they are in, which is the row's width when they
 * have a line of their own), and where the room inside the row ends at the right. `gap`: what the style sheet puts
 * between the sentence and those words when they follow it. `frame`, `least`: what the row has around its words,
 * top and bottom, and the least it is high.
 */
const laidOut = (page: Page) =>
  line(page).evaluate((row) => {
    const lines = [...row.querySelector(".today-line-text")!.getClientRects()];
    const last = lines[lines.length - 1];
    const style = getComputedStyle(row);
    const box = row.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(row.querySelector(".today-line-go")!);
    const go = words.getBoundingClientRect();
    return {
      wrapped: row.hasAttribute("data-wrapped"),
      lines: lines.length,
      lineHeight: parseFloat(style.lineHeight),
      height: box.height,
      frame: parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth),
      least: parseFloat(style.minHeight),
      right: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
      last: { top: last.top, bottom: last.bottom, right: last.right },
      go: { left: go.left, right: go.right, top: go.top, bottom: go.bottom, width: go.width, height: go.height },
      gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ke-space-2")),
    };
  });

const MIN = 60_000;
/** Six items of today, saved one after another. */
const SIX = Array.from({ length: 6 }, (_, n) => ({ id: `w_${n}`, title: `第 ${n + 1} 条`, url: `https://read.example/posts/${n}`, age_ms: (n * 47 + 2) * MIN }));
const tenth = (n: number) => Math.round(n * 10) / 10;

/** What the last save became, of those the page has a quiet sentence for. */
type Said = "saved" | "duplicate" | "attached";
/** Another device's last save, as the fake's hook writes it, two minutes ago unless said: its `at`. */
async function lastSaved(request: Parameters<typeof reset>[0], result: Said, agoMs = 2 * MIN): Promise<string> {
  const res = await request.post("/__test/last-save", { data: { last_save: { result, kind: "link" }, ago_ms: agoMs } });
  expect(res.ok()).toBe(true);
  return (await res.json()).last_save.at;
}
/** The `at` of the last save this browser has shown, or counts as shown. */
const shownLastSave = (page: Page) => page.evaluate(() => localStorage.getItem("ke.last_save.handled"));
/** The sentence that says the last save is saved ("上次存入的链接已存好。"), wherever on the page it might be. */
const savedSentence = (page: Page) => page.getByText("已存好");

/**
 * Today as it opens on the fake put back to `seed`, with six items of today and, when asked, a last save to tell of
 * (`lastSave`: what it became). `row`: which row stands under the title, if any. Answers what stands where on the
 * first screen, in px: how many cards are whole, how high the row is, where the second and the fourth card end, where
 * the foot begins, and how far under the line about the last save the list and its first card begin.
 * With the trouble's row a save that is `saved` has no line (web#282 c7676979305), and that is looked at here, in
 * every cell that is measured: the page has read the save (it has recorded its `at`), and the sentence is not on it.
 */
async function openToday(page: Page, request: Parameters<typeof reset>[0], seed: Record<string, unknown>, row: "digest" | "trouble" | null, lastSave: Said | false) {
  const rows = page.locator(".page.today li.today-row");
  await reset(request, seed);
  if (!row) await allRead(request);
  expect((await request.post("/__test/today-items", { data: { items: SIX } })).ok()).toBe(true);
  const at = lastSave ? await lastSaved(request, lastSave) : null;
  // A page that was open on the fake before signs in anew: its devices went with the rest.
  if (page.url() !== "about:blank") await page.evaluate(() => localStorage.clear());
  await signIn(page);
  await expect(rows).toHaveCount(SIX.length);
  if (row) await expect(line(page)).toHaveAttribute("data-line", row);
  const unsaid = row === "trouble" && lastSave === "saved";
  // Shown or left unsaid, the page records the save's `at` once it has read it: from then on it is known what it made of it.
  if (at) await expect.poll(() => shownLastSave(page)).toBe(at);
  if (lastSave && !unsaid) await expect(page.getByTestId("last-save")).toHaveAttribute("data-says", lastSave);
  else await expect(page.getByTestId("last-save")).toHaveCount(0);
  if (unsaid) await expect(savedSentence(page)).toHaveCount(0);
  // The row waits for an answer (how many items the digest has): with none asked for, the page is given the time to show one it should not.
  if (!row) await expect(page.getByTestId("digest-unread")).toHaveCount(0);
  if (!row) await expect(line(page)).toHaveCount(0);
  const ends = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().bottom));
  const under = await page.evaluate(() => {
    const said = document.querySelector('[data-testid="last-save"]');
    if (!said) return null;
    // What comes next in the page and takes room: the list, which begins with its own heading.
    let next = said.nextElementSibling;
    while (next && next.getBoundingClientRect().height === 0) next = next.nextElementSibling;
    const from = said.getBoundingClientRect().bottom;
    return { list: next!.getBoundingClientRect().top - from, card: document.querySelector(".page.today li.today-row")!.getBoundingClientRect().top - from };
  });
  return {
    whole: await wholeCards(page),
    row: row ? Math.round((await line(page).boundingBox())!.height) : 0,
    secondEnds: tenth(ends[1]),
    fourthEnds: tenth(ends[3]),
    // Whatever stands at the foot (the bar that saves, while there is one, and the entries), as `wholeCards` reads it.
    footBegins: tenth(await page.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll(".savebar, nav.nav")].map((el) => el.getBoundingClientRect().top)))),
    lastSaveToList: under ? tenth(under.list) : null,
    lastSaveToFirstCard: under ? tenth(under.card) : null,
  };
}

/**
 * web#282 (c7676979305), at any width: the assistants are in trouble and another device's last save is `saved`. The
 * sentence about it is not on the page, and the page counts it as shown: with the trouble over (every item has its
 * analysis, nothing waits) and Today opened anew it is still not there. A save after that one is said as ever.
 * `inTrouble` and `troubleOver`: what the page shows of the assistants at this width, then and afterwards.
 */
async function savedLeftUnsaid(page: Page, request: Parameters<typeof reset>[0], inTrouble: () => Promise<void>, troubleOver: () => Promise<void>) {
  const devicesRead = () => page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices" && r.request().method() === "GET" && r.status() === 200);
  await reset(request, { all_quiet: true, no_digest_reason: "not_yet_time" });
  expect((await request.post("/__test/today-items", { data: { items: SIX } })).ok()).toBe(true);
  const at = await lastSaved(request, "saved");
  await signIn(page);
  await expect(page.locator(".page.today li.today-row")).toHaveCount(SIX.length);
  await inTrouble();
  // The page has read the save: it has recorded its `at`. The sentence is not on it.
  await expect.poll(() => shownLastSave(page)).toBe(at);
  await expect(page.getByTestId("last-save")).toHaveCount(0);
  await expect(savedSentence(page)).toHaveCount(0);
  for (const it of SIX) expect((await request.post("/__test/analyse", { data: { item_id: it.id } })).ok()).toBe(true);
  let read = devicesRead();
  await page.goto("/");
  await read;
  await troubleOver();
  await expect(page.getByTestId("last-save")).toHaveCount(0);
  await expect(savedSentence(page)).toHaveCount(0);
  expect(await shownLastSave(page)).toBe(at);
  // The next save is its own, and nothing is in its way now.
  const next = await lastSaved(request, "saved", 0);
  read = devicesRead();
  await page.goto("/");
  await read;
  await expect(page.getByTestId("last-save")).toHaveAttribute("data-says", "saved");
  await expect(savedSentence(page)).toHaveCount(1);
  await expect.poll(() => shownLastSave(page)).toBe(next);
}

test.describe("a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "the phone's head");

  test("Today's head is the title and two icons; nothing stands under it on an ordinary day", async ({ page, request }) => {
    await reset(request, { no_digest_reason: "not_yet_time" });
    await allRead(request);
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await expect(page.locator(".page-head h1")).toHaveText("今天");
    // No status bar, no mark that opens one, no month of dots, and no line.
    await expect(page.locator(".status, .status-mark, .status-press")).toHaveCount(0);
    await expect(page.locator(".today-cal .cal-day")).toHaveCount(0);
    await expect(line(page)).toHaveCount(0);
    await expect(why(page)).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
    // The two icons: each at least 44 px to press, the calendar's at the right of the search's, on the title's line.
    const title = (await page.locator(".page-head h1").boundingBox())!;
    const search = (await page.getByTestId("today-search-open").boundingBox())!;
    const cal = (await page.locator("a.today-cal").boundingBox())!;
    for (const box of [search, cal]) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeLessThan(title.y + title.height);
      expect(box.y + box.height).toBeGreaterThan(title.y);
    }
    expect(cal.x).toBeGreaterThanOrEqual(search.x + search.width - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // The calendar's icon has a name and leads to the month.
    await expect(page.locator("a.today-cal")).toHaveAttribute("aria-label", "打开月历");
    await page.locator("a.today-cal").click();
    await expect(page).toHaveURL(/\/calendar/);
  });

  test("the other pages have nothing beside their title, and an item's page only the way back", async ({ page, request }) => {
    await reset(request);
    await signIn(page);
    for (const path of ["/digest", "/notes", "/assistants", "/start"]) {
      await page.goto(path);
      await expect(page.locator(".page-head h1")).toBeVisible();
      await expect(page.locator(".status, .status-mark, .status-press")).toHaveCount(0);
    }
    await page.goto("/item/it_worth");
    await expect(page.locator(".item-top a.back")).toBeVisible();
    await expect(page.locator(".status, .status-mark, .status-press")).toHaveCount(0);
  });

  test("the assistants in trouble: one row that is pressed as a whole, the red mark on the settings' entry, and the card first", async ({ page, request }) => {
    // Every assistant last came more than a day ago, items wait, and the hour of the digest has passed with none.
    await reset(request, { all_quiet: true, analysis_role: "as_adu", no_digest_reason: "waiting_for_assistant" });
    await signIn(page);
    const row = line(page);
    await expect(row).toHaveAttribute("data-line", "trouble");
    await expect(row.locator(".today-line-text")).toHaveText("现在没有助手在干活。存入的内容都收着，不会丢。");
    await expect(row.locator(".today-line-go")).toHaveText("去看看 ›");
    await expect(row).toHaveAttribute("href", "/assistants");
    // One line at a time, the trouble first: the sentence about the digest is not there with it. No dot in front.
    await expect(line(page)).toHaveCount(1);
    await expect(why(page)).toHaveCount(0);
    await expect(row.locator(".dot")).toHaveCount(0);
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // The mark: on the settings' entry, with a name, a character in it, and larger than the digest's dot.
    const mark = page.getByTestId("nav-trouble");
    await expect(mark).toHaveAttribute("role", "img");
    await expect(mark).toHaveAttribute("aria-label", "助手出问题了");
    await expect(mark).toHaveText("!");
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toBeVisible();
    const dot = (await page.getByTestId("digest-unread").boundingBox())!;
    expect((await mark.boundingBox())!.width).toBeGreaterThan(dot.width + 4);
    // It is on every page, not only Today.
    await page.goto("/notes");
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
    // The row leads to the settings, where the assistant that holds the analysis role is first, carries the mark, and
    // has a way to connect again: the page that connects an assistant, as it is.
    await page.goto("/");
    await line(page).click();
    await expect(page).toHaveURL(/\/assistants$/);
    const cards = page.locator("ul.rows > li[data-assistant]");
    await expect(cards.first()).toHaveAttribute("data-assistant", "as_adu");
    await expect(cards.first()).toHaveAttribute("data-troubled", "");
    await expect(page.locator("li[data-troubled]")).toHaveCount(1);
    await expect(cards.first().getByTestId("card-trouble")).toHaveAttribute("aria-label", "助手出问题了");
    // The card's own words are as they were.
    await expect(cards.first()).toContainText("阿读");
    await expect(cards.first()).toContainText("来过");
    const again = cards.first().getByTestId("reconnect");
    await expect(again).toHaveText("重新接入");
    expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await again.click();
    await expect(page).toHaveURL(/\/assistants\/connect$/);
    await expect(page.locator(".connect h2")).toHaveText("接入一个助手");
  });

  test("the built-in assistant in trouble is not said to be connected again; with nobody on the role no card is marked", async ({ page, request }) => {
    await reset(request, { all_quiet: true });
    await signIn(page, "/assistants");
    const first = page.locator("ul.rows > li[data-assistant]").first();
    await expect(first).toHaveAttribute("data-assistant", "as_builtin");
    await expect(first.getByTestId("card-trouble")).toBeVisible();
    await expect(first.getByTestId("reconnect")).toHaveText("接入一个助手");
    await expect(first.getByTestId("reconnect")).toHaveAttribute("href", "/assistants/connect");
    await seedAgain(page, request, { all_quiet: true, analysis_role: null }, "/assistants");
    await expect(page.locator("ul.rows > li[data-assistant]").first()).toBeVisible();
    await expect(page.getByTestId("nav-trouble")).toBeVisible();
    await expect(page.locator("li[data-troubled]")).toHaveCount(0);
    await expect(page.getByTestId("reconnect")).toHaveCount(0);
  });

  test("with no assistant connected at all the row leads to the page that connects one", async ({ page, request }) => {
    await reset(request, { none_connected: true });
    await signIn(page);
    await expect(line(page)).toHaveAttribute("data-line", "trouble");
    await expect(line(page)).toHaveAttribute("href", "/assistants/connect");
    await line(page).click();
    await expect(page.locator(".connect h2")).toHaveText("接入一个助手");
  });

  test("a device that cannot manage is told of the trouble, but the row leads nowhere and no entry carries the mark", async ({ page, request }) => {
    await reset(request, { all_quiet: true });
    await signIn(page);
    await expect(line(page)).toHaveAttribute("data-line", "trouble");
    const cred = await page.evaluate(() => localStorage.getItem("ke.credential") ?? "");
    expect((await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${cred}` } })).ok()).toBe(true);
    await page.goto("/");
    await expect(line(page).locator(".today-line-text")).toHaveText("现在没有助手在干活。存入的内容都收着，不会丢。");
    expect(await line(page).evaluate((el) => el.tagName)).toBe("P");
    await expect(line(page).locator(".today-line-go")).toHaveCount(0);
    await expect(page.locator('[data-entry="assistants"]')).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
  });

  test("no trouble while nothing waits, or while an assistant just connected has not made its first visit", async ({ page, request }) => {
    await reset(request, { all_quiet: true, empty: true, no_digest_reason: "not_yet_time" });
    await signIn(page);
    await expect(page.locator(".page-head h1")).toHaveText("今天");
    // Today is up: what it is saved from is there (on a phone the bottom row's round button, web#283).
    await expect(saveControl(page)).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
    await reset(request, { never_came: true, no_digest_reason: "not_yet_time" });
    await allRead(request);
    await page.evaluate(() => localStorage.clear());
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
  });

  test("an unread daily digest: a row that says how many items it has, gone once the digest is read", async ({ page, request }) => {
    await reset(request, { no_digest_reason: "not_yet_time" });
    await signIn(page);
    const row = line(page);
    await expect(row).toHaveAttribute("data-line", "digest");
    await expect(row).toHaveAttribute("href", "/digest");
    const said = (await row.locator(".today-line-text").innerText()).trim();
    expect(said).toMatch(/^新的每日摘要出了，共 \d+ 条$/);
    await expect(row.locator(".today-line-go")).toHaveText("去看 ›");
    // The number is the first number of the digest's own head.
    await row.click();
    await expect(page).toHaveURL(/\/digest$/);
    const head = await page.getByTestId("digest-header").innerText();
    expect(head).toContain(said.match(/\d+/)![0]);
    await page.getByRole("button", { name: "读了，晚安" }).click();
    await expect(page.getByTestId("digest-unread")).toHaveCount(0);
    await page.goto("/");
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await expect(line(page)).toHaveCount(0);
  });

  test("the words that lead on follow the sentence on one line at 360 px when both fit there: the digest's row", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await reset(request, { no_digest_reason: "not_yet_time" });
    await signIn(page);
    const row = line(page);
    await expect(row).toHaveAttribute("data-line", "digest");
    await expect(row).not.toHaveAttribute("data-wrapped", "");
    const at = { text: (await row.locator(".today-line-text").boundingBox())!, go: (await row.locator(".today-line-go").boundingBox())! };
    expect(at.go.y).toBeLessThan(at.text.y + at.text.height);
    expect(at.go.x).toBeGreaterThan(at.text.x + at.text.width);
    expect(at.go.x).toBeLessThan(at.text.x + at.text.width + 24);
  });

  // KE v2 用户体验, web#282 c7679023497 (production 1.47.0): the trouble's row was three lines and 90 high at 360 px
  // in Chinese, the width of an S23 ("…都收着，不会" / "丢" / "去看看 ›"), and in English at 390 px too. The words that
  // lead on had a line of their own whenever the sentence took more than one, whatever room its last line had left.
  // The rule now, the one the digest's row has: they follow the sentence, on the line it ends on; where they do not
  // fit there, they go to the next line as a whole, at the right. They are never broken in two.
  // Which widths give which of the three is the typeface's doing, so no width is named here: every 10 px from 300 to
  // 740 the row is held to the rule, by what room the sentence's last line has left, and all three have to be met on
  // the way. A row that sends the words to a line of their own under a sentence that has room for them is red here
  // at every such width.
  for (const lang of ["zh", "en"] as const) {
    test(`the trouble's row, ${lang}: the words that lead on follow the sentence on the line it ends on, and go to the next line as a whole, at the right, only where they do not fit there`, async ({ page, request }) => {
      if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
      await page.setViewportSize({ width: 300, height: 700 });
      await reset(request, { all_quiet: true });
      await signIn(page);
      const row = line(page);
      await expect(row).toHaveAttribute("data-line", "trouble");
      await expect(row.locator(".today-line-go")).toHaveText(lang === "zh" ? "去看看 ›" : "Take a look ›");
      type Shape = "follows on the one line" | "follows on the sentence's last line" | "a line of their own";
      const seen = new Map<Shape, number[]>();
      /** The row at this width, once it is as the rule has it: the row measures itself after the width has changed. */
      const held = async (width: number) => {
        await page.setViewportSize({ width, height: 700 });
        let shape: Shape | undefined;
        await expect(async () => {
          const at = await laidOut(page);
          // In one piece, whichever way.
          expect(at.go.height).toBeLessThan(at.lineHeight * 1.5);
          // What the sentence's last line has left for them: 0 or more and they fit.
          const room = at.right - (at.last.right + at.gap + at.go.width);
          if (at.wrapped) {
            // A line of their own, under the sentence, ending where the row's words end; and there was no room.
            expect(at.go.top).toBeGreaterThanOrEqual(at.last.bottom - 1);
            expect(Math.abs(at.go.right - at.right)).toBeLessThanOrEqual(2);
            expect(room).toBeLessThan(0.5);
            shape = "a line of their own";
          } else {
            // On the line the sentence ends on, after it, and inside the row.
            const middle = (at.go.top + at.go.bottom) / 2;
            expect(middle).toBeGreaterThan(at.last.top);
            expect(middle).toBeLessThan(at.last.bottom);
            expect(at.go.left).toBeGreaterThan(at.last.right);
            expect(at.go.left).toBeLessThan(at.last.right + 24);
            expect(at.go.right).toBeLessThanOrEqual(at.right + 0.5);
            // No more lines than the sentence takes.
            expect(at.height).toBeLessThanOrEqual(Math.max(at.least, at.frame + at.lines * at.lineHeight) + 0.5);
            shape = at.lines === 1 ? "follows on the one line" : "follows on the sentence's last line";
          }
        }).toPass({ timeout: 5000 });
        return shape!;
      };
      const at360 = await held(360);
      for (let width = 300; width <= 740; width += 10) {
        const shape = await held(width);
        seen.set(shape, [...(seen.get(shape) ?? []), width]);
      }
      console.log(`web#282, the trouble's row, ${lang}: ${JSON.stringify(Object.fromEntries(seen))}`);
      for (const shape of ["follows on the one line", "follows on the sentence's last line", "a line of their own"] as const) expect(seen.get(shape)?.length ?? 0, shape).toBeGreaterThan(0);
      // Narrow again, the row is what it was at that width.
      expect(await held(360)).toBe(at360);
    });
  }

  // The sentence each reason has is the one the status bar had (`status.no_digest.*`), word for word.
  for (const [reason, said] of [
    ["waiting_for_assistant", "今天的每日摘要该出了：内置助手下次来时出"],
    ["no_assistant", "没有指定出每日摘要的助手，所以今天不会出"],
    ["nothing_analysed", "今天还没有解读，所以没有每日摘要"],
  ] as const) {
    test(`today's daily digest is due and is not there (${reason}): one sentence says why, where the digest's row would be`, async ({ page, request }) => {
      await reset(request, { no_digest_reason: reason });
      await signIn(page);
      await expect(why(page)).toHaveText(said);
      await expect(why(page)).toHaveAttribute("data-reason", reason);
      // A sentence, not a row: it is not pressed, and an older digest still unread does not take its place.
      await expect(line(page)).toHaveCount(0);
      await expect(page.getByTestId("digest-unread")).toBeVisible();
      expect(await why(page).evaluate((el) => !!el.closest("a, button"))).toBe(false);
      // It stands under the title and above the list.
      const box = (await why(page).boundingBox())!;
      expect(box.y).toBeGreaterThan((await page.locator(".page-head h1").boundingBox())!.y);
      expect(box.y + box.height).toBeLessThanOrEqual((await page.locator(".page.today li.today-row").first().boundingBox())!.y);
    });
  }

  test("before the digest's hour nothing is said about it: none is missing yet", async ({ page, request }) => {
    await reset(request, { no_digest_reason: "not_yet_time" });
    await allRead(request);
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await expect(why(page)).toHaveCount(0);
    await expect(line(page)).toHaveCount(0);
  });

  // The qualifying line of the ticket (web#282, update of 12-12) is for the smallest screen, 360 x 600: at least three
  // whole cards with no line under the title, at least two with one. It is drawn with the one bar of web#283 at the
  // foot (56 px, 12 px from the foot: it begins at 532). That bar is there now, and the bar that saves is gone from
  // above it (it began at 458, and left two whole cards at 600 px): the whole cards are counted against the one bar,
  // three at 600 px, and where the cards end is held beside it, which is what this ticket decides.
  test("360 x 600: three cards end above where the one bar of web#283 begins, two with a line under the title; three whole cards at 360 x 691", async ({ page, request }) => {
    const DOCK = 600 - 12 - 56;
    const ends = () => page.locator(".page.today li.today-row").evaluateAll((els) => els.slice(0, 3).map((el) => Math.round(el.getBoundingClientRect().bottom)));
    await page.setViewportSize({ width: 360, height: 600 });
    await reset(request, { no_digest_reason: "not_yet_time" });
    await allRead(request);
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    const seen: Record<string, unknown> = { plain: { whole: await wholeCards(page), ends: await ends() } };
    expect((await ends())[2]).toBeLessThanOrEqual(DOCK);
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(3);
    await page.setViewportSize({ width: 360, height: 691 });
    seen.plain691 = { whole: await wholeCards(page) };
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(3);
    await page.setViewportSize({ width: 360, height: 600 });
    await seedAgain(page, request, { no_digest_reason: "not_yet_time" });
    await expect(line(page)).toHaveAttribute("data-line", "digest");
    seen.digest = { whole: await wholeCards(page), ends: await ends() };
    expect((await ends())[1]).toBeLessThanOrEqual(DOCK);
    await seedAgain(page, request, { no_digest_reason: "waiting_for_assistant" });
    await expect(why(page)).toBeVisible();
    seen.reason = { whole: await wholeCards(page), ends: await ends() };
    expect((await ends())[1]).toBeLessThanOrEqual(DOCK);
    await seedAgain(page, request, { all_quiet: true });
    await expect(line(page)).toHaveAttribute("data-line", "trouble");
    // Two lines of words, not three (web#282 c7679023497): the words that lead on are on the line the sentence ends on.
    const row = Math.round((await line(page).boundingBox())!.height);
    expect(row).toBeLessThanOrEqual(TWO_LINES);
    seen.trouble = { whole: await wholeCards(page), row, ends: await ends() };
    expect((await ends())[1]).toBeLessThanOrEqual(DOCK);
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(2);
    console.log(`web#282 at 360x600: ${JSON.stringify(seen)}`);
  });

  // 390 x 844, the screen gate 2 of web#245 counts four whole cards on. This file looked at 360 wide only, and the
  // nightly run found what the row does there (2026-12-14, internal-qa#195): the row is 48 high, 25 more than the
  // status line it took the place of, and when the line about the last save was above the list as well, the fourth
  // card ended 17 px under the bar that saves. KE v2 用户体验 (web#282): the row stays as high as can be pressed, and
  // so do the title's line and the gap between cards (c7676153220); the line about the last save stood 34 above the
  // list where the style sheet has 16 between blocks, and that is put right, with Today's blocks 16 apart on a phone
  // (c7676437849). So, held here beside the head it belongs to:
  // - no row under the title: four, with the line about the last save or without it;
  // - the digest's row (one line), alone or with the line about the last save, which is what gate 2 of web#245
  //   opens: four. With that line the fourth card ended 2.7 px above the bar that saves (699.3, the bar from 702);
  // - the trouble's row (two lines at this width) alone: four. After a save from another device as well: with that
  //   row and the line about the last save the fourth card ended 19 px under the bar that saves (three), and
  //   用户体验 took the sentence away there instead of waiting for web#283 (c7676979305): while the row is there, the
  //   sentence that says "saved" is not put on the page, so the page is the one with the row alone, to the px;
  // - the trouble's row with a sentence that is still said under it (already saved, a picture added): four, held
  //   since web#283 (用户体验, web#283 c7676987576). Its fourth card ends 721.3, which was 19 px under the bar that
  //   saves, and that bar is gone from a phone: the foot is the one row of web#283, which begins at 776.
  // So every cell here is four against that one row, and the fullest of them has 54 px to spare. No cell is three.
  // What was measured is printed: where the fourth card ends and where the foot begins.
  test("390 x 844: four whole cards, with the digest's row under the title and the line about the last save too, and with the trouble's row, alone, after a save (no sentence about it then), and with the sentence that it was saved before or that a picture was added; the row is at least 44 high", async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const seen: Record<string, Awaited<ReturnType<typeof openToday>>> = {};
    seen.plain = await openToday(page, request, { no_digest_reason: "not_yet_time" }, null, false);
    seen.plainLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, null, "saved");
    seen.digest = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", false);
    await expect(line(page)).not.toHaveAttribute("data-wrapped", "");
    seen.digestLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", "saved");
    seen.trouble = await openToday(page, request, { all_quiet: true }, "trouble", false);
    seen.troubleLastSave = await openToday(page, request, { all_quiet: true }, "trouble", "saved");
    // The trouble's row with a sentence that is still said under it: the fullest head a phone has (web#283 c7676987576).
    seen.troubleDuplicate = await openToday(page, request, { all_quiet: true }, "trouble", "duplicate");
    seen.troubleAttached = await openToday(page, request, { all_quiet: true }, "trouble", "attached");
    console.log(`web#282 at 390x844: ${JSON.stringify(seen)}`);
    for (const at of [seen.digest, seen.digestLastSave, seen.trouble, seen.troubleLastSave, seen.troubleDuplicate, seen.troubleAttached]) expect(at.row).toBeGreaterThanOrEqual(44);
    // Two lines of words in the trouble's row, whichever two: the sentence and under it the words that lead on (a
    // Mac: the sentence ends 2 px short of the row's end), or the sentence on two with those words after it.
    for (const at of [seen.trouble, seen.troubleLastSave, seen.troubleDuplicate, seen.troubleAttached]) expect(at.row).toBeLessThanOrEqual(TWO_LINES);
    for (const at of Object.values(seen)) expect(at.whole).toBeGreaterThanOrEqual(4);
    // The sentence is on the page in those two, above the list: they are not the page with the row alone.
    for (const at of [seen.troubleDuplicate, seen.troubleAttached]) expect(at.fourthEnds).toBeGreaterThan(seen.trouble.fourthEnds);
    // The save that is not spoken of moves nothing: the page is the one with the row alone.
    expect(seen.troubleLastSave.fourthEnds).toBe(seen.trouble.fourthEnds);
  });

  // 360 x 600 with a row under the title and the line about the last save above the list as well: the cases above
  // open the smallest screen without that line. KE v2 用户体验 (web#282 c7676437849): at least two whole cards, the
  // same line as "two with a line under the title"; one more sentence is not to take a card. With the digest's row
  // there are two since the line about the last save stands 16 above the list (the second card ends 447, the bar
  // that saves begins at 458; it was 467). With the trouble's row (90 high then: the sentence on two lines and the
  // words that lead on under it) and that line the second card ended 489, one whole card. 用户体验 (c7676979305):
  // while that row is there the sentence that says "saved" is not put on the page, so after a save the page is the
  // one with the row alone, two whole cards (the second ended 451).
  // The sentences still said with the row (already saved, a picture added): two whole cards as well, held since
  // web#283 (用户体验, web#283 c7676987576). The second card ended 489, which was under the bar that saves: one whole
  // card. That bar is gone from a phone, and the one row of web#283 at the foot begins at 532.
  // Since web#282 c7679023497 the words that lead on are on the line the sentence ends on: the row is two lines of
  // words, 66 high, which is held, and those second cards end 24 px higher (427 after a save, 465 under a sentence).
  // Where the runner sets the row on one line (the CI step that runs this case) the cells with the row are another
  // page, with more room: the numbers that count are those of a machine that sets it on two.
  test("360 x 600 with the digest's row under the title and the line about the last save: two whole cards, and that line stands 16 px above the list, not on the first card; two as well with the trouble's row, after a save (no sentence about it then) and with the sentence that it was saved before or that a picture was added", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    const seen: Record<string, Awaited<ReturnType<typeof openToday>>> = {};
    seen.digestLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", "saved");
    await expect(line(page)).not.toHaveAttribute("data-wrapped", "");
    seen.troubleLastSave = await openToday(page, request, { all_quiet: true }, "trouble", "saved");
    // The trouble's row with a sentence that is still said under it: the fullest head a phone has (web#283 c7676987576).
    seen.troubleDuplicate = await openToday(page, request, { all_quiet: true }, "trouble", "duplicate");
    seen.troubleAttached = await openToday(page, request, { all_quiet: true }, "trouble", "attached");
    console.log(`web#282 at 360x600 with the line about the last save: ${JSON.stringify(seen)}`);
    for (const at of Object.values(seen)) expect(at.whole).toBeGreaterThanOrEqual(2);
    for (const at of [seen.troubleLastSave, seen.troubleDuplicate, seen.troubleAttached]) expect(at.row).toBeLessThanOrEqual(TWO_LINES);
    // One sentence and the list under it: 16 px, the style sheet's gap between blocks, to the list's own heading,
    // and the first card comes after that heading. Under the trouble's row too, for the sentences said there.
    for (const at of [seen.digestLastSave, seen.troubleDuplicate, seen.troubleAttached]) {
      expect(at.lastSaveToList).toBe(16);
      expect(at.lastSaveToFirstCard).toBeGreaterThan(at.lastSaveToList!);
    }
  });

  // 360 x 780, the screen of an S23, and English: the cells KE v2 用户体验 asked to be measured again (web#282
  // c7679023497), where the trouble's row was three lines and 90 high on production 1.47.0.
  // Chinese at 360 wide: the sentence ends on its second line ("丢。") and the words that lead on follow it there. Two
  // lines of words, 66 high on a Mac, and that is held. English is the typeface's doing more than Chinese is, so it
  // is printed and not held: on a Mac the row is two lines (66) at 390 wide, and still three (90) at 360, where
  // "Take a look ›" is 3.9 px wider than what the sentence's second line has left.
  // Whole cards: the ticket's lines are 390 x 844 (four) and 360 x 600 (two), held above. At 360 x 780 用户体验 asks
  // for four, and for the number where that cannot be done. A Mac counts four in both languages with the row alone
  // (the fourth card ends 679 in Chinese and 703 in English, the foot begins at 712). The machine that looked at
  // production sets its words wider and counted three there, so three is what is held here, and the number is printed.
  test("360 x 780, the width of an S23: the trouble's row is two lines of words in Chinese, not three, with three whole cards or more; what it measures in English there and at 390 x 844 is printed", async ({ page, request }) => {
    const seen: Record<string, Awaited<ReturnType<typeof openToday>>> = {};
    await page.setViewportSize({ width: 360, height: 780 });
    seen.zh360x780 = await openToday(page, request, { all_quiet: true }, "trouble", false);
    expect(seen.zh360x780.row).toBeLessThanOrEqual(TWO_LINES);
    expect(seen.zh360x780.whole).toBeGreaterThanOrEqual(3);
    // English from here on: the choice is put back on every page that is opened.
    await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    seen.en360x780 = await openToday(page, request, { all_quiet: true }, "trouble", false);
    await expect(line(page).locator(".today-line-go")).toHaveText("Take a look ›");
    expect(seen.en360x780.whole).toBeGreaterThanOrEqual(3);
    await page.setViewportSize({ width: 390, height: 844 });
    seen.en390x844 = await openToday(page, request, { all_quiet: true }, "trouble", false);
    expect(seen.en390x844.whole).toBeGreaterThanOrEqual(3);
    console.log(`web#282, the trouble's row at 360x780 and in English: ${JSON.stringify(seen)}`);
  });

  test("in trouble, the sentence that the last save is saved is left unsaid, and stays unsaid once the trouble is over; a later save is said", async ({ page, request }) => {
    await savedLeftUnsaid(
      page,
      request,
      () => expect(line(page)).toHaveAttribute("data-line", "trouble"),
      // No row for the trouble, and the status has answered: the digest's row, which waits for it, is there.
      () => expect(line(page)).toHaveAttribute("data-line", "digest"),
    );
  });
});

test.describe("a screen wider than a phone", () => {
  test.skip(({ isMobile }) => isMobile, "the wide screen");

  // Until web#285 a wide screen kept its status bar and the month's dots. It has neither now: the same one line as a phone.
  test("has no status bar and no dots of the month either: the one line under the title, the month's icon, and the settings' entry carries the mark", async ({ page, request }) => {
    await reset(request, { all_quiet: true, analysis_role: "as_adu" });
    await signIn(page);
    await expect(line(page)).toHaveAttribute("data-line", "trouble");
    await expect(line(page)).toHaveAttribute("href", "/assistants");
    await expect(why(page)).toHaveCount(0);
    await expect(page.locator(".status, .status-mark, .status-press")).toHaveCount(0);
    await expect(page.locator(".today-cal .cal-day")).toHaveCount(0);
    await expect(page.locator("a.today-cal svg")).toBeVisible();
    // The line is in the list's column, under the title.
    const row = (await line(page).boundingBox())!;
    const list = (await page.getByTestId("split-list").boundingBox())!;
    const title = (await page.locator(".page-head-today .page-title").boundingBox())!;
    expect(row.x).toBeGreaterThanOrEqual(list.x);
    expect(row.x + row.width).toBeLessThanOrEqual(list.x + list.width);
    expect(row.y).toBeGreaterThanOrEqual(title.y + title.height);
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toHaveAttribute("aria-label", "助手出问题了");
    await page.goto("/notes");
    await expect(page.locator(".status, .status-mark, .status-press")).toHaveCount(0);
    await expect(line(page)).toHaveCount(0);
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toBeVisible();
    await page.goto("/assistants");
    await expect(page.locator("ul.rows > li[data-assistant]").first()).toHaveAttribute("data-assistant", "as_adu");
    await expect(page.locator("li[data-troubled]").getByTestId("reconnect")).toHaveText("重新接入");
  });

  // The same rule as on a phone, so that the two do not say different things of one save: here too the trouble is the row under the title.
  test("in trouble, the sentence that the last save is saved is left unsaid, and stays unsaid once the trouble is over; a later save is said", async ({ page, request }) => {
    await savedLeftUnsaid(
      page,
      request,
      () => expect(line(page)).toHaveAttribute("data-line", "trouble"),
      // No row for the trouble, and the status has answered: the digest's row, which waits for it, is there.
      () => expect(line(page)).toHaveAttribute("data-line", "digest"),
    );
  });
});
