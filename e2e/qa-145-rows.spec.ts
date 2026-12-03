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
      // The keyboard is back on the button that was pressed (Project's ruling 7377338501 §2), with the read still held.
      await expect(shown.locator('.actions button[data-act="seen"]')).toBeFocused();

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
    await expect(page.locator(".said")).toContainText("标了不感兴趣，已移到「今天处理过的」。");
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
  // The one-line title and the row without a verdict are for the list beside the panel only: here the title may take two
  // lines and the verdict is on the card, as on main (Project's ruling 7377379712 §3).
  expect(await card.locator("h3 a.title-clip").evaluate((el) => getComputedStyle(el).webkitLineClamp)).toBe("2");
  await expect(card.locator(".fields dd").last()).toHaveText("值得深挖");
  await expect(page.locator('.waiting[data-item="it_saved"] p')).toHaveText("notes.example.net · 刚存入，等分派");
  // In: the item is a page of its own. Back: Today again, as it was.
  await card.locator("h3 a").click();
  await expect(page).toHaveURL(/\/item\/it_worth$/);
  await expect(page.locator('[data-open-item="it_worth"] .item-title')).toContainText("租约与认领：一份活怎么只归一个人");
  await expect(page.locator('[data-open-item="it_worth"] .fields dd').last()).toHaveText("值得深挖");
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
  await expect(page.locator(".said")).toContainText("标了看过了，已移到「今天处理过的」。");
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

// ---------------------------------------------------------------- the status bar above the list
// Project's ruling on internal-qa#145, 7377338501 §1 (QA 7377344674, the tester 7377414906): with 22 saved today and 17 waiting,
// one analysis landing made the bar's last cell go to a second line, the bar grew from 98.39 to 151.98 px and every row under it
// moved down 53.59 px. Beside the panel the bar is as high whatever its figures are.

/** The text of an item nobody will open: only there to be counted, or to make the list long. */
const filler = (n: number) => `合成条目 ${n}\n只为把列表撑长。`;
const B_TEXT = "蓝杯刻度草图\n杯壁上每隔五十毫升画一道线。";

/**
 * Makes the day's two counts: `older` more saves that lie under the seed's items (each is made a day and a bit old, so the rows
 * the case watches stay near the top), `analysed` of them analysed at once, then B, and then `newer` saves that lie over B (so
 * that B and A are that many rows down, and on the screen when the column is scrolled). With the seed (7 saved today, 2
 * waiting) the bar says `7 + older + 1 + newer` saved and `2 + older - analysed + 1 + newer` waiting.
 */
async function fill(page: Page, request: APIRequestContext, older: number, analysed = 0, newer = 0): Promise<string> {
  for (let n = 1; n <= older; n++) {
    const id = await saveText(page, request, filler(n));
    expect((await request.post("/__test/item-age", { data: { item_id: id, days: 1 + n / 1000 } })).ok()).toBe(true);
    if (n <= analysed) expect((await request.post("/__test/analyse", { data: { item_id: id } })).ok()).toBe(true);
  }
  const B = await saveText(page, request, B_TEXT);
  for (let n = 1; n <= newer; n++) await saveText(page, request, filler(older + n));
  return B;
}

/** The two counts, as the bar's first cell says them. */
const counts = (page: Page) => list(page).locator(".status-wide .status-cell").first().locator("span.quiet");

/**
 * What is not whole in the bar: a word or a figure that reaches out of its own cell or note, a cell or note that reaches out of
 * the bar, anything a style cuts or hides. An empty list means every word and every figure is all there to read.
 */
const cutInBar = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="split-list"] .status-wide')!;
    const bb = bar.getBoundingClientRect();
    const column = document.querySelector<HTMLElement>('[data-testid="split-list"]')!.getBoundingClientRect();
    const out: string[] = [];
    const range = document.createRange();
    for (const part of bar.querySelectorAll<HTMLElement>(".status-cell, .status-notes > *")) {
      const pb = part.getBoundingClientRect();
      const name = (part.textContent ?? "").slice(0, 24);
      if (pb.left < bb.left - 0.5 || pb.right > bb.right + 0.5 || pb.bottom > bb.bottom + 0.5) out.push(`${name}: reaches out of the bar`);
      if (pb.right > column.right) out.push(`${name}: reaches out of the list column`);
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) if (r.left < pb.left - 0.5 || r.right > pb.right + 0.5 || r.top < pb.top - 0.5 || r.bottom > pb.bottom + 0.5) out.push(`${name}: "${node.textContent}" reaches out of its place`);
      }
      for (const el of [part, ...part.querySelectorAll<HTMLElement>("*")]) {
        const cs = getComputedStyle(el);
        if (cs.textOverflow !== "clip" || cs.overflow !== "visible" || cs.visibility !== "visible") out.push(`${name}: cut or hidden by a style`);
      }
    }
    return out;
  });

