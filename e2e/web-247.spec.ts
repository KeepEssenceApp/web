// web#247: a magnifier in Today's head opens a box, and the list that is on the page is sifted as words are typed: by
// the title, the site (the host of the address) and the summary. Nothing is asked of the core for it.
// The look and the words are KE v2 用户体验's as cto wrote them down on web#247 (the defaults there, until user
// experience changes them); what is looked through, how a match is decided and the gates are KE v2 cto's (same issue).
// The gates are named in the titles below. What counts as a match, case by case, is in `tests/today-search.test.ts`.
// Gate 5 (a thousand cards, a key, a tenth of a second on a slowed phone) is measured by hand and reported on the pull
// request: a clock is not a case. What it rests on is two cases here: a key pressed takes no card off the page and puts
// none on it, and a key pressed draws no card again (counted by the date formats a card makes each time it is drawn).
// Gate 6 (the pictures) is not a case.
// Synthetic data only: the fake core's `/__test/today-items` makes the list, a save "from elsewhere" is a POST made with
// the page's own credential, and `/__test/analyse` does what an assistant does.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, swipe, pressCard } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items and analyse hooks");

const MIN = 60_000, HOUR = 60 * MIN;
type Lang = "zh" | "en";

const WORDS = {
  zh: { head: (n: number) => `新的在前 · 还有 ${n} 条`, found: (n: number, total: number) => `筛出 ${n} 条 · 共 ${total} 条`, search: "筛选", hint: "按标题、网站或概述筛", none: "这一页里没有对得上的。", clear: "清空", nothing: /今天还没有存入/, page: "你存的网页", ofPage: "网页", unfetched: "没取到内容", ofUnfetched: "没取到" },
  en: { head: (n: number) => `Newest first · ${n} left`, found: (n: number, total: number) => `${n} of ${total}`, search: "Filter", hint: "Filter by title, site or summary", none: "Nothing on this page matches.", clear: "Clear", nothing: /Nothing saved today yet/, page: "A page you saved", ofPage: "page you", unfetched: "Content could not be fetched", ofUnfetched: "could not be fetched" },
} as const;

/**
 * Twelve items, newest first: analysed and not, one that could not be analysed, handled ones, text without a site. The
 * words the cases type are each in one place only: "周会" in a title, "makerlog" in a site, "参数" in a summary.
 */
const ITEMS = [
  { id: "s_meet", title: "为什么越来越多的小团队不再开周会", url: "https://longform.example/essays/no-weekly-meetings", age_ms: 2 * MIN, stage: "saved" },
  { id: "s_eink", title: "一台旧平板改成墨水屏终端的全过程", url: "https://makerlog.example/posts/eink-terminal-build", age_ms: 12 * MIN },
  { id: "s_llm", title: "本地跑大模型的三种省内存办法", url: "https://devnotes.example/llm-memory", age_ms: 50 * MIN, analysis: { verdict: "worth_deep_dive", summary: "比较了三种做法各省多少，附可照抄的参数。" } },
  { id: "s_gone", title: "members.example", url: "https://members.example/article/2291", age_ms: 2 * HOUR, content_unavailable: true, analysis: { unavailable: true } },
  { id: "s_text", kind: "text", title: "下周跟物业确认：车位续租要在 15 号之前交表", age_ms: 3 * HOUR },
  { id: "s_os", title: "某手机系统下个月的更新里有什么", url: "https://technews.example/os-update", age_ms: 5 * HOUR, analysis: { verdict: "good_to_know", summary: "主要是界面小改动和两处隐私开关。" } },
  { id: "s_hike", title: "周末徒步路线：海边那一段怎么走", url: "https://trails.example/coast", age_ms: 6 * HOUR, signal: "seen", analysis: { verdict: "good_to_know", summary: "全程 11 公里，中段没有补水点。" } },
  { id: "s_keys", title: "Ten Keyboard Shortcuts You May Not Know", url: "https://tips.example/shortcuts", age_ms: 7 * HOUR, analysis: { verdict: "skippable", summary: "The usual ten. Nothing new." } },
  { id: "s_oss", title: "一个人维护开源项目十年的复盘", url: "https://blog.example/ten-years", age_ms: 8 * HOUR, queued: true, analysis: { verdict: "worth_deep_dive", summary: "讲了三次差点放弃的原因。" } },
  { id: "s_week", title: "从来没人看的周报，后来怎么改的", url: "https://work.example/weekly", age_ms: 9 * HOUR, signal: "not_interested", analysis: { verdict: "skippable", summary: "把周报改成三行。" } },
  { id: "s_rent", title: "租房合同里最容易漏看的五条", url: "https://renting.example/guide/contract-checklist", age_ms: 10 * HOUR },
  { id: "s_last", title: "最早存的一条", url: "https://first.example/one", age_ms: 11 * HOUR },
];
/** What was dealt with: under the line at the foot of the list (web#368), which is open on what the words leave of it. */
const HANDLED = ITEMS.filter((i) => "signal" in i || "queued" in i).map((i) => i.id);
/** The page's order: the cards, then what is under "handled", each newest first. */
const ALL = [...ITEMS.map((i) => i.id).filter((id) => !HANDLED.includes(id)), ...HANDLED];
/** Those whose site is some `….example`: all but the text. */
const WITH_SITE = ALL.filter((id) => id !== "s_text");

async function seed(request: APIRequestContext, lang: Lang = "zh", items: Record<string, unknown>[] = ITEMS) {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
}
const closeInstallCard = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.closed", "1"));
const rows = (page: Page) => page.locator('.page.today [data-part="list"] li.today-row');
const row = (page: Page, id: string) => page.locator(`.page.today li.today-row[data-item="${id}"]`);
/**
 * The cards the reader has: the rows the words do not leave out, in the order of the page. Words that are in no card
 * put the list itself away (`data-none`) and leave the rows' own marks as they were.
 */
