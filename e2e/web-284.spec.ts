// web#284: on a phone a card of Today does not leave Today. The item comes up as a card from the bottom: its title,
// where it is from · when it was saved · how long it has left, its summary, key points (three lines each at most) and
// verdict, the three actions, and under them the way to the item's whole page. The three actions are in one order
// wherever they stand: not interested, seen, deep dive.
// Measured at 360×600, the smallest screen the gates are written for, and 360×520 for the card that scrolls inside.
// Chromium with a phone's viewport and the fake core: not a real phone. Synthetic data only.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, allAnswered, cameIn, reset, signIn, actionBar } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const MIN = 60_000, HOUR = 60 * MIN;
type Lang = "zh" | "en";
const WORDS = {
  zh: { meta: /^xhslink\.com · 今天 (08|20):00 · 还剩 30 天$/, acts: ["不感兴趣", "看过了", "深挖"], full: "看关键事实、原文和对话 ›", close: "关闭", known: "知道就行", back: "‹ 今天", seen: "看过了", notInterested: "不感兴趣", queued: "在深挖队列里", received: "已收到，正在处理。", receivedLabel: "已收到", restore: "挽回" },
  en: { meta: /^xhslink\.com · Today (08|20):00 · 30 days left$/, acts: ["Not interested", "Seen", "Deep dive"], full: "Key facts, original and chat ›", close: "Close", known: "Good to know", back: "‹ Today", seen: "Seen", notInterested: "Not interested", queued: "In the deep-dive queue", received: "Received. Working on it.", receivedLabel: "Received", restore: "Restore" },
} as const;
const LONG = ["视频称十条原则依次为：系统状态可见性、贴近真实世界、用户控制与自由、一致性与标准、防错、识别优于回忆、灵活性与效率、审美与极简、帮助用户识别和恢复错误、帮助与文档。", "视频强调不要死记理论，而是在交稿前或做体验走查时逐条对照界面，借此提前发现大部分体验问题；并澄清“极简”是去掉与任务无关的干扰，而不是把功能砍掉。"];
// `older`: every item was saved that much longer ago than its line says (see `start`).
const items = (older = 0) => [
  { id: "s_wait", title: "为什么越来越多的小团队不再开周会", url: "https://longform.example/essays/no-weekly-meetings", age_ms: 2 * MIN, stage: "saved" },
  { id: "s_know", title: "尼尔森10大原则别死背！这样自查超好用", url: "https://xhslink.com/a/8fK2", age_ms: 3 * HOUR, analysis: { verdict: "good_to_know", summary: "小红书视频讲解尼尔森十大可用性原则，并建议当作设计自查清单使用。", points: LONG } },
  { id: "s_worth", title: "Three ways to run a large model locally", url: "https://devnotes.example/llm-memory", age_ms: 5 * HOUR, analysis: { verdict: "worth_deep_dive", summary: "比较了三种做法各省多少内存、慢多少，附可照抄的参数。" } },
  // Enough cards under them that the page can stand some way down.
  ...Array.from({ length: 12 }, (_, n) => ({ id: `s_more${n}`, title: `再往下的第 ${n + 1} 条`, url: `https://more${n}.example/p`, age_ms: (7 + n) * HOUR, analysis: { verdict: "skippable", summary: "一句概述。" } })),
].map((it) => ({ ...it, age_ms: it.age_ms + older }));
/** The last 11:00 or 23:00 of the account's zone (Asia/Shanghai: 03:00 and 15:00 UTC the year round) that is not after now. */
const lastEleven = () => Math.floor((Date.now() - 3 * HOUR) / (12 * HOUR)) * 12 * HOUR + 3 * HOUR;