/**
 * A (the seed's item that is not sorted yet) goes through its three states with the list column scrolled `start` px down; after
 * the third the bar says `after`. In every frame the bar is as high as in the first and every row is where it was.
 */
async function throughThreeStates(page: Page, request: APIRequestContext, o: { start: number; before: string; after: string }) {
  await expect(counts(page)).toHaveText(o.before);
  await page.waitForLoadState("networkidle");
  await list(page).evaluate((el, y) => (el.scrollTop = y), o.start);
  const f1 = await frame(page);
  expect(f1.scroll).toEqual([0, o.start, 0]);
  expect([f1.current, f1.open]).toEqual([A, A]);
  expect(await cutInBar(page)).toEqual([]);

  expect((await request.post("/__test/triage", { data: { item_id: A } })).ok()).toBe(true);
  await page.clock.fastForward(15500);
  await expect(row(page, A)).toHaveAttribute("data-stage", "triaged");
  await page.waitForLoadState("networkidle");
  expectUnmoved(await frame(page), f1, "sorted");

  expect((await request.post("/__test/analyse", { data: { item_id: A } })).ok()).toBe(true);
  await page.clock.fastForward(15500);
  await expect(row(page, A)).toHaveAttribute("data-stage", "analysed");
  // The bar is told when an analysis lands: it says one fewer waiting.
  await expect(counts(page)).toHaveText(o.after);
  await expect(panel(page).locator(`[data-open-item="${A}"] .actions button`)).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  const f3 = await frame(page);
  expectUnmoved(f3, f1, "analysed");
  expect(await cutInBar(page)).toEqual([]);
  return { f1, f3 };
}

