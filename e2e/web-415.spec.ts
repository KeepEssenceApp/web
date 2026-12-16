// web#415 (the web's step of core#167): an item of which nothing was had says why, where the core says why.
//
// `Item.unavailable_reason` is one of `video_only`, `app_only`, `login`, `not_found`, on an item with
// `content_unavailable` only. The item's page says that reason's sentence in the place of the sentence that fits every
// case ("Some sites only show their content inside their own app…"), in Chinese and in English. A value the page does
// not know, null, or no key at all: the sentence as it always was, to the letter.
//
// The words of the four are KE v2 用户体验's. Until they are on web#415, each reason says the old sentence (`WORDS`
// below is then the same eight times): what is held here is which sentence stands for which value (`data-reason`) and
// where. When the words come, `WORDS` gets them and nothing else here changes.
//
// The cover of a post is one of the item's pictures (`attachment_ids`; nothing in the contract says which one), and the
// core never says "nothing was had" of an item that has a picture: so a post with a cover has no reason, and its cover
// is where an item's pictures are (web#268). Should both ever come together, the page draws both.
//
// Everything here is made up: no post, address or picture of a real person.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, openOriginal } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const REASONS = ["video_only", "app_only", "login", "not_found"] as const;
type Lang = "zh" | "en";
/** The sentence the page has said since QA #85, as it is on `main` at 302a0ce. Not to be changed by this ticket. */
const AS_BEFORE = {
  zh: "有些网站的内容只在它自己的应用里、或者通过验证之后才显示，从外面读不到。想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。",
  en: "Some sites only show their content inside their own app or after a check, so it cannot be read from outside. To get an analysis, copy the text there and save it here as text, or save a screenshot.",
} as const;
/** What each reason says. Waiting for 用户体验's words (web#415): until then, the sentence as before. */
const WORDS: Record<(typeof REASONS)[number], Record<Lang, string>> = {
  video_only: AS_BEFORE,
  app_only: AS_BEFORE,
  login: AS_BEFORE,
  not_found: AS_BEFORE,
};
const NOT_HAD = { zh: "没取到内容", en: "Content could not be fetched" } as const;

/** A made-up Channels post of which nothing was had. `said`: the built-in assistant has handed it in as not read (what the core does), or nobody has yet. */
const post = (id: string, more: Record<string, unknown> = {}, said = true) => ({
  id, title: "编的一条视频号帖子", url: id.includes("app_only") ? "https://channels.weixin.qq.com/web/pages/feed?made=up" : "https://weixin.qq.com/sph/MadeUp0415", site: "weixin.qq.com",
  age_ms: 3 * 3600e3, content_unavailable: true, analysis: said ? { unavailable: true } : null, ...more,
});
const seed = async (request: APIRequestContext, items: Record<string, unknown>[]) => expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
const hint = (page: Page) => page.getByTestId("unavailable-hint");
const read = (page: Page) => page.locator("section.read");
const top = async (page: Page, selector: string) => (await read(page).locator(selector).first().boundingBox())!.y;
/** The word the ticket keeps off the screen, in either language. */
const noSuchWord = async (page: Page) => {
  const all = await page.locator("body").innerText();
  expect(all).not.toContain("标签");
  expect(all).not.toMatch(/\btags?\b/i);
};

