// web#902 (user experience, ticket 898 c8235067268). The question's Delete was pressed and the answer to the deletion
// never comes to the page. The page did not stop waiting: back on an item the core had deleted, it showed "Reading…"
// for as long as anyone looked, and said neither that the item was deleted nor that it was not. Now it waits twenty
// seconds from the press (somewhere between fifteen and thirty: the cases hold to that, not to the number) and then
// says what it knows by then:
//   - the item's read has been answered by the core's own "there is no such item": it is deleted. The person goes back
//     to the list they are at, the row is gone, and "Deleted." is said once;
//   - the item can still be read, or its read gave nothing: it was not deleted, in the sentence that names the item
//     and says there is no connection; the item, its row and Delete are there, and Delete can be pressed again;
//   - an answer that comes after that says nothing more and moves nobody.
//
// The page's clock is a made-up one, so that nothing here waits twenty seconds. The answer is kept from the page by
// `page.route`, with service workers blocked. Chromium; WebKit is read by hand.
//
// A file of its own with a step in the first leg of `e2e-today`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.use({ serviceWorkers: "block" });

const MIN = 60_000;
const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
const THREE = [
  { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
  { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
  { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
];
const ID = "v_one";
const DELETED = "已删除。";
const NONE = "没有这个东西。";
const NOT_DELETED = "「第一条：最新存入的」没删成：连不上，请稍后再试。";
/** Part of every sentence that says an item was not deleted. */
const NOT = "没删成";
/** Before this much of the page's clock has gone by since the press nothing is given up, and by this much it is. */
const NOT_YET = 14_000;
const BY_THEN = 30_000;
/**
 * The page's clock goes on a second at a time from `NOT_YET` until something is said, and no further than `BY_THEN`:
 * a sentence goes by itself five seconds after it is said, so the clock is not run past it.
 */
const untilSaid = async (page: Page, from = NOT_YET) => {
  for (let at = from; at < BY_THEN; at += 1000) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(60);
    if (await page.locator(".said").filter({ visible: true }).count()) return;
  }
};
const slide = '[data-testid="slide"]';
const panel = '[data-testid="panel"]';
const row = '[data-open="/item/v_one"]';
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
// That a sentence is not said is looked at once, at that moment: a look that waits would see it go by itself.
const said = (page: Page) => page.locator(".said").filter({ visible: true });
/**
 * What is said at this moment, looked at once (ticket 957): `untilSaid` has run the page's clock to `BY_THEN` at the
 * most, and a look that waits would give the page seven seconds more of it, so that a limit of 38 seconds passed.
 */
const saidNow = (page: Page) => said(page).allTextContents();
const isDelete = (r: { method(): string; url(): string }) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${ID}`;

/**
 * The answer to the deletion is kept from the page until `let_` is called. `atCore` true: the core is asked at once
 * and deletes the item, and `deletedAtCore` says when it has; false: the core is asked only when `let_` is called.
 */
const answerHeld = async (page: Page, atCore: boolean) => {
  let go = () => {};
  const gate = new Promise<void>((open) => (go = open));
  let done = () => {};
  const deletedAtCore = new Promise<void>((open) => (done = open));
  await page.route(new RegExp(`/v1/items/${ID}$`), async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    if (!atCore) await gate;
    const answer = await route.fetch();
    done();
    await gate;
    await route.fulfill({ response: answer }).catch(() => {});
  });
  return { let_: go, deletedAtCore };
};

/** The item is open at this width, the page's clock is made up, and the question's Delete has just been pressed. */
const pressed = async (page: Page, request: APIRequestContext, width: number) => {
  await reset(request);
  expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 860 });
  await page.clock.install();
  await signIn(page, "/");
  await page.waitForLoadState("networkidle");
  if (width === 390) {
    await page.evaluate(() => {
      history.pushState(null, "", "/item/v_one");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  } else if (width < 1100) await page.locator(row).filter({ visible: true }).first().click();
  const within = width === 390 ? page.locator("body") : page.locator(width < 1100 ? slide : panel);
  await expect(within.locator(`[data-open-item="${ID}"] h1`)).toHaveCount(1);
  const question = within.getByRole("alertdialog");
  const sends: string[] = [];
  page.on("request", (r) => void (isDelete(r) && sends.push(r.url())));
  await within.locator("button.btn.quiet.danger").click();
  await expect(question).toHaveCount(1);
  const sent = page.waitForRequest(isDelete);
  await question.locator("button").first().click();
  await sent;
  await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
  return { within, question, sends };
};

test.describe("web#902: the answer to the deletion never comes, and after twenty seconds the page says what it knows", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the widths are set here");
  });

  const BACK = [
    {
      name: "beside Today's list, 1280 wide",
      width: 1280,
      away: (page: Page) => page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click(), awayAt: "/item/v_three",
      back: (page: Page) => page.locator(`[data-testid="split-list"] ${row}`).click(),
      front: "v_two" as string | null,
    },
    {
      name: "in the layer over Today, 900 wide",
      width: 900,
      away: async (page: Page) => {
        await page.getByTestId("slide-scrim").click({ position: { x: 8, y: 300 } });
        await expect(page.locator(slide)).toHaveCount(0);
      },
      awayAt: "/",
      back: (page: Page) => page.locator(row).filter({ visible: true }).first().click(),
      front: null as string | null,
    },
  ];
  for (const place of BACK) {
    test(`${place.name}; away, and back to the item once the core has deleted it, and the answer to the deletion never comes: after twenty seconds the list is in front without the row and Deleted is said once; the answer, come later, says nothing more`, async ({ page, request }) => {
      const { let_, deletedAtCore } = await answerHeld(page, true);
      const { sends } = await pressed(page, request, place.width);
      await place.away(page);
      await expect.poll(() => here(page)).toBe(place.awayAt);
      await deletedAtCore;
      const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${ID}`);
      await place.back(page);
      await expect.poll(() => here(page)).toBe("/item/v_one");
      expect((await read).status()).toBe(404);
      // Not yet: the page still waits, where the person is, and says nothing.
      await page.clock.runFor(NOT_YET);
      expect(await here(page)).toBe("/item/v_one");
      expect(await page.getByText(DELETED).count()).toBe(0);
      expect(await page.getByText(NOT).count()).toBe(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      // And by now it does not.
      await untilSaid(page);
      expect(await saidNow(page)).toEqual([DELETED]);
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.locator(row)).toHaveCount(0);
      if (place.front) await expect(page.locator(`${panel} [data-open-item="${place.front}"] h1`)).toHaveCount(1);
      else await expect(page.locator(slide)).toHaveCount(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      expect(await page.getByText(NOT).count()).toBe(0);
      expect(await page.getByText(DELETED).count()).toBe(1);
      // The answer comes after all: not a second sentence, and nobody is moved.
      let_();
      await page.waitForTimeout(600);
      expect(await page.getByText(DELETED).count()).toBe(1);
      expect(await page.getByText(NOT).count()).toBe(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      expect(await here(page)).toBe("/");
      expect(sends).toHaveLength(1);
    });
  }

  test("beside Today's list, 1280 wide, never left, the core not reached: after twenty seconds the sentence names the item, the question is still there and its Delete can be pressed; the core's answer, come later, says nothing more", async ({ page, request }) => {
    const { let_, deletedAtCore } = await answerHeld(page, false);
    const { question, sends } = await pressed(page, request, 1280);
    const at = await here(page);
    await page.clock.runFor(NOT_YET);
    await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
    expect(await page.getByText(NOT).count()).toBe(0);
    await untilSaid(page);
    expect(await saidNow(page)).toEqual([NOT_DELETED]);
    expect(await page.getByText(NOT).count()).toBe(1);
    await expect(question).toHaveCount(1);
    await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "false");
    await expect(question.locator("button").first()).not.toHaveAttribute("aria-disabled", "true");
    await expect(question.locator("button").first()).toBeEnabled();
    await expect(page.locator(`${panel} [data-open-item="${ID}"] h1`)).toHaveCount(1);
    await expect(page.locator(`[data-testid="split-list"] ${row}`)).toHaveCount(1);
    expect(await here(page)).toBe(at);
    expect(await page.getByText(DELETED).count()).toBe(0);
    expect(sends).toHaveLength(1);
    // The request the page gave up reaches the core after all, and its answer comes: nothing more is said.
    let_();
    await deletedAtCore;
    await page.waitForTimeout(600);
    expect(await page.getByText(DELETED).count()).toBe(0);
    expect(await page.getByText(NOT).count()).toBe(1);
    expect(await here(page)).toBe(at);
    expect(sends).toHaveLength(1);
  });

  test("beside Today's list, 1280 wide, the third item pressed and not come back from, the core not reached: after twenty seconds the sentence names the item where they are, and its row is still there", async ({ page, request }) => {
    await answerHeld(page, false);
    const { sends } = await pressed(page, request, 1280);
    await page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click();
    await expect(page.locator(`${panel} [data-open-item="v_three"] h1`)).toHaveCount(1);
    await page.clock.runFor(NOT_YET);
    expect(await page.getByText(NOT).count()).toBe(0);
    await untilSaid(page);
    expect(await saidNow(page)).toEqual([NOT_DELETED]);
    expect(await here(page)).toBe("/item/v_three");
    await expect(page.locator(`${panel} [data-open-item="v_three"] h1`)).toHaveCount(1);
    await expect(page.locator(`[data-testid="split-list"] ${row}`)).toHaveCount(1);
    expect(await page.getByText(DELETED).count()).toBe(0);
    expect(sends).toHaveLength(1);
  });

  test("beside Today's list, 1280 wide; away and back to the item while it is being deleted, and its read fails with 500: after twenty seconds the sentence names the item and Deleted is not said", async ({ page, request }) => {
    const { let_, deletedAtCore } = await answerHeld(page, true);
    const { sends } = await pressed(page, request, 1280);
    await BACK[0].away(page);
    await expect.poll(() => here(page)).toBe("/item/v_three");
    await deletedAtCore;
    expect((await request.post("/__test/fail-next", { data: { method: "GET", path: `^/v1/items/${ID}$`, always: true } })).ok()).toBe(true);
    await BACK[0].back(page);
    await expect(page.locator(panel).getByText("出错了，请稍后再试。")).toHaveCount(1);
    await untilSaid(page, 0);
    expect(await saidNow(page)).toEqual([NOT_DELETED]);
    expect(await here(page)).toBe("/item/v_one");
    expect(await page.getByText(DELETED).count()).toBe(0);
    let_();
    await page.waitForTimeout(600);
    expect(await page.getByText(DELETED).count()).toBe(0);
    expect(sends).toHaveLength(1);
  });
});