test.describe("internal-qa#145: the status bar above the list is as high whatever its figures are, 1280 × 900", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");

  // From the top B and A are the first two rows. For the column scrolled 550 px down, four of the fifteen saves are made after B,
  // so B and A are the fifth and sixth rows: on the screen in all three frames there too.
  for (const { start, newer } of [
    { start: 0, newer: 0 },
    { start: 550, newer: 4 },
  ]) {
    test(`QA's sample, 22 saved today and 17 waiting, then 16, the list column ${start} px down: the bar keeps its height and its lines, and A and B stay where they are on the screen`, async ({ page, request }) => {
      await page.clock.install();
      await signIn(page);
      const B = await fill(page, request, 14 - newer, 0, newer);
      await page.goto(`/item/${A}`);
      await expect(row(page, B)).toBeVisible();
      await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
      const { f1, f3 } = await throughThreeStates(page, request, { start, before: "今天存入了 22 条 · 17 条在等", after: "今天存入了 22 条 · 16 条在等" });
      expect(f1.order.slice(newer, newer + 2)).toEqual([B, A]);
      expect(f1.order).toHaveLength(21);
      for (const id of [A, B]) {
        expect(Math.abs(f3.at[id].y - f1.at[id].y), `${id}: ${f1.at[id].y} → ${f3.at[id].y}`).toBeLessThanOrEqual(1);
        // Both are inside the list column and over the two ways to save, in the first frame and in the last.
        await expect(row(page, id)).toBeInViewport({ ratio: 1 });
        for (const f of [f1, f3]) expect(f.at[id].y, `${id} is under the top of the window`).toBeGreaterThanOrEqual(0);
      }
      test.info().annotations.push({ type: "frames", description: JSON.stringify({ start, bar: [f1.bar, f3.bar], A: [f1.at[A], f3.at[A]], B: [f1.at[B], f3.at[B]], scroll: [f1.scroll, f3.scroll] }) });
    });
  }

  test("the last waiting item is analysed and the note about the oldest one goes: the bar keeps its height, with another note left and with none", async ({ page, request }) => {
    for (const reason of ["not_yet_time", null]) {
      await reset(request, { no_digest_reason: reason });
      await page.clock.install();
      await signIn(page);
      // Only A waits: the seed's other waiting item is analysed, and B is analysed as soon as it is saved.
      expect((await request.post("/__test/analyse", { data: { item_id: "it_triaged" } })).ok()).toBe(true);
      const B = await saveText(page, request, B_TEXT);
      expect((await request.post("/__test/analyse", { data: { item_id: B } })).ok()).toBe(true);
      await page.goto(`/item/${A}`);
      await expect(row(page, B)).toBeVisible();
      await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
      const notes = () => list(page).locator(".status-notes > *").allTextContents();
      await expect(counts(page)).toHaveText("今天存入了 8 条 · 1 条在等");
      expect((await notes()).map((n) => n.replace(/\d+月\d+日/, "某日"))).toEqual(reason ? ["最早的一条 某日 删除", "今天的每日摘要还没到时间"] : ["最早的一条 某日 删除"]);
      await throughThreeStates(page, request, { start: 0, before: "今天存入了 8 条 · 1 条在等", after: "今天存入了 8 条 · 0 条在等" });
      // Nothing waits: the note about the oldest waiting item is gone, and the line it stood on is kept.
      expect(await notes()).toEqual(reason ? ["今天的每日摘要还没到时间"] : []);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("in English at 1280 × 900: the same sample, the same result", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.clock.install();
    await signIn(page);
    const B = await fill(page, request, 14);
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
    await throughThreeStates(page, request, { start: 0, before: "22 saved today · 17 waiting", after: "22 saved today · 16 waiting" });
  });
});

test.describe("internal-qa#145: the status bar on the narrowest two-column screen, 1100 × 900", () => {
  test.use({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  for (const sample of [
    { name: "three figures: 120 saved today and 105 waiting, then 104", analysed: 10, before: "今天存入了 120 条 · 105 条在等", after: "今天存入了 120 条 · 104 条在等" },
    { name: "a figure fewer: 120 saved today and 100 waiting, then 99", analysed: 15, before: "今天存入了 120 条 · 100 条在等", after: "今天存入了 120 条 · 99 条在等" },
  ]) {
    test(`${sample.name}: the bar keeps its height, every figure is whole, and A and B stay where they are`, async ({ page, request }) => {
      await page.clock.install();
      await signIn(page);
      const B = await fill(page, request, 112, sample.analysed);
      await page.goto(`/item/${A}`);
      await expect(row(page, B)).toBeVisible();
      await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
      const { f1, f3 } = await throughThreeStates(page, request, { start: 0, before: sample.before, after: sample.after });
      expect(f1.order.slice(0, 2)).toEqual([B, A]);
      for (const id of [A, B]) {
        expect(Math.abs(f3.at[id].y - f1.at[id].y), `${id}: ${f1.at[id].y} → ${f3.at[id].y}`).toBeLessThanOrEqual(1);
        await expect(row(page, id)).toBeInViewport();
      }
      // The two counts are one line, and the page is no wider than the window.
      expect(await counts(page).evaluate((el) => el.getClientRects().length)).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      test.info().annotations.push({ type: "frames", description: JSON.stringify({ bar: [f1.bar, f3.bar], A: [f1.at[A], f3.at[A]], B: [f1.at[B], f3.at[B]] }) });
    });
  }

  test("in English, 22 saved today and 17 waiting, then 16: the same", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await page.clock.install();
    await signIn(page);
    const B = await fill(page, request, 14);
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
    await throughThreeStates(page, request, { start: 0, before: "22 saved today · 17 waiting", after: "22 saved today · 16 waiting" });
  });
});

// ---------------------------------------------------------------- the note that says why there is no daily digest today
// Project's ruling 7379744109 §3, and §4 item 4 of it. The bar's second note changes what it says in the very frame an analysis
// lands: past the time for the digest, the day's first analysis turns "no analysis today, so no daily digest" into "today's daily
// digest is due: … writes it on its next visit", and the digest being written takes the note away. At 1280 px in Chinese the
// longer sentence had a second line, so the bar grew from 151.98 to 172.78 px and every row went down 20.8 px; at 1100 px in
// English the sentence that does not name the writer yet had a third line for as long as the settings took to answer. Beside the
// panel the bar is as high whichever of its sentences the note says, or none.

const A_TEXT = "写给自己的发布检查单\n发布前逐条核对。";
const noDigestNote = (page: Page) => list(page).getByTestId("status-no-digest");
const ROOMS = ".status-wide .status-note-room";
/** What the note says, by the reason the core gives; `named` is the last one once the page knows who writes the digest. */
const NOTE = {
  zh: {
    not_yet_time: "今天的每日摘要还没到时间",
    nothing_analysed: "今天还没有解读，所以没有每日摘要",
    no_assistant: "没有指定出每日摘要的助手，所以今天不会出",
    waiting_for_assistant: "今天的每日摘要该出了：出每日摘要的助手下次来时出",
    named: "今天的每日摘要该出了：内置助手下次来时出",
  },
  en: {
    not_yet_time: "It is not time for today's daily digest yet",
    nothing_analysed: "No analysis today, so no daily digest",
    no_assistant: "No assistant is set to write the daily digest, so none is written today",
    waiting_for_assistant: "Today's daily digest is due: it is written on the next visit of the assistant that writes it",
    named: "Today's daily digest is due: 内置助手 writes it on its next visit",
  },
};
type NoteLang = keyof typeof NOTE;

/**
 * Every height the bar has from now on, in order, one entry per change. It is measured at each change of the list column as the
 * change is made, so a height the bar had for less than a frame is in it too.
 */
async function watchBar(page: Page) {
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { __bar: number[] }).__bar = seen;
    const column = document.querySelector<HTMLElement>('[data-testid="split-list"]')!;
    const look = () => {
      const h = column.querySelector<HTMLElement>(".status-wide")?.getBoundingClientRect().height;
      if (h !== undefined && seen[seen.length - 1] !== h) seen.push(h);
    };
    look();
    new MutationObserver(look).observe(column, { subtree: true, childList: true, characterData: true, attributes: true });
    new ResizeObserver(look).observe(column.querySelector(".status-wide")!);
  });
  return () => page.evaluate(() => (window as unknown as { __bar: number[] }).__bar);
}