for (const lang of ["zh", "en"] as const) {
  test.describe(`web#415 (${lang})`, () => {
    test.beforeEach(async ({ request }) => {
      if (lang === "en") await reset(request, { account_lang: "en" });
    });

    for (const reason of REASONS) {
      test(`${reason}: the item's page says that reason's sentence, once, under "content could not be fetched" and above who analysed it`, async ({ page, request }) => {
        await seed(request, [post(`r_${reason}`, { unavailable_reason: reason })]);
        await signIn(page, `/item/r_${reason}`);
        await expect(hint(page)).toHaveCount(1);
        await expect(hint(page)).toHaveAttribute("data-reason", reason);
        await expect(hint(page)).toHaveText(WORDS[reason][lang]);
        // The analysis says that it was not had; the reason follows it; then who analysed it.
        await expect(read(page).locator(".summary")).toHaveText(NOT_HAD[lang]);
        expect(await top(page, '[data-testid="unavailable-hint"]')).toBeGreaterThan(await top(page, ".summary"));
        expect((await read(page).locator("p.quiet.small").last().boundingBox())!.y).toBeGreaterThan(await top(page, '[data-testid="unavailable-hint"]'));
        await noSuchWord(page);
      });
    }

    test("a reason on an item nobody has analysed yet: the same sentence, under the page's own \"content could not be fetched\"", async ({ page, request }) => {
      await seed(request, [post("r_video_only_waiting", { unavailable_reason: "video_only" }, false)]);
      await signIn(page, "/item/r_video_only_waiting");
      await expect(page.getByTestId("unavailable-said")).toHaveText(NOT_HAD[lang]);
      await expect(hint(page)).toHaveAttribute("data-reason", "video_only");
      await expect(hint(page)).toHaveText(WORDS.video_only[lang]);
      expect(await top(page, '[data-testid="unavailable-hint"]')).toBeGreaterThan(await top(page, '[data-testid="unavailable-said"]'));
    });

    // The pass line of web#415 (left by Ke 复核 on spec#55): a value the page does not know, or no key, says the sentence
    // that is on `main` today, to the letter.
    for (const [name, more] of [
      ["a value the page does not know", { unavailable_reason: "paywall" }],
      ["a known value in another case", { unavailable_reason: "VIDEO_ONLY" }],
      ["an empty value", { unavailable_reason: "" }],
      ["null", { unavailable_reason: null }],
      ["no key at all", {}],
    ] as const) {
      test(`fallback, ${name}: the sentence as it always was, to the letter, and no reason named`, async ({ page, request }) => {
        await seed(request, [post("f_item", more)]);
        // The answer the page gets is the one meant: the key as given, or absent.
        await signIn(page, "/item/f_item");
        const got = await page.evaluate(async () => (await fetch("/v1/items/f_item", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json());
        expect("unavailable_reason" in got).toBe("unavailable_reason" in more);
        if ("unavailable_reason" in more) expect(got.unavailable_reason).toBe(more.unavailable_reason);

        await expect(hint(page)).toHaveCount(1);
        await expect(hint(page)).toHaveText(AS_BEFORE[lang]);
        expect(await hint(page).getAttribute("data-reason")).toBeNull();
        await expect(read(page).locator(".summary")).toHaveText(NOT_HAD[lang]);
        expect(await top(page, '[data-testid="unavailable-hint"]')).toBeGreaterThan(await top(page, ".summary"));
      });
    }

    test("an item whose content was had says no reason and no such sentence, whatever the key holds", async ({ page, request }) => {
      await seed(request, [post("h_item", { content_unavailable: false, unavailable_reason: "video_only", analysis: { summary: "编的一句概述。" } })]);
      await signIn(page, "/item/h_item");
      await expect(read(page).locator(".summary")).toHaveText("编的一句概述。");
      await expect(hint(page)).toHaveCount(0);
    });

    test("a post with a cover: the cover is where the item's pictures are, the reading is the analysis, and nothing says \"could not be fetched\"", async ({ page, request }) => {
      await seed(request, [post("c_cover", { content_unavailable: false, analysis: { summary: "编的一句概述。" } })]);
      expect((await request.post("/__test/attachments", { data: { item_id: "c_cover", count: 1 } })).ok()).toBe(true);
      await signIn(page, "/item/c_cover");
      await expect(read(page).locator(".summary")).toHaveText("编的一句概述。");
      await expect(hint(page)).toHaveCount(0);
      await expect(page.getByTestId("unavailable-said")).toHaveCount(0);
      await openOriginal(page);
      const shown = page.locator("details.original").getByTestId("item-picture");
      await expect(shown).toHaveCount(1);
      expect(await shown.locator("img").evaluate((img) => (img as HTMLImageElement).decode().then(() => (img as HTMLImageElement).naturalWidth))).toBe(480);
      await noSuchWord(page);
    });

    test("a reason and a picture together (the core does not send the two; a page must not break on them): both are drawn", async ({ page, request }) => {
      await seed(request, [post("b_both", { unavailable_reason: "app_only" })]);
      expect((await request.post("/__test/attachments", { data: { item_id: "b_both", count: 1 } })).ok()).toBe(true);
      await signIn(page, "/item/b_both");
      await expect(hint(page)).toHaveAttribute("data-reason", "app_only");
      await openOriginal(page);
      await expect(page.locator("details.original").getByTestId("item-picture")).toHaveCount(1);
    });
  });
}
