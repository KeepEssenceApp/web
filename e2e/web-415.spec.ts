// web#415 (the web's step of core#167), two things on the item's page. The words and the look are KE v2 用户体验's
// (web#415 c7786107921).
//
// 1. An item of which nothing was had says why, where the core says why. `Item.unavailable_reason` is one of
//    `video_only`, `app_only`, `login`, `not_found`, on an item with `content_unavailable` only. Each has two sentences:
//    the first stands where the page said "Content could not be fetched" (its own sentence while nobody has analysed
//    the item, the analysis's once it says only that), the second where it said "Some sites only show their content
//    inside their own app…". A value the page does not know, null, or no key at all: both as they always were, to the
//    letter. Today's cards, the daily digest and the notification are not touched.
//
// 2. A link's pictures (`attachment_ids`) stand under its title and above its reading, out of "Original": the cover the
//    core keeps for a post is one of them, and nothing in the contract says which, so the rule is about pictures, not
//    about covers. One row of frames three wide by four high (120 by 160 up to 760 wide, 144 by 192 from 761), the
//    picture cut to its frame. A text's pictures stay inside "Original" (e2e/item-pictures.spec.ts), and a link
//    without pictures is as it was.
//
// The core never says "nothing was had" of an item that has a picture, so a reason and a picture do not come together;
// should they, the page draws both.
//
// Everything here is made up: no post, address or picture of a real person.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, reset, signIn, openOriginal, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const REASONS = ["video_only", "app_only", "login", "not_found"] as const;
type Lang = "zh" | "en";
/** The two sentences the page has said of every such item, as they are on `main` at 302a0ce. Not to be changed by this ticket. */
const AS_BEFORE = {
  said: { zh: "没取到内容", en: "Content could not be fetched" },
  hint: {
    zh: "有些网站的内容只在它自己的应用里、或者通过验证之后才显示，从外面读不到。想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。",
    en: "Some sites only show their content inside their own app or after a check, so it cannot be read from outside. To get an analysis, copy the text there and save it here as text, or save a screenshot.",
  },
} as const;
/** What each reason says: [the first sentence, the second]. 用户体验's words, to the letter. */
const WORDS: Record<(typeof REASONS)[number], Record<Lang, readonly [string, string]>> = {
  video_only: {
    zh: ["这一条是视频，作者几乎没写字，视频本身没读到。", "想要解读的话，在那边截一张屏存进来，或者把你想记的写一句存入。"],
    en: ["This one is a video with almost nothing written beside it, and the video itself couldn’t be read.", "To get an analysis, save a screenshot of it, or save a line about what you want to remember."],
  },
  app_only: {
    zh: ["这一页只在它自己的 App 里打得开，从外面读不到。", "想要解读的话，在那边把正文复制下来当文字存入，或者存一张截图。"],
    en: ["This page only opens inside its own app, so it can’t be read from outside.", "To get an analysis, copy the text there and save it here as text, or save a screenshot."],
  },
  login: {
    zh: ["这个网站要先登录才给看，从外面读不到。", "想要解读的话，登录后把正文复制下来当文字存入，或者存一张截图。"],
    en: ["This site asks for a login before it shows the page, so it can’t be read from outside.", "To get an analysis, log in there, copy the text and save it here as text, or save a screenshot."],
  },
  not_found: {
    zh: ["这一页已经不在了，可能被删了，或者链接失效了。", "你存的链接还留着。记得它讲的是什么，可以写一句存入。"],
    en: ["This page is gone. It may have been deleted, or the link no longer works.", "The link you saved is still here. If you remember what it was about, you can save a line about it."],
  },
};

/** A made-up post of which nothing was had. `said`: the built-in assistant has handed it in as not read (what the core does), or nobody has yet. */
const post = (id: string, more: Record<string, unknown> = {}, said = true) => ({
  id, title: "编的一条帖子", url: "https://posts.example/p/MadeUp0415", age_ms: 3 * 3600e3, content_unavailable: true, analysis: said ? { unavailable: true } : null, ...more,
});
const seed = async (request: APIRequestContext, items: Record<string, unknown>[]) => expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
const give = async (request: APIRequestContext, item_id: string, count: number, missing: number[] = [], sizes?: [number, number][]) =>
  expect((await request.post("/__test/attachments", { data: { item_id, count, missing, sizes } })).ok()).toBe(true);