/** How high the note's own words are, first line to last, and how high the line kept for the notes is. */
const noteInItsRoom = (page: Page) =>
  noDigestNote(page).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()];
    return {
      words: Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top)),
      lines: new Set(rects.map((r) => Math.round(r.top))).size,
      room: el.closest(".status-notes-room")!.getBoundingClientRect().height,
      line: parseFloat(getComputedStyle(el).fontSize) * 1.6,
    };
  });

/**
 * Past the time for today's digest, nothing analysed today, an assistant set to write the digest: the note says "no analysis
 * today". A goes through its three states. Its analysis is the day's first, so the note changes with it: to the sentence that
 * speaks of "the assistant that writes it" while the settings that name it are on their way (held back here, to look at that
 * frame), then to the one that names it. Then the digest is written with what is analysed: the note goes, A is in the digest and
 * B still waits. The bar has one height through all of it, every figure and word is whole, and no row moves.
 */
async function noteChangesAsTheAnalysisLands(page: Page, request: APIRequestContext, lang: NoteLang, counts2: { before: string; after: string }) {
  const says = NOTE[lang];
  await page.clock.install();
  await signIn(page);
  const first = await saveText(page, request, A_TEXT);
  const B = await saveText(page, request, B_TEXT);
  let hold = false;
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/v1/settings", async (route) => {
    if (hold) await held;
    await route.continue();
  });
  await page.goto(`/item/${first}`);
  await expect(row(page, B)).toBeVisible();
  await expect(panel(page).locator(`[data-open-item="${first}"]`)).toBeVisible();
  await expect(counts(page)).toHaveText(counts2.before);
  await expect(noDigestNote(page)).toHaveText(says.nothing_analysed);
  await page.waitForLoadState("networkidle");
  const heights = await watchBar(page);
  const f1 = await frame(page);
  expect(f1.order).toEqual([B, first]);
  expect([f1.current, f1.open]).toEqual([first, first]);
  expect(await cutInBar(page)).toEqual([]);

  expect((await request.post("/__test/triage", { data: { item_id: first } })).ok()).toBe(true);
  await page.clock.fastForward(15500);
  await expect(row(page, first)).toHaveAttribute("data-stage", "triaged");
  await page.waitForLoadState("networkidle");
  expectUnmoved(await frame(page), f1, "sorted");

  hold = true;
  expect((await request.post("/__test/analyse", { data: { item_id: first } })).ok()).toBe(true);
  await page.clock.fastForward(15500);
  await expect(row(page, first)).toHaveAttribute("data-stage", "analysed");
  await expect(counts(page)).toHaveText(counts2.after);
  // The digest is due now, and who writes it is not known yet.
  await expect(noDigestNote(page)).toHaveText(says.waiting_for_assistant);
  expectUnmoved(await frame(page), f1, "analysed, the writer not known yet");
  expect(await cutInBar(page)).toEqual([]);
  // This is the longest of the sentences here, and the room kept is its own: less than a line is left under its last line.
  const fit = await noteInItsRoom(page);
  expect(fit.room - fit.words, JSON.stringify(fit)).toBeGreaterThanOrEqual(0);
  expect(fit.room - fit.words, JSON.stringify(fit)).toBeLessThan(fit.line);
  release();
  await expect(noDigestNote(page)).toHaveText(says.named);
  await page.waitForLoadState("networkidle");
  const f3 = await frame(page);
  expectUnmoved(f3, f1, "analysed, the writer named");
  expect(await cutInBar(page)).toEqual([]);

  // The digest is written with what is analysed. The bar asks for the status again within a minute: the note is gone.
  expect((await request.post("/__test/digest-today", { data: { only_analysed: true } })).ok()).toBe(true);
  await page.clock.fastForward(61000);
  await expect(noDigestNote(page)).toHaveCount(0);
  await expect(row(page, first)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  const f4 = await frame(page);
  expect(f4.bar, "the digest is written: the status bar").toEqual(f1.bar);
  expect(f4.order).toEqual([B]);
  expect(Math.abs(f4.at[B].y - f1.at[B].y), `the digest is written: B went from y ${f1.at[B].y} to ${f4.at[B].y}`).toBeLessThanOrEqual(1);
  expect(f4.at[B].h).toBe(f1.at[B].h);
  expect([f4.scroll[0], f4.scroll[2]]).toEqual([f1.scroll[0], f1.scroll[2]]);
  expect(await cutInBar(page)).toEqual([]);
  expect(await heights(), "every height the bar had, from the first frame to the last").toEqual([f1.bar.h]);
  test.info().annotations.push({ type: "frames", description: JSON.stringify({ bar: [f1.bar, f3.bar, f4.bar], lines: fit.lines, A: [f1.at[first], f3.at[first]], B: [f1.at[B], f3.at[B], f4.at[B]] }) });
}

