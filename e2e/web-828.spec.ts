// web#828 (user experience, web#820 c8186370984; measured by the review, web#820 c8186299998). The question's Delete
// was pressed, the person went elsewhere while the core was deleting the item (another item of the list, the layer
// closed, the browser's Back), and the core then answered that the item is not deleted. What was said was
// "Something went wrong. Try again later.", where nothing told which item, and the question was not there to tell.
// Now the sentence names the item: 「{title}」没删成，请稍后再试。 / Couldn't delete "{title}". Please try again later.
// One line (in English on a phone two, the sentence that follows going under the first), the title cut with an
// ellipsis when it is too long; an item with no title is called what its card calls
// it. The item stays in the list, nobody is taken back to it, nothing is tried again, the keyboard stays where it
// is. Whoever is still on the item, with the question in front of them, is told as before, word for word.
//
// A file of its own with a step in the first leg of `e2e-today`. Chromium; WebKit is read by hand.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

const MIN = 60_000;
const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
const ONE = "第一条：最新存入的";
const LONG = "一条标题很长很长的条目：".repeat(8);
/** A long title in Latin letters, 59 of them with the spaces (web#844): as wide as some twenty-six Chinese characters. */
const LATIN = "How distributed systems fail and what operators learn there";
const three = (first: object = {}) => [
  { id: "v_one", title: ONE, url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1), ...first },
  { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
  { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
];
const zh = (title: string) => `「${title}」没删成，请稍后再试。`;
const en = (title: string) => `Couldn’t delete "${title}". Please try again later.`;
// What the fake core says when it refuses, as the core refuses a device that may not do the thing.
const REFUSED = { zh: "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。", en: "This device isn’t allowed to do that. Try again on a device with Manage permission." };
const AS_BEFORE = { zh: "出错了，请稍后再试。", en: "Something went wrong. Try again later." };
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const said = (page: Page) => page.locator(".said").filter({ visible: true });
const keyboard = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return "body";
    return `${a.tagName.toLowerCase()}${a.dataset.testid ? `[${a.dataset.testid}]` : ""}${a.getAttribute("data-open") ? ` ${a.getAttribute("data-open")}` : ""}`;
  });