const shown = (page: Page) => page.locator('.page.today [data-part="list"] :is(.today-list, .tfold-list):not([data-none]) > li.today-row:not([data-out])');
/** The rows marked as left out, in the order of the page. */
const outIds = (page: Page) => rows(page).evaluateAll((els) => els.filter((el) => el.hasAttribute("data-out")).map((el) => (el as HTMLElement).dataset.item));
async function remove(page: Page, request: APIRequestContext, id: string) {
  expect((await request.delete(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).status()).toBe(204);
}
const shownIds = (page: Page) => shown(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
const opener = (page: Page) => page.getByTestId("today-search-open");
const box = (page: Page) => page.getByTestId("today-search");
const head = (page: Page) => page.getByTestId("today-list-head");
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const stamp = (page: Page) => page.evaluate(() => ((window as unknown as { web247: boolean }).web247 = true));
const stamped = (page: Page) => page.evaluate(() => (window as unknown as { web247?: boolean }).web247 === true);
async function open(page: Page, n = ITEMS.length) {
  await expect(rows(page)).toHaveCount(n);
  await opener(page).click();
  await expect(box(page)).toBeFocused();
}
async function saveElsewhere(page: Page, request: APIRequestContext, title: string) {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `web-247-${Date.now()}-${Math.random()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url: `https://example.org/web-247/${encodeURIComponent(title)}`, title } });
  expect(saved.ok()).toBe(true);
  return (await saved.json()).item_id as string;
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`web#247 (${lang})`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });

    test("gate 2: a word of a title, a site, a word of a summary each sift the list as they are typed, in the list's order, and the line above says how many of how many; emptied, the list is as it was", async ({ page, request }) => {
      await seed(request, lang);
      await closeInstallCard(page);
      await signIn(page);
      await expect(rows(page)).toHaveCount(ITEMS.length);
      await expect(head(page)).toHaveText(w.head(9));
      // Shut: the magnifier says what it is, and the box is not on the page.
      await expect(opener(page)).toHaveAccessibleName(w.search);
      await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
      await expect(box(page)).toBeHidden();
      await stamp(page);
      await opener(page).click();
      await expect(opener(page)).toHaveAttribute("aria-expanded", "true");
      await expect(box(page)).toBeFocused();
      await expect(box(page)).toHaveAttribute("placeholder", w.hint);
      await expect(box(page)).toHaveAccessibleName(w.search);
      // Open with nothing typed: the whole list, and the line as before.
      expect(await shownIds(page)).toEqual(ALL);
      await expect(head(page)).toHaveText(w.head(9));
      // A word of a title.
      await box(page).fill("周会");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_meet"]);
      await expect(head(page)).toHaveText(w.found(1, 12));
      // A site: typed a key at a time, the list follows each key.
      await box(page).fill("");
      await box(page).pressSequentially("maker");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_eink"]);
      // A word of a summary.
      await box(page).fill("参数");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_llm"]);
      // Many at once keep the order of the list, handled ones among them; case does not count; two words must both be there.
      await box(page).fill(" EXAMPLE ");
      await expect(shown(page)).toHaveCount(WITH_SITE.length);
      expect(await shownIds(page)).toEqual(WITH_SITE);
      await expect(head(page)).toHaveText(w.found(11, 12));
      await box(page).fill("keyboard tips");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_keys"]);
      // The card that is left is the same card: its label, its three lines.
      await expect(row(page, "s_keys").locator(".tcard-title")).toHaveText("Ten Keyboard Shortcuts You May Not Know");
      await expect(row(page, "s_keys").locator(".tcard-about")).toHaveText("The usual ten. Nothing new.");
      // Emptied by its own button: the box stays open with the keyboard in it, and the list is as it was.
      await expect(page.getByTestId("today-search-clear")).toHaveAccessibleName(w.clear);
      await page.getByTestId("today-search-clear").click();
      await expect(box(page)).toHaveValue("");
      await expect(box(page)).toBeFocused();
      await expect(shown(page)).toHaveCount(12);
      expect(await shownIds(page)).toEqual(ALL);
      await expect(head(page)).toHaveText(w.head(9));
      await expect(page.getByTestId("today-search-clear")).toHaveCount(0);
      // Nothing was asked for the list on account of the typing, and the page was not loaded again.
      expect(await stamped(page)).toBe(true);
    });

    test("gate 3: words that are in nothing: one sentence of its own under the line “0 of …”, not the sentence of a day with nothing saved", async ({ page, request }) => {
      await seed(request, lang);
      await closeInstallCard(page);
      await signIn(page);
      await open(page);
      await box(page).fill(lang === "zh" ? "对不上的词" : "no such word");
      await expect(shown(page)).toHaveCount(0);
      await expect(page.getByTestId("today-search-none")).toHaveText(w.none);
      await expect(head(page)).toHaveText(w.found(0, 12));
      await expect(page.getByTestId("today-empty")).toHaveCount(0);
      await expect(page.locator(".page.today")).not.toContainText(w.nothing);
      // A word less, and the cards are back with the sentence gone.
      await box(page).fill("example");
      await expect(shown(page)).toHaveCount(11);
      await expect(page.getByTestId("today-search-none")).toHaveCount(0);
    });

    // The words a card says in a title's place are not the item's: the page hands them to the sieve (`cardWords` in
    // `Today.tsx`). Without them the sieve looks through the title the item carries, which the card does not show.
    test("every word a card shows is found, and the address always: the words that stand in a title's place (the item's own title is its host), the address on line 1 of a page not fetched, line 3's address, an address under a summary; a title the card replaced is not", async ({ page, request }) => {
      const items = [
        { id: "s_meet", title: "为什么越来越多的小团队不再开周会", url: "https://longform.example/essays/no-weekly-meetings", age_ms: 2 * MIN, stage: "saved" },
        // Its title is its own host: the card says the stand-in, and line 3 is the address.
        { id: "s_host", title: "makerlog.example", url: "https://makerlog.example/posts/eink-terminal-build", age_ms: 12 * MIN, signal: "seen" },
        // Line 3 is the summary: the address is not on the card, and is looked through all the same.
        { id: "s_llm", title: "本地跑大模型的三种省内存办法", url: "https://devnotes.example/llm-memory", age_ms: 50 * MIN, analysis: { verdict: "worth_deep_dive", summary: "比较了三种做法各省多少，附可照抄的参数。" } },
        // Not fetched: its title is the core's sentence for that, in the account's language. Line 1 is its address.
        { id: "s_gone", title: w.unfetched, url: "https://members.example/article/2291", age_ms: 2 * HOUR, content_unavailable: true, analysis: { unavailable: true } },
        { id: "s_text", kind: "text", title: "下周跟物业确认：车位续租要在 15 号之前交表", age_ms: 3 * HOUR },
      ];
      await seed(request, lang, items);
      await closeInstallCard(page);
      await signIn(page);
      await open(page, items.length);
      // What the page says: the stand-in on one, the address on line 1 of another, and a summary.
      // The one that was dealt with is a line under "handled" (web#368): it says the stand-in, and shows no address;
      // the address is looked through all the same (below).
      await expect(row(page, "s_host").locator(".tdone-title")).toHaveText(w.page);
      await expect(row(page, "s_gone").locator(".tcard-title")).toHaveText("members.example/article/2291");
      await expect(row(page, "s_llm").locator(".tcard-about")).toHaveText("比较了三种做法各省多少，附可照抄的参数。");
      await expect(page.locator(".page.today .today-list")).not.toContainText(w.unfetched);
      // Words of the stand-in: the card that says it, and no other.
      await box(page).fill(w.ofPage);
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_host"]);
      await expect(head(page)).toHaveText(w.found(1, 5));
      // The address on line 1 of the page not fetched.
      await box(page).fill("article/2291");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_gone"]);
      // A word of the address line 3 shows, then a stretch of its path.
      for (const typed of ["eink", "posts/eink-terminal"]) {
        await box(page).fill(typed);
        await expect(shown(page)).toHaveCount(1);
        expect(await shownIds(page)).toEqual(["s_host"]);
      }
      // The path of the card whose line 3 is the summary: the card does not show it, and it finds the card.
      await box(page).fill("llm-memory");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_llm"]);
      // The title the card replaced is on no card, so in no result.
      await box(page).fill(w.ofUnfetched);
      await expect(shown(page)).toHaveCount(0);
      await expect(page.getByTestId("today-search-none")).toHaveText(w.none);
      await expect(head(page)).toHaveText(w.found(0, 5));
      // The site is on the card (line 2), so the host still finds both.
      await box(page).fill("makerlog");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_host"]);
      await box(page).fill("devnotes");
      await expect(shown(page)).toHaveCount(1);
      expect(await shownIds(page)).toEqual(["s_llm"]);
    });
  });
}

