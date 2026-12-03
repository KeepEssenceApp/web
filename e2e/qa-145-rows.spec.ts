// internal-qa#145, project open #87 (a)(b): on the two-column layout (from 1100 px) Today's items not handled yet are
// one list, newest saved first, each the same row whatever state it is in; the four fields of the analysis and the three
// actions are in the panel, for the selected item. Below 1100 px Today is as it was.
// (`qa-145.spec.ts` is another part of the same issue: the deep-dive queue's rows.)
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, swipe } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

const list = (page: Page) => page.getByTestId("split-list");
const panel = (page: Page) => page.getByTestId("panel");
const row = (page: Page, id: string) => list(page).locator(`.today-row[data-item="${id}"]`);
const part = (page: Page, id: string, name: "source" | "preview" | "state") => row(page, id).locator(`[data-part="${name}"]`);

/** Saves a piece of text through the contract, as another device of the same account would. It is the newest save. */
async function saveText(page: Page, request: APIRequestContext, text: string, title?: string): Promise<string> {
  const res = await request.post("/v1/items", {
    headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": randomUUID() },
    data: { kind: "text", text, ...(title ? { title } : {}) },
  });
  expect(res.status()).toBe(201);
  return (await res.json()).item_id;
}

interface Frame {
  /** The rows of the list, top to bottom. */
  order: string[];
  /** Each row's top and height on the screen, CSS px. */
  at: Record<string, { y: number; h: number }>;
  /** Window, list column and panel: how far each is scrolled. */
  scroll: number[];
  /** The row marked as the open one, and the item the panel shows. */
  current: string | null;
  open: string | null;
  /** Where the list column is. */
  list: { x: number; w: number };
  /** The status bar above the rows: how high it is, and how far down in it each of its cells stands. */
  bar: { h: number; lines: number[] };
}
const frame = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const listEl = document.querySelector<HTMLElement>('[data-testid="split-list"]')!;
    const panelEl = document.querySelector<HTMLElement>('[data-testid="panel"]')!;
    const rows = [...listEl.querySelectorAll<HTMLElement>(".today-row")];
    const at: Record<string, { y: number; h: number }> = {};
    for (const r of rows) {
      const b = r.closest("li")!.getBoundingClientRect();
      at[r.dataset.item!] = { y: b.y, h: b.height };
    }
    const lb = listEl.getBoundingClientRect();
    const barEl = listEl.querySelector<HTMLElement>(".status-wide");
    const bb = barEl?.getBoundingClientRect();
    return {
      order: rows.map((r) => r.dataset.item!),
      at,
      scroll: [window.scrollY, listEl.scrollTop, panelEl.scrollTop],
      current: listEl.querySelector<HTMLElement>('.today-row[aria-current="true"]')?.dataset.item ?? null,
      open: panelEl.querySelector("[data-open-item]")?.getAttribute("data-open-item") ?? null,
      list: { x: lb.x, w: lb.width },
      bar: { h: bb?.height ?? 0, lines: barEl ? [...barEl.querySelectorAll(".status-cell")].map((c) => Math.round(c.getBoundingClientRect().top - bb!.top)) : [] },
    };
  });

/**
 * What the user sees did not move (Project's criterion, internal-qa#145 comment 7376799319 §4): the rows are in the same order,
 * every one is where it was on the screen to within 1 CSS px and exactly as high, the same row is selected and the panel shows
 * the same item, and the window and the panel are scrolled as they were. How far the list column says it is scrolled is not part
 * of it: when something above the rows grows, the browser changes that number so that the rows stay where they are. It is kept
 * with the test's notes, not judged. The status bar above the rows is part of it (comment 7377338501 §1): it is as high as it
 * was, and each of its cells is on the line it was on.
 */