/**
 * The seed with B added, once for every reason the core gives and once for none: each time the bar is as high and the rows are
 * where they were. The room kept is not something to read: the bar's text has the sentence that is shown and no other, and a
 * screen reader is not told of the rest.
 */
async function everyReason(page: Page, request: APIRequestContext, lang: NoteLang) {
  const says = NOTE[lang];
  const seen: { reason: string | null; bar: Frame["bar"]; A: number; B: number }[] = [];
  for (const reason of [null, "not_yet_time", "nothing_analysed", "no_assistant", "waiting_for_assistant"] as const) {
    await reset(request, { no_digest_reason: reason, ...(lang === "en" ? { account_lang: "en" } : {}) });
    await signIn(page);
    const B = await saveText(page, request, B_TEXT);
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
    const shown = reason === "waiting_for_assistant" ? says.named : reason ? says[reason] : null;
    if (shown) await expect(noDigestNote(page)).toHaveText(shown);
    else await expect(noDigestNote(page)).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const f = await frame(page);
    expect(f.order.slice(0, 2)).toEqual([B, A]);
    expect(await cutInBar(page)).toEqual([]);
    seen.push({ reason, bar: f.bar, A: f.at[A].y, B: f.at[B].y });

    // Room is kept for the four reasons and for the sentence that names each of the seed's three assistants.
    await expect(list(page).locator(ROOMS)).toHaveCount(7);
    expect(await list(page).locator(ROOMS).evaluateAll((els) => els.every((el) => el.getAttribute("aria-hidden") === "true" && el.textContent === "" && el.childElementCount === 0))).toBe(true);
    const text = (await list(page).locator(".status-wide").evaluate((el) => el.textContent)) ?? "";
    for (const sentence of Object.values(says)) expect(text.split(sentence).length - 1, `"${sentence}" in the bar's text`).toBe(sentence === shown ? 1 : 0);
  }
  for (const s of seen) {
    expect(s.bar, `the reason is ${s.reason}: the status bar`).toEqual(seen[0].bar);
    expect(Math.abs(s.A - seen[0].A), `the reason is ${s.reason}: A is at y ${s.A}, with no reason at ${seen[0].A}`).toBeLessThanOrEqual(1);
    expect(Math.abs(s.B - seen[0].B), `the reason is ${s.reason}: B is at y ${s.B}, with no reason at ${seen[0].B}`).toBeLessThanOrEqual(1);
  }
  test.info().annotations.push({ type: "frames", description: JSON.stringify(seen) });
}

test.describe("internal-qa#145: the note about the daily digest changes or goes and the bar keeps its height, 1280 × 900", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test("in Chinese, past the time for the digest: the day's first analysis lands and the note says who writes the digest, then the digest is written and the note goes; one height all the way, A and B stay where they are", async ({ page, request }) => {
    await reset(request, { empty: true, digest_due: true });
    await noteChangesAsTheAnalysisLands(page, request, "zh", { before: "今天存入了 2 条 · 2 条在等", after: "今天存入了 2 条 · 1 条在等" });
  });

  for (const lang of ["zh", "en"] as const) {
    test(`in ${lang === "zh" ? "Chinese" : "English"}: every reason the core gives, and none: the bar is as high each time, and the room it keeps is not text`, async ({ page, request }) => {
      await everyReason(page, request, lang);
    });
  }
});

