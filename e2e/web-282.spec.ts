// web#282: on a phone Today's head is its title, the search's icon and the calendar's icon. The status bar that stood
// on every page is gone from phones, and with it the "3 ●" mark beside the other pages' titles. Under Today's title
// there is one line only when there is something to say: the assistants are in trouble, today's daily digest is due
// and is not there (why, in one sentence), or a daily digest is unread. While the assistants are in trouble the
// settings' entry carries a red "!", and the card of the assistant it is about is first on the settings page.
// A screen wider than a phone keeps its status bar and the month's dots (web#285 lays that screen out).
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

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

/** How many cards of Today's list are whole on the first screen: below the head, above the bar that saves. */
const wholeCards = (page: Page) =>
  page.evaluate(() => {
    const foot = Math.min(innerHeight, ...[...document.querySelectorAll(".savebar, nav.nav")].map((el) => el.getBoundingClientRect().top));
    return [...document.querySelectorAll(".page.today li.today-row")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.top >= 0 && r.bottom <= foot;
    }).length;
  });

const MIN = 60_000;
/** Six items of today, saved one after another. */
const SIX = Array.from({ length: 6 }, (_, n) => ({ id: `w_${n}`, title: `第 ${n + 1} 条`, url: `https://read.example/posts/${n}`, age_ms: (n * 47 + 2) * MIN }));
const tenth = (n: number) => Math.round(n * 10) / 10;

/**
 * Today as it opens on the fake put back to `seed`, with six items of today and, when asked, a last save to tell of.
 * `row`: which row stands under the title, if any. Answers what stands where on the first screen, in px: how many
 * cards are whole, how high the row is, where the second and the fourth card end, where the foot begins, and how far
 * under the line about the last save the list and its first card begin.
 */
async function openToday(page: Page, request: Parameters<typeof reset>[0], seed: Record<string, unknown>, row: "digest" | "trouble" | null, lastSave: boolean) {
  const rows = page.locator(".page.today li.today-row");
  await reset(request, seed);
  if (!row) await allRead(request);
  expect((await request.post("/__test/today-items", { data: { items: SIX } })).ok()).toBe(true);
  if (lastSave) expect((await request.post("/__test/last-save", { data: { last_save: { result: "saved", kind: "link" }, ago_ms: 2 * MIN } })).ok()).toBe(true);
  // A page that was open on the fake before signs in anew: its devices went with the rest.
  if (page.url() !== "about:blank") await page.evaluate(() => localStorage.clear());
  await signIn(page);
  await expect(rows).toHaveCount(SIX.length);
  if (row) await expect(line(page)).toHaveAttribute("data-line", row);
  await expect(page.getByTestId("last-save")).toHaveCount(lastSave ? 1 : 0);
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
    await expect(page.locator(".savebar")).toBeVisible();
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
  // foot (56 px, 12 px from the foot: it begins at 532). Until that bar is there the foot is two bars (the bar that
  // saves begins at 458), and the third card ends 15 px below it: two whole cards at 600 px, three from 615 px. So
  // what is held here is what this ticket decides: where the cards end.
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
    expect(await wholeCards(page)).toBeGreaterThanOrEqual(2);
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

  // 390 x 844, the screen gate 2 of web#245 counts four whole cards on. This file looked at 360 wide only, and the
  // nightly run found what the row does there (2026-12-14, internal-qa#195): the row is 48 high, 25 more than the
  // status line it took the place of, and when the line about the last save was above the list as well, the fourth
  // card ended 17 px under the bar that saves. KE v2 用户体验 (web#282): the row stays as high as can be pressed, and
  // so do the title's line and the gap between cards (c7676153220); the line about the last save stood 34 above the
  // list where the style sheet has 16 between blocks, and that is put right, with Today's blocks 16 apart on a phone
  // (c7676437849). So, held here beside the head it belongs to:
  // - no row under the title: four, with the line about the last save or without it;
  // - the digest's row (one line), alone or with the line about the last save, which is what gate 2 of web#245
  //   opens: four. With that line the fourth card ends 2.7 px above the bar that saves, and no more room is to be
  //   made for it elsewhere: if another machine's fonts take those px, 用户体验 is asked, nothing is squeezed;
  // - the trouble's row (two lines at this width) alone: four. With the line about the last save: three, the fourth
  //   card ends 19 px under the bar that saves. The PR of web#283 makes that four as well: its one bar is what the
  //   four were counted on.
  // What was measured is printed: where the fourth card ends and where the foot begins.
  test("390 x 844: four whole cards, with the digest's row under the title and the line about the last save too; three with the trouble's row and that line (four again with web#283); the row is at least 44 high", async ({ page, request }) => {
    const TROUBLE_AND_LAST_SAVE = 3; // 4 again in the PR of web#283
    await page.setViewportSize({ width: 390, height: 844 });
    const seen: Record<string, Awaited<ReturnType<typeof openToday>>> = {};
    seen.plain = await openToday(page, request, { no_digest_reason: "not_yet_time" }, null, false);
    seen.plainLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, null, true);
    seen.digest = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", false);
    await expect(line(page)).not.toHaveAttribute("data-wrapped", "");
    seen.digestLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", true);
    seen.trouble = await openToday(page, request, { all_quiet: true }, "trouble", false);
    await expect(line(page)).toHaveAttribute("data-wrapped", "");
    seen.troubleLastSave = await openToday(page, request, { all_quiet: true }, "trouble", true);
    console.log(`web#282 at 390x844: ${JSON.stringify(seen)}`);
    for (const at of [seen.digest, seen.digestLastSave, seen.trouble, seen.troubleLastSave]) expect(at.row).toBeGreaterThanOrEqual(44);
    for (const at of [seen.plain, seen.plainLastSave, seen.digest, seen.digestLastSave, seen.trouble]) expect(at.whole).toBeGreaterThanOrEqual(4);
    expect(seen.troubleLastSave.whole).toBeGreaterThanOrEqual(TROUBLE_AND_LAST_SAVE);
  });

  // 360 x 600 with a row under the title and the line about the last save above the list as well: the cases above
  // open the smallest screen without that line. KE v2 用户体验 (web#282 c7676437849): at least two whole cards, the
  // same line as "two with a line under the title"; one more sentence is not to take a card. With the digest's row
  // there are two since the line about the last save stands 16 above the list (the second card ends 447, the bar
  // that saves begins at 458; it was 467). With the trouble's row (two lines, 90 high) the second card ends 489: one
  // whole card until the one bar of web#283 is at the foot (it begins at 532). That cell is printed, not held, and
  // said on the ticket.
  test("360 x 600 with the digest's row under the title and the line about the last save: two whole cards, and that line stands 16 px above the list, not on the first card", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    const seen: Record<string, Awaited<ReturnType<typeof openToday>>> = {};
    seen.digestLastSave = await openToday(page, request, { no_digest_reason: "not_yet_time" }, "digest", true);
    await expect(line(page)).not.toHaveAttribute("data-wrapped", "");
    seen.troubleLastSave = await openToday(page, request, { all_quiet: true }, "trouble", true);
    console.log(`web#282 at 360x600 with the line about the last save: ${JSON.stringify(seen)}`);
    expect(seen.digestLastSave.whole).toBeGreaterThanOrEqual(2);
    // One sentence and the list under it: 16 px, the style sheet's gap between blocks, to the list's own heading,
    // and the first card comes after that heading.
    for (const at of [seen.digestLastSave, seen.troubleLastSave]) {
      expect(at.lastSaveToList).toBe(16);
      expect(at.lastSaveToFirstCard).toBeGreaterThan(at.lastSaveToList!);
    }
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