function expectUnmoved(now: Frame, base: Frame, what: string) {
  expect(now.bar, `${what}: the status bar`).toEqual(base.bar);
  expect(now.order, what).toEqual(base.order);
  for (const id of base.order) {
    expect(Math.abs(now.at[id].y - base.at[id].y), `${what}: ${id} went from y ${base.at[id].y} to ${now.at[id].y}`).toBeLessThanOrEqual(1);
    expect(now.at[id].h, `${what}: the height of ${id}`).toBe(base.at[id].h);
  }
  expect([now.current, now.open], what).toEqual([base.current, base.open]);
  expect([now.scroll[0], now.scroll[2]], `${what}: the window and the panel`).toEqual([base.scroll[0], base.scroll[2]]);
  test.info().annotations.push({ type: "list column scrollTop", description: `${what}: ${base.scroll[1]} → ${now.scroll[1]}` });
}

/**
 * Watches from inside the page every different thing the two columns show for one item, in order: where it is in the list (its
 * row among the ones not handled, or its line under "handled today") and whether the panel shows a mark. Gives the way to read
 * what was seen so far. A state that shows for one frame is in it too.
 */
async function watchStates(page: Page, id: string) {
  await page.evaluate((item) => {
    const log: string[] = [];
    (window as unknown as { __states: string[] }).__states = log;
    const look = () => {
      const count = (sel: string) => document.querySelectorAll(sel).length;
      const open = count(`[data-testid="split-list"] .today-row[data-item="${item}"]`);
      const handled = count(`[data-testid="split-list"] [data-handled="${item}"]`);
      const marked = count(`[data-testid="panel"] [data-open-item="${item}"] [data-testid="item-state"]`);
      const now = `${open ? "open" : handled ? "handled" : "nowhere"} / ${marked ? "marked" : "plain"}`;
      if (log[log.length - 1] !== now) log.push(now);
    };
    look();
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  }, id);
  return () => page.evaluate(() => (window as unknown as { __states: string[] }).__states);
}

const A = "it_saved"; // "写给自己的发布检查单", saved two minutes before the test, not sorted yet
const SUMMARY = "这是一份刚交回的解读，内容是编的。";