test.describe("internal-qa#145: the note about the daily digest on the narrowest two-column screen, 1100 × 900", () => {
  test.use({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");
  test.beforeEach(() => {
    test.setTimeout(90000);
  });

  test("in English, past the time for the digest: the day's first analysis lands and the note says who writes the digest, then the digest is written and the note goes; one height all the way, A and B stay where they are", async ({ page, request }) => {
    await reset(request, { empty: true, digest_due: true, account_lang: "en" });
    await noteChangesAsTheAnalysisLands(page, request, "en", { before: "2 saved today · 2 waiting", after: "2 saved today · 1 waiting" });
  });

  for (const lang of ["zh", "en"] as const) {
    test(`in ${lang === "zh" ? "Chinese" : "English"}: every reason the core gives, and none: the bar is as high each time, and the room it keeps is not text`, async ({ page, request }) => {
      await everyReason(page, request, lang);
    });
  }
});

test.describe("internal-qa#145: one column, 1099 × 900: the bar keeps no room", () => {
  test.use({ viewport: { width: 1099, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "a phone has the one-line bar");

  test("a pixel under the two-column layout the bar is as it was: nothing is kept for the note, and with nothing to note there is no line for it", async ({ page, request }) => {
    for (const reason of [null, "waiting_for_assistant"]) {
      await reset(request, { no_digest_reason: reason });
      await signIn(page);
      // Only the seed's two waiting items are left to wait or not: with them analysed there is nothing to note about the oldest.
      if (!reason) for (const id of [A, "it_triaged"]) expect((await request.post("/__test/analyse", { data: { item_id: id } })).ok()).toBe(true);
      await page.goto("/");
      const bar = page.locator(".page-head .status-wide");
      await expect(bar).toBeVisible();
      await expect(page.getByTestId("split-list")).toHaveCount(0);
      await expect(bar.locator(".status-cell").first().locator("span.quiet")).toHaveText(reason ? "今天存入了 7 条 · 2 条在等" : "今天存入了 7 条 · 0 条在等");
      if (reason) await expect(bar.getByTestId("status-no-digest")).toHaveText(NOTE.zh.named);
      await expect(bar.locator(".status-note-room")).toHaveCount(0);
      const laid = await bar.evaluate((el) => {
        const notes = el.querySelector<HTMLElement>(".status-notes")!;
        return { around: getComputedStyle(notes.parentElement!).display, notes: getComputedStyle(notes).display, parts: notes.childElementCount, h: notes.getBoundingClientRect().height };
      });
      // The notes lie in the bar itself, side by side on one line as before; with none, the line is not there.
      expect(laid).toEqual(reason ? { around: "contents", notes: "flex", parts: 2, h: laid.h } : { around: "contents", notes: "none", parts: 0, h: 0 });
      if (reason) expect(await bar.locator(".status-notes > *").evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size)).toBe(1);
    }
  });
});

// ---------------------------------------------------------------- a row's title is one line, and a row says no verdict
// Project's ruling 7377379712 §3: both as the candidate has them, with the limits it names.
test.describe("internal-qa#145: long titles and the verdict, 1280 × 900", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");

  const LONG_TITLE = "这个标题很长，是为了看一行放不下的时候怎么办。".repeat(9); // 207 characters
  const ADDRESS_TITLE = `https://example.com/${"averylongpathwithoutasinglespaceinit".repeat(7)}`;
  const VERDICTS = ["值得深挖", "知道就行", "可以略过", "Worth a deep dive", "Good to know", "Skippable"];

  test("a title of some 200 characters and one with no place to break: one line cut by the style sheet, all of it in the page and in the panel, the row as high as the others, the page no wider; no row says a verdict in any of the three states", async ({ page, request }) => {
    await page.clock.install();
    await signIn(page);
    const B = await fill(page, request, 14);
    const LONG = await saveText(page, request, "正文。", LONG_TITLE);
    const ADDRESS = await saveText(page, request, "正文。", ADDRESS_TITLE);
    await page.goto(`/item/${A}`);
    await expect(row(page, B)).toBeVisible();
    await expect(row(page, LONG)).toBeVisible();

    for (const [id, title] of [
      [LONG, LONG_TITLE],
      [ADDRESS, ADDRESS_TITLE],
    ]) {
      const link = row(page, id).locator("a.title-clip");
      // All of the title is the link's own text, so it is its name for a screen reader too: nothing was shortened in script.
      expect(await link.evaluate((el) => el.textContent)).toBe(title);
      await expect(row(page, id).getByRole("link", { name: title, exact: true })).toHaveCount(1);
      // One line, with the three dots the style sheet puts where it cuts.
      const look = await link.evaluate((el) => {
        const cs = getComputedStyle(el);
        const plain = document.querySelector<HTMLElement>('.today-row[data-item="it_saved"] a.title-clip')!;
        return { asHighAsAnother: el.getBoundingClientRect().height === plain.getBoundingClientRect().height, cut: el.scrollWidth > el.clientWidth, dots: cs.textOverflow, lines: cs.whiteSpace };
      });
      expect(look, title.slice(0, 20)).toEqual({ asHighAsAnother: true, cut: true, dots: "ellipsis", lines: "nowrap" });
    }
    // Every row is as high as every other: 133 px.
    const f = await frame(page);
    expect([...new Set(f.order.map((id) => f.at[id].h))]).toEqual([133]);
    // Nothing is wider than it is shown: the page, the list column, and no row reaches out of the column.
    expect(
      await page.evaluate(() => {
        const column = document.querySelector<HTMLElement>('[data-testid="split-list"]')!;
        const right = column.getBoundingClientRect().right;
        return {
          page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          column: column.scrollWidth <= column.clientWidth,
          rows: [...column.querySelectorAll(".today-row")].every((r) => r.getBoundingClientRect().right <= right),
        };
      }),
    ).toEqual({ page: true, column: true, rows: true });

    // Selected, the item shows all of its title in the panel, uncut.
    for (const [id, title] of [
      [LONG, LONG_TITLE],
      [ADDRESS, ADDRESS_TITLE],
    ]) {
      await row(page, id).locator("a.title-clip").click();
      const heading = panel(page).locator(`[data-open-item="${id}"] .item-title`);
      await expect(heading).toContainText(title);
      expect(await heading.evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight, dots: getComputedStyle(el).textOverflow }))).toEqual({ cut: false, dots: "clip" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }

    // The verdict is the fourth field in the panel. No row says one, whatever state its item is in.
    const noVerdictInRows = async (when: string) => {
      const said = await list(page).locator(".today-rows").innerText();
      for (const v of VERDICTS) expect(said, `${when}: ${v}`).not.toContain(v);
      await expect(list(page).locator(".today-rows .verdict-worth, .today-rows .state")).toHaveCount(0);
    };
    await row(page, A).locator("a.title-clip").click();
    await expect(panel(page).locator(`[data-open-item="${A}"]`)).toBeVisible();
    await noVerdictInRows("not sorted yet");
    expect((await request.post("/__test/triage", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "triaged");
    await noVerdictInRows("sorted");
    expect((await request.post("/__test/analyse", { data: { item_id: A } })).ok()).toBe(true);
    await page.clock.fastForward(15500);
    await expect(row(page, A)).toHaveAttribute("data-stage", "analysed");
    await noVerdictInRows("analysed");
    const shown = panel(page).locator(`[data-open-item="${A}"]`);
    await expect(shown.locator(".fields dt").nth(3)).toHaveText("判定");
    await expect(shown.locator(".fields dd").nth(3)).toHaveText("知道就行");
    // An item whose analysis says "worth a deep dive": said in the panel, not in its row.
    await row(page, "it_worth").locator("a.title-clip").click();
    await expect(panel(page).locator('[data-open-item="it_worth"] .fields dd').nth(3)).toHaveText("值得深挖");
    await noVerdictInRows("with a worth-a-deep-dive item open");
  });
});

// ---------------------------------------------------------------- where the keyboard is after a refusal
// Project's ruling 7377338501 §2. The button that was pressed leaves the page with the mark it made; when the core refuses, the
// mark is taken back and the keyboard goes to that button again, or to the item's row, and is never taken from the user.

/** Holds this item's mark until `release()`, then refuses it (500, the core's envelope). Gives `sent`: the mark has left the page. */
async function holdThenRefuse(page: Page, id: string) {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  let reached!: () => void;
  const sent = new Promise<void>((done) => (reached = done));
  await page.route(`**/v1/items/${id}/signal`, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    reached();
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "现在标不了，请稍后再试。" } }) });
  });
  return { release, sent, pass: () => page.unroute(`**/v1/items/${id}/signal`) };
}
const onNothing = (page: Page) => page.evaluate(() => !document.activeElement || document.activeElement === document.body);
const hasKeyboard = (within: ReturnType<typeof row>) => within.evaluate((el) => el === document.activeElement || el.contains(document.activeElement));