const isDelete = (id: string) => (r: { method(): string; url(): string }) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${id}`;
const slide = '[data-testid="slide"]';
const panel = '[data-testid="panel"]';
const outside = (page: Page) => page.getByTestId("slide-scrim").click({ position: { x: 8, y: 300 } });

/** How the delete fails: the core's 500, the core's own refusal with its sentence (a 403), or no answer at all. */
type How = "500" | "refused" | "no answer";
type Start = { width: number; height?: number; items?: object[] | null; lang?: "en"; start: string; open?: string | null; id: string; within: string | null; how?: How };
/** The item is open, the core is slow to delete it and will refuse, and the question's Delete has just been pressed. */
const deleting = async (page: Page, request: APIRequestContext, s: Start) => {
  await reset(request, s.lang ? { account_lang: s.lang } : {});
  if (s.items) expect((await request.post("/__test/today-items", { data: { items: s.items } })).ok()).toBe(true);
  await page.setViewportSize({ width: s.width, height: s.height ?? 860 });
  await signIn(page, s.start);
  await page.waitForLoadState("networkidle");
  if (s.open) await page.locator(s.open).filter({ visible: true }).first().click();
  const within = s.within ? page.locator(s.within) : page.locator("body");
  const title = within.locator(`[data-open-item="${s.id}"] h1`);
  const question = within.getByRole("alertdialog");
  await expect(title).toHaveCount(1);
  const sends: string[] = [];
  page.on("request", (r) => void (isDelete(s.id)(r) && sends.push(r.url())));
  await within.locator("button.btn.quiet.danger").click();
  await expect(question).toHaveCount(1);
  const how = s.how ?? "500";
  let answered: Promise<{ status(): number }>;
  if (how === "no answer") {
    // The core holds the request, and then there is no answer: the connection is closed (the fake's `dropped`;
    // `always`, for the request a browser may send again by itself on another connection).
    expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: `^/v1/items/${s.id}$` } })).ok()).toBe(true);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${s.id}$`, dropped: true, always: true } })).ok()).toBe(true);
    answered = page.waitForEvent("requestfailed", (r) => isDelete(s.id)(r)).then(() => ({ status: () => 0 }));
  } else {
    expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: `^/v1/items/${s.id}$` } })).ok()).toBe(true);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${s.id}$`, refused: how === "refused" } })).ok()).toBe(true);
    answered = page.waitForResponse((r) => isDelete(s.id)(r.request()));
  }
  await question.locator("button").first().click();
  await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
  return { title, question, answered, sends };
};
/** The core has refused: this is said, as something that went wrong, once, and nothing else has happened. */
const told = async (page: Page, answered: Promise<{ status(): number }>, sentence: string, at: string, rest: string, status = 500) => {
  let done = false;
  void answered.then(() => (done = true));
  // Where the keyboard is once the person has arrived: `rest`, which what was opened takes when it has been read.
  // That is waited for, not a stretch of time (web#844), and it has come before the core's answer has.
  await expect.poll(() => keyboard(page)).toBe(rest);
  expect(done).toBe(false);
  expect((await answered).status()).toBe(status);
  await expect(said(page)).toHaveCount(1);
  await expect(said(page)).toHaveText(sentence);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  // The sentence is drawn: two frames on, the place and the keyboard are what they were.
  await page.evaluate(() => new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn()))));
  expect(await here(page)).toBe(at);
  expect(await keyboard(page)).toBe(rest);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
};

test.describe("web#828: not deleted after the person went elsewhere, and the sentence says which item", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the widths are set here");
  });

  for (const lang of ["zh", "en"] as const) {
    test(`(${lang}) beside Today's list, 1280 wide, the second item pressed in the list while the first is being deleted, and the core does not delete it: the second stays in front, the sentence names the first, and the first is in the list still`, async ({ page, request }) => {
      const { answered, sends } = await deleting(page, request, { width: 1280, items: three(), lang: lang === "en" ? "en" : undefined, start: "/", id: "v_one", within: panel });
      await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
      await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
      await told(page, answered, (lang === "en" ? en : zh)(ONE), "/item/v_two", "a /item/v_two");
      await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
      await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(1);
      // Nothing is tried again.
      expect(sends).toHaveLength(1);
    });

    test(`(${lang}) the person stays on the item, with the question in front of them, and the core does not delete it: it is said as before, word for word`, async ({ page, request }) => {
      const { answered, question, title } = await deleting(page, request, { width: 1280, items: three(), lang: lang === "en" ? "en" : undefined, start: "/", id: "v_one", within: panel });
      expect((await answered).status()).toBe(500);
      await expect(said(page)).toHaveText(AS_BEFORE[lang]);
      await expect(question).toHaveCount(1);
      await expect(title).toHaveCount(1);
    });
  }

  test("on a phone, on the item's own page, the browser's Back while the item is being deleted, and the core does not delete it: Today is in front, the sentence names the item, and the item is in the list", async ({ page, request }) => {
    await reset(request);
    expect((await request.post("/__test/today-items", { data: { items: three() } })).ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "/");
    await page.waitForLoadState("networkidle");
    // To the item's page inside the app, so that Back has Today to go to.
    await page.evaluate(() => {
      history.pushState(null, "", "/item/v_one");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await page.locator("button.btn.quiet.danger").click();
    const question = page.getByRole("alertdialog");
    await expect(question).toHaveCount(1);
    expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
    await question.locator("button").first().click();
    await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
    await page.goBack();
    await expect.poll(() => here(page)).toBe("/");
    await told(page, answered, zh(ONE), "/", "body");
    await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(1);
  });

  const LEFT = [
    {
      name: "in the layer over Today, 900 wide, the layer closed by a press beside it",
      s: { width: 900, items: three(), start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide },
      leave: async (page: Page) => {
        await outside(page);
        await expect(page.locator(slide)).toHaveCount(0);
      },
      at: "/", name_: ONE, rest: "a /item/v_one",
    },
    {
      name: "in the layer over Today, 900 wide, the layer closed and the third item's layer opened",
      s: { width: 900, items: three(), start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide },
      leave: async (page: Page) => {
        await outside(page);
        await expect(page.locator(slide)).toHaveCount(0);
        await page.locator('[data-open="/item/v_three"]').filter({ visible: true }).first().click();
        await expect(page.locator('[data-open-item="v_three"] h1')).toHaveCount(1);
      },
      at: "/item/v_three", name_: ONE, rest: "aside[slide]",
    },
    {
      name: "beside the queue, 1280 wide, another entry pressed in the list",
      s: { width: 1280, items: null, start: "/notes/queue?item=it_queued&from=read", id: "it_queued", within: panel },
      leave: (page: Page) => page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click(),
      at: "/notes/queue?read=d3_q1", name_: null, rest: "div[queue-entry]",
    },
    {
      name: "beside the daily digest's rows, 1280 wide, another row pressed",
      s: { width: 1280, items: null, start: "/digest?item=d1_w2", id: "d1_w2", within: panel },
      leave: (page: Page) => page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click().then(() => undefined),
      at: "/digest?item=d1_w1", name_: null, rest: "a /digest?item=d1_w1",
    },
    {
      name: "in the layer over the daily digest, 900 wide, the layer closed by a press beside it",
      s: { width: 900, items: null, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide },
      leave: async (page: Page) => {
        await outside(page);
        await expect(page.locator(slide)).toHaveCount(0);
      },
      at: "/digest", name_: null, rest: "a /digest?item=d1_w2",
    },
  ];
  for (const place of LEFT) {
    test(`${place.name} while the item is being deleted, and the core does not delete it: the sentence names the item, and the person is where they went`, async ({ page, request }) => {
      const { answered, title } = await deleting(page, request, place.s);
      // The title as the page has it, without the mark of its kind that is read out before it.
      const name = place.name_ ?? (await title.evaluate((h) => [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim()));
      expect(name).not.toBe("");
      await place.leave(page);
      await expect.poll(() => here(page)).toBe(place.at);
      await told(page, answered, zh(name), place.at, place.rest);
    });
  }

  /**
   * How the sentence is drawn: its rows, what of the title shows, and where the words around the title are. What
   * is said and read out is the whole sentence; what is cut or put on a second row is how it is drawn.
   */
  const drawn = (page: Page) =>
    said(page).evaluate((box) => {
      const line = box.querySelector<HTMLElement>(".said-line")!;
      const cut = box.querySelector<HTMLElement>(".said-cut")!;
      const rest = box.querySelector<HTMLElement>(".said-rest");
      const texts: Text[] = [];
      for (let w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT), n = w.nextNode(); n; n = w.nextNode()) texts.push(n as Text);
      // The words after the title that stay on the title's row: all of them, or those before the sentence put under it.
      const after = texts.filter((n) => !cut.contains(n) && !rest?.contains(n) && cut.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
      const range = document.createRange();
      range.setStart(after[0], 0);
      range.setEnd(after[after.length - 1], after[after.length - 1].length);
      const [b, c, a, r] = [box.getBoundingClientRect(), cut.getBoundingClientRect(), range.getBoundingClientRect(), rest?.getBoundingClientRect()];
      const style = getComputedStyle(box);
      const mark = getComputedStyle(box, "::before");
      const oneRow = parseFloat(getComputedStyle(line).lineHeight);
      const markTop = b.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + (parseFloat(mark.marginTop) || 0);
      return {
        left: b.left, right: b.right, window: innerWidth, noSideways: document.documentElement.scrollWidth <= innerWidth,
        rows: Math.round(line.getBoundingClientRect().height / oneRow),
        titleCut: cut.scrollWidth > cut.clientWidth, ellipsis: getComputedStyle(cut).textOverflow,
        titleShows: c.width, letter: parseFloat(getComputedStyle(cut).fontSize),
        // How many of the title's characters are drawn whole in what shows of it (the ellipsis takes the room of the last).
        titleLetters: (() => {
          const text = [...cut.childNodes].find((n) => n.nodeType === 3) as Text | undefined;
          if (!text) return 0;
          let shown = 0;
          for (let i = 0; i < text.length; i++) {
            const one = document.createRange();
            one.setStart(text, i);
            one.setEnd(text, i + 1);
            if (one.getBoundingClientRect().right <= c.right + 0.5) shown = i + 1;
            else break;
          }
          return shown;
        })(),
        afterSays: after.map((n) => n.data).join(""), afterLeft: a.left, afterRight: a.right, afterOnTitleRow: a.top < c.bottom && a.bottom > c.top,
        cutRight: c.right, inside: b.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
        restSays: rest?.textContent ?? null, restUnder: r ? r.top >= c.bottom - 1 : null, restRows: r ? Math.round(r.height / oneRow) : null, restRight: r?.right ?? null,
        // The mark is drawn by the box itself, at the box's own start: in a box of one row it is at the middle of it,
        // in a box of two it is where the first begins.
        boxRows: Math.round((b.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / oneRow),
        markAt: mark.alignSelf, markMiddle: markTop + parseFloat(mark.height) / 2, titleTop: c.top, titleBottom: c.bottom,
        // The sentence is on the row of its mark, not on a row under it.
        under: line.getBoundingClientRect().top - b.top - parseFloat(style.paddingTop),
      };
    });
  /** The person has gone to Today (or another item) while the item with this title is being deleted, and the core refuses. */
  const refusedAway = async (page: Page, request: APIRequestContext, width: number, lang: "zh" | "en", title: string, how: How = "500", sentence?: string) => {
    const wide = width === 1280;
    const { answered } = await deleting(page, request, { width, height: wide ? 860 : 844, items: three({ title }), lang: lang === "en" ? "en" : undefined, start: wide ? "/" : "/item/v_one", id: "v_one", within: wide ? panel : null, how });
    if (wide) await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
    else {
      // To Today inside the app: the item's page was the first one, and Back would leave the app.
      await page.evaluate(() => {
        history.pushState(null, "", "/");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
    }
    await expect.poll(() => here(page)).toBe(wide ? "/item/v_two" : "/");
    expect((await answered).status()).toBe(how === "500" ? 500 : how === "refused" ? 403 : 0);
    await expect(said(page)).toHaveText(sentence ?? (lang === "en" ? en : zh)(title));
    return drawn(page);
  };

  // One row wherever the sentence without a long title has room for one: Chinese on a phone, both languages at 1280.
  for (const [width, lang] of [[390, "zh"], [1280, "zh"], [1280, "en"]] as const) {
    test(`${width} wide (${lang}), a title too long for the line: the sentence is one line within the window on the row of its mark, the title is cut with an ellipsis, and the words after it are whole`, async ({ page, request }) => {
      const d = await refusedAway(page, request, width, lang, LONG);
      expect(d.left).toBeGreaterThanOrEqual(0);
      expect(d.right).toBeLessThanOrEqual(d.window);
      expect(d.rows).toBe(1);
      expect(d.under).toBeLessThan(8);
      expect(d.titleCut).toBe(true);
      expect(d.ellipsis).toBe("ellipsis");
      // The words after the title are all inside the sentence's box, after the title.
      expect(d.afterSays + (d.restSays ?? "")).toBe(lang === "en" ? '". Please try again later.' : "」没删成，请稍后再试。");
      expect(d.afterOnTitleRow).toBe(true);
      expect(d.afterLeft).toBeGreaterThanOrEqual(d.cutRight - 0.5);
      expect(Math.max(d.afterRight, d.restRight ?? 0)).toBeLessThanOrEqual(d.inside + 0.5);
      if (d.restUnder !== null) expect(d.restUnder).toBe(false);
      expect(d.noSideways).toBe(true);
    });
  }

  // English on a phone has not the room (the user experience, on the pull request of this ticket): when one row
  // will not do, "Please try again later." goes whole to a second row, and the first has as much of the title as
  // it holds. Two rows at most, and the mark is at the first. At 390 the short title is whole and the long one
  // shows ten letters or more; narrower phones are held to what was measured on them (the cto, same place).
  const PHONES = [
    { width: 390, short: "whole", long: 10 },
    { width: 375, short: "whole", long: 12 },
    { width: 360, short: "whole", long: 11 },
    { width: 320, short: "cut", long: 8 },
  ] as const;
  for (const phone of PHONES) {
    // The third (web#844): a long title in Latin letters, which are narrower than the characters the line is counted
    // in. It is held to the same line: as much of it shows as that many characters are wide.
    for (const [what, title] of [["a short title", ONE], ["a title too long for the line", LONG], ["a long title in Latin letters", LATIN]] as const) {
      const first = title === ONE ? (phone.short === "whole" ? "the whole title with no ellipsis" : `the title cut with an ellipsis and ${phone.long} letters of it or more`) : `the title cut with an ellipsis and ${phone.long} letters of it or more`;
      test(`${phone.width} wide (en), ${what}: "Please try again later." is whole on a second row, the first row has ${first}, and the mark is at the first row`, async ({ page, request }) => {
        const d = await refusedAway(page, request, phone.width, "en", title);
        test.info().annotations.push({ type: "the title shows", description: `${phone.width} wide, ${what}: ${Math.round(d.titleShows)} px of the title, ${(d.titleShows / d.letter).toFixed(1)} letters wide, ${d.titleLetters} of its ${[...title].length} characters, ${d.titleCut ? "cut" : "whole"}` });
        expect(d.left).toBeGreaterThanOrEqual(0);
        expect(d.right).toBeLessThanOrEqual(d.window);
        expect(d.noSideways).toBe(true);
        expect(d.rows).toBe(2);
        expect(d.boxRows).toBe(2);
        // The first row: the title, and the words that close its sentence, inside the box.
        expect(d.under).toBeLessThan(8);
        const cut = title !== ONE || phone.short === "cut";
        expect(d.titleCut).toBe(cut);
        if (cut) {
          expect(d.ellipsis).toBe("ellipsis");
          expect(d.titleShows).toBeGreaterThanOrEqual(phone.long * d.letter);
        }
        expect(d.afterSays.trim()).toBe('".');
        expect(d.afterOnTitleRow).toBe(true);
        expect(d.afterLeft).toBeGreaterThanOrEqual(d.cutRight - 0.5);
        expect(d.afterRight).toBeLessThanOrEqual(d.inside + 0.5);
        // The second row: the sentence that follows, whole.
        expect(d.restSays).toBe("Please try again later.");
        expect(d.restUnder).toBe(true);
        expect(d.restRows).toBe(1);
        expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
        // The mark is where the first row is, not at the middle of the two.
        expect(d.markAt).toMatch(/^(flex-|flow-)?start$/);
        expect(d.markMiddle).toBeGreaterThan(d.titleTop);
        expect(d.markMiddle).toBeLessThan(d.titleBottom);
      });
    }
  }

  // Why it was not deleted is kept when the person has gone elsewhere (the user experience, same place): no
  // connection, and the core's own sentence for what it refused, each after the item's name. The person who stayed
  // is told as before.
  const WHY = {
    "no answer": { zh: (title: string) => `「${title}」没删成：连不上，请稍后再试。`, en: (title: string) => `Couldn’t delete "${title}": no connection. Please try again later.`, stays: { zh: "连不上，请稍后再试。", en: "No connection. Try again later." } },
    refused: { zh: (title: string) => `「${title}」没删成。${REFUSED.zh}`, en: (title: string) => `Couldn’t delete "${title}". ${REFUSED.en}`, stays: REFUSED },
  } as const;
  for (const how of ["no answer", "refused"] as const) {
    for (const lang of ["zh", "en"] as const) {
      test(`(${lang}) beside Today's list, 1280 wide, the second item pressed while the first is being deleted, and ${how === "refused" ? "the core refuses in its own words" : "there is no connection"}: the sentence names the first and says why, and the first is in the list still`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, { width: 1280, items: three(), lang: lang === "en" ? "en" : undefined, start: "/", id: "v_one", within: panel, how });
        await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
        await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
        await told(page, answered, WHY[how][lang](ONE), "/item/v_two", "a /item/v_two", how === "refused" ? 403 : 0);
        await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(1);
        expect(sends).toHaveLength(1);
      });

      test(`(${lang}) the person stays on the item and ${how === "refused" ? "the core refuses in its own words" : "there is no connection"}: it is said as before, word for word`, async ({ page, request }) => {
        const { answered, question } = await deleting(page, request, { width: 1280, items: three(), lang: lang === "en" ? "en" : undefined, start: "/", id: "v_one", within: panel, how });
        expect((await answered).status()).toBe(how === "refused" ? 403 : 0);
        await expect(said(page)).toHaveText(WHY[how].stays[lang]);
        await expect(question).toHaveCount(1);
      });
    }
  }

  test(`390 wide (en), the core refuses in its own words: its sentence is whole under the first row, on as many rows as it takes, and the first row has the whole title`, async ({ page, request }) => {
    const d = await refusedAway(page, request, 390, "en", ONE, "refused", WHY.refused.en(ONE));
    expect(d.noSideways).toBe(true);
    expect(d.right).toBeLessThanOrEqual(d.window);
    expect(d.titleCut).toBe(false);
    expect(d.afterSays.trim()).toBe('".');
    expect(d.restSays).toBe(REFUSED.en);
    expect(d.restUnder).toBe(true);
    expect(d.restRows).toBeGreaterThanOrEqual(2);
    expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
    expect(d.markMiddle).toBeGreaterThan(d.titleTop);
    expect(d.markMiddle).toBeLessThan(d.titleBottom);
  });

  test(`390 wide (en), no connection: "no connection. Please try again later." is whole on a second row, and the first row has the whole title`, async ({ page, request }) => {
    const d = await refusedAway(page, request, 390, "en", ONE, "no answer", WHY["no answer"].en(ONE));
    expect(d.noSideways).toBe(true);
    expect(d.rows).toBe(2);
    expect(d.titleCut).toBe(false);
    expect(d.afterSays.trim()).toBe('":');
    expect(d.restSays).toBe("no connection. Please try again later.");
    expect(d.restUnder).toBe(true);
    expect(d.restRows).toBe(1);
    expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
  });

  test(`390 wide (zh), no connection: "连不上，请稍后再试。" is whole on a second row, and the first row has the whole title`, async ({ page, request }) => {
    const d = await refusedAway(page, request, 390, "zh", ONE, "no answer", WHY["no answer"].zh(ONE));
    expect(d.noSideways).toBe(true);
    expect(d.rows).toBe(2);
    expect(d.titleCut).toBe(false);
    expect(d.afterSays).toBe("」没删成：");
    expect(d.restSays).toBe("连不上，请稍后再试。");
    expect(d.restUnder).toBe(true);
    expect(d.restRows).toBe(1);
    expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
  });

  test(`390 wide (zh), the core refuses in its own words and the title is too long for the line: the title is cut on the first row, and the core's sentence is whole under it`, async ({ page, request }) => {
    const d = await refusedAway(page, request, 390, "zh", LONG, "refused", WHY.refused.zh(LONG));
    expect(d.noSideways).toBe(true);
    expect(d.titleCut).toBe(true);
    expect(d.afterSays).toBe("」没删成。");
    expect(d.afterRight).toBeLessThanOrEqual(d.inside + 0.5);
    expect(d.restSays).toBe(REFUSED.zh);
    expect(d.restUnder).toBe(true);
    expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
  });

  test(`900 wide (en), the layer closed while the item is being deleted, and the core refuses in its own words: its sentence is too long for a row of the notice, and is whole under the first row on two rows or more`, async ({ page, request }) => {
    const { answered } = await deleting(page, request, { width: 900, items: three(), lang: "en", start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide, how: "refused" });
    await outside(page);
    await expect(page.locator(slide)).toHaveCount(0);
    expect((await answered).status()).toBe(403);
    await expect(said(page)).toHaveText(WHY.refused.en(ONE));
    const d = await drawn(page);
    expect(d.noSideways).toBe(true);
    expect(d.left).toBeGreaterThanOrEqual(0);
    expect(d.right).toBeLessThanOrEqual(d.window);
    expect(d.titleCut).toBe(false);
    expect(d.afterSays.trim()).toBe('".');
    expect(d.restSays).toBe(REFUSED.en);
    expect(d.restUnder).toBe(true);
    expect(d.restRows).toBeGreaterThanOrEqual(2);
    expect(d.restRight).toBeLessThanOrEqual(d.inside + 0.5);
  });

  test("a link with no title whose card says it could not be read: the sentence calls it by its address, as its card does", async ({ page, request }) => {
    const { answered } = await deleting(page, request, { width: 1280, items: three({ title: "", url: "https://one.example/a/page-with-no-title", analysis: { unavailable: true }, content_unavailable: true }), start: "/?item=v_one", id: "v_one", within: panel });
    const onCard = ((await page.locator('li.today-row[data-item="v_one"] .tcard-title, li.today-row[data-item="v_one"] h3').first().textContent()) ?? "").trim();
    expect(onCard).toBe("one.example/a/page-with-no-title");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
    await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
    await told(page, answered, zh(onCard), "/item/v_two", "a /item/v_two");
  });

  test("an item with no title: the sentence calls it what its card in the list calls it", async ({ page, request }) => {
    const { answered } = await deleting(page, request, { width: 1280, items: three({ title: "" }), start: "/", id: "v_one", within: panel });
    const onCard = ((await page.locator('li.today-row[data-item="v_one"] .tcard-title, li.today-row[data-item="v_one"] h3').first().textContent()) ?? "").trim();
    expect(onCard).toBe("你存的网页");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
    await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
    await told(page, answered, zh("你存的网页"), "/item/v_two", "a /item/v_two");
  });
});