test.describe("internal-qa#145 at 1280 × 900, DPR 1", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");

  test("A saved before B, A selected: through A's three states the order stays B → A, B does not move, A keeps its height and the panel stays A; the analysis opens in the panel and can be acted on there", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page);
    const B = await saveText(page, request, "蓝杯刻度草图\n杯壁上每隔五十毫升画一道线。");
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();

    // Frame 1: A is not sorted yet.
    await expect(row(page, A)).toHaveAttribute("data-stage", "saved");
    await expect(part(page, A, "state")).toHaveText("刚存入，等分派");
    await expect(part(page, A, "preview")).toHaveText("还没解读。");
    await expect(part(page, A, "source")).toContainText("notes.example.net · ");
    await expect(part(page, A, "source")).toContainText("存入");
    const f1 = await frame(page);
    expect(f1.order.slice(0, 2)).toEqual([B, A]);
    expect(f1.scroll).toEqual([0, 0, 0]);
    expect(f1.current).toBe(A);
    expect(f1.open).toBe(A);
    // Nothing to decide yet: no action in the panel, and never one in the list.
    await expect(panel(page).locator(".actions button")).toHaveCount(0);
    await expect(list(page).locator(".actions")).toHaveCount(0);

    // Frame 2: A is sorted and waits for its analysis. The page learns of it by its own quiet ask.
    expect((await request.post("/__test/triage", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "triaged");
    await expect(part(page, A, "state")).toContainText(/^等 .+ 解读/);
    await expect(part(page, A, "preview")).toHaveText("还没解读。");
    const f2 = await frame(page);
    expectUnmoved(f2, f1, "sorted");

    // Frame 3: the analysis is handed in. The row stays a row where it was; the reading is in the panel.
    expect((await request.post("/__test/analyse", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "analysed");
    await expect(part(page, A, "preview")).toHaveText(SUMMARY);
    await expect(part(page, A, "state")).toHaveText(/ 解读$/);
    const f3 = await frame(page);
    expectUnmoved(f3, f1, "analysed");
    // With nothing above the rows changing, they are exactly where they were, and the list column is not scrolled either.
    expect(f3.at[B]).toEqual(f1.at[B]);
    expect(f3.at[A]).toEqual(f1.at[A]);
    expect(f3.scroll).toEqual([0, 0, 0]);
    // The four fields and the three actions: in the panel, not in the list.
    const shown = panel(page).locator(`[data-open-item="${A}"]`);
    await expect(shown.locator(".summary")).toHaveText(SUMMARY);
    await expect(shown.locator(".fields dt")).toHaveText(["内容概述", "关键事实", "要点", "判定"]);
    await expect(shown.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
    await expect(shown.locator(".actionbar")).toBeInViewport();
    await expect(list(page).locator(".fields, .actions, .card.analysis, .waiting")).toHaveCount(0);

    // Acting in the panel acts on A: it goes to "handled today", B stays where it is, the panel still shows A and the way back.
    // The list shows it at once, before the core has answered (the core is made slow for this one press).
    expect((await request.post("/__test/delay", { data: { ms: 1500 } })).ok()).toBe(true);
    const marked = page.waitForRequest((r) => r.method() === "PUT" && new URL(r.url()).pathname === `/v1/items/${A}/signal`);
    await shown.locator(".actions button", { hasText: "看过了" }).click();
    await expect(row(page, A)).toHaveCount(0, { timeout: 700 });
    await expect(shown.getByTestId("item-state")).toContainText("看过了", { timeout: 700 });
    await marked;
    expect((await request.post("/__test/delay", { data: { ms: 0 } })).ok()).toBe(true);
    await expect(row(page, A)).toHaveCount(0);
    await expect(list(page).locator(`[data-handled="${A}"]`)).toHaveCount(1);
    await expect(shown.getByTestId("item-state")).toContainText("看过了");
    const f4 = await frame(page);
    expect(f4.at[B]).toEqual(f1.at[B]);
    expect(f4.open).toBe(A);
    // The way back puts A where it was.
    await shown.getByTestId("item-state").getByRole("button", { name: "挽回" }).click();
    await expect(row(page, A)).toHaveAttribute("aria-current", "true");
    const f5 = await frame(page);
    expectUnmoved(f5, f1, "restored");
  });

  test("the same three states with the list column scrolled down 550 px and fourteen more items: no row moves on the screen", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page);
    const B = await saveText(page, request, "蓝杯刻度草图\n杯壁上每隔五十毫升画一道线。");
    for (let n = 1; n <= 14; n++) await saveText(page, request, `合成条目 ${n}\n只为把列表撑长。`);
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await list(page).evaluate((el) => (el.scrollTop = 550));
    const f1 = await frame(page);
    expect(f1.scroll).toEqual([0, 550, 0]);
    expect(f1.order).toHaveLength(21);
    expect(f1.order.indexOf(B) + 1).toBe(f1.order.indexOf(A));
    expect([f1.current, f1.open]).toEqual([A, A]);

    expect((await request.post("/__test/triage", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "triaged");
    await page.waitForLoadState("networkidle");
    expectUnmoved(await frame(page), f1, "sorted, scrolled");

    expect((await request.post("/__test/analyse", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "analysed");
    await expect(panel(page).locator(`[data-open-item="${A}"] .actions button`)).toHaveCount(3);
    await page.waitForLoadState("networkidle");
    expectUnmoved(await frame(page), f1, "analysed, scrolled");
  });

  test("one list by the time saved: an item with an analysis sits between two without, under one heading; every row is equally high and each has its four parts", async ({ page, request }) => {
    await signIn(page);
    const LONG = await saveText(page, request, "正文。", "一个很长很长的标题，".repeat(12));
    await page.goto("/");
    await expect(row(page, LONG)).toBeVisible();
    // The seed, by the time saved: two without an analysis, then four with one. The queued one is handled, not here.
    await expect.poll(async () => (await frame(page)).order).toEqual([LONG, "it_saved", "it_triaged", "it_worth", "it_know", "it_skip", "it_unavail"]);
    const heads = await page.locator(".today h2.label").evaluateAll((els) => els.map((e) => e.textContent));
    expect(heads).toEqual(["还没处理的 · 新存入的在前 · 现有 7 条"]);
    await expect(list(page).locator('[data-part="handled"] summary')).toHaveText("今天处理过的 · 1 条");

    // The one between: `it_triaged` gets its analysis and stays between the save before it and the save after it.
    expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
    await page.reload();
    await expect(row(page, "it_triaged")).toHaveAttribute("data-stage", "analysed");
    expect((await frame(page)).order).toEqual([LONG, "it_saved", "it_triaged", "it_worth", "it_know", "it_skip", "it_unavail"]);

    // Every row: a title, the source and the time saved, a preview, a state.
    for (const id of ["it_saved", "it_triaged", "it_worth", "it_unavail"]) {
      await expect(row(page, id).locator("a.title-clip")).toHaveAttribute("href", `/item/${id}`);
      await expect(part(page, id, "source")).toContainText("存入");
      await expect(part(page, id, "preview")).not.toBeEmpty();
      await expect(part(page, id, "state")).not.toBeEmpty();
    }
    await expect(part(page, "it_worth", "source")).toContainText("blog.example.dev · ");
    await expect(part(page, "it_worth", "preview")).toHaveText("用租约解决任务队列里「一份活两个人做」的问题，给出了三条可照做的规则。");
    await expect(part(page, "it_worth", "state")).toHaveText("内置助手 解读");
    // What could not be read is said where the preview is.
    await expect(part(page, "it_unavail", "preview")).toHaveText("没取到内容");
    // The verdict, the key points and the actions are not in a row.
    await expect(list(page).locator(".today-rows")).not.toContainText("值得深挖");
    await expect(list(page).locator(".today-rows button")).toHaveCount(0);

    // Like height: every row is as high as every other, in each of the three states, and so is the one whose title would
    // take several lines. That title is cut at one line (all of it is in its `title`), so a title that grows once the page
    // has been read cannot make its row higher. It does not make the column wider either.
    const f = await frame(page);
    const heights = f.order.map((id) => f.at[id].h);
    expect(new Set(heights).size, `rows: ${heights.join(", ")}`).toBe(1);
    const titleHeight = (id: string) => row(page, id).locator("a.title-clip").evaluate((el) => el.getBoundingClientRect().height);
    expect(await titleHeight(LONG)).toBe(await titleHeight("it_saved"));
    await expect(row(page, LONG).locator("a.title-clip")).toHaveAttribute("title", "一个很长很长的标题，".repeat(12));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  // QA's three orders (internal-qa#145, comment 7376401660). The mark is pressed in the panel and its write is held. Meanwhile
  // the list's own quiet ask (an item is still waiting for its analysis, so it asks every 15 s) comes back with the core's
  // state from before the write. The item must not go back among the ones not handled while the panel says it is marked.
  for (const order of [
    { name: "the list is read again before the mark is answered, then the core takes it", quietFirst: true, taken: true },
    { name: "the list is read again before the mark is answered, then the core refuses it", quietFirst: true, taken: false },
    { name: "the core takes the mark before the list is read again (the control)", quietFirst: false, taken: true },
  ]) {
    test(`a mark pressed in the panel is one state in both columns until the core has answered: ${order.name}`, async ({ page }) => {
      const id = "it_know";
      await page.clock.install();
      await signIn(page);
      await row(page, id).locator("a.title-clip").click();
      const shown = panel(page).locator(`[data-open-item="${id}"]`);
      await expect(shown.locator(".actions button")).toHaveCount(3);
      await page.waitForLoadState("networkidle");

      const states = await watchStates(page, id);
      expect(await states()).toEqual(["open / plain"]);

      // Only this item's mark is held; its answer is the core's own, or a refusal in the core's envelope.
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      let reached!: () => void;
      const sent = new Promise<void>((done) => (reached = done));
      await page.route(`**/v1/items/${id}/signal`, async (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        reached();
        await held;
        if (order.taken) await route.continue();
        else await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { code: "forbidden", message: "这一条现在不能标。" } }) });
      });
      const lists = { n: 0 };
      page.on("response", (r) => {
        if (r.request().method() === "GET" && new URL(r.url()).pathname === "/v1/items") lists.n++;
      });

      await shown.locator(".actions button", { hasText: "看过了" }).click();
      await sent;
      await expect(row(page, id)).toHaveCount(0);
      await expect(shown.getByTestId("item-state")).toContainText("看过了");
      expect(await states()).toEqual(["open / plain", "handled / marked"]);

      if (order.quietFirst) {
        // The quiet ask goes out and comes back while the write is still held.
        const before = lists.n;
        await page.clock.fastForward(15500);
        await expect.poll(() => lists.n).toBeGreaterThan(before);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(300);
        expect(await states()).toEqual(["open / plain", "handled / marked"]);
      }

      release();
      if (order.taken) {
        // Taken: nothing moves again. The reads that follow the answer say the same.
        await expect.poll(() => lists.n, { timeout: 5000 }).toBeGreaterThan(order.quietFirst ? 1 : 0);
        await page.waitForLoadState("networkidle");
        if (!order.quietFirst) {
          const before = lists.n;
          await page.clock.fastForward(15500);
          await expect.poll(() => lists.n).toBeGreaterThan(before);
          await page.waitForLoadState("networkidle");
        }
        await page.waitForTimeout(300);
        await expect(list(page).locator(`[data-handled="${id}"]`)).toHaveCount(1);
        expect(await states()).toEqual(["open / plain", "handled / marked"]);
      } else {
        // Refused: the reason is said, and the two columns go back together: the row where it was, the mark gone from the panel.
        // No moment with the row back and the mark still there, or the other way round; the reads that follow change nothing.
        await expect(page.locator(".said.bad")).toContainText("这一条现在不能标。");
        await expect(row(page, id)).toHaveAttribute("aria-current", "true");
        await expect(shown.getByTestId("item-state")).toHaveCount(0);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(300);
        expect(await states()).toEqual(["open / plain", "handled / marked", "open / plain"]);
      }
    });
  }

  // After a refusal one of the two reads that follow it is held (QA, internal-qa#145 comment 7376899198). The two columns go
  // back together at the refusal and do not wait for either read: with the list's read held the list is not left "handled"
  // beside a panel that took the mark back, and with the item's read held the panel is not left "marked" beside a list that put
  // the row back.
  for (const read of [
    { name: "the list's read is held", path: (_: string) => "/v1/items" },
    { name: "the item's read is held", path: (id: string) => `/v1/items/${id}` },
  ]) {
    test(`a refused mark goes back in both columns at once, whichever read is still on its way: ${read.name}`, async ({ page }) => {
      const id = "it_know";
      await signIn(page);
      await row(page, id).locator("a.title-clip").click();
      const shown = panel(page).locator(`[data-open-item="${id}"]`);
      await expect(shown.locator(".actions button")).toHaveCount(3);
      await page.waitForLoadState("networkidle");
      const states = await watchStates(page, id);

      // The core refuses the mark (500, its own envelope) after a moment; from then on the one read is held.
      let refused = false;
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      const waiting = { n: 0 };
      await page.route(`**/v1/items/${id}/signal`, async (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        await new Promise((done) => setTimeout(done, 200));
        refused = true;
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "现在标不了，请稍后再试。" } }) });
      });
      await page.route(
        (url) => url.pathname === read.path(id),
        async (route) => {
          if (route.request().method() === "GET" && refused) {
            waiting.n++;
            await held;
          }
          await route.continue();
        },
      );

      await shown.locator(".actions button", { hasText: "看过了" }).click();
      await expect(page.locator(".said.bad")).toContainText("现在标不了，请稍后再试。");
      const now = async () => ({ open: await row(page, id).count(), handled: await list(page).locator(`[data-handled="${id}"]`).count(), marked: await shown.getByTestId("item-state").count() });
      // At the error, with the read still held: the row is back and the mark is gone. The same 1.2 s later.
      expect(await now()).toEqual({ open: 1, handled: 0, marked: 0 });
      await expect.poll(() => waiting.n).toBeGreaterThan(0);
      await page.waitForTimeout(1200);
      expect(await now()).toEqual({ open: 1, handled: 0, marked: 0 });
      expect(await states()).toEqual(["open / plain", "handled / marked", "open / plain"]);
      // Where the keyboard is after the taking back: kept with the test's notes. (The button that was pressed is left out while
      // the mark shows, as on the item's own page.)
      test.info().annotations.push({ type: "focus after the refusal", description: await page.evaluate(() => (document.activeElement ? `${document.activeElement.tagName.toLowerCase()}${document.activeElement.className ? "." + String(document.activeElement.className).replace(/\s+/g, ".") : ""}` : "none")) });

      // The held read comes back: nothing changes.
      release();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);
      expect(await now()).toEqual({ open: 1, handled: 0, marked: 0 });
      expect(await states()).toEqual(["open / plain", "handled / marked", "open / plain"]);
      await expect(row(page, id)).toHaveAttribute("aria-current", "true");
      await expect(shown.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
    });
  }

  test("the up and down keys go through the list in the order shown; Escape closes the panel", async ({ page }) => {
    await signIn(page);
    await row(page, "it_saved").locator("a.title-clip").click();
    await expect(page).toHaveURL(/\/item\/it_saved$/);
    for (const id of ["it_triaged", "it_worth", "it_know"]) {
      await page.keyboard.press("ArrowDown");
      await expect(page).toHaveURL(new RegExp(`/item/${id}$`));
      await expect(row(page, id)).toHaveAttribute("aria-current", "true");
      await expect(panel(page).locator(`[data-open-item="${id}"]`)).toBeVisible();
    }
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(/\/item\/it_worth$/);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/$/);
    await expect(panel(page).getByTestId("panel-rest")).toBeVisible();
    await expect(list(page).locator("[aria-current]")).toHaveCount(0);
  });

  test("in English: the heading names the order, and a row says the same three states", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page);
    await expect(page.locator(".today h2.label")).toHaveText(["Not handled yet · newest saved first · 6 here now"]);
    await expect(part(page, "it_saved", "state")).toHaveText("Just saved, waiting for triage");
    await expect(part(page, "it_saved", "preview")).toHaveText("Not analysed yet.");
    await expect(part(page, "it_saved", "source")).toContainText(/notes\.example\.net · Saved /);
    await expect(part(page, "it_triaged", "state")).toContainText(/^Waiting for /);
    await expect(part(page, "it_worth", "state")).toContainText(/^Analysis by /);
  });
});