test.describe("web#247: what must not be lost (gate 4)", () => {
  test("the list is read again while words are in the box: what the reading brings is sifted by the same words, and the box, its words and the caret are as they were", async ({ page, request }) => {
    await page.clock.install();
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    // Words of the analysis an assistant is about to hand in: nothing has them yet.
    await box(page).fill("刚交回的解读");
    await expect(shown(page)).toHaveCount(0);
    // The caret is put in the middle of the words.
    await box(page).evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));
    await stamp(page);
    expect((await request.post("/__test/analyse", { data: { item_id: "s_text" } })).ok()).toBe(true);
    await page.clock.fastForward(16_000);
    await expect(shown(page)).toHaveCount(1);
    expect(await shownIds(page)).toEqual(["s_text"]);
    await expect(head(page)).toHaveText("筛出 1 条 · 共 12 条");
    await expect(page.getByTestId("today-search-none")).toHaveCount(0);
    await expect(box(page)).toHaveValue("刚交回的解读");
    await expect(box(page)).toBeFocused();
    expect(await box(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 2]);
    // The next key goes in where the caret stands.
    await page.keyboard.insertText("的");
    await expect(box(page)).toHaveValue("刚交的回的解读");
    expect(await stamped(page)).toBe(true);
  });

  test("a save from elsewhere while the list is sifted: one that has the words is the first card, one that has not is not shown; emptied, both are on top, the later one first", async ({ page, request }) => {
    await page.clock.install();
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    await box(page).fill("周");
    await expect(shown(page)).toHaveCount(4);
    expect(await shownIds(page)).toEqual(["s_meet", "s_text", "s_hike", "s_week"]);
    const other = await saveElsewhere(page, request, "对不上的一条");
    await page.clock.fastForward(16_000);
    await expect(rows(page)).toHaveCount(13);
    expect(await shownIds(page)).toEqual(["s_meet", "s_text", "s_hike", "s_week"]);
    await expect(row(page, other)).toBeHidden();
    await expect(head(page)).toHaveText("筛出 4 条 · 共 13 条");
    await page.clock.fastForward(1_000);
    const match = await saveElsewhere(page, request, "这个周末要读的一条");
    await page.clock.fastForward(16_000);
    await expect(shown(page)).toHaveCount(5);
    expect(await shownIds(page)).toEqual([match, "s_meet", "s_text", "s_hike", "s_week"]);
    await expect(head(page)).toHaveText("筛出 5 条 · 共 14 条");
    await expect(box(page)).toHaveValue("周");
    await box(page).fill("");
    await expect(shown(page)).toHaveCount(14);
    expect(await shownIds(page)).toEqual([match, other, ...ALL]);
  });

  // The marks are put on the rows by their place in the list (row n is the list's item n), after each drawing.
  test("an item is gone from the list while it is sifted (deleted elsewhere): the rows marked as left out are still the ones the words leave out, whether the one that went was shown or not; emptied, what is left is whole", async ({ page, request }) => {
    await page.clock.install();
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    await box(page).fill("周");
    const kept = ["s_meet", "s_text", "s_hike", "s_week"];
    expect(await shownIds(page)).toEqual(kept);
    expect(await outIds(page)).toEqual(ALL.filter((id) => !kept.includes(id)));
    await stamp(page);
    // One the words leave out, standing above three of the four that are shown: every row after it moves up one place.
    await remove(page, request, "s_eink");
    await page.clock.fastForward(16_000);
    await expect(rows(page)).toHaveCount(11);
    expect(await shownIds(page)).toEqual(kept);
    expect(await outIds(page)).toEqual(ALL.filter((id) => id !== "s_eink" && !kept.includes(id)));
    await expect(head(page)).toHaveText("筛出 4 条 · 共 11 条");
    // What the reader has is what is marked: the four are seen, with a card's height; the rest take no room.
    for (const id of kept) await expect(row(page, id)).toBeVisible();
    for (const id of ["s_llm", "s_os", "s_last"]) {
      await expect(row(page, id)).toBeHidden();
      expect(await row(page, id).evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    }
    // One that is shown, and the last row of all (left out), in one reading.
    await remove(page, request, "s_text");
    await remove(page, request, "s_last");
    await page.clock.fastForward(16_000);
    await expect(rows(page)).toHaveCount(9);
    const left = ["s_meet", "s_hike", "s_week"];
    expect(await shownIds(page)).toEqual(left);
    expect(await outIds(page)).toEqual(ALL.filter((id) => !["s_eink", "s_text", "s_last", ...left].includes(id)));
    await expect(head(page)).toHaveText("筛出 3 条 · 共 9 条");
    for (const id of left) await expect(row(page, id)).toBeVisible();
    await expect(box(page)).toHaveValue("周");
    await expect(box(page)).toBeFocused();
    await box(page).fill("");
    expect(await shownIds(page)).toEqual(ALL.filter((id) => !["s_eink", "s_text", "s_last"].includes(id)));
    expect(await outIds(page)).toEqual([]);
    expect(await stamped(page)).toBe(true);
  });

  test("words that are in no card put the list away whole: no card is seen, takes room or is reached by the keyboard; an item gone meanwhile, then words that are in some cards: the rows marked are the ones those words leave out", async ({ page, request }) => {
    await page.clock.install();
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    await box(page).fill("周");
    await expect(shown(page)).toHaveCount(4);
    await box(page).fill("周 哪张卡都没有的词");
    await expect(shown(page)).toHaveCount(0);
    await expect(page.getByTestId("today-search-none")).toBeVisible();
    await expect(rows(page)).toHaveCount(12);
    expect(await page.locator(".page.today .today-list").evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    for (const id of ["s_meet", "s_eink", "s_last"]) {
      await expect(row(page, id)).toBeHidden();
      expect(await row(page, id).locator("a.tcard").evaluate((el: HTMLElement) => (el.focus(), document.activeElement === el))).toBe(false);
    }
    // Tab from the box: its own button that empties it, then on past the list, to no card.
    await box(page).focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".today-list"))).toBe(false);
    // The list is one shorter while it is put away.
    await remove(page, request, "s_meet");
    await page.clock.fastForward(16_000);
    await expect(rows(page)).toHaveCount(11);
    await expect(shown(page)).toHaveCount(0);
    await expect(head(page)).toHaveText("筛出 0 条 · 共 11 条");
    await box(page).fill("makerlog");
    expect(await shownIds(page)).toEqual(["s_eink"]);
    expect(await outIds(page)).toEqual(ALL.filter((id) => id !== "s_meet" && id !== "s_eink"));
    await expect(row(page, "s_eink")).toBeVisible();
    await expect(page.getByTestId("today-search-none")).toHaveCount(0);
    await box(page).fill("");
    expect(await shownIds(page)).toEqual(ALL.filter((id) => id !== "s_meet"));
    expect(await outIds(page)).toEqual([]);
  });

  test("a key pressed draws no card again: the cards the words leave out stay on the page in their places, not seen, not reached by the keyboard, and come back as the same cards", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    // Every card is marked, and everything that is added to or taken from the list from now on is counted.
    await page.evaluate(() => {
      const list = document.querySelector(".today-list")!;
      for (const el of list.querySelectorAll("a.tcard")) (el as unknown as { web247: string }).web247 = "same";
      (window as unknown as { web247Changes: number }).web247Changes = 0;
      new MutationObserver((all) => ((window as unknown as { web247Changes: number }).web247Changes += all.filter((m) => m.type !== "attributes").length)).observe(list, { childList: true, characterData: true, subtree: true });
    });
    await box(page).pressSequentially("周会");
    await expect(shown(page)).toHaveCount(1);
    await expect(rows(page)).toHaveCount(12);
    // Left out: no room taken, not seen, and the keyboard does not land on it.
    for (const id of ["s_eink", "s_last"]) {
      await expect(row(page, id)).toBeHidden();
      expect(await row(page, id).evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
      expect(await row(page, id).locator("a.tcard").evaluate((el: HTMLElement) => (el.focus(), document.activeElement === el))).toBe(false);
    }
    // The one that is left stands right under the line, where the first card stood.
    await expect(row(page, "s_meet")).toBeVisible();
    // Tab from the box goes to the one card that is left, not to a card left out.
    await box(page).focus();
    await page.keyboard.press("Tab"); // the box's own button that empties it
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest("li")?.dataset.item)).toBe("s_meet");
    await box(page).fill("");
    await expect(shown(page)).toHaveCount(12);
    const after = await page.evaluate(() => ({
      same: [...document.querySelectorAll(".today-list a.tcard")].every((el) => (el as unknown as { web247?: string }).web247 === "same"),
      changes: (window as unknown as { web247Changes: number }).web247Changes,
      heights: [...new Set([...document.querySelectorAll(".today-list li.today-row")].map((el) => Math.round(el.getBoundingClientRect().height)))],
    }));
    expect(after.same).toBe(true);
    expect(after.changes).toBe(0);
    // And every card has its height again.
    expect(after.heights).toHaveLength(1);
    expect(after.heights[0]).toBeGreaterThanOrEqual(44);
  });

  // The case above cannot tell a card drawn again with the same words from a card left alone: the nodes and their text
  // are the same either way. A card works out when it was saved each time it is drawn, and for an item saved an hour
  // ago or more that makes date formats (`whenOf` in `today-list.ts`), so the formats made are counted: none for a key.
  test("a key pressed draws no card again, counted: the cards made date formats when they were first drawn, a key that sifts some out, one that brings some back, words that are in no card and the box emptied make none; the clock's own beat, which does draw them again, makes some", async ({ page, request }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      (window as unknown as { web247Formats: number }).web247Formats = 0;
      Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
        construct: (target, args) => ((window as unknown as { web247Formats: number }).web247Formats++, Reflect.construct(target, args)),
        apply: (target, self, args) => ((window as unknown as { web247Formats: number }).web247Formats++, Reflect.apply(target, self, args)),
      });
    });
    const formats = () => page.evaluate(() => (window as unknown as { web247Formats: number }).web247Formats);
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    // Nine of the twelve were saved an hour ago or more: drawing them made formats, so the count does see a card drawn.
    const drawn = await formats();
    expect(drawn).toBeGreaterThanOrEqual(9);
    // Each key by itself: the list has followed it, and no card was drawn for it.
    const keys: [key: string, left: number][] = [["周", 4], ["会", 1], ["Backspace", 4], ["z", 0], ["Backspace", 4], ["Backspace", 12]];
    for (const [key, left] of keys) {
      if (key.length === 1) await page.keyboard.insertText(key);
      else await page.keyboard.press(key);
      await expect(shown(page)).toHaveCount(left);
      // A drawing that the key started and that came a moment later would be seen too.
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      expect(await formats(), `after ${key}`).toBe(drawn);
    }
    await expect(box(page)).toHaveValue("");
    await expect(rows(page)).toHaveCount(12);
    // The clock's beat takes the moment anew and the cards are drawn again: the count is not blind.
    await page.clock.fastForward(60_000);
    await expect.poll(formats).toBeGreaterThanOrEqual(drawn + 9);
  });

  test("an empty Today has no magnifier: there is nothing to look through", async ({ page, request }) => {
    await seed(request, "zh", []);
    await closeInstallCard(page);
    await signIn(page);
    await expect(page.getByTestId("today-empty").or(page.getByTestId("today-empty-pending")).or(page.locator(".start")).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(opener(page)).toHaveCount(0);
    await expect(box(page)).toBeHidden();
  });
});

