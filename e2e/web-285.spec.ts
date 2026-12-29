// web#285: the two columns of a desktop. The list is in a column of its own width against the rail; the column
// beside it shows the item that is open: the one the address names; with none named, the newest that has a reading
// and was not dealt with (the newest, with none such). After "seen" or
// "not interested" it moves on to the next item not dealt with; with none left it says today is done. The up and down
// keys change the item without the list having been pressed, and do not fill the browser's history.
// Chromium with a desktop's viewport and the fake core: no real screen was looked at. Synthetic data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { aHandLater, cameIn, FAKE, readWidth, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

const MIN = 60_000, HOUR = 60 * MIN;
const SHOTS = process.env.KE_SHOTS;
const an = (verdict: string, n: number) => ({ verdict, summary: `第 ${n} 条的概述：一句话说它讲了什么。`, key_fact: "文本，共47词。", points: ["要点一：先说结论。", "要点二：再说依据。"] });
const items = (more = 12) => [
  { id: "d_new", title: "最新存入的这一条", url: "https://xhslink.com/a/1", age_ms: 2 * MIN, analysis: an("good_to_know", 1) },
  { id: "d_two", title: "第二条：值得深挖的", url: "https://devnotes.example/2", age_ms: 3 * HOUR, analysis: an("worth_deep_dive", 2) },
  { id: "d_three", title: "第三条：知道就行", url: "https://blog.example/3", age_ms: 5 * HOUR, analysis: an("good_to_know", 3) },
  ...Array.from({ length: more }, (_, n) => ({ id: `d_more${n}`, title: `再往下的第 ${n + 1} 条`, url: `https://more${n}.example/p`, age_ms: (7 + n) * HOUR, analysis: an("skippable", 4 + n) })),
];