for (const width of [1280, 1440]) {
  test.describe(`internal-qa#145 at ${width} × 900`, () => {
    test.use({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");

    test("select A, press B, back to A: the panel's title, original and actions follow the selected id; a long original does not push the list column", async ({ page, request }) => {
      await signIn(page);
      // B: a long original, with a run of 3,000 characters that has no place to break.
      const body = `长正文的第一行\n${"没有空格的一长串".repeat(375)}\n${"这是一段很长的正文。".repeat(1500)}`;
      const B = await saveText(page, request, body);
      await page.goto("/");
      await expect(row(page, B)).toBeVisible();
      const before = await frame(page);
      const A = "it_worth";

      const showsA = async () => {
        const shown = panel(page).locator(`[data-open-item="${A}"]`);
        await expect(page).toHaveURL(new RegExp(`/item/${A}$`));
        await expect(shown.locator(".item-title")).toContainText("租约与认领：一份活怎么只归一个人");
        await expect(shown.locator("details.original a.link")).toHaveAttribute("href", "https://blog.example.dev/leases");
        await expect(shown.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
        await expect(row(page, A)).toHaveAttribute("aria-current", "true");
        await expect(list(page).locator('[aria-current="true"]')).toHaveCount(1);
        await expect(panel(page).locator("[data-open-item]")).toHaveCount(1);
      };

      await row(page, A).click({ position: { x: 300, y: 50 } });
      await showsA();

      // B: its own title and original, and nothing to decide yet.
      await row(page, B).click({ position: { x: 300, y: 50 } });
      const shownB = panel(page).locator(`[data-open-item="${B}"]`);
      await expect(page).toHaveURL(new RegExp(`/item/${B}$`));
      await expect(shownB.locator(".item-title")).toContainText("长正文的第一行");
      await expect(shownB.locator("details.original")).toHaveAttribute("open", "");
      await expect(shownB.locator(".original-body")).toContainText("这是一段很长的正文。");
      await expect(shownB.locator(".actions button")).toHaveCount(0);
      await expect(row(page, B)).toHaveAttribute("aria-current", "true");
      await expect(row(page, A)).not.toHaveAttribute("aria-current", "true");
      await expect(panel(page).locator("[data-open-item]")).toHaveCount(1);
      // The long original stays in the panel: the list column is where it was and as wide, no row moved, the page is no wider than the window.
      const withB = await frame(page);
      expect(withB.list).toEqual(before.list);
      expect(withB.order).toEqual(before.order);
      expect(withB.at).toEqual(before.at);
      const fit = await page.evaluate(() => {
        const p = document.querySelector<HTMLElement>('[data-testid="panel"]')!;
        const body = p.querySelector<HTMLElement>(".original-body")!;
        return {
          page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          panelRight: p.getBoundingClientRect().right <= window.innerWidth,
          panelWide: p.scrollWidth <= p.clientWidth,
          bodyInPanel: body.getBoundingClientRect().right <= p.getBoundingClientRect().right,
        };
      });
      expect(fit).toEqual({ page: true, panelRight: true, panelWide: true, bodyInPanel: true });
      // The panel scrolls on its own; the list does not move with it.
      await panel(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));
      expect(await panel(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect((await frame(page)).scroll.slice(0, 2)).toEqual([0, 0]);

      // Back to A: the panel is A again, from its top, and what is pressed there is done to A.
      await row(page, A).click({ position: { x: 300, y: 50 } });
      await showsA();
      expect((await frame(page)).scroll[2]).toBe(0);
      const marked = page.waitForRequest((r) => r.method() === "PUT" && /\/v1\/items\/[^/]+\/signal$/.test(new URL(r.url()).pathname));
      await panel(page).locator(".actions button", { hasText: "不感兴趣" }).click();
      expect(new URL((await marked).url()).pathname).toBe(`/v1/items/${A}/signal`);
      await expect(row(page, A)).toHaveCount(0);
      await expect(row(page, B)).toBeVisible();
      await expect(panel(page).locator(`[data-open-item="${A}"]`).getByTestId("item-state")).toContainText("不感兴趣");
    });
  });
}

test.describe("internal-qa#145 on a wide touch screen (1280 × 900)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });

  test("a row with an analysis swipes as the card does: right into the deep-dive queue, left to not interested; a row without one does not swipe", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one wide touch screen is enough");
    await signIn(page);
    await expect(row(page, "it_know")).toBeVisible();
    await expect(panel(page)).toBeVisible();
    await expect(list(page).locator("li:has(> .swipe) .today-row")).toHaveCount(4);
    await expect(list(page).locator('li:has(> .swipe) .today-row[data-stage="analysed"]')).toHaveCount(4);

    await swipe(page, '.today-row[data-item="it_know"]', 220);
    await expect(page.locator(".said")).toContainText("已加入深挖队列。");
    await expect(row(page, "it_know")).toHaveCount(0);
    await swipe(page, '.today-row[data-item="it_skip"]', -220);
    await expect(page.locator(".said")).toContainText("标了不感兴趣。");
    await expect(row(page, "it_skip")).toHaveCount(0);
    // A short drag does nothing; a row nobody has analysed has nothing to swipe to.
    await swipe(page, '.today-row[data-item="it_worth"]', 40);
    await expect(row(page, "it_worth")).toBeVisible();
    await swipe(page, '.today-row[data-item="it_saved"]', 220);
    await expect(row(page, "it_saved")).toBeVisible();
    await expect(list(page).locator('[data-part="handled"] summary')).toHaveText("今天处理过的 · 3 条");
  });
});

// ---------------------------------------------------------------- below 1100 px: as it was
const asBefore = async (page: Page) => {
  // No list column, no panel, no row of the new kind.
  await expect(page.getByTestId("split-list")).toHaveCount(0);
  await expect(page.locator(".today-rows, .today-row")).toHaveCount(0);
  // The analyses first, newest analysis first, as cards with their four fields and three actions; then the lighter rows.
  await expect(page.locator(".today h2.label")).toHaveText(["解读 · 新的在前 · 现有 4 条", "还没解读的条目 · 现有 2 条"]);
  expect(await page.locator(".today .cards .card.analysis").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")))).toEqual(["it_worth", "it_know", "it_skip", "it_unavail"]);
  expect(await page.locator(".today .waiting-list li.waiting").evaluateAll((els) => els.map((e) => e.getAttribute("data-item")))).toEqual(["it_saved", "it_triaged"]);
  const card = page.locator('.card.analysis[data-item="it_worth"]');
  await expect(card.locator(".fields dt")).toHaveText(["内容概述", "关键事实", "要点", "判定"]);
  await expect(card.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
  await expect(page.locator('.waiting[data-item="it_saved"] p')).toHaveText("notes.example.net · 刚存入，等分派");
  // In: the item is a page of its own. Back: Today again, as it was.
  await card.locator("h3 a").click();
  await expect(page).toHaveURL(/\/item\/it_worth$/);
  await expect(page.locator('[data-open-item="it_worth"] .item-title')).toContainText("租约与认领：一份活怎么只归一个人");
  await expect(page.locator(".today")).toHaveCount(0);
  await expect(page.locator('[data-open-item="it_worth"] .actions button')).toHaveText(["深挖", "不感兴趣", "看过了"]);
  await page.locator("a.back").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".today .cards .card.analysis")).toHaveCount(4);
  await page.locator('.waiting[data-item="it_saved"] a').click();
  await expect(page).toHaveURL(/\/item\/it_saved$/);
  await page.goBack();
  await expect(page.locator(".today .waiting-list li.waiting")).toHaveCount(2);
  // An action on the card still works from the list.
  await card.locator(".actions button", { hasText: "看过了" }).click();
  await expect(page.locator(".said")).toContainText("标了看过了。");
  await expect(card).toHaveCount(0);
};

test.describe("internal-qa#145 at 1099 × 900: one column, as before", () => {
  test.use({ viewport: { width: 1099, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the phone has its own case");
  test("the cards and the lighter rows in their two groups; an item opens as its own page and goes back", async ({ page }) => {
    await signIn(page);
    await asBefore(page);
  });
});

test("internal-qa#145 on a phone: one column, as before", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the phone project");
  await signIn(page);
  await asBefore(page);
});

test.describe("internal-qa#145 across the 1100 px line", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "resizing a desktop window");
  test("at 1100 px the list is rows beside the panel; one pixel narrower it is the cards on one column, and the open item is its own page", async ({ page }) => {
    await signIn(page, "/item/it_worth");
    await expect(row(page, "it_worth")).toHaveAttribute("aria-current", "true");
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect(row(page, "it_worth")).toHaveAttribute("aria-current", "true");
    await expect(page.locator(".card.analysis")).toHaveCount(0);
    await page.setViewportSize({ width: 1099, height: 900 });
    await expect(page.getByTestId("split-list")).toHaveCount(0);
    await expect(page.locator('[data-open-item="it_worth"] .item-title')).toBeVisible();
    await page.locator("a.back").click();
    await expect(page.locator(".today .cards .card.analysis")).toHaveCount(4);
    await expect(page.locator(".today-row")).toHaveCount(0);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect(list(page).locator(".today-row")).toHaveCount(6);
    await expect(page.locator(".card.analysis")).toHaveCount(0);
  });
});