test.describe("web#247: the keyboard (gate 4)", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a keyboard"));

  for (const key of ["Enter", "Space"] as const) {
    test(`the magnifier is a button: ${key} opens the box and the keyboard is in it; Esc empties it and shuts it, the list is whole, and the keyboard is back on the magnifier`, async ({ page, request }) => {
      await seed(request);
      await signIn(page);
      await expect(rows(page)).toHaveCount(12);
      expect(await opener(page).evaluate((el) => el.tagName)).toBe("BUTTON");
      await opener(page).focus();
      await page.keyboard.press(key);
      await expect(box(page)).toBeVisible();
      await expect(box(page)).toBeFocused();
      await page.keyboard.type("maker");
      await expect(shown(page)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(box(page)).toBeHidden();
      await expect(opener(page)).toBeFocused();
      await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
      await expect(shown(page)).toHaveCount(12);
      await expect(head(page)).toHaveText("新的在前 · 还有 9 条");
      // Opened again, it is empty.
      await page.keyboard.press(key);
      await expect(box(page)).toBeFocused();
      await expect(box(page)).toHaveValue("");
    });
  }

  test("Enter in the box sends nothing and goes nowhere: the words, the sifted list and the address are as they were, and the page was not loaded again", async ({ page, request }) => {
    await seed(request);
    await signIn(page);
    await open(page);
    await box(page).fill("example");
    await expect(shown(page)).toHaveCount(11);
    await stamp(page);
    const asked: string[] = [];
    page.on("request", (r) => void (r.isNavigationRequest() && asked.push(r.url())));
    await page.keyboard.press("Enter");
    await expect(box(page)).toHaveValue("example");
    await expect(shown(page)).toHaveCount(11);
    await expect(page).toHaveURL(/\/$/);
    expect(new URL(page.url()).search).toBe("");
    expect(asked).toEqual([]);
    expect(await stamped(page)).toBe(true);
  });

  test("the magnifier pressed while the box is open empties it and shuts it", async ({ page, request }) => {
    await seed(request);
    await signIn(page);
    await open(page);
    await box(page).fill("周会");
    await expect(shown(page)).toHaveCount(1);
    await opener(page).click();
    await expect(box(page)).toBeHidden();
    await expect(shown(page)).toHaveCount(12);
    await opener(page).click();
    await expect(box(page)).toHaveValue("");
  });
});