async function start(page: Page, request: APIRequestContext, opts: { lang?: "zh" | "en"; size?: { width: number; height: number }; list?: unknown[]; path?: string } = {}) {
  await reset(request, opts.lang === "en" ? { account_lang: "en" } : {});
  expect((await request.post("/__test/today-items", { data: { items: opts.list ?? items() } })).ok()).toBe(true);
  await page.setViewportSize(opts.size ?? { width: 1280, height: 860 });
  await signIn(page, opts.path ?? "/");
}
const card = (page: Page, id: string) => page.locator(`li.today-row[data-item="${id}"]`);
const current = (page: Page) => page.locator('li.today-row:has(a.tcard[aria-current="true"])');
const panel = (page: Page) => page.getByTestId("panel");
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const listTop = (page: Page) => page.getByTestId("split-list").evaluate((el) => el.scrollTop);
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.describe("web#285: two columns on a desktop", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "a desktop's layout"));

  test("with no item named the newest one is open beside the list, its card framed and said to be the current one, and the address is left as it is", async ({ page, request }) => {
    await start(page, request);
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    await expect(current(page)).toHaveCount(1);
    await expect(panel(page).locator("h1")).toContainText("最新存入的这一条");
    expect(await here(page)).toBe("/");
    // The frame is the frame's colour (web#427: `--ke-frame`, a grey of the text), 2 px, and not gold.
    const frame = await card(page, "d_new").locator("a.tcard").evaluate((el) => {
      const s = getComputedStyle(el);
      const probe = document.createElement("i");
      probe.style.color = "var(--ke-frame)";
      el.append(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return { width: s.outlineWidth, colour: s.outlineColor, text };
    });
    expect(frame.width).toBe("2px");
    expect(frame.colour).toBe(frame.text);
    // Opening it by itself is not reading it: the item's state is as it was.
    await expect(card(page, "d_new")).not.toHaveAttribute("data-handled", "");
    // The column says what it is to a screen reader.
    await expect(panel(page)).toHaveAttribute("aria-label", "打开的这一条");
    await shot(page, "today-zh-1280");
  });

  test("a card pressed opens beside the list and the list stays where it stood; the address names the item, and a reload opens the same one", async ({ page, request }) => {
    await start(page, request, { size: { width: 1280, height: 700 } });
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    // The rows have come in (web#462): a card pressed while it still moves is pressed again by Playwright, which first
    // scrolls it to the foot, the middle or the top of its list, and the list is then where Playwright put it.
    await cameIn(page);
    // Some way down the list, a card that is wholly on the screen.
    await page.getByTestId("split-list").evaluate((el) => (el.scrollTop = 420));
    const before = await listTop(page);
    expect(before).toBeGreaterThan(300);
    const id = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="split-list"]')!.getBoundingClientRect();
      const rows = [...document.querySelectorAll<HTMLElement>("li.today-row")];
      return rows.find((r) => r.getBoundingClientRect().top > box.top + 150 && r.getBoundingClientRect().bottom < box.bottom - 120)!.dataset.item!;
    });
    await card(page, id).locator("a.tcard").click();
    await expect(current(page)).toHaveAttribute("data-item", id);
    await expect(panel(page).locator(`[data-open-item="${id}"]`)).toBeVisible();
    expect(await listTop(page)).toBe(before);
    expect(await here(page)).toBe(`/item/${id}`);
    // The item's own read comes back and the list still has not moved.
    await page.waitForTimeout(400);
    expect(await listTop(page)).toBe(before);
    await page.reload();
    await expect(current(page)).toHaveAttribute("data-item", id);
    // Opened far down the list: its card is on the screen.
    await expect(card(page, id)).toBeInViewport({ ratio: 1 });
  });

  test("the up and down keys change the item without the list having been pressed first, the open card comes into view, nothing is marked, and the browser's back does not go through them one by one", async ({ page, request }) => {
    await start(page, request, { size: { width: 1280, height: 600 } });
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    const entries = await page.evaluate(() => history.length);
    await page.keyboard.press("ArrowDown");
    await expect(current(page)).toHaveAttribute("data-item", "d_two");
    await expect(panel(page).locator("h1")).toContainText("第二条");
    for (let n = 0; n < 6; n++) await page.keyboard.press("ArrowDown");
    await expect(current(page)).toHaveAttribute("data-item", "d_more4");
    await expect(card(page, "d_more4")).toBeInViewport({ ratio: 1 });
    expect(await here(page)).toBe("/item/d_more4");
    await page.keyboard.press("ArrowUp");
    await expect(current(page)).toHaveAttribute("data-item", "d_more3");
    // Not one entry was added to the history, and no card was marked.
    expect(await page.evaluate(() => history.length)).toBe(entries);
    await expect(page.locator("li.today-row[data-handled]")).toHaveCount(0);
    // A reload stays on the item.
    await page.reload();
    await expect(current(page)).toHaveAttribute("data-item", "d_more3");
    // In a field the keys are the field's.
    await page.getByTestId("today-search-open").click();
    await page.locator(".today-search input").press("ArrowDown");
    await expect(current(page)).toHaveAttribute("data-item", "d_more3");
  });

  test("Tab reaches the row of buttons at the foot of the column, and the focus is shown with a 2 px ring", async ({ page, request }) => {
    await start(page, request);
    const row = page.getByTestId("panel-foot");
    await expect(row.locator("a, button")).toHaveText(["打开原网页", "聊聊这一条", "不感兴趣", "看过了", "深挖"]);
    await row.getByTestId("open-page").focus();
    await page.keyboard.press("Tab");
    await expect(row.getByTestId("chat-open")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(row.locator('[data-act="not_interested"]')).toBeFocused();
    const ring = await row.locator('[data-act="not_interested"]').evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(ring).toBe("2px");
    // Every one of them is at least 28 px to press.
    for (const b of await row.locator("a, button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(28);
  });

  test("\"seen\": the column moves on to the next item not dealt with, the marked card stays in its place, fainter, with its mark, the sentence stands above the buttons with the way to take it back, and taking it back brings the item back", async ({ page, request }) => {
    await start(page, request);
    await card(page, "d_two").locator("a.tcard").click();
    await expect(current(page)).toHaveAttribute("data-item", "d_two");
    await panel(page).locator('[data-act="seen"]').click();
    await expect(current(page)).toHaveAttribute("data-item", "d_three");
    await expect(panel(page).locator("h1")).toContainText("第三条");
    await expect(card(page, "d_two")).toHaveAttribute("data-handled", "");
    await expect(card(page, "d_two").getByTestId("mark")).toHaveText("看过了");
    // The cards are where they were: the marked one is still the second.
    await expect(page.locator("li.today-row").nth(1)).toHaveAttribute("data-item", "d_two");
    // The sentence: one, in the column, above the row of buttons, as wide as the reading; not at the top of the screen.
    const said = page.locator(".said");
    await expect(said).toHaveCount(1);
    await expect(said).toHaveAttribute("data-at", "panel");
    await expect(said).toContainText("标了看过了。");
    const [s, r, read] = [await said.boundingBox(), await page.locator(".panel-row").boundingBox(), await panel(page).locator("article").boundingBox()];
    expect(s!.y + s!.height).toBeLessThanOrEqual(r!.y);
    expect(Math.abs(s!.width - read!.width)).toBeLessThanOrEqual(1);
    await shot(page, "seen-zh-1280");
    await said.getByRole("button", { name: "撤销" }).click();
    await expect(current(page)).toHaveAttribute("data-item", "d_two");
    await expect(panel(page).locator("h1")).toContainText("第二条");
    await expect(card(page, "d_two")).not.toHaveAttribute("data-handled", "");
  });

  test("\"not interested\" on the last card goes back to the first one above that was not dealt with; a card that was dealt with can still be opened and marked the other way", async ({ page, request }) => {
    await start(page, request, { list: items(0) });
    await card(page, "d_three").locator("a.tcard").click();
    await panel(page).locator('[data-act="not_interested"]').click();
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    await expect(card(page, "d_three").getByTestId("mark")).toHaveText("不感兴趣");
    await card(page, "d_three").locator("a.tcard").click();
    await expect(panel(page).getByTestId("item-state")).toContainText("不感兴趣");
    await panel(page).locator('[data-act="seen"]').click();
    await expect(card(page, "d_three").getByTestId("mark")).toHaveText("看过了");
  });

  // "Deep dive" is one press since web#286, and deals with the item as the other two do: nothing comes up (its question
  // did, and closed with Escape it left the column on the item), and the column goes on to the next.
  test("with every item dealt with the column says today is done, not the sentence of an empty list; \"deep dive\" deals with an item too, and asks nothing", async ({ page, request }) => {
    await start(page, request, { list: items(0) });
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    await panel(page).locator('[data-act="deep_dive"]').click();
    await expect(page.locator(".scrim")).toHaveCount(0);
    await expect(card(page, "d_new").getByTestId("mark")).toHaveText("在深挖队列里");
    for (const id of ["d_two", "d_three"]) {
      await expect(current(page)).toHaveAttribute("data-item", id);
      await aHandLater(page);
      await panel(page).locator('[data-act="seen"]').click();
    }
    // The column says so in its middle (web#368: the tick, the title, the count of the day), not in one small sentence.
    const none = page.getByTestId("panel-none");
    await expect(none).toHaveAttribute("data-why", "done");
    await expect(none.locator("h2")).toHaveText("都清空了。");
    // One of the three went to the queue, and the count says so.
    await expect(none.getByTestId("today-caught-up-sum")).toHaveText("存进来 3 条，1 条去深挖。");
    await expect(current(page)).toHaveCount(0);
    expect(await here(page)).toBe("/");
    await shot(page, "alldone-zh-1280");
    // Still so after a reload, and the cards are there to be opened.
    await page.reload();
    await expect(page.getByTestId("panel-none").locator("h2")).toHaveText("都清空了。");
    await expect(page.locator("li.today-row[data-handled]")).toHaveCount(3);
    for (const row of await page.locator("li.today-row[data-handled]").all()) await expect(row).toBeVisible();
  });

  // web#326 was found on the question "deep dive" asked. That question is gone (web#286); the card that comes up over a
  // page is the same one, so the case is kept on the one a queue entry's page opens: the opening line for another
  // assistant.
  test("a card over the page: Escape pressed the moment it is on the page shuts it (web#326)", async ({ page, request }) => {
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-elsewhere")).toBeVisible();
    // One Escape, from inside the page, as soon as the card is there: sooner than a frame, sooner than any hand.
    await page.evaluate(() => {
      new MutationObserver((_, watch) => {
        if (!document.querySelector(".scrim")) return;
        watch.disconnect();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        (window as unknown as { web326: boolean }).web326 = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.getByTestId("entry-elsewhere").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { web326?: boolean }).web326 === true)).toBe(true);
    await expect(page.locator(".scrim")).toHaveCount(0);
    // The page is where it was, and takes a press.
    await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-read", "it_queued");
    await page.getByTestId("entry-elsewhere").click();
    await expect(page.locator(".scrim")).toBeVisible();
  });

  test("an empty list: the column has one quiet sentence, and is not blank", async ({ page, request }) => {
    await start(page, request, { list: [] });
    await expect(page.getByTestId("panel-none")).toHaveText("存进来的东西，点开会在这里看。");
    await shot(page, "empty-zh-1280");
  });

  test("the window made narrower than 1024 and wide again: the item that was open is open again, by the card and by the keys alike (narrower, it is the one slid in over the list)", async ({ page, request }) => {
    await start(page, request);
    await card(page, "d_three").locator("a.tcard").click();
    await expect(current(page)).toHaveAttribute("data-item", "d_three");
    await page.setViewportSize({ width: 1000, height: 860 });
    await expect(page.getByTestId("panel")).toHaveCount(0);
    await expect(page.getByTestId("slide").locator('[data-open-item="d_three"]')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 860 });
    await expect(current(page)).toHaveAttribute("data-item", "d_three");
    await expect(panel(page).locator("h1")).toContainText("第三条");
    // Reached with the keys.
    await page.keyboard.press("ArrowUp");
    await expect(current(page)).toHaveAttribute("data-item", "d_two");
    await page.setViewportSize({ width: 1023, height: 860 });
    await expect(page.getByTestId("slide").locator('[data-open-item="d_two"]')).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 860 });
    await expect(current(page)).toHaveAttribute("data-item", "d_two");
    await expect(card(page, "d_two")).toBeInViewport({ ratio: 1 });
  });

  for (const width of [1000, 768]) {
    test(`at ${width} wide, Escape pressed the moment the item has slid in over the list shuts it (web#325)`, async ({ page, request }) => {
      await start(page, request, { size: { width, height: 860 } });
      await expect(card(page, "d_two")).toBeVisible();
      await expect(page.getByTestId("slide")).toHaveCount(0);
      // One Escape, from inside the page, as soon as the item is there: sooner than a frame, sooner than any hand.
      await page.evaluate(() => {
        new MutationObserver((_, watch) => {
          if (!document.querySelector('[data-testid="slide"]')) return;
          watch.disconnect();
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          (window as unknown as { web325: boolean }).web325 = true;
        }).observe(document.body, { childList: true, subtree: true });
      });
      await card(page, "d_two").locator("a.tcard").click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { web325?: boolean }).web325 === true)).toBe(true);
      await expect(page.getByTestId("slide")).toHaveCount(0);
      // Today is as it was under it, at its own address, and the same card opens the item again.
      expect(await here(page)).toBe("/");
      await card(page, "d_two").locator("a.tcard").click();
      await expect(page.getByTestId("slide").locator('[data-open-item="d_two"]')).toBeVisible();
    });
  }

  for (const [width, list, aside] of [[1100, 360, false], [1180, 420, false], [1440, 420, false], [1680, 420, true], [1920, 420, true], [2560, 480, true]] as const) {
    test(`at ${width} wide the list's column is ${list}, the reading is never wider than its width says (640 to 800, web#427) and stands in the middle of its column${aside ? ", with the narrow column beside it" : ""}; nothing is wider than the screen`, async ({ page, request }) => {
      await start(page, request, { size: { width, height: 900 } });
      await expect(current(page)).toHaveAttribute("data-item", "d_new");
      const col = (await page.getByTestId("split-list").boundingBox())!;
      expect(Math.round(col.width)).toBe(list);
      // Against the screen's left edge (no screen has a rail), not in the middle of the screen.
      expect(Math.round(col.x)).toBe(0);
      const p = (await panel(page).boundingBox())!;
      expect(Math.round(p.x + p.width)).toBe(width);
      const read = (await panel(page).locator("section.read").boundingBox())!;
      expect(read.width).toBeLessThanOrEqual(readWidth(width));
      // From 1280 the column has room for the whole of it (less a scroll bar's width at most).
      if (width >= 1440) expect(read.width).toBeGreaterThanOrEqual(readWidth(width) - 16);
      const side = page.getByTestId("item-aside");
      await expect(side).toHaveCount(aside ? 1 : 0);
      const group = aside ? { x: read.x, right: (await side.boundingBox())!.x + (await side.boundingBox())!.width } : { x: read.x, right: read.x + read.width };
      if (aside) expect(Math.round((await side.boundingBox())!.width)).toBe(240);
      // The same room at both sides (a scroll bar's width apart at most).
      expect(Math.abs(group.x - p.x - (p.x + p.width - group.right))).toBeLessThanOrEqual(16);
      // The foot reaches both edges of the column, and its buttons are on one line.
      const foot = (await page.getByTestId("panel-foot").boundingBox())!;
      expect(Math.abs(foot.width - p.width)).toBeLessThanOrEqual(16);
      const tops = await page.locator(".panel-row").locator("a, button").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)));
      expect(new Set(tops).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await shot(page, `today-zh-${width}`);
    });
  }

  test("the narrow column says where the item is from, when it was saved, how long it has left, the verdict and the key fact, and the reading does not say them a second time", async ({ page, request }) => {
    await start(page, request, { size: { width: 1920, height: 1000 } });
    const side = page.getByTestId("item-aside");
    await expect(side.locator("dt")).toHaveText(["来源", "存入", "保留", "判定", "关键事实"]);
    await expect(side).toContainText("xhslink.com");
    await expect(side).toContainText("还剩 30 天");
    // The fake writes the key fact itself: whatever it is, it is here and not in the reading.
    expect((await side.locator("dd").last().textContent())!.trim().length).toBeGreaterThan(0);
    await expect(panel(page).locator("section.read dt")).toHaveText(["内容概述", "要点"]);
    await expect(page.getByTestId("item-meta")).toHaveCount(0);
  });

  // Looked at on 1.47.0 afterwards (web#325, comment 7679023171): from 1680 wide the row of buttons stood in the middle
  // of the column, under the reading, and went up 57 px when "seen" was pressed.
  for (const size of [{ width: 1680, height: 1050 }, { width: 1728, height: 1117 }, { width: 1920, height: 1080 }]) {
    test(`at ${size.width} by ${size.height}, with the narrow column, the foot of a short item ends at the bottom of the window, and "seen" pressed twice leaves the "seen" button where it was to the pixel`, async ({ page, request }) => {
      // Readings of three lengths, none of them as tall as the window.
      const list = [
        { id: "s_one", title: "第一条：短的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: { verdict: "good_to_know", summary: "一句。", points: ["一条要点。"] } },
        { id: "s_two", title: "第二条：长一些的", url: "https://two.example/2", age_ms: 3 * HOUR, analysis: { verdict: "worth_deep_dive", summary: "第二条的概述，写得长一些：".repeat(6), points: Array.from({ length: 5 }, (_, n) => `要点 ${n + 1}：${"说得细一点。".repeat(4)}`) } },
        { id: "s_three", title: "第三条：不长不短", url: "https://three.example/3", age_ms: 5 * HOUR, analysis: an("skippable", 3) },
        { id: "s_four", title: "第四条", url: "https://four.example/4", age_ms: 7 * HOUR, analysis: an("good_to_know", 4) },
      ];
      await start(page, request, { size, list });
      await expect(current(page)).toHaveAttribute("data-item", "s_one");
      await expect(page.getByTestId("item-aside")).toBeVisible();
      const foot = page.getByTestId("panel-foot");
      const seen = panel(page).locator('[data-act="seen"]');
      const bottom = async () => {
        const b = (await foot.boundingBox())!;
        return b.y + b.height;
      };
      const at = async () => {
        const b = (await seen.boundingBox())!;
        return [b.x, b.y, b.width, b.height];
      };
      expect(await bottom()).toBe(size.height);
      // The reading is short: it ends well above the foot, which is not under it but at the bottom.
      const read = (await panel(page).locator("section.read").boundingBox())!;
      expect((await foot.boundingBox())!.y - (read.y + read.height)).toBeGreaterThan(200);
      const first = await at();
      await shot(page, `foot-${size.width}-1`);
      for (const next of ["s_two", "s_three"]) {
        // Pressed one after the other with the hand where it is, more than half a second apart.
        await aHandLater(page);
        await seen.click();
        await expect(current(page)).toHaveAttribute("data-item", next);
        await expect(panel(page).locator(`[data-open-item="${next}"] section.read`)).toBeVisible();
        expect(await bottom()).toBe(size.height);
        expect(await at()).toEqual(first);
        await shot(page, `foot-${size.width}-${next}`);
      }
      // The narrow column is still beside the reading, at its top.
      const [side, head] = [(await page.getByTestId("item-aside").boundingBox())!, (await panel(page).locator(".item-head").boundingBox())!];
      expect(Math.round(side.y)).toBe(Math.round(head.y));
    });
  }

  test("with no item named, the newest one that has a reading and was not dealt with is open, not one that is still being worked on, could not be read or was dealt with; the address is left as it is and the keys go on from that card", async ({ page, request }) => {
    const list: Record<string, unknown>[] = [
      { id: "w_new", title: "刚存的，还在处理", url: "https://new.example/1", age_ms: 1 * MIN, analysis: null, working: true },
      { id: "w_unread", title: "读不了的", url: "https://unread.example/2", age_ms: 20 * MIN, analysis: { unavailable: true } },
      { id: "w_seen", title: "看过了的", url: "https://seen.example/3", age_ms: 1 * HOUR, analysis: an("good_to_know", 3), signal: "seen" },
      { id: "w_read", title: "有解读、还没处理的", url: "https://read.example/4", age_ms: 2 * HOUR, analysis: an("worth_deep_dive", 4) },
      { id: "w_older", title: "更早的一条", url: "https://older.example/5", age_ms: 4 * HOUR, analysis: an("good_to_know", 5) },
    ];
    await start(page, request, { list });
    await expect(current(page)).toHaveAttribute("data-item", "w_read");
    await expect(current(page)).toHaveCount(1);
    await expect(panel(page).locator("h1")).toContainText("有解读、还没处理的");
    // A reading, and the three actions under it.
    await expect(panel(page).locator("section.read")).toBeVisible();
    await expect(panel(page).locator('[data-act="seen"]')).toBeVisible();
    expect(await here(page)).toBe("/");
    await shot(page, "default-zh-1280");
    // The reading of the newest one arrives while this one is being read: this one stays.
    list[0] = { ...list[0], analysis: an("good_to_know", 1), working: false };
    expect((await request.post("/__test/today-items", { data: { items: list } })).ok()).toBe(true);
    // (The list asks again when the page comes to the front; the 15 seconds between two asks are not waited for.)
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(card(page, "w_new")).toContainText("第 1 条的概述");
    await expect(current(page)).toHaveAttribute("data-item", "w_read");
    await expect(panel(page).locator("h1")).toContainText("有解读、还没处理的");
    // The keys go on from the open card.
    await page.keyboard.press("ArrowDown");
    await expect(current(page)).toHaveAttribute("data-item", "w_older");
    // Opened anew, the newest one has a reading now and is the one.
    await page.goto("/");
    await expect(current(page)).toHaveAttribute("data-item", "w_new");
  });

  test("with no item that has a reading and was not dealt with, the newest one is open as before", async ({ page, request }) => {
    const list = [
      { id: "w_new", title: "刚存的，还在处理", url: "https://new.example/1", age_ms: 1 * MIN, analysis: null, working: true },
      { id: "w_seen", title: "看过了的", url: "https://seen.example/3", age_ms: 1 * HOUR, analysis: an("good_to_know", 3), signal: "seen" },
    ];
    await start(page, request, { list });
    await expect(current(page)).toHaveAttribute("data-item", "w_new");
    expect(await here(page)).toBe("/");
    // The keys go on from it to what is on the screen: what was dealt with is under the line at the foot of the list
    // (web#368), and is reached once that line is open.
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/item\/w_new$/);
    await page.getByTestId("today-handled").locator("button").click();
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/\/item\/w_seen$/);
    await expect(page.locator('li.today-row[data-item="w_seen"] a')).toHaveAttribute("aria-current", "true");
  });

  test("in English at 1100 wide the row of buttons is on one line and uncut, with the conversation's way in said short", async ({ page, request }) => {
    await start(page, request, { lang: "en", size: { width: 1100, height: 800 } });
    await expect(current(page)).toHaveAttribute("data-item", "d_new");
    const row = page.locator(".panel-row");
    const words = await row.locator("a, button").allTextContents();
    expect(words.slice(-3)).toEqual(["Not interested", "Seen", "Deep dive"]);
    expect(words[0]).toBe("View original");
    const cut = await row.locator("a, button").evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().height > 50).length);
    expect(cut).toBe(0);
    const tops = await row.locator("a, button").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await shot(page, "today-en-1100");
  });
});
