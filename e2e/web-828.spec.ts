// web#828 (user experience, web#820 c8186370984; measured by the review, web#820 c8186299998). The question's Delete
// was pressed, the person went elsewhere while the core was deleting the item (another item of the list, the layer
// closed, the browser's Back), and the core then answered that the item is not deleted. What was said was
// "Something went wrong. Try again later.", where nothing told which item, and the question was not there to tell.
// Now the sentence names the item: 「{title}」没删成，请稍后再试。 / Couldn't delete "{title}". Please try again later.
// One line, the title cut with an ellipsis when it is too long; an item with no title is called what its card calls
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
const three = (first: object = {}) => [
  { id: "v_one", title: ONE, url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1), ...first },
  { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
  { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
];
const zh = (title: string) => `「${title}」没删成，请稍后再试。`;
const en = (title: string) => `Couldn't delete "${title}". Please try again later.`;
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

type Start = { width: number; height?: number; items?: object[] | null; lang?: "en"; start: string; open?: string | null; id: string; within: string | null };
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
  expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: `^/v1/items/${s.id}$` } })).ok()).toBe(true);
  expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${s.id}$` } })).ok()).toBe(true);
  const answered = page.waitForResponse((r) => isDelete(s.id)(r.request()));
  await question.locator("button").first().click();
  await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
  return { title, question, answered, sends };
};
/** The core has refused: this is said, as something that went wrong, once, and nothing else has happened. */
const told = async (page: Page, answered: Promise<{ status(): number }>, sentence: string, at: string) => {
  // Where the keyboard is once the person has arrived (what was opened takes it when it has been read).
  await page.waitForTimeout(800);
  const before = await keyboard(page);
  expect((await answered).status()).toBe(500);
  await expect(said(page)).toHaveCount(1);
  await expect(said(page)).toHaveText(sentence);
  await expect(said(page)).toHaveClass(/\bbad\b/);
  await page.waitForTimeout(600);
  expect(await here(page)).toBe(at);
  expect(await keyboard(page)).toBe(before);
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
      await told(page, answered, (lang === "en" ? en : zh)(ONE), "/item/v_two");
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
    await told(page, answered, zh(ONE), "/");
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
      at: "/", name_: ONE,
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
      at: "/item/v_three", name_: ONE,
    },
    {
      name: "beside the queue, 1280 wide, another entry pressed in the list",
      s: { width: 1280, items: null, start: "/notes/queue?item=it_queued&from=read", id: "it_queued", within: panel },
      leave: (page: Page) => page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click(),
      at: "/notes/queue?read=d3_q1", name_: null,
    },
    {
      name: "beside the daily digest's rows, 1280 wide, another row pressed",
      s: { width: 1280, items: null, start: "/digest?item=d1_w2", id: "d1_w2", within: panel },
      leave: (page: Page) => page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click().then(() => undefined),
      at: "/digest?item=d1_w1", name_: null,
    },
    {
      name: "in the layer over the daily digest, 900 wide, the layer closed by a press beside it",
      s: { width: 900, items: null, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide },
      leave: async (page: Page) => {
        await outside(page);
        await expect(page.locator(slide)).toHaveCount(0);
      },
      at: "/digest", name_: null,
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
      await told(page, answered, zh(name), place.at);
    });
  }

  for (const width of [390, 1280]) {
    test(`${width} wide, a title too long for the line: the sentence is one line within the window on the row of its mark, the title is cut with an ellipsis, and the words after it are whole`, async ({ page, request }) => {
      const wide = width === 1280;
      const { answered } = await deleting(page, request, { width, height: wide ? 860 : 844, items: three({ title: LONG }), start: wide ? "/" : "/item/v_one", id: "v_one", within: wide ? panel : null });
      if (wide) await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
      else {
        // To Today inside the app: the item's page was the first one, and Back would leave the app.
        await page.evaluate(() => {
          history.pushState(null, "", "/");
          window.dispatchEvent(new PopStateEvent("popstate"));
        });
      }
      await expect.poll(() => here(page)).toBe(wide ? "/item/v_two" : "/");
      expect((await answered).status()).toBe(500);
      // The whole sentence is what is said and read out; what is cut is how it is drawn.
      await expect(said(page)).toHaveText(zh(LONG));
      const drawn = await said(page).evaluate((box) => {
        const cut = box.querySelector<HTMLElement>(".said-cut")!;
        const line = box.querySelector<HTMLElement>(".said-line")!;
        const [b, c, l] = [box.getBoundingClientRect(), cut.getBoundingClientRect(), line.getBoundingClientRect()];
        const after = document.createRange();
        after.setStart(line.lastChild!, 0);
        after.setEnd(line.lastChild!, line.lastChild!.textContent!.length);
        const a = after.getBoundingClientRect();
        return {
          left: b.left, right: b.right, window: innerWidth,
          // The mark before the sentence is drawn by the box itself; the sentence is on its row, not on a row under it.
          under: l.top - b.top - parseFloat(getComputedStyle(box).paddingTop),
          lineHeight: l.height, oneLine: parseFloat(getComputedStyle(line).lineHeight),
          cutShort: cut.scrollWidth > cut.clientWidth, ellipsis: getComputedStyle(cut).textOverflow,
          afterSays: line.lastChild!.textContent, afterRight: a.right, afterLeft: a.left, cutRight: c.right, inside: b.right - parseFloat(getComputedStyle(box).paddingRight),
        };
      });
      expect(drawn.left).toBeGreaterThanOrEqual(0);
      expect(drawn.right).toBeLessThanOrEqual(drawn.window);
      expect(drawn.lineHeight).toBeLessThan(drawn.oneLine * 1.5);
      expect(drawn.under).toBeLessThan(8);
      expect(drawn.cutShort).toBe(true);
      expect(drawn.ellipsis).toBe("ellipsis");
      expect(drawn.afterSays).toBe("」没删成，请稍后再试。");
      // The words after the title are all inside the sentence's box, after the title.
      expect(drawn.afterLeft).toBeGreaterThanOrEqual(drawn.cutRight - 0.5);
      expect(drawn.afterRight).toBeLessThanOrEqual(drawn.inside + 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  test("an item with no title: the sentence calls it what its card in the list calls it", async ({ page, request }) => {
    const { answered } = await deleting(page, request, { width: 1280, items: three({ title: "" }), start: "/", id: "v_one", within: panel });
    const onCard = ((await page.locator('li.today-row[data-item="v_one"] .tcard-title, li.today-row[data-item="v_one"] h3').first().textContent()) ?? "").trim();
    expect(onCard).toBe("你存的网页");
    await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
    await expect(page.locator('[data-open-item="v_two"] h1')).toHaveCount(1);
    await told(page, answered, zh("你存的网页"), "/item/v_two");
  });
});