test.describe("web#247 beside the panel (a wide screen, gate 4)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the two-column layout"));

  test("an item is open in the panel and the words leave its card out: the panel stays open on that item; with the words gone its card is the marked one again", async ({ page, request }) => {
    await seed(request);
    await signIn(page);
    await expect(rows(page)).toHaveCount(12);
    await row(page, "s_os").locator(".tcard-about").click();
    await expect(page).toHaveURL(/\/item\/s_os$/);
    const panel = page.getByTestId("panel");
    await expect(panel.getByRole("button", { name: "看过了", exact: true })).toBeVisible();
    await opener(page).click();
    await box(page).fill("周会");
    await expect(shown(page)).toHaveCount(1);
    await expect(row(page, "s_os")).toBeHidden();
    await expect(page).toHaveURL(/\/item\/s_os$/);
    await expect(panel.getByRole("button", { name: "看过了", exact: true })).toBeVisible();
    await expect(panel).toContainText("某手机系统下个月的更新里有什么");
    // Another card pressed in the sifted list opens beside it, and the words stay.
    await row(page, "s_meet").locator(".tcard-about").click();
    await expect(page).toHaveURL(/\/item\/s_meet$/);
    await expect(box(page)).toHaveValue("周会");
    await expect(shown(page)).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/item\/s_os$/);
    await expect(box(page)).toHaveValue("周会");
    await box(page).fill("");
    await expect(shown(page)).toHaveCount(12);
    await expect(row(page, "s_os").locator("a.tcard")).toHaveAttribute("aria-current", "true");
  });
});

for (const [width, height] of [[390, 844], [360, 800]] as const) {
  test.describe(`web#247 on a phone, gate 1 at ${width}×${height}`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen and its touch"));

    for (const lang of ["zh", "en"] as const) {
      test(`(${lang}) the magnifier is in the head beside the title and the way into the calendar, none over another and none off the screen; the open box is whole on the screen, above the row at the foot of it`, async ({ page, request }) => {
        await seed(request, lang);
        await closeInstallCard(page);
        await signIn(page);
        await expect(rows(page)).toHaveCount(12);
        await expect(page.locator(".today-cal")).toBeVisible();
        const laid = () =>
          page.evaluate(() => {
            const r = (sel: string) => {
              const b = document.querySelector(sel)!.getBoundingClientRect();
              return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
            };
            // `bar`: what stands at the foot of a phone's screen. Since web#283 that is the one floating row (the
            // entries and the round button that saves); before, it was the bar the two ways to save were on.
            return { title: r(".page-head h1"), open: r('[data-testid="today-search-open"]'), cal: r(".today-cal"), bar: r("nav.nav"), box: r('[data-testid="today-search"]'), wide: innerWidth, over: document.documentElement.scrollWidth > document.documentElement.clientWidth };
          });
        const apart = (a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        const shut = await laid();
        // The title, the magnifier and the month: each whole on the screen, none over another, the magnifier between them.
        for (const part of [shut.title, shut.open, shut.cal]) {
          expect(part.left).toBeGreaterThanOrEqual(0);
          expect(part.right).toBeLessThanOrEqual(shut.wide);
          expect(part.width).toBeGreaterThan(0);
        }
        expect(apart(shut.title, shut.open)).toBe(true);
        expect(apart(shut.open, shut.cal)).toBe(true);
        expect(apart(shut.title, shut.cal)).toBe(true);
        expect(shut.title.right).toBeLessThanOrEqual(shut.open.left);
        expect(shut.open.right).toBeLessThanOrEqual(shut.cal.left);
        // The title is not cut: it stands on one line with all its width.
        expect(await page.locator(".page-head h1").evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height < 50)).toBe(true);
        // A finger has room on the magnifier.
        expect(shut.open.width).toBeGreaterThanOrEqual(40);
        expect(shut.open.height).toBeGreaterThanOrEqual(40);
        expect(shut.over).toBe(false);
        // The magnifier is what a finger meets there: nothing lies over it.
        await opener(page).tap();
        await expect(box(page)).toBeFocused();
        const opened = await laid();
        expect(opened.box.left).toBeGreaterThanOrEqual(0);
        expect(opened.box.right).toBeLessThanOrEqual(opened.wide);
        expect(opened.box.top).toBeGreaterThanOrEqual(0);
        expect(opened.box.height).toBeGreaterThanOrEqual(44);
        expect(opened.box.bottom).toBeLessThanOrEqual(opened.bar.top);
        expect(opened.over).toBe(false);
        // The head is as it was: the box did not push the title or the month about.
        expect(opened.title).toEqual(shut.title);
        expect(opened.cal).toEqual(shut.cal);
        expect(opened.open).toEqual(shut.open);
        // The way into the calendar still leads there.
        await page.locator(".today-cal").tap();
        await expect(page).toHaveURL(/\/calendar/);
      });
    }

    test("the list moved far down with the box open: the box stays at the top of the screen, whole, and what is typed there sifts the list", async ({ page, request }) => {
      await seed(request);
      await closeInstallCard(page);
      await signIn(page);
      await open(page);
      await page.evaluate(() => window.scrollTo(0, 600));
      await expect.poll(() => scrollY(page)).toBe(600);
      const at = await box(page).evaluate((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { top: b.top, bottom: b.bottom, met: hit === el };
      });
      expect(at.top).toBeGreaterThanOrEqual(0);
      expect(at.top).toBeLessThan(20);
      expect(at.met).toBe(true);
      await box(page).fill("周会");
      await expect(shown(page)).toHaveCount(1);
      await expect(row(page, "s_meet")).toBeInViewport();
    });
  });
}

test.describe("web#247 on a phone, 390×844: an item opened and come back from (gate 4)", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone takes Today off the page for an item"));

  const far = async (page: Page) => {
    await open(page);
    await box(page).fill("example");
    await expect(shown(page)).toHaveCount(11);
    // The keyboard is put away, as a finger on the list does, and the list is moved until the ninth card is in the middle.
    await box(page).blur();
    const y = Math.round((await row(page, "s_week").evaluate((el) => el.getBoundingClientRect().top)) + (await scrollY(page)) - 300);
    expect(y).toBeGreaterThan(300);
    await page.evaluate((to) => new Promise<void>((done) => {
      window.addEventListener("scroll", () => done(), { once: true });
      window.scrollTo(0, to);
    }), y);
    const top = await row(page, "s_week").evaluate((el) => el.getBoundingClientRect().top);
    await stamp(page);
    await pressCard(page, row(page, "s_week").locator("a"));
    await expect(page).toHaveURL(/\/item\/s_week$/);
    await expect(page.locator(".page.today")).toHaveCount(0);
    return top;
  };
  const asItWas = async (page: Page, top: number) => {
    await expect(page).toHaveURL(/\/$/);
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toHaveValue("example");
    await expect(opener(page)).toHaveAttribute("aria-expanded", "true");
    await expect(shown(page)).toHaveCount(11);
    expect(await shownIds(page)).toEqual(WITH_SITE);
    await expect(head(page)).toHaveText("筛出 11 条 · 共 12 条");
    await expect.poll(async () => Math.abs((await row(page, "s_week").evaluate((el) => el.getBoundingClientRect().top)) - top)).toBeLessThanOrEqual(1);
    // The keyboard is not raised by the coming back: the box has the words and not the keyboard.
    await expect(box(page)).not.toBeFocused();
    expect(await stamped(page)).toBe(true);
  };

  test("a card of the sifted list opened, the browser's back: the box is open with the same words, the list is sifted by them, and the card is on the screen where it was", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    const top = await far(page);
    await page.goBack();
    await asItWas(page, top);
    // Emptied after the coming back, the list is whole.
    await page.getByTestId("today-search-clear").click();
    await expect(shown(page)).toHaveCount(12);
  });

  test("the same by the item's own way back", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    const top = await far(page);
    await page.locator(".item-top .back, a.back").first().click();
    await asItWas(page, top);
  });

  test("Today entered anew from the bar has no search open and its list is whole; the browser's back to the Today before it finds its words again", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await far(page);
    await page.locator('.nav a[data-entry="today"]').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(12);
    await expect(box(page)).toBeHidden();
    await expect(opener(page)).toHaveAttribute("aria-expanded", "false");
    await expect(shown(page)).toHaveCount(12);
    await expect(head(page)).toHaveText("新的在前 · 还有 9 条");
    await page.goBack();
    await expect(page).toHaveURL(/\/item\/s_week$/);
    await page.goBack();
    await expect(box(page)).toHaveValue("example");
    await expect(shown(page)).toHaveCount(11);
  });

  test("the phone keyboard's “search” key sends nothing and goes nowhere: it puts the keyboard away, and the words and the sifted list stay", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    await expect(box(page)).toHaveAttribute("enterkeyhint", "search");
    await box(page).fill("example");
    await expect(shown(page)).toHaveCount(11);
    await stamp(page);
    await page.keyboard.press("Enter");
    await expect(box(page)).not.toBeFocused();
    await expect(box(page)).toHaveValue("example");
    await expect(shown(page)).toHaveCount(11);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/");
    expect(await stamped(page)).toBe(true);
  });
});