// `pinned` (web#322): for a case that reads the day and the hour an item was saved. The page's clock stands at the
// last 11:00 or 23:00 in Shanghai, and every item is as old as its line says counted from then, so the one saved three
// hours before was saved at 08:00 or 20:00 of the same day at whatever hour the case runs. Without it "three hours
// ago" was yesterday between 00:00 and 03:00 in Shanghai, and the card rightly said so. The fake keeps the real
// clock: the items are older to it, by less than twelve hours, so the days it counts as left do not change (at the
// last noon alone they would, in the hour before noon). Only the page's `Date` stands still; its timers run.
async function start(page: Page, request: APIRequestContext, lang: Lang, size = { width: 360, height: 600 }, pinned = false) {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  const at = lastEleven();
  if (pinned) await page.clock.setFixedTime(at);
  expect((await request.post("/__test/today-items", { data: { items: items(pinned ? Date.now() - at : 0) } })).ok()).toBe(true);
  await page.addInitScript(() => localStorage.setItem("ke.install.closed", "1"));
  await page.setViewportSize(size);
  await signIn(page);
  await expect(page.locator("li.today-row")).toHaveCount(15);
  // The row under Today's title is there before anything is scrolled, pressed or measured: it comes after the list
  // and moves every card 64 px down (web#387).
  await allAnswered(page);
  // And the rows have come in (web#462): a card pressed while it still moves is pressed again by Playwright, which
  // first scrolls it to the foot, the middle or the top of the screen. The page is then where Playwright put it.
  await cameIn(page);
}
const card = (page: Page, id: string) => page.locator(`li.today-row[data-item="${id}"]`);
const sheet = (page: Page) => page.getByTestId("item-sheet");
async function open(page: Page, id: string) {
  await card(page, id).locator("a.tcard").click();
  await expect(sheet(page)).toBeVisible();
  // It has come up: nothing is measured while it slides.
  await expect.poll(() => sheet(page).evaluate((el) => el.getAnimations().length)).toBe(0);
}
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
/** A finger put on the card's title and moved down, through the browser's touch input. */
async function pull(page: Page, dy: number) {
  const box = (await sheet(page).locator("h2").boundingBox())!;
  const x = box.x + box.width / 2, y0 = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const point = (y: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(y0) });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(y0 + (dy * i) / 8) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test.describe("web#284: the item's card on a phone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's layout"));

  for (const lang of ["zh", "en"] as const) {
    const w = WORDS[lang];
    test(`(${lang}) a card pressed: the item comes up over Today as a card, no higher than the screen at 360×600, with its title, one line of where, when and how long, the summary, the key points three lines each at most, the verdict, the three actions in their order and the way to the whole page`, async ({ page, request }) => {
      await start(page, request, lang, undefined, true);
      await page.evaluate(() => window.scrollTo(0, 140));
      const before = await page.evaluate(() => window.scrollY);
      await open(page, "s_know");
      // Today is still the page, under an address of the card's own, and has not moved.
      expect(await here(page)).toBe("/?item=s_know");
      await expect(page.locator(".page.today")).toBeVisible();
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
      // The card: whole on the screen, over the bar at the foot.
      const box = (await sheet(page).boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(600);
      const nav = (await page.locator(".nav").boundingBox())!;
      expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".scrim"), [nav.x + nav.width / 2, nav.y + nav.height / 2])).toBe(true);
      // What it says.
      await expect(sheet(page)).toHaveAttribute("role", "dialog");
      await expect(sheet(page).locator("h2")).toHaveText("尼尔森10大原则别死背！这样自查超好用");
      await expect(page.getByTestId("item-sheet-meta")).toHaveText(w.meta);
      await expect(page.getByTestId("item-sheet-summary")).toHaveText("小红书视频讲解尼尔森十大可用性原则，并建议当作设计自查清单使用。");
      const points = page.getByTestId("item-sheet-points").locator("li");
      await expect(points).toHaveCount(2);
      for (const li of await points.all()) {
        const { height, line, cut } = await li.evaluate((el) => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight), cut: el.scrollHeight > el.clientHeight }));
        expect(height).toBeLessThanOrEqual(line * 3 + 1);
        expect(cut).toBe(true);
      }
      await expect(sheet(page).getByTestId("mark")).toHaveText(w.known);
      // The three, in their order, each as high as a finger needs; "Deep dive" is last and is the filled one.
      const acts = sheet(page).locator(".actions > button");
      await expect(acts).toHaveText([...w.acts]);
      const boxes = await acts.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, quiet: el.classList.contains("quiet") }; }));
      for (const b of boxes) expect(b.h).toBeGreaterThanOrEqual(44);
      expect(boxes.map((b) => b.quiet)).toEqual([true, true, false]);
      // One row, "Deep dive" at its right end. In English too since web#427: a button's words are medium and no
      // longer semibold, and the three fit the row at 360 wide (they need 319 px of its 328). Where they do not fit
      // is the case at 320 wide below.
      expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
      expect(boxes[2].x).toBeGreaterThan(boxes[1].x);
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
      const full = page.getByTestId("item-sheet-full");
      await expect(full).toHaveText(w.full);
      await expect(full).toHaveAttribute("href", "/item/s_know");
      expect((await full.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // With a screen reader on there is "Close".
      await expect(sheet(page).getByRole("button", { name: w.close, exact: true })).toHaveCount(1);
      // Nothing runs off the screen to the side.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  }

  test("at 360×600 the Chinese card holds the whole analysis and nothing in it scrolls; at 360×520 the analysis scrolls inside the card, and the title and the three actions stay where they are", async ({ page, request }) => {
    await start(page, request, "zh");
    await open(page, "s_know");
    expect(await sheet(page).locator(".sheet-body").evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 520 });
    await open(page, "s_know");
    const box = (await sheet(page).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(520);
    const body = sheet(page).locator(".sheet-body");
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const places = () => sheet(page).evaluate((el) => [el.querySelector("h2")!.getBoundingClientRect().top, el.querySelector(".actions")!.getBoundingClientRect().top, el.querySelector("[data-testid=item-sheet-full]")!.getBoundingClientRect().bottom]);
    const was = await places();
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await places()).toEqual(was);
    expect(was[2]).toBeLessThanOrEqual(520);
    // The last thing of the analysis can be brought into view.
    await expect(sheet(page).getByTestId("mark")).toBeInViewport();
  });

  test("closed by a press outside it, by its handle, by the phone's back and by pulling it down: each time Today is there as it stood, at its own address, and the browser's history is no longer than before the card", async ({ page, request }) => {
    await start(page, request, "zh");
    await page.evaluate(() => window.scrollTo(0, 200));
    const y = await page.evaluate(() => window.scrollY);
    const length = await page.evaluate(() => history.length);
    const shut = async () => {
      await expect(sheet(page)).toHaveCount(0);
      expect(await here(page)).toBe("/");
      expect(await page.evaluate(() => window.scrollY)).toBe(y);
      await expect(page.locator(".page.today")).toBeVisible();
    };
    await open(page, "s_worth");
    await page.mouse.click(180, 10);
    await shut();
    await open(page, "s_worth");
    await page.getByTestId("sheet-handle").click();
    await shut();
    await open(page, "s_worth");
    await page.goBack();
    await shut();
    await open(page, "s_worth");
    // Pulled a little and let go: it stays. Pulled far: it closes.
    // Let go, it goes back to its place: with motion on it springs there (some 200ms, a little past its place and
    // back), so the case waits for it to be at rest where it stood, with a limit, and does not read it once the
    // moment the finger is off (web#390). A card that stays where it was pulled to never gets there, and one that
    // a short pull closes is not there to be read.
    const rest = () => sheet(page).evaluate((el) => ({ translate: getComputedStyle(el).translate, top: el.getBoundingClientRect().top, moving: el.getAnimations().length }));
    const stood = await rest();
    expect(stood).toMatchObject({ translate: "none", moving: 0 });
    await pull(page, 40);
    await expect(sheet(page)).toBeVisible();
    await expect.poll(rest, { timeout: 3000 }).toEqual(stood);
    await expect(sheet(page)).toBeVisible();
    await pull(page, 160);
    await shut();
    // Every card made one entry and each closing went back over it: forward leads to the last card, not past Today.
    expect(await page.evaluate(() => history.length)).toBe(length + 1);
    // Escape closes it too.
    await open(page, "s_worth");
    await page.keyboard.press("Escape");
    await shut();
  });

  test("“not interested” and “seen” pressed in the card: the card closes, the card in the list says so where it stands, and the sentence at the top has the way back", async ({ page, request }) => {
    const w = WORDS.zh;
    await start(page, request, "zh");
    const order = await page.locator("li.today-row").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item));
    await open(page, "s_know");
    await sheet(page).getByRole("button", { name: w.seen, exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await expect(card(page, "s_know")).toHaveAttribute("data-mark", "seen");
    await expect(page.locator(".said")).toBeVisible();
    await page.locator(".said").getByRole("button", { name: w.restore }).click();
    await expect(card(page, "s_know")).toHaveAttribute("data-mark", "good_to_know");
    await open(page, "s_worth");
    await sheet(page).getByRole("button", { name: w.notInterested, exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(card(page, "s_worth")).toHaveAttribute("data-mark", "not_interested");
    expect(await page.locator("li.today-row").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.item))).toEqual(order);
    // A handled item's card says how it was handled, with the way back, and leaves that action out.
    await open(page, "s_worth");
    await expect(sheet(page).getByTestId("item-state")).toContainText(w.notInterested);
    await expect(sheet(page).locator(".actions > button")).toHaveText([w.seen, "深挖"]);
    await sheet(page).getByTestId("item-state").getByRole("button", { name: w.restore }).click();
    await expect(sheet(page).locator(".actions > button")).toHaveText([...w.acts]);
    await expect(sheet(page)).toBeVisible();
  });

  test("“deep dive” pressed in the card asks its question in the card's place; closed without an answer the item's card is there again; added to the queue, both are gone and the card in the list says so", async ({ page, request }) => {
    await start(page, request, "zh");
    await open(page, "s_worth");
    await sheet(page).getByRole("button", { name: "深挖", exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    const dive = page.getByRole("dialog");
    await expect(dive).toHaveCount(1);
    await expect(dive.getByTestId("queue-hint")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeVisible();
    expect(await here(page)).toBe("/?item=s_worth");
    await sheet(page).getByRole("button", { name: "深挖", exact: true }).click();
    await page.getByRole("dialog").getByTestId("queue-hint").locator("xpath=preceding-sibling::button").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await expect(card(page, "s_worth")).toHaveAttribute("data-mark", "queued");
  });

  test("the way to the whole page takes the card's place: the item's page is there, and its way back, and the phone's back, lead to Today as it stood with no card up", async ({ page, request }) => {
    await start(page, request, "zh");
    await page.evaluate(() => window.scrollTo(0, 200));
    const length = await page.evaluate(() => history.length);
    // Where the row that is pressed stands on the screen: what Today is put back by (`today-back.ts`).
    const top = () => card(page, "s_know").locator("[data-open]").evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const pressedAt = await top();
    await open(page, "s_know");
    await page.getByTestId("item-sheet-full").click();
    await expect(page.locator('[data-open-item="s_know"]')).toBeVisible();
    expect(await here(page)).toBe("/item/s_know");
    expect(await page.evaluate(() => history.length)).toBe(length + 1);
    await page.getByRole("link", { name: WORDS.zh.back }).click();
    await expect(page.locator(".page.today")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    // The row is where the finger left it. The page is then as far down as it was too, since nothing above the list
    // arrived in between (`start` waits for the row under the title).
    await expect.poll(top).toBe(pressedAt);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(200);
    await open(page, "s_know");
    await page.getByTestId("item-sheet-full").click();
    await expect(page.locator('[data-open-item="s_know"]')).toBeVisible();
    await page.goBack();
    await expect(page.locator(".page.today")).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
  });

  test("an item nobody has read yet: its card says the sentence and the label of the card in the list, has no action to press, and still leads to the whole page; when the analysis lands the card shows it where it is", async ({ page, request }) => {
    const w = WORDS.zh;
    await start(page, request, "zh");
    await open(page, "s_wait");
    await expect(page.getByTestId("item-sheet-said")).toHaveText(w.received);
    await expect(sheet(page).getByTestId("mark")).toHaveText(w.receivedLabel);
    await expect(sheet(page).locator(".actions")).toHaveCount(0);
    await expect(page.getByTestId("item-sheet-full")).toBeVisible();
    expect((await request.post("/__test/analyse", { data: { id: "s_wait" } })).ok()).toBe(true);
    await expect(page.getByTestId("item-sheet-summary")).toBeVisible({ timeout: 20000 });
    await expect(sheet(page).locator(".actions > button")).toHaveText([...w.acts]);
    expect(await here(page)).toBe("/?item=s_wait");
  });

  test("the card's address opened by itself shows the card over Today, and closing it leaves Today's address; an address that names an item today's list does not hold leads to that item's own page", async ({ page, request }) => {
    await start(page, request, "zh");
    await page.goto("/?item=s_know");
    await expect(sheet(page)).toBeVisible();
    await page.getByTestId("sheet-handle").click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await expect(page.locator("li.today-row")).toHaveCount(15);
    await page.goto("/?item=it_nowhere");
    await expect.poll(() => here(page)).toBe("/item/it_nowhere");
  });
});

test.describe("web#284: one order for the three actions", () => {
  test("on a wide screen a card opens beside the list as before, the card's address shows the same item there, and the item's three actions are not interested, seen, deep dive", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "a wide screen");
    await reset(request);
    expect((await request.post("/__test/today-items", { data: { items: items() } })).ok()).toBe(true);
    await signIn(page);
    await card(page, "s_know").locator("a.tcard").click();
    expect(await here(page)).toBe("/item/s_know");
    await expect(page.getByTestId("item-sheet")).toHaveCount(0);
    const panel = page.getByTestId("panel");
    await expect(panel.locator(".actions > button")).toHaveText([...WORDS.zh.acts]);
    // The way to the page the item was saved from is at the left end of that row, and opens in a tab of its own.
    const openPage = panel.getByTestId("open-page");
    await expect(openPage).toHaveText("打开原网页");
    await expect(openPage).toHaveAttribute("href", "https://xhslink.com/a/8fK2");
    await expect(openPage).toHaveAttribute("target", "_blank");
    expect(await panel.locator(".panel-row > *").first().getAttribute("data-testid")).toBe("open-page");
    expect((await openPage.boundingBox())!.x).toBeLessThan((await panel.locator(".actions > button").first().boundingBox())!.x);
    await page.goto("/?item=s_worth");
    await expect(panel.locator('[data-open-item="s_worth"]')).toBeVisible();
    await expect(page.getByTestId("item-sheet")).toHaveCount(0);
    await expect(card(page, "s_worth").locator("a.tcard")).toHaveAttribute("aria-current", "true");
  });

  // Until web#427 the English three did not fit one row at 360 wide; their words are medium now and they do. The
  // row that cannot hold the three is 320 wide: there "Deep dive" has the line under the other two to itself.
  test("on the item's own page on a phone the three are in the same order: one row in English at 360 wide, and at 320 wide “Deep dive” has the line under the other two to itself, on the page and in the card", async ({ page, request }, info) => {
    test.skip(info.project.name !== "phone", "a phone's layout");
    await start(page, request, "en");
    await page.goto("/item/s_know");
    const acts = actionBar(page).locator(".actions > button");
    await expect(acts).toHaveText([...WORDS.en.acts]);
    await expect(page.getByTestId("open-page")).toHaveCount(0);
    const read = (of: Locator) => of.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    const one = await read(acts);
    expect(new Set(one.map((b) => b.y)).size).toBe(1);
    expect(one[2].x).toBeGreaterThan(one[1].x);
    const under = async (of: Locator) => {
      const boxes = await read(of);
      expect(boxes[0].y).toBe(boxes[1].y);
      expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].h - 1);
      expect(Math.abs(boxes[2].x - boxes[0].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes[2].w - (boxes[1].x + boxes[1].w - boxes[0].x))).toBeLessThanOrEqual(1);
      // No word is cut and nothing runs off the screen.
      for (const b of await of.all()) expect(await b.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    };
    await page.setViewportSize({ width: 320, height: 640 });
    await under(acts);
    await page.goto("/");
    await expect(page.locator("li.today-row")).toHaveCount(15);
    await allAnswered(page);
    await cameIn(page);
    await open(page, "s_know");
    await under(sheet(page).locator(".actions > button"));
  });
});
