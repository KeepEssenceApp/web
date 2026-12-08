// web#139 「今天先见」: what was just saved and nobody has analysed yet is the first thing on Today, under the status
// line, so that whoever has just saved sees it without scrolling. More than three: the newest three, and one line that
// holds the others until it is pressed. The row says "received" and where the item is, and names no assistant.
// The words are KE v2 用户体验's (web#139, 2026-12-06); the English is a placeholder until it is settled.
// Synthetic data only: the fake core's `/__test/today-list` makes the list, a save "from elsewhere" is a POST made with
// the page's own credential, and `/__test/triage` and `/__test/analyse` do what the assistants do.
//
// Not covered, and not this page's to change (internal-qa#165, recorded as known for this version): an item saved after
// 21:00 on a day that has no daily digest yet is taken into that digest in the minute its analysis lands, so its row
// leaves the group and no analysis card follows. Acceptance (d) is about every other item.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-list, triage and analyse hooks");

const WORDS = {
  zh: { group: "刚存入的", working: "已收到，正在处理", reading: "已收到，正在解读", more: (n: number) => `还有 ${n} 条在处理`, givenTo: (name: string) => `等 ${name} 解读`, count: /现有/ },
  en: { group: "Just saved", working: "Received, working on it", reading: "Received, reading it", more: (n: number) => `${n} more being worked on`, givenTo: (name: string) => `Waiting for ${name}`, count: /here now/ },
} as const;
type Lang = keyof typeof WORDS;
/** What must not be said in this group or in the item page's line about where the item is. */
const NOT_SAID = /分派|初筛|triage|dispatch/i;

const group = (page: Page) => page.locator('.page.today [data-part="waiting"]');
const rows = (page: Page) => group(page).locator("li.waiting");
const more = (page: Page) => group(page).locator("details.more-waiting");
const cards = (page: Page) => page.locator(".cards .card[data-item]");
const row = (page: Page, id: string) => group(page).locator(`li.waiting[data-item="${id}"]`);