// The receipt from a real Galaxy S23 on v1.35.0 (web#247 c7559677437): with the keyboard up and words in the box, a
// finger dragged up the cards moved the part of the page the screen shows (281px) while the page itself stayed, and the
// box, which sticks to the top of the page, went off the top of the screen. The mending is KE v2 cto's (c7560003974,
// which corrects c7559812955): a finger that comes down while the keyboard is up does not move the page, from its first
// move until it is lifted, and its drag puts the keyboard away; the box, its words and the list stay. The next drag
// moves the page, and the box sticks: the road the receipt found whole.
// KE v2 用户体验's re-check (c7560061504), by its numbers, named in the titles: ① the drag puts the keyboard away and
// the words and the cards stay; ② the box is at the top of the screen through the whole drag, and the next drag moves
// the list at once; ③ pressed again, the box has the keyboard and the words; ④ a drag inside the box leaves the
// keyboard; ⑤ a drag that starts on a card does not open the card.
// No keyboard comes up in these browsers. "The keyboard is up" is put on: the screen's own measure
// (`visualViewport`) is replaced by one 300px shorter, which is what the page goes by. Who has the keyboard is
// `document.activeElement`. The drags are fingers through the browser's own touch input, which do move the page
// when nothing stops them (the last case on a phone shows it). The real phone is the gate that counts.
test.describe("web#247: a finger dragged while the keyboard is up puts the keyboard away and does not move the page (the S23 receipt, row 2)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  type Point = { x: number; y: number };
  /** A finger put down at `from`, moved to `to` in steps, and held there: lifted by the `lift` it gives back. */
  async function drag(page: Page, from: Point, to: Point, steps = 10) {
    const cdp = await page.context().newCDPSession(page);
    const at = (i: number) => [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let i = 1; i <= steps; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i) });
    return async () => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    };
  }
  const middle = async (page: Page, id: string): Promise<Point> => {
    const b = (await row(page, id).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  /**
   * A keyboard 300px tall is up, as the page can tell: the screen shows 300px less than the page is tall. With a
   * `scale` that is not 1 the same 300px are a page zoomed in, and no keyboard.
   */
  const keyboardUp = (page: Page, scale = 1) =>
    page.evaluate((scale) => {
      const real = window.visualViewport!;
      const fake = Object.assign(new EventTarget(), { width: real.width, height: real.height - 300, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale });
      Object.defineProperty(window, "visualViewport", { configurable: true, value: fake });
    }, scale);
  /**
   * From the page's first script on: every listener for a finger that is on the page itself (`document`), as it is
   * put there and taken off. `touchListeners` gives those there now.
   */
  const countTouchListeners = (page: Page) =>
    page.addInitScript(() => {
      type On = { type: string; listener: unknown; capture: boolean; passive: boolean | undefined };
      const on: On[] = ((window as unknown as { web247on: On[] }).web247on = []);
      const captureOf = (o: unknown) => (typeof o === "boolean" ? o : !!(o as AddEventListenerOptions | undefined)?.capture);
      const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
      document.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
        const capture = captureOf(o);
        if (type.startsWith("touch") && !on.some((l) => l.type === type && l.listener === listener && l.capture === capture))
          on.push({ type, listener, capture, passive: typeof o === "object" ? o.passive : undefined });
        add(type, listener, o);
      };
      document.removeEventListener = (type: string, listener: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
        const i = on.findIndex((l) => l.type === type && l.listener === listener && l.capture === captureOf(o));
        if (i >= 0) on.splice(i, 1);
        remove(type, listener, o);
      };
    });
  const touchListeners = (page: Page) =>
    page.evaluate(() => (window as unknown as { web247on: { type: string; passive: boolean | undefined }[] }).web247on.map((l) => `${l.type}${l.passive === false ? " (not passive)" : ""}`).sort());
  /** From now on, at every frame: where the box's top is on the screen, and how far the page has moved. */
  const watch = (page: Page) =>
    page.evaluate(() => {
      const seen = ((window as unknown as { web247seen: { tops: number[]; moved: number[] } }).web247seen = { tops: [] as number[], moved: [] as number[] });
      const form = document.getElementById("today-search")!;
      const frame = () => {
        seen.tops.push(form.getBoundingClientRect().top - (window.visualViewport?.offsetTop ?? 0));
        seen.moved.push(window.scrollY);
        requestAnimationFrame(frame);
      };
      frame();
    });
  const seen = (page: Page) => page.evaluate(() => (window as unknown as { web247seen: { tops: number[]; moved: number[] } }).web247seen);
  /** Words in the box, the box holding the keyboard, eleven of twelve cards. */
  async function sifted(page: Page, request: APIRequestContext) {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    await box(page).fill("example");
    await expect(shown(page)).toHaveCount(11);
    await expect(box(page)).toBeFocused();
    await stamp(page);
  }
  /** Today, sifted as it was, and not the page of an item; nothing was loaded again. */
  const asSifted = async (page: Page) => {
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toHaveValue("example");
    await expect(shown(page)).toHaveCount(11);
    expect(await shownIds(page)).toEqual(WITH_SITE);
    await expect(head(page)).toHaveText("筛出 11 条 · 共 12 条");
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.locator(".page.today")).toHaveCount(1);
    expect(await stamped(page)).toBe(true);
  };
  /** The page has stopped moving: a finger lifted from a quick drag leaves it going for a moment. */
  const settled = async (page: Page) => {
    let last = -1;
    await expect.poll(async () => {
      const was = last;
      last = await scrollY(page);
      return last === was;
    }, { intervals: [150] }).toBe(true);
  };
  /** The box is whole at the top of the screen, and it is what a finger meets there. */
  const atTop = async (page: Page) => {
    const at = await box(page).evaluate((el) => {
      const b = el.getBoundingClientRect();
      return { top: b.top, met: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === el };
    });
    expect(at.top).toBeGreaterThanOrEqual(0);
    expect(at.top).toBeLessThan(20);
    expect(at.met).toBe(true);
  };

  test.describe("on a phone", () => {
    test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a finger"));

    test("①②③ words in the box, the keyboard up, a finger dragged up the cards: the keyboard is put away during the drag, the page has not moved at any frame and the box is where it was, with its words and the same cards; the next drag moves the list at once and the box is whole at the top of the screen; the box pressed again has the keyboard and the words", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      await watch(page);
      // Where the box lies under the page's head before any finger.
      const top = (await seen(page)).tops[0];
      expect(top).toBeGreaterThan(60);
      const from = await middle(page, "s_os");
      const lift = await drag(page, from, { x: from.x, y: from.y - 320 }, 16);
      // Put away during the drag itself, not when the finger is lifted.
      await expect(box(page)).not.toBeFocused();
      // The drag went on for 300px after the keyboard was put away (its first 10px): the page is held to the end.
      await lift();
      // Nothing goes on moving once the finger is lifted either.
      await page.waitForTimeout(400);
      const held = await seen(page);
      expect(held.tops.length).toBeGreaterThan(10);
      expect(Math.max(...held.moved)).toBe(0);
      expect(Math.min(...held.tops)).toBe(top);
      expect(Math.max(...held.tops)).toBe(top);
      await asSifted(page);
      // The next drag: the list goes with the finger at once, and the box sticks.
      const next = await drag(page, from, { x: from.x, y: from.y - 320 }, 16);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
      await next();
      await settled(page);
      await asSifted(page);
      await atTop(page);
      // The box was on the screen at every frame from the first finger down until now.
      const all = await seen(page);
      expect(Math.min(...all.tops)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...all.tops)).toBe(top);
      // Pressed again, the box has the keyboard, and the words are there.
      await box(page).tap();
      await expect(box(page)).toBeFocused();
      await asSifted(page);
    });

    test("⑤ a finger that comes down on a card and drags only puts the keyboard away: the card is not opened and the page does not move, sideways or up", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      // Sideways and short: the card is not swiped away, so only the drag itself is there.
      let from = await middle(page, "s_eink");
      let lift = await drag(page, from, { x: from.x + 40, y: from.y });
      await expect(box(page)).not.toBeFocused();
      await lift();
      await asSifted(page);
      expect(await scrollY(page)).toBe(0);
      // And up.
      await box(page).tap();
      await expect(box(page)).toBeFocused();
      from = await middle(page, "s_llm");
      lift = await drag(page, from, { x: from.x, y: from.y - 200 });
      await expect(box(page)).not.toBeFocused();
      await lift();
      // Nothing opens a moment later either.
      await page.waitForTimeout(400);
      await asSifted(page);
      expect(await scrollY(page)).toBe(0);
    });

    // These browsers give no click to a finger that went past their own measure of a drag, so the case above holds
    // there without the hook's hand on the click. A browser that decides a press its own way may give one; the
    // touches here are made in the page, with that click after them. (Made in the page they move no page: this case
    // is about the click alone.)
    test("⑤ a browser that still gives a click to the finger that dragged: the click opens nothing; the next press, a press of its own, opens the card", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      await row(page, "s_eink").locator("a.tcard").evaluate((card) => {
        const b = card.getBoundingClientRect();
        const touch = (type: string, dy: number, lifted = false) => {
          const t = new Touch({ identifier: 1, target: card, clientX: b.left + 30, clientY: b.top + 20 + dy });
          card.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: lifted ? [] : [t], changedTouches: [t] }));
        };
        touch("touchstart", 0);
        touch("touchmove", -14);
        touch("touchend", -14, true);
        (card as HTMLElement).click();
      });
      await expect(box(page)).not.toBeFocused();
      await page.waitForTimeout(300);
      await asSifted(page);
      await row(page, "s_eink").locator("a.tcard").tap();
      // On a phone the card brings the item's sheet up over the list (web#284).
      await expect(page).toHaveURL(/\/\?item=s_eink$/);
      await expect(page.getByTestId("item-sheet")).toBeVisible();
    });

    // Ke 复核's finding on this fix's first head (web#259 c7561240530): the hold on the click outlived the finger it
    // was for, and the press after a drag, within a second, did nothing. The drag here is a real finger, which these
    // browsers give no click, so nothing has used the hold up before the press comes.
    test("⑤ the press straight after a drag is a press of its own: a finger dragged up a card puts the keyboard away, and another card pressed the moment it lifts opens its item", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      const from = await middle(page, "s_llm");
      const lift = await drag(page, from, { x: from.x, y: from.y - 120 });
      await expect(box(page)).not.toBeFocused();
      const card = row(page, "s_eink").locator("a.tcard");
      await lift();
      await card.tap();
      // On a phone the card brings the item's sheet up over the list (web#284).
      await expect(page).toHaveURL(/\/\?item=s_eink$/);
      await expect(page.getByTestId("item-sheet")).toBeVisible();
      // And the card the finger dragged on was not opened on the way.
      await page.goBack();
      await asSifted(page);
    });

    test("⑤ the cross pressed the moment a dragging finger lifts empties the box", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      const from = await middle(page, "s_llm");
      const lift = await drag(page, from, { x: from.x, y: from.y - 120 });
      await expect(box(page)).not.toBeFocused();
      const cross = page.getByTestId("today-search-clear");
      await lift();
      await cross.tap();
      await expect(box(page)).toHaveValue("");
      await expect(shown(page)).toHaveCount(12);
      expect(new URL(page.url()).pathname).toBe("/");
    });

    // The listener that can stop the page makes every move of a finger wait for it, so it is there only while it
    // may be needed (Ke 复核's way of counting, web#259 c7561240530, 5).
    test("the page has a listener for a finger only while the box has the keyboard, and until a finger then down is lifted: none before the box is opened, one that can stop the page once it has the focus and through a drag that has put the keyboard away, none once that finger lifts, none on an item's page", async ({ page, request }) => {
      await countTouchListeners(page);
      await seed(request);
      await closeInstallCard(page);
      await signIn(page);
      await expect(rows(page)).toHaveCount(ITEMS.length);
      expect(await touchListeners(page)).toEqual([]);
      await open(page);
      await box(page).fill("example");
      await expect(box(page)).toBeFocused();
      const held = ["touchcancel", "touchend", "touchmove (not passive)", "touchstart"];
      expect(await touchListeners(page)).toEqual(held);
      // The keyboard put away with no finger dragging (the keyboard's own "search" key): nothing is left.
      await box(page).press("Enter");
      await expect(box(page)).not.toBeFocused();
      expect(await touchListeners(page)).toEqual([]);
      await box(page).tap();
      await expect(box(page)).toBeFocused();
      expect(await touchListeners(page)).toEqual(held);
      await keyboardUp(page);
      const from = await middle(page, "s_llm");
      const lift = await drag(page, from, { x: from.x, y: from.y - 120 });
      await expect(box(page)).not.toBeFocused();
      // The finger is still down: the page is still held for it.
      expect(await touchListeners(page)).toEqual(held);
      await lift();
      // The one that can stop the page is gone with the finger; the watch for that finger's click goes a moment later.
      await expect.poll(async () => (await touchListeners(page)).filter((l) => l.startsWith("touchmove"))).toEqual([]);
      await expect.poll(() => touchListeners(page)).toEqual([]);
      await pressCard(page, row(page, "s_eink").locator("a.tcard"), "tap");
      await expect(page).toHaveURL(/\/item\/s_eink$/);
      expect(await touchListeners(page)).toEqual([]);
    });

    // Zoomed in, the screen shows less than the page is tall with no keyboard at all: nothing is to be held.
    test("a page zoomed in (the screen shows 300px less than the page, at twice the size) is not a keyboard: a drag with the focus in the box moves the list at once and leaves the focus where it is", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page, 2);
      const from = await middle(page, "s_os");
      const lift = await drag(page, from, { x: from.x, y: from.y - 320 }, 16);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
      await lift();
      await settled(page);
      await expect(box(page)).toBeFocused();
      await asSifted(page);
    });

    test("④ a drag that starts in the box leaves the keyboard in it and does not move the page: along the words, up off the box, down over the cards, and from the cross", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      const b = (await box(page).boundingBox())!;
      const inBox = { x: b.x + 60, y: b.y + b.height / 2 };
      await (await drag(page, inBox, { x: inBox.x + 120, y: inBox.y }))();
      await expect(box(page)).toBeFocused();
      // Up: the way a finger moves the list. The page is held.
      await (await drag(page, inBox, { x: inBox.x, y: inBox.y - 110 }))();
      await page.waitForTimeout(300);
      expect(await scrollY(page)).toBe(0);
      await expect(box(page)).toBeFocused();
      await (await drag(page, inBox, { x: inBox.x, y: inBox.y + 300 }))();
      await expect(box(page)).toBeFocused();
      const c = (await page.getByTestId("today-search-clear").boundingBox())!;
      await (await drag(page, { x: c.x + c.width / 2, y: c.y + c.height / 2 }, { x: c.x + c.width / 2, y: c.y + c.height / 2 + 200 }))();
      await expect(box(page)).toBeFocused();
      expect(await scrollY(page)).toBe(0);
      await asSifted(page);
    });

    test("a card swiped sideways with the keyboard up is handled as ever (left: not interested; right: the deep-dive queue), and the keyboard is put away", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      await swipe(page, 'li.today-row[data-item="s_os"] .swipe-top', -160);
      await expect(row(page, "s_os")).toHaveAttribute("data-mark", "not_interested");
      await expect(box(page)).not.toBeFocused();
      await box(page).tap();
      await expect(box(page)).toBeFocused();
      await swipe(page, 'li.today-row[data-item="s_llm"] .swipe-top', 160);
      await expect(row(page, "s_llm")).toHaveAttribute("data-mark", "queued");
      await expect(box(page)).not.toBeFocused();
      await expect(box(page)).toHaveValue("example");
      await expect(shown(page)).toHaveCount(11);
      await expect(page).toHaveURL(/\/$/);
    });

    test("a card only pressed, not dragged, with the keyboard up, opens its item as before, and coming back finds the words", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      await row(page, "s_eink").locator("a.tcard").tap();
      // On a phone the card brings the item's sheet up over the list (web#284).
      await expect(page).toHaveURL(/\/\?item=s_eink$/);
      await expect(page.getByTestId("item-sheet")).toBeVisible();
      await page.goBack();
      await expect(box(page)).toHaveValue("example");
      await expect(shown(page)).toHaveCount(11);
    });

    // These browsers tell the page of no move at all until the finger has gone past their own measure of a drag, so
    // the touches are made in the page: the case is about the hook's own measure (10px).
    test("a finger that trembles (6px) is not dragging: the keyboard stays in the box; gone on to 14px, it is put away", async ({ page, request }) => {
      await sifted(page, request);
      await keyboardUp(page);
      const touch = (type: string, dy: number) =>
        row(page, "s_last").locator("a.tcard").evaluate((card, [type, dy]) => {
          const b = card.getBoundingClientRect();
          const t = new Touch({ identifier: 1, target: card, clientX: b.left + 30, clientY: b.top + 20 + (dy as number) });
          card.dispatchEvent(new TouchEvent(type as string, { bubbles: true, cancelable: true, touches: [t], changedTouches: [t] }));
        }, [type, dy] as const);
      await touch("touchstart", 0);
      await touch("touchmove", -6);
      await expect(box(page)).toBeFocused();
      await touch("touchmove", -14);
      await expect(box(page)).not.toBeFocused();
      await asSifted(page);
    });

    test("the keyboard taken down with the focus left in the box (Android's “back”): the first drag moves the list at once and the box sticks; nothing is held", async ({ page, request }) => {
      await sifted(page, request);
      const from = await middle(page, "s_os");
      const lift = await drag(page, from, { x: from.x, y: from.y - 320 }, 16);
      await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
      await lift();
      await settled(page);
      await asSifted(page);
      await atTop(page);
    });
  });

  test("on a wide screen, the list moved by the wheel leaves the keyboard in the box: typing goes on", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a wheel");
    await sifted(page, request);
    const at = await middle(page, "s_os");
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => scrollY(page)).toBeGreaterThan(100);
    await expect(box(page)).toBeFocused();
    await page.keyboard.press("PageDown");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type(".org");
    await expect(box(page)).toHaveValue("example.org");
  });

  // KE v2 用户体验's second owed thing (web#247 c7559317526), measured as Ke 复核 did (web#256 c7550817639, 2): the
  // button is round, so what is asked is 40px through its middle both ways, and that a finger there meets it.
  test("the cross that empties the box takes a finger: 40px across and 40px down through its middle, with nothing over it, and pressed 1px inside each edge it empties the box", async ({ page, request }) => {
    await seed(request);
    await closeInstallCard(page);
    await signIn(page);
    await open(page);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      await box(page).fill("example");
      await expect(shown(page)).toHaveCount(11);
      const cross = page.getByTestId("today-search-clear");
      const b = (await cross.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(40);
      expect(b.height).toBeGreaterThanOrEqual(40);
      const met = await cross.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const mine = (x: number, y: number) => el.contains(document.elementFromPoint(x, y));
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let across = 0, down = 0;
        for (let i = 0; i < 40; i++) {
          if (mine(cx - 20 + i + 0.5, cy)) across++;
          if (mine(cx, cy - 20 + i + 0.5)) down++;
        }
        return { across, down };
      });
      expect(met).toEqual({ across: 40, down: 40 });
      // 1px inside the left, right, top and bottom edge in turn.
      await page.mouse.click(b.x + b.width / 2 + dx * (b.width / 2 - 1), b.y + b.height / 2 + dy * (b.height / 2 - 1));
      await expect(box(page)).toHaveValue("");
      await expect(shown(page)).toHaveCount(12);
    }
  });
});