const hint = (page: Page) => page.getByTestId("unavailable-hint");
const read = (page: Page) => page.locator("section.read");
const top = async (el: Locator) => (await el.first().boundingBox())!.y;
/** The word the ticket keeps off the screen, in either language. */
const noSuchWord = async (page: Page) => {
  const all = await page.locator("body").innerText();
  expect(all).not.toContain("标签");
  expect(all).not.toMatch(/\btags?\b/i);
};

for (const lang of ["zh", "en"] as const) {
  test.describe(`web#415, why nothing was had (${lang})`, () => {
    test.beforeEach(async ({ request }) => {
      if (lang === "en") await reset(request, { account_lang: "en" });
    });

    for (const reason of REASONS) {
      test(`${reason}: the analysis that says only "could not be read" says that reason's first sentence, the second stands under it, and "content could not be fetched" is not said`, async ({ page, request }) => {
        await seed(request, [post(`r_${reason}`, { unavailable_reason: reason })]);
        await signIn(page, `/item/r_${reason}`);
        const said = read(page).locator(".summary");
        await expect(said).toHaveText(WORDS[reason][lang][0]);
        await expect(said).toHaveAttribute("data-reason", reason);
        await expect(hint(page)).toHaveCount(1);
        await expect(hint(page)).toHaveText(WORDS[reason][lang][1]);
        await expect(hint(page)).toHaveAttribute("data-reason", reason);
        // Once each, the first above the second, and who analysed it last.
        const all = await read(page).innerText();
        expect(all.split(WORDS[reason][lang][0]).length - 1).toBe(1);
        expect(all.split(WORDS[reason][lang][1]).length - 1).toBe(1);
        expect(all).not.toContain(AS_BEFORE.said[lang]);
        expect(all).not.toContain(AS_BEFORE.hint[lang]);
        await expect(page.getByTestId("unavailable-said")).toHaveCount(0);
        expect(await top(hint(page))).toBeGreaterThan(await top(said));
        await noSuchWord(page);
      });

      test(`${reason}, nobody has analysed it yet: the page's own sentence is that reason's first, the second stands under it`, async ({ page, request }) => {
        await seed(request, [post(`w_${reason}`, { unavailable_reason: reason }, false)]);
        await signIn(page, `/item/w_${reason}`);
        const said = page.getByTestId("unavailable-said");
        await expect(said).toHaveText(WORDS[reason][lang][0]);
        await expect(said).toHaveAttribute("data-reason", reason);
        await expect(hint(page)).toHaveText(WORDS[reason][lang][1]);
        await expect(hint(page)).toHaveAttribute("data-reason", reason);
        const all = await read(page).innerText();
        expect(all).not.toContain(AS_BEFORE.said[lang]);
        expect(all).not.toContain(AS_BEFORE.hint[lang]);
        expect(await top(hint(page))).toBeGreaterThan(await top(said));
        await noSuchWord(page);
      });
    }

    // The pass line of web#415 (left by Ke 复核 on spec#55): a value the page does not know, or no key, says what is on
    // `main` today, to the letter.
    for (const [name, more] of [
      ["a value the page does not know", { unavailable_reason: "paywall" }],
      ["a known value in another case", { unavailable_reason: "VIDEO_ONLY" }],
      ["an empty value", { unavailable_reason: "" }],
      ["null", { unavailable_reason: null }],
      ["no key at all", {}],
    ] as const) {
      test(`fallback, ${name}: both sentences as they always were, to the letter, and no reason named`, async ({ page, request }) => {
        await seed(request, [post("f_said", more), post("f_waiting", more, false)]);
        await signIn(page, "/item/f_said");
        // The answer the page gets is the one meant: the key as given, or absent.
        const got = await page.evaluate(async () => (await fetch("/v1/items/f_said", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json());
        expect("unavailable_reason" in got).toBe("unavailable_reason" in more);
        if ("unavailable_reason" in more) expect(got.unavailable_reason).toBe(more.unavailable_reason);

        // The analysis says only that it could not be read.
        const said = read(page).locator(".summary");
        await expect(said).toHaveText(AS_BEFORE.said[lang]);
        expect(await said.getAttribute("data-reason")).toBeNull();
        await expect(hint(page)).toHaveCount(1);
        await expect(hint(page)).toHaveText(AS_BEFORE.hint[lang]);
        expect(await hint(page).getAttribute("data-reason")).toBeNull();
        expect(await top(hint(page))).toBeGreaterThan(await top(said));
        const all = await read(page).innerText();
        // None of the reasons' first sentences. (The second of `app_only` is the end of the sentence that was always there.)
        for (const r of REASONS) expect(all).not.toContain(WORDS[r][lang][0]);

        // Nobody has analysed it yet.
        await page.goto("/item/f_waiting");
        const own = page.getByTestId("unavailable-said");
        await expect(own).toHaveText(AS_BEFORE.said[lang]);
        expect(await own.getAttribute("data-reason")).toBeNull();
        await expect(hint(page)).toHaveText(AS_BEFORE.hint[lang]);
        expect(await hint(page).getAttribute("data-reason")).toBeNull();
        expect(await top(hint(page))).toBeGreaterThan(await top(own));
      });
    }

    // The two sentences of a reason are the page's, not the assistant's (用户体验 on PR web#416, c7787174334): under them
    // there is no line that says who analysed it. Without a reason the sentence is the assistant's, and the line stays.
    test("who analysed it: not said under a reason's sentences, which are the page's; said as before without a reason, and when the analysis has something of its own to say", async ({ page, request }) => {
      const signed = { zh: "内置助手 解读", en: "Analysis by Built-in assistant" }[lang];
      const line = (id: string) => page.locator(`[data-open-item="${id}"] section.read`).getByTestId("analysis-signed");
      await seed(request, [
        ...REASONS.map((r) => post(`s_${r}`, { unavailable_reason: r })),
        post("s_unknown", { unavailable_reason: "paywall" }), post("s_case", { unavailable_reason: "VIDEO_ONLY" }), post("s_empty", { unavailable_reason: "" }), post("s_null", { unavailable_reason: null }), post("s_absent"),
        post("s_own", { unavailable_reason: "video_only", analysis: { summary: "编的一句概述。" } }),
      ]);
      await signIn(page, "/item/s_video_only");
      for (const r of REASONS) {
        await page.goto(`/item/s_${r}`);
        await expect(read(page).locator(".summary")).toHaveText(WORDS[r][lang][0]);
        await expect(line(`s_${r}`)).toHaveCount(0);
        expect(await read(page).innerText()).not.toContain(signed);
        // The second sentence is the last thing the reading says.
        expect((await read(page).innerText()).trim().endsWith(WORDS[r][lang][1])).toBe(true);
      }
      for (const id of ["s_unknown", "s_case", "s_empty", "s_null", "s_absent"]) {
        await page.goto(`/item/${id}`);
        await expect(read(page).locator(".summary")).toHaveText(AS_BEFORE.said[lang]);
        await expect(line(id)).toHaveText(signed);
        expect(await top(line(id))).toBeGreaterThan(await top(hint(page)));
        expect((await read(page).innerText()).trim().endsWith(signed)).toBe(true);
      }
      // A reason on an item whose analysis says something of its own (the core does not send the two): the analysis is the
      // assistant's and is shown as it is, with its line.
      await page.goto("/item/s_own");
      await expect(read(page).locator(".summary")).toHaveText("编的一句概述。");
      await expect(line("s_own")).toHaveText(signed);
    });

    // web#421 (用户体验 on PR web#416, c7795569129, seen on a real phone): under a reason's two sentences the page went on
    // to say "what is said in the video could not be fetched", the sentence of `video_state` "unavailable". That is the
    // same thing a third time, and of an address that may be no video at all. With a reason the page knows, that one
    // sentence is not said; the sentences of the other states, and that sentence without a reason, are as they were.
    const VIDEO = {
      unavailable: { zh: "视频里的话没取到。", en: "What is said in the video could not be fetched." },
      no_speech: { zh: "视频里没有识别出话语。", en: "No speech was recognized in the video." },
      too_long: { zh: "视频太长（超过 15 分钟），没读。", en: "The video is too long (over 15 minutes) and was not read." },
      reading: { zh: "正在读视频里的话，读好了会接着解读。", en: "Reading what is said in the video. The analysis follows when it is done." },
    } as const;
    const videoLine = (page: Page) => page.getByTestId("video-state");

    test("web#421, a reason and a video that could not be fetched: the two sentences of the reason, and \"what is said in the video could not be fetched\" is not said under them", async ({ page, request }) => {
      await seed(request, REASONS.flatMap((r) => [
        post(`v_${r}`, { unavailable_reason: r, video_state: "unavailable" }),
        post(`vw_${r}`, { unavailable_reason: r, video_state: "unavailable" }, false),
      ]));
      await signIn(page, "/item/v_app_only");
      for (const r of REASONS) {
        // The assistant has handed it in as not read (what the core does).
        await page.goto(`/item/v_${r}`);
        await expect(read(page).locator(".summary")).toHaveText(WORDS[r][lang][0]);
        await expect(hint(page)).toHaveText(WORDS[r][lang][1]);
        await expect(videoLine(page)).toHaveCount(0);
        expect(await page.locator("body").innerText()).not.toContain(VIDEO.unavailable[lang]);
        // The second sentence is still the last thing the reading says.
        expect((await read(page).innerText()).trim().endsWith(WORDS[r][lang][1])).toBe(true);
        // The answer the page got does say the video could not be fetched: it is the page that leaves the sentence out.
        const got = await page.evaluate(async (id) => (await fetch(`/v1/items/${id}`, { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json(), `v_${r}`);
        expect(got.video_state).toBe("unavailable");
        expect(got.unavailable_reason).toBe(r);

        // Nobody has analysed it yet.
        await page.goto(`/item/vw_${r}`);
        await expect(page.getByTestId("unavailable-said")).toHaveText(WORDS[r][lang][0]);
        await expect(hint(page)).toHaveText(WORDS[r][lang][1]);
        await expect(videoLine(page)).toHaveCount(0);
        expect(await page.locator("body").innerText()).not.toContain(VIDEO.unavailable[lang]);
      }
    });

    test("web#421, no reason and a video that could not be fetched: \"what is said in the video could not be fetched\" is said as before, once, under the two sentences that were always there", async ({ page, request }) => {
      const without = [
        ["u_unknown", { unavailable_reason: "paywall" }],
        ["u_case", { unavailable_reason: "APP_ONLY" }],
        ["u_empty", { unavailable_reason: "" }],
        ["u_null", { unavailable_reason: null }],
        ["u_absent", {}],
      ] as const;
      await seed(request, [
        ...without.flatMap(([id, more]) => [post(id, { ...more, video_state: "unavailable" }), post(`${id}_w`, { ...more, video_state: "unavailable" }, false)]),
        // Content that was had, and only the video's words were not: no reason is taken from the key, and the sentence stays.
        post("u_had", { content_unavailable: false, unavailable_reason: "app_only", video_state: "unavailable", analysis: { summary: "编的一句概述。" } }),
      ]);
      await signIn(page, "/item/u_absent");
      for (const [id] of without) {
        await page.goto(`/item/${id}`);
        await expect(read(page).locator(".summary")).toHaveText(AS_BEFORE.said[lang]);
        await expect(hint(page)).toHaveText(AS_BEFORE.hint[lang]);
        await expect(videoLine(page)).toHaveCount(1);
        await expect(videoLine(page)).toHaveText(VIDEO.unavailable[lang]);
        expect((await page.locator("body").innerText()).split(VIDEO.unavailable[lang]).length - 1).toBe(1);
        expect(await top(videoLine(page))).toBeGreaterThan(await top(hint(page)));

        await page.goto(`/item/${id}_w`);
        await expect(page.getByTestId("unavailable-said")).toHaveText(AS_BEFORE.said[lang]);
        await expect(videoLine(page)).toHaveText(VIDEO.unavailable[lang]);
      }
      await page.goto("/item/u_had");
      await expect(read(page).locator(".summary")).toHaveText("编的一句概述。");
      await expect(videoLine(page)).toHaveText(VIDEO.unavailable[lang]);
    });

    test("web#421, a reason and another state of the video: \"no speech\" and \"too long\" are said as before, and so is \"reading\"", async ({ page, request }) => {
      await seed(request, [
        post("o_no_speech", { unavailable_reason: "video_only", video_state: "no_speech" }),
        post("o_too_long", { unavailable_reason: "app_only", video_state: "too_long" }),
        post("o_reading", { unavailable_reason: "login", video_state: "reading" }, false),
      ]);
      await signIn(page, "/item/o_no_speech");
      await expect(read(page).locator(".summary")).toHaveText(WORDS.video_only[lang][0]);
      await expect(videoLine(page)).toHaveText(VIDEO.no_speech[lang]);
      await page.goto("/item/o_too_long");
      await expect(read(page).locator(".summary")).toHaveText(WORDS.app_only[lang][0]);
      await expect(videoLine(page)).toHaveText(VIDEO.too_long[lang]);
      await page.goto("/item/o_reading");
      await expect(page.getByTestId("video-reading")).toHaveText(VIDEO.reading[lang]);
      await expect(videoLine(page)).toHaveCount(0);
    });

    // web#456: "no reason" is said of the item that is open, so it is looked for in that item (`[data-open-item]`) and
    // not in the whole page. On a wide screen Today's list stands beside the item, and from 21:00 where the account
    // lives its head says why today's daily digest is not there, in a line that carries a `data-reason` of its own
    // (`no_digest_reason`, src/components/TodayLine.tsx): looked for in the whole page, that line made this case red
    // every evening from 21:00 to 24:00 in Shanghai. The case stands at a named minute on either side of that hour
    // (the fake's clock and the browser's), and says what Today's head shows at each, so the hour it is run at changes nothing.
    for (const at of [
      { name: "20:30 where the account lives, before the daily digest is due", now: "2026-12-01T12:30:00.000Z", noDigest: "not_yet_time", line: null },
      { name: "21:30 where the account lives, the daily digest due and not there", now: "2026-12-01T13:30:00.000Z", noDigest: "waiting_for_assistant", line: "waiting_for_assistant" },
    ] as const) {
      test(`an item whose content was had says no reason and no such sentence, whatever the key holds (${at.name})`, async ({ page, request }) => {
        await reset(request, { now: at.now, ...(lang === "en" ? { account_lang: "en" } : {}) });
        await page.clock.setFixedTime(new Date(at.now));
        await seed(request, [post("h_item", { content_unavailable: false, unavailable_reason: "video_only", analysis: { summary: "编的一句概述。" } })]);
        await signIn(page, "/item/h_item");
        const open = page.locator('[data-open-item="h_item"]');
        await expect(open).toHaveCount(1);
        await expect(open.locator("section.read .summary")).toHaveText("编的一句概述。");
        await expect(hint(page)).toHaveCount(0);
        // The clock is where the case put it: the core says of today's daily digest what it says at that minute.
        const status = await page.evaluate(async () => (await fetch("/v1/status", { headers: { Authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json());
        expect(status.no_digest_reason).toBe(at.noDigest);
        // Beside the item, Today's head: its line about the digest is there from 21:00 and carries its own reason; before, there is none.
        const todays = page.getByTestId("today-no-digest");
        if (wide(page) && at.line) {
          await expect(todays).toHaveCount(1);
          await expect(todays).toHaveAttribute("data-reason", at.line);
          await expect(open.locator('[data-testid="today-no-digest"]')).toHaveCount(0);
        } else await expect(todays).toHaveCount(0);
        // The item says no reason: neither it nor anything in it carries one.
        expect(await open.getAttribute("data-reason")).toBeNull();
        await expect(open.locator("[data-reason]")).toHaveCount(0);
        // And nothing else on the page does, but Today's line where it is drawn.
        await expect(page.locator('[data-reason]:not([data-testid="today-no-digest"])')).toHaveCount(0);
      });
    }
  });
}

test.describe("web#415, a link's pictures stand above its reading", () => {
  const ITEM = "c_post";
  const block = (page: Page) => page.locator(`[data-open-item="${ITEM}"]`).getByTestId("item-pictures");
  const frames = (page: Page) => block(page).locator(".item-picture");
  const shown = (page: Page) => block(page).getByTestId("item-picture");
  /** The frame's size at this width: 120 by 160 up to 760 wide, 144 by 192 from 761. */
  const size = (page: Page) => ((page.viewportSize()?.width ?? 0) <= 760 ? { width: 120, height: 160 } : { width: 144, height: 192 });
  const boxes = (page: Page) => frames(page).evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }));
  /** A made-up post that was read by its cover: analysed, with pictures. */
  const withPictures = async (request: APIRequestContext, count: number, missing: number[] = [], sizes?: [number, number][]) => {
    await seed(request, [post(ITEM, { content_unavailable: false, analysis: { summary: "编的一句概述。" } })]);
    await give(request, ITEM, count, missing, sizes);
  };

  test("one tall picture: its frame is under the title and above the reading, three by four, from the left, with a card's corners and line; the picture is cut to it, not stretched; \"Original\" does not hold it again", async ({ page, request, context }) => {
    await withPictures(request, 1, [], [[1080, 2250]]);
    await signIn(page, `/item/${ITEM}`);
    // Without "Original" being opened: it is shut, and the picture is there.
    await expect(page.locator("details.original")).not.toHaveAttribute("open", "");
    await expect(shown(page)).toHaveCount(1);
    await shown(page).locator("img").evaluate((img) => (img as HTMLImageElement).decode());
    const [frame] = await boxes(page);
    expect(frame.width).toBe(size(page).width);
    expect(frame.height).toBe(size(page).height);
    // Under the title, above the reading, from the reading's left edge.
    const title = (await page.locator(`[data-open-item="${ITEM}"] h1`).boundingBox())!, reading = (await read(page).boundingBox())!;
    expect(frame.y).toBeGreaterThanOrEqual(title.y + title.height);
    expect(frame.y + frame.height).toBeLessThanOrEqual(reading.y);
    expect(Math.abs(frame.x - reading.x)).toBeLessThanOrEqual(1);
    // A card's corners and the line "Original" has; the picture fills the frame inside its line and is cut, not pulled.
    const drawn = await shown(page).evaluate((el) => {
      const cs = getComputedStyle(el), img = el.querySelector("img")!, r = img.getBoundingClientRect(), other = getComputedStyle(document.querySelector("details.original")!);
      return { radius: cs.borderTopLeftRadius, card: other.borderTopLeftRadius, line: cs.borderTopWidth, colour: cs.borderTopColor, lineOther: other.borderTopColor, fit: getComputedStyle(img).objectFit, at: getComputedStyle(img).objectPosition, w: r.width, h: r.height, file: [img.naturalWidth, img.naturalHeight] };
    });
    expect(drawn.radius).toBe(drawn.card);
    expect(drawn.line).toBe("1px");
    expect(drawn.colour).toBe(drawn.lineOther);
    expect(drawn.fit).toBe("cover");
    expect(drawn.at).toBe("50% 50%");
    expect([drawn.w, drawn.h]).toEqual([size(page).width - 2, size(page).height - 2]);
    expect(drawn.file).toEqual([1080, 2250]);
    // No word is added for it, and its name is the one a picture always had.
    await expect(shown(page)).toHaveAccessibleName("打开图片");
    expect((await block(page).innerText()).trim()).toBe("");
    // "Original" holds the link and nothing of the pictures.
    await openOriginal(page);
    await expect(page.locator("details.original").getByTestId("item-pictures")).toHaveCount(0);
    await expect(page.locator("details.original img")).toHaveCount(0);
    await expect(page.getByTestId("item-pictures")).toHaveCount(1);
    // A press opens the picture itself.
    const [tab] = await Promise.all([context.waitForEvent("page"), shown(page).click()]);
    await expect.poll(() => tab.url()).toMatch(/^blob:/);
    expect(await tab.evaluate(() => (document.images[0] as HTMLImageElement).decode().then(() => document.images[0].naturalWidth))).toBe(1080);
    await noSuchWord(page);
  });

  test("three pictures: frames of one size in one row, 8 apart, in the core's order, each named by its place", async ({ page, request }) => {
    await withPictures(request, 3);
    await signIn(page, `/item/${ITEM}`);
    await expect(shown(page)).toHaveCount(3);
    const b = await boxes(page);
    for (const f of b) { expect(f.width).toBe(size(page).width); expect(f.height).toBe(size(page).height); expect(f.y).toBe(b[0].y); }
    expect(b[1].x - (b[0].x + b[0].width)).toBe(8);
    expect(b[2].x - (b[1].x + b[1].width)).toBe(8);
    expect(await shown(page).locator("img").evaluateAll((imgs) => imgs.map((img) => new URL((img as HTMLImageElement).src).pathname.split("/")[3]))).toEqual(["as_made_up_1", "as_made_up_2", "as_made_up_3"]);
    for (const n of [1, 2, 3]) await expect(shown(page).nth(n - 1)).toHaveAccessibleName(`打开图片 ${n}`);
  });

  test("nine pictures on a narrow phone: still one row, which is scrolled sideways by itself; the page is no wider than the screen", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await withPictures(request, 9);
    await signIn(page, `/item/${ITEM}`);
    await expect(shown(page)).toHaveCount(9);
    const b = await boxes(page);
    expect(new Set(b.map((f) => f.y)).size).toBe(1);
    for (const f of b) expect([f.width, f.height]).toEqual([120, 160]);
    const row = await block(page).evaluate((ul) => ({ all: ul.scrollWidth, seen: ul.clientWidth, x: getComputedStyle(ul).overflowX }));
    expect(row.all).toBe(9 * 120 + 8 * 8);
    expect(row.seen).toBeLessThan(row.all);
    expect(row.x).toBe("auto");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // The last one is reached by scrolling the row, not the page.
    await shown(page).nth(8).scrollIntoViewIfNeeded();
    await expect(shown(page).nth(8)).toBeInViewport();
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });

  test("a picture that cannot be had: its frame keeps its size and holds the mark of a picture, the others stay", async ({ page, request }) => {
    await withPictures(request, 3, [2]);
    await signIn(page, `/item/${ITEM}`);
    await expect(shown(page)).toHaveCount(2);
    await expect(block(page).getByTestId("item-picture-gone")).toHaveCount(1);
    await expect(block(page).getByTestId("item-picture-gone").locator("svg")).toHaveCount(1);
    expect(await block(page).locator("> li > *").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid))).toEqual(["item-picture", "item-picture-gone", "item-picture"]);
    for (const f of await boxes(page)) expect([f.width, f.height]).toEqual([size(page).width, size(page).height]);
    expect(await page.locator(".said.bad").count()).toBe(0);
  });

  test("the frames are there before the pictures are: the reading stands where it will stand, and does not move when they arrive or when one never does", async ({ page, request }) => {
    await withPictures(request, 2);
    // The answers about the pictures are held back until the test lets them go; the second then fails.
    let letGo!: () => void;
    const held = new Promise<void>((done) => (letGo = done));
    await page.route(/\/v1\/assets\/as_made_up_\d+$/, async (route) => {
      await held;
      if (route.request().url().endsWith("_2")) return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return route.continue();
    });
    await signIn(page, `/item/${ITEM}`);
    await expect(read(page).locator(".summary")).toBeVisible();
    await expect(frames(page)).toHaveCount(2);
    await expect(shown(page)).toHaveCount(0);
    const before = { frames: await boxes(page), reading: (await read(page).boundingBox())!.y };
    for (const f of before.frames) expect([f.width, f.height]).toEqual([size(page).width, size(page).height]);
    letGo();
    await expect(shown(page)).toHaveCount(1);
    await expect(block(page).getByTestId("item-picture-gone")).toHaveCount(1);
    await shown(page).locator("img").evaluate((img) => (img as HTMLImageElement).decode());
    expect(await boxes(page)).toEqual(before.frames);
    expect((await read(page).boundingBox())!.y).toBe(before.reading);
  });

  test("on a 360 by 780 phone, with a picture, the heading of the reading is on the first screen", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await withPictures(request, 1, [], [[1080, 2250]]);
    await signIn(page, `/item/${ITEM}`);
    await expect(shown(page)).toHaveCount(1);
    const heading = (await read(page).locator("h2.label").boundingBox())!;
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(heading.y + heading.height).toBeLessThanOrEqual(780);
    console.log(`web#415 measured: at 360 by 780 the heading of the reading starts at ${Math.round(heading.y)} px and ends at ${Math.round(heading.y + heading.height)} px`);
    await expect(read(page).locator("h2.label")).toBeInViewport({ ratio: 1 });
  });

  test("a link without a picture has no block and no room kept for one: the reading stands right under the title's line, as it did", async ({ page, request }) => {
    await seed(request, [post(ITEM, { content_unavailable: false, analysis: { summary: "编的一句概述。" } })]);
    await signIn(page, `/item/${ITEM}`);
    await expect(read(page).locator(".summary")).toBeVisible();
    await expect(page.getByTestId("item-pictures")).toHaveCount(0);
    // What comes before the reading in the page is the head (and, beside a list on a very wide screen, the column of facts): nothing else.
    expect(await read(page).evaluate((el) => (el.previousElementSibling as HTMLElement).className)).toMatch(/item-head|item-aside/);
  });

  test("a reason and a picture together (the core does not send the two; the page must not break on them): both are drawn", async ({ page, request }) => {
    await seed(request, [post(ITEM, { unavailable_reason: "app_only" })]);
    await give(request, ITEM, 1);
    await signIn(page, `/item/${ITEM}`);
    await expect(hint(page)).toHaveAttribute("data-reason", "app_only");
    await expect(shown(page)).toHaveCount(1);
    expect(await top(read(page))).toBeGreaterThan(await top(shown(page)));
  });
});
