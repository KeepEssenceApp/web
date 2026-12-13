// web#282: on a phone Today's head is its title, the search's icon and the calendar's icon. The status bar that stood
// on every page is gone from phones, and with it the "3 ●" mark beside the other pages' titles. Under Today's title
// there is one line only when there is something to say: the assistants are in trouble, today's daily digest is due
// and is not there (why, in one sentence), or a daily digest is unread. While the assistants are in trouble the
// settings' entry carries a red "!", and the card of the assistant it is about is first on the settings page.
// A screen wider than a phone keeps its status bar and the month's dots (web#285 lays that screen out).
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
    await expect(row.locator(".today-line-text")).toHaveText("现在没有助手在干活。存入的内容都收着，不会丢");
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
    await expect(line(page).locator(".today-line-text")).toHaveText("现在没有助手在干活。存入的内容都收着，不会丢");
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

  test("the words that lead on follow the sentence on one line, and have a line of their own at the right when they do not fit", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    // The digest's row fits on one line at 360 px: the words follow the sentence.
    await reset(request, { no_digest_reason: "not_yet_time" });
    await signIn(page);
    const row = line(page);
    await expect(row).toHaveAttribute("data-line", "digest");
    await expect(row).not.toHaveAttribute("data-wrapped", "");
    const put = async () => ({ text: (await row.locator(".today-line-text").boundingBox())!, go: (await row.locator(".today-line-go").boundingBox())!, row: (await row.boundingBox())! });
    let at = await put();
    expect(at.go.y).toBeLessThan(at.text.y + at.text.height);
    expect(at.go.x).toBeGreaterThan(at.text.x + at.text.width);
    expect(at.go.x).toBeLessThan(at.text.x + at.text.width + 24);
    // The trouble's sentence does not: the words are on a line of their own, ending where the row's words end.
    await seedAgain(page, request, { all_quiet: true });
    await expect(row).toHaveAttribute("data-line", "trouble");
    await expect(row).toHaveAttribute("data-wrapped", "");
    at = await put();
    expect(at.go.y).toBeGreaterThanOrEqual(at.text.y + at.text.height - 1);
    expect(Math.abs(at.go.x + at.go.width - (at.row.x + at.row.width - 17))).toBeLessThanOrEqual(2);
    // Wide enough for both on one line, the same row lays them out that way again.
    await page.setViewportSize({ width: 700, height: 600 });
    await expect(row).not.toHaveAttribute("data-wrapped", "");
    at = await put();
    expect(at.go.y).toBeLessThan(at.text.y + at.text.height);
    await page.setViewportSize({ width: 360, height: 600 });
    await expect(row).toHaveAttribute("data-wrapped", "");
  });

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
    await expect(line(page)).toHaveAttribute("data-wrapped", "");
    seen.trouble = { whole: await wholeCards(page), ends: await ends() };
    expect((await ends())[1]).toBeLessThanOrEqual(DOCK);
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(2);
    console.log(`web#282 at 360x600: ${JSON.stringify(seen)}`);
  });
});

test.describe("a screen wider than a phone", () => {
  test.skip(({ isMobile }) => isMobile, "the wide screen's bar");

  test("keeps its status bar and the month's dots, and the settings' entry carries the mark too", async ({ page, request }) => {
    await reset(request, { all_quiet: true, analysis_role: "as_adu" });
    await signIn(page);
    await expect(page.locator(".page-head .status")).toHaveAttribute("data-layout", "wide");
    await expect(page.locator(".page-head .status")).toHaveClass(/losing/);
    await expect(page.locator(".today-cal .cal-day").first()).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await expect(why(page)).toHaveCount(0);
    await expect(page.locator('nav.nav [data-entry="assistants"]').getByTestId("nav-trouble")).toHaveAttribute("aria-label", "助手出问题了");
    await page.goto("/notes");
    await expect(page.locator(".page-head .status")).toHaveAttribute("data-layout", "narrow");
    await page.goto("/assistants");
    await expect(page.locator("ul.rows > li[data-assistant]").first()).toHaveAttribute("data-assistant", "as_adu");
    await expect(page.locator("li[data-troubled]").getByTestId("reconnect")).toHaveText("重新接入");
  });
});