test.describe("internal-qa#145: the keyboard after a refused mark, 1280 × 860", () => {
  test.use({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  test.skip(({ isMobile }) => isMobile, "the two-column layout is for wide screens");
  const id = "it_know";

  /** Opens the item beside the list, holds its mark and presses the action in the panel. */
  async function pressHeld(page: Page, act: "seen" | "not_interested") {
    await signIn(page);
    await row(page, id).locator("a.title-clip").click();
    const shown = panel(page).locator(`[data-open-item="${id}"]`);
    await expect(shown.locator(".actions button")).toHaveCount(3);
    await page.waitForLoadState("networkidle");
    const mark = await holdThenRefuse(page, id);
    const button = shown.locator(`.actions button[data-act="${act}"]`);
    await expect(button).toHaveAttribute("data-of", id);
    await button.click();
    await mark.sent;
    await expect(row(page, id)).toHaveCount(0);
    await expect(shown.getByTestId("item-state")).toBeVisible();
    return { shown, mark, button };
  }
  const refused = async (page: Page) => {
    await expect(page.locator(".said.bad")).toContainText("现在标不了，请稍后再试。");
    await expect(row(page, id)).toHaveAttribute("data-stage", "analysed");
  };

  for (const [act, key, done] of [
    ["seen", "Enter", "看过了"],
    ["not_interested", "Space", "不感兴趣"],
  ] as const) {
    test(`pressed in the panel, the group's name not pressed (${done}): the keyboard is back on the same action of the same item, and ${key} tries again`, async ({ page }) => {
      const { shown, mark, button } = await pressHeld(page, act);
      // The button left with the mark: the keyboard is on nothing while the core is asked.
      expect(await onNothing(page)).toBe(true);
      mark.release();
      await refused(page);
      await expect(button).toBeFocused();
      await expect(shown.locator(".actions button")).toHaveText(["深挖", "不感兴趣", "看过了"]);
      // Not on the sentence that says the reason, and the row is the open one as before.
      expect(await page.locator(".said").evaluate((el) => el.contains(document.activeElement))).toBe(false);
      await expect(row(page, id)).toHaveAttribute("aria-current", "true");
      // The same key that presses a button tries again; this time the core takes it.
      await mark.pass();
      await page.keyboard.press(key);
      await expect(page.locator(".said > span")).toHaveText(`标了${done}，已移到「今天处理过的」。`);
      await expect(shown.getByTestId("item-state")).toContainText(done);
      await expect(list(page).locator(`[data-handled="${id}"]`)).toHaveCount(1);
    });
  }

  test("another item was selected while the core was asked: the keyboard stays on that item's row", async ({ page }) => {
    const { mark } = await pressHeld(page, "seen");
    await row(page, "it_worth").locator("a.title-clip").click();
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
    expect(await hasKeyboard(row(page, "it_worth"))).toBe(true);
    mark.release();
    await refused(page);
    // Well past the time the keyboard would have been moved in.
    await page.waitForTimeout(600);
    expect(await hasKeyboard(row(page, "it_worth"))).toBe(true);
    expect(await hasKeyboard(row(page, id))).toBe(false);
    await expect(row(page, "it_worth")).toHaveAttribute("aria-current", "true");
  });

  test("another control was pressed while the core was asked: the keyboard stays on it", async ({ page }) => {
    const { mark } = await pressHeld(page, "seen");
    const summary = list(page).locator('[data-part="handled"] summary');
    await summary.click();
    await expect(summary).toBeFocused();
    mark.release();
    await refused(page);
    await page.waitForTimeout(600);
    await expect(summary).toBeFocused();
  });

  test("the button is not on the page any more (the panel shows another item) and the keyboard is on nothing: it goes to the item's row, back where it was", async ({ page }) => {
    const { mark } = await pressHeld(page, "seen");
    await row(page, "it_worth").locator("a.title-clip").click();
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await onNothing(page)).toBe(true);
    mark.release();
    await refused(page);
    await expect.poll(() => hasKeyboard(row(page, id))).toBe(true);
    await expect(panel(page).locator('[data-open-item="it_worth"]')).toBeVisible();
  });

  test("the user has left Today when the core refuses: the reason is said there and the keyboard is left alone", async ({ page }) => {
    const { mark } = await pressHeld(page, "seen");
    await page.locator('nav a[href="/notes"]').first().click();
    await expect(page).toHaveURL(/\/notes$/);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    mark.release();
    await expect(page.locator(".said.bad")).toContainText("现在标不了，请稍后再试。");
    await page.waitForTimeout(600);
    expect(await onNothing(page)).toBe(true);
    await expect(page).toHaveURL(/\/notes$/);
  });
});

test.describe("internal-qa#145: the keyboard after a refused swipe on a wide touch screen (1280 × 900)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });

  test("a swipe has no button: the row is back where it was and has the keyboard", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "one wide touch screen is enough");
    await signIn(page);
    await expect(row(page, "it_skip")).toBeVisible();
    await request.post("/__test/fail-next", { data: { method: "PUT", path: "^/v1/items/it_skip/signal$" } });
    await swipe(page, '.today-row[data-item="it_skip"]', -220);
    await expect(page.locator(".said.bad")).toBeVisible();
    await expect(row(page, "it_skip")).toBeVisible();
    await expect(list(page).locator('[data-handled="it_skip"]')).toHaveCount(0);
    await expect.poll(() => hasKeyboard(row(page, "it_skip"))).toBe(true);
  });
});