/** A new account in this language whose Today has `analysed` analyses nobody has marked and `waiting` items being read. */
async function list(request: APIRequestContext, lang: Lang, analysed: number, waiting: number) {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  expect((await request.post("/__test/today-list", { data: { analysed, waiting, handled: false } })).ok()).toBe(true);
}
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
/** A link saved from another app with this device's credential: the page is not told. */
async function saveElsewhere(page: Page, request: APIRequestContext, title: string) {
  const headers = { ...(await auth(page)), "Idempotency-Key": `web-139-${Date.now()}-${Math.random()}` };
  const saved = await request.post("/v1/items", { headers, data: { kind: "link", url: `https://example.org/web-139/${encodeURIComponent(title)}`, title } });
  expect(saved.ok()).toBe(true);
  return (await saved.json()).item_id as string;
}
/** The page goes behind another app and comes back, as the browser tells it. */
async function comeBack(page: Page) {
  for (const hidden of [true, false]) {
    await page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }
}
/** A mark a reload of the page would wipe. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { web139: boolean }).web139 = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { web139?: boolean }).web139 === true);
/** The whole of the element is on the screen as the page stands, and it is what a finger would meet at its middle. */
const onScreen = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return false;
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!at && (el === at || el.contains(at) || at.contains(el));
  }, selector);

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`web#139 (${lang})`, () => {
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US", viewport: { width: 390, height: 844 } });

    test(`(a) 390×844, six analyses and one item just saved: the group's name, the item's title and the whole of “${w.working}” are on the screen without scrolling`, async ({ page, request }) => {
      await list(request, lang, 6, 0);
      await signIn(page);
      const title = lang === "zh" ? "刚从别处存进来的一条" : "The one just saved from elsewhere";
      const id = await saveElsewhere(page, request, title);
      // Today opened anew.
      await page.goto("/");
      await expect(cards(page)).toHaveCount(6);
      await expect(group(page).locator("h2")).toHaveText(w.group);
      await expect(group(page).locator("h2")).not.toHaveText(w.count);
      await expect(row(page, id).locator("a.title-clip")).toHaveText(title);
      const line = row(page, id).locator("p.small");
      await expect(line).toContainText(w.working);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      for (const part of ["h2", `li.waiting[data-item="${id}"] a.title-clip`, `li.waiting[data-item="${id}"] p.small`]) {
        expect(await onScreen(page, `.page.today [data-part="waiting"] ${part}`), part).toBe(true);
      }
      // The sentence is whole: the line is not cut and nothing of it is hidden.
      expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight && getComputedStyle(el).textOverflow !== "ellipsis")).toBe(true);
      // The group is the first thing under the page's head: above the analyses.
      const tops = await page.evaluate(() => [document.querySelector('.page.today [data-part="waiting"]')!, document.querySelector(".page.today .cards")!].map((el) => el.getBoundingClientRect().top));
      expect(tops[0]).toBeLessThan(tops[1]);
      expect(await page.locator(".page.today > *").evaluateAll((els) => els.findIndex((el) => el.matches('[data-part="waiting"]')))).toBe(1);
    });

    test("(b) Today is open with nothing waiting, an item is saved from elsewhere, the page comes back to the front: the item is in the group at the top, and the page was not loaded again", async ({ page, request }) => {
      await page.clock.install();
      await list(request, lang, 2, 0);
      await signIn(page);
      await expect(cards(page)).toHaveCount(2);
      await expect(group(page)).toHaveCount(0);
      await page.waitForLoadState("networkidle");
      await mark(page);
      const id = await saveElsewhere(page, request, "saved while the page was behind");
      await comeBack(page);
      await expect(row(page, id)).toBeVisible();
      await expect(rows(page)).toHaveCount(1);
      await expect(group(page).locator("h2")).toHaveText(w.group);
      expect(await page.locator(".page.today > *").evaluateAll((els) => els.findIndex((el) => el.matches('[data-part="waiting"]')))).toBe(1);
      expect(await marked(page)).toBe(true);
    });

    test(`(c) the item goes from saved to triaged: the row says “${w.reading}”, and the assistant's name is nowhere in it`, async ({ page, request }) => {
      await page.clock.install();
      await list(request, lang, 1, 0);
      await signIn(page);
      const id = await saveElsewhere(page, request, "one to be sorted");
      await page.goto("/");
      await expect(row(page, id).locator("p.small")).toContainText(w.working);
      const triaged = await (await request.post("/__test/triage", { data: { item_id: id } })).json();
      const name = triaged.dispatch_to.name as string;
      expect(name.length).toBeGreaterThan(0);
      await mark(page);
      await page.clock.fastForward(15500);
      await expect(row(page, id).locator("p.small")).toContainText(w.reading);
      await expect(row(page, id).locator("p.small")).not.toContainText(w.working);
      expect(await row(page, id).evaluate((el) => el.outerHTML)).not.toContain(name);
      expect(await group(page).evaluate((el) => el.textContent ?? "")).not.toMatch(NOT_SAID);
      expect(await marked(page)).toBe(true);
    });

    test("(d) the analysis lands: the row leaves the group and its analysis card is there, without a reload; with nothing else waiting the whole group is gone", async ({ page, request }) => {
      await page.clock.install();
      await list(request, lang, 1, 2);
      await signIn(page);
      await expect(rows(page)).toHaveCount(2);
      await mark(page);
      expect((await request.post("/__test/analyse", { data: { item_id: "it_w0001" } })).ok()).toBe(true);
      await page.clock.fastForward(15500);
      await expect(row(page, "it_w0001")).toHaveCount(0);
      await expect(page.locator('.cards .card[data-item="it_w0001"]')).toBeVisible();
      await expect(rows(page)).toHaveCount(1);
      await expect(group(page).locator("h2")).toHaveText(w.group);
      expect((await request.post("/__test/analyse", { data: { item_id: "it_w0002" } })).ok()).toBe(true);
      await page.clock.fastForward(15500);
      await expect(page.locator('.cards .card[data-item="it_w0002"]')).toBeVisible();
      await expect(group(page)).toHaveCount(0);
      await expect(page.getByText(w.group, { exact: true })).toHaveCount(0);
      expect(await marked(page)).toBe(true);
    });

    test(`(e) five waiting: the newest three and “${w.more(2)}”; pressed, the other two show, newest first, and the next quiet ask leaves it open. Three waiting: no such line`, async ({ page, request }) => {
      await page.clock.install();
      await list(request, lang, 1, 5);
      await signIn(page);
      await expect(rows(page)).toHaveCount(5);
      // `it_w0001` is the newest (the fake's list hook). Shown: drawn, not held inside the line while it is shut.
      const shown = () => rows(page).evaluateAll((els) => els.filter((el) => el.checkVisibility()).map((el) => el.getAttribute("data-item")));
      expect(await shown()).toEqual(["it_w0001", "it_w0002", "it_w0003"]);
      const summary = more(page).locator("summary");
      await expect(summary).toHaveText(w.more(2));
      await expect(more(page)).not.toHaveAttribute("open", "");
      // The keyboard reaches it, and it says whether it is open.
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(more(page)).toHaveAttribute("open", "");
      expect(await shown()).toEqual(["it_w0001", "it_w0002", "it_w0003", "it_w0004", "it_w0005"]);
      // A quiet ask, an analysis that lands and a coming back draw the list again: the line stays as the reader left it.
      await page.clock.fastForward(15500);
      await page.waitForLoadState("networkidle");
      await expect(more(page)).toHaveAttribute("open", "");
      expect((await request.post("/__test/analyse", { data: { item_id: "it_w0003" } })).ok()).toBe(true);
      await page.clock.fastForward(15500);
      await expect(row(page, "it_w0003")).toHaveCount(0);
      await expect(summary).toHaveText(w.more(1));
      await expect(more(page)).toHaveAttribute("open", "");
      await comeBack(page);
      await page.waitForLoadState("networkidle");
      await expect(more(page)).toHaveAttribute("open", "");
      expect(await shown()).toEqual(["it_w0001", "it_w0002", "it_w0004", "it_w0005"]);
      // A reload of the page shuts it.
      await page.reload();
      await expect(rows(page)).toHaveCount(4);
      await expect(more(page)).not.toHaveAttribute("open", "");
      expect(await shown()).toEqual(["it_w0001", "it_w0002", "it_w0004"]);

      // Exactly three: all of them, and no line.
      expect((await request.post("/__test/analyse", { data: { item_id: "it_w0005" } })).ok()).toBe(true);
      await page.clock.fastForward(15500);
      await expect(rows(page)).toHaveCount(3);
      await expect(more(page)).toHaveCount(0);
    });

    test(`(e) on a phone the line “${w.more(2)}” ends in a mark that points right while shut and down while open, the whole width of the line opens it, and no fact of a row is cut inside`, async ({ page, request }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await list(request, lang, 1, 5);
      await signIn(page);
      await expect(rows(page)).toHaveCount(5);
      const summary = more(page).locator("> summary");
      // The mark is drawn by the page at the end of the line, and the browser's own is not drawn beside it.
      const drawn = () =>
        summary.evaluate((el) => {
          const after = getComputedStyle(el, "::after");
          return { mark: after.content, turned: after.transform !== "none", own: getComputedStyle(el).listStyleType, display: getComputedStyle(el).display };
        });
      expect(await drawn()).toEqual({ mark: '"›"', turned: false, own: "none", display: "flex" });
      // The line is as wide as the group and no lower than a control; a press at either end opens and shuts it.
      const box = (await summary.boundingBox())!;
      const groupBox = (await group(page).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(groupBox.width - 1);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
      await expect(more(page)).toHaveAttribute("open", "");
      await expect.poll(async () => (await drawn()).turned).toBe(true);
      await expect(summary).toHaveText(w.more(2));
      await page.mouse.click(box.x + 6, box.y + box.height / 2);
      await expect(more(page)).not.toHaveAttribute("open", "");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(more(page)).toHaveAttribute("open", "");

      // Every fact of every row (the site, where it is, the days left) is on one line: with no room it goes down whole.
      const facts = await rows(page).locator(".fact").evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) })),
      );
      expect(facts.length).toBeGreaterThanOrEqual(15);
      expect(facts.filter((f) => f.lines !== 1)).toEqual([]);
      // The line still reads as the facts with a dot between them, and nothing runs off the side of the page.
      for (const text of await rows(page).locator("p.facts").allInnerTexts()) expect(text).toMatch(/^\S.* · .*\S$/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test(`(g) the item's page: not sorted yet says “${w.working}”; sorted, it still says which assistant it waits for`, async ({ page, request }) => {
      await reset(request, lang === "en" ? { account_lang: "en" } : {});
      await signIn(page, "/item/it_saved");
      await expect(page.getByTestId("item-stage")).toHaveText(w.working);
      const triaged = await (await request.get("/v1/items/it_triaged", { headers: await auth(page) })).json();
      await page.goto("/item/it_triaged");
      await expect(page.getByTestId("item-stage")).toHaveText(w.givenTo(triaged.dispatch_to.name));
      for (const id of ["it_saved", "it_triaged"]) {
        await page.goto(`/item/${id}`);
        expect(await page.getByTestId("item-stage").innerText()).not.toMatch(NOT_SAID);
      }
    });
  });
}
