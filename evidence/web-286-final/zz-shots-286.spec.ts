// Pictures for web#286, before (main) and after (the branch). Not a test of anything: it is not committed.
// All content is the fake core's seed and the made-up entries below.
import { expect, test, type Page } from "@playwright/test";
import { resetAtNoon, signIn, NOON } from "./helpers";

const SIDE = process.env.SHOT_SIDE ?? "after";
const DIR = process.env.SHOT_DIR ?? ".scratch/shots";
const H = 3600e3;
const ago = (ms: number) => new Date(Date.parse(NOON) - ms).toISOString();
const REPORT = { read: "编的一份报告：读出来的。租约过期以后，原来的持有者可能还在写。三种做法各有代价。", found: "编的：另外查到的。两篇讲围栏令牌的文章，说法一致。", questions: ["编的第一问：围栏令牌要存在哪里？", "编的第二问：重放时怎么认出做过的那一步？"], assistant: { id: "as_adu", name: "阿读" } };
const FIVE = [
  { item_id: "it_queued", title: "durable-harness：可重放的工具调用", added_at: ago(1 * H), deep_read: "waiting" },
  { item_id: "it_worth", title: "租约与认领：一份活怎么只归一个人", added_at: ago(26 * H), deep_read: "reading" },
  { item_id: "d2_q1", title: "认领过期之后：重放安全的三种做法", added_at: ago(6 * 24 * H), deep_read: "ready", report: REPORT },
  { item_id: "it_unavail", title: "example.org 上的一个页面", added_at: ago(7 * 24 * H), deep_read: "waiting", unreadable: true },
  { item_id: "it_know", title: "十分钟看懂向量检索", added_at: ago(400 * 24 * H), deep_read: "none" },
];
const STATES = ["waiting", "reading", "ready", "failed", "none"];
const answerQueue = (page: Page) =>
  page.route(/\/v1\/deep-read-queue$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { entries: FIVE.map((e) => ({ report: null, went_at: null, ...e })) } }) : route.fallback()));

/** What moves has ended, and the mouse is on nothing (a button under it would be drawn as hovered). */
async function still(page: Page) {
  await page.mouse.move(2, 2);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  await page.waitForTimeout(250);
}

for (const lang of ["zh", "en"] as const) {
  test(`pictures (${lang})`, async ({ page, request }, info) => {
    test.setTimeout(120000);
    const phone = info.project.name === "phone";
    const shot = async (name: string) => {
      await still(page);
      await page.screenshot({ path: `${DIR}/${SIDE}-${name}-${phone ? "phone" : "desktop"}-${lang}.png` });
    };
    await resetAtNoon(request, page, lang === "en" ? { account_lang: "en" } : {});
    if (phone) await page.setViewportSize({ width: 360, height: 600 });

    await signIn(page, "/");
    await expect(page.locator("li.today-row").first()).toBeVisible();
    await shot("1-today");

    // The queue, with one entry in each state. (Routed for this page only from here on.)
    await answerQueue(page);
    await page.goto("/notes/queue");
    await expect(page.locator("main")).toContainText("认领过期之后");
    await shot("3-queue");

    if (SIDE === "after") {
      for (const [i, s] of STATES.entries()) {
        await page.goto(`/notes/queue?read=${FIVE[i].item_id}`);
        await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-state", s);
        await expect(page.getByTestId("entry-remove")).toBeVisible();
        await shot(`4-entry-${i + 1}-${s}`);
      }
    } else {
      // Before: a report was the one thing a row opened; the others had buttons on the row.
      if (phone) await page.locator('.queue-row[data-item="d2_q1"] .queue-title').click();
      else await page.goto("/notes/queue?read=d2_q1");
      await expect(page.locator(".report").first()).toBeVisible();
      await shot("4-entry-3-ready");
      await page.goto("/notes/queue");
      await page.getByRole("button", { name: lang === "zh" ? "深挖" : "Deep dive" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await shot("4-queue-row-pressed");
    }
    await page.unroute(/\/v1\/deep-read-queue$/);

    // The item's page, as it is, then with "Deep dive" pressed once.
    await page.goto("/item/it_worth");
    const dive = page.locator('[data-open-item="it_worth"] .actions button', { hasText: lang === "zh" ? "深挖" : "Deep dive" }).first();
    await expect(dive).toBeVisible();
    await shot("2-item");
    if (SIDE === "after") {
      // The way to another assistant, from the item, without the queue.
      const way = page.locator('[data-open-item="it_worth"]').getByTestId("item-elsewhere");
      await way.scrollIntoViewIfNeeded();
      await shot("2-item-ways");
      await way.click();
      await expect(page.getByTestId("dive-elsewhere").getByTestId("opening-line")).toBeVisible();
      await shot("2-item-elsewhere");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("dive-elsewhere")).toHaveCount(0);
    }
    await dive.click();
    if (SIDE === "after") await expect(page.locator(".said")).toBeVisible();
    else await expect(page.getByRole("dialog")).toBeVisible();
    await shot("2-item-pressed");
    if (SIDE !== "after") return;
    // Undo, as it stands now.
    await page.locator(".said button").click();
    await expect(page.locator('[data-open-item="it_worth"] [data-act="deep_dive"]')).not.toHaveAttribute("data-queued", "");
    await shot("2-item-undone");
    if (!phone) {
      // A desk: the item opened by its card, then "Deep dive"; then "Undo". (How it behaves now; web#650 is about it.)
      await page.goto("/");
      await page.locator('li.today-row[data-item="it_worth"] a.tcard').click();
      await expect(page.locator('[data-open-item="it_worth"]')).toBeVisible();
      await shot("6-card-opened");
      await page.locator('[data-open-item="it_worth"] [data-act="deep_dive"]').click();
      await expect(page.locator(".said")).toBeVisible();
      await shot("6-card-then-dive");
      await page.locator(".said button").click();
      await page.waitForTimeout(400);
      await shot("6-card-then-undo");
    }
    // From an entry of the queue to the item, whose way back is the entry.
    await page.goto("/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-item")).toBeVisible();
    await shot("5-entry-chat-able");
    await page.getByTestId("entry-item").click();
    await expect(page.locator('[data-open-item="it_queued"]')).toBeVisible();
    await shot("5-item-from-entry");
  });
}
