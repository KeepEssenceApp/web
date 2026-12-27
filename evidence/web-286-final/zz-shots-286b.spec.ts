// More pictures for web#286 (user experience's list, c8104973953): the situations the first set did not have.
// Not a test of anything: it is not committed. All content is the fake core's seed and the made-up entries below.
import { expect, test, type Page } from "@playwright/test";
import { resetAtNoon, signIn, NOON } from "./helpers";

const DIR = process.env.SHOT_DIR ?? ".scratch/shots";
const H = 3600e3;
const ago = (ms: number) => new Date(Date.parse(NOON) - ms).toISOString();
const E = {
  waiting: { item_id: "it_queued", title: "durable-harness：可重放的工具调用", added_at: ago(1 * H), deep_read: "waiting" },
  reading: { item_id: "it_worth", title: "租约与认领：一份活怎么只归一个人", added_at: ago(26 * H), deep_read: "reading" },
  none: { item_id: "it_know", title: "十分钟看懂向量检索", added_at: ago(400 * 24 * H), deep_read: "none" },
};
type Entry = { item_id: string; title: string; added_at: string; deep_read: string; went_at?: string | null };
const answerQueue = (page: Page, entries: Entry[]) =>
  page.route(/\/v1\/deep-read-queue$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { entries: entries.map((e) => ({ report: null, went_at: null, ...e })) } }) : route.fallback()));
async function still(page: Page, idle = true) {
  await page.mouse.move(2, 2);
  if (idle) await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  await page.waitForTimeout(300);
}

for (const lang of ["zh", "en"] as const) {
  const opts = lang === "en" ? { account_lang: "en" } : {};
  const pre = (page: Page, info: { project: { name: string } }) => {
    const phone = info.project.name === "phone";
    const shot = async (name: string, idle = true) => {
      await still(page, idle);
      await page.screenshot({ path: `${DIR}/after-${name}-${phone ? "phone" : "desktop"}-${lang}.png` });
    };
    const size = async () => { if (phone) await page.setViewportSize({ width: 360, height: 600 }); };
    return { phone, shot, size };
  };
  test(`A (${lang})`, async ({ page, request }, info) => {
    test.setTimeout(60000);
    const { shot, size } = pre(page, info);

    // 7-1: leaving the queue, the sentence with "Undo". 7-8: an address of an entry that is not in the queue.
    await resetAtNoon(request, page, opts);
    await size();
    await signIn(page, "/notes/queue?read=it_queued");
    await page.getByTestId("entry-remove").click();
    await expect(page.locator(".said button")).toBeVisible();
    await shot("7-1-removed-undo");
    await page.goto("/notes/queue?read=it_know");
    await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-state", "gone");
    await shot("7-8-not-in-queue");

    // 7-2: the daily digest's card, and "Deep dive" pressed on it.
    await page.goto("/digest");
    await expect(page.locator('[data-part="worth"]').first()).toBeVisible();
    await shot("7-2-digest");
    const dive = page.locator('[data-part="worth"] [data-act="deep_dive"], [data-open-item] [data-act="deep_dive"]').first();
    if (await dive.count()) {
      await dive.scrollIntoViewIfNeeded();
      await dive.click();
      await expect(page.locator(".said")).toBeVisible();
      await shot("7-2-digest-pressed");
    }

  });
  test(`B (${lang})`, async ({ page, request }, info) => {
    test.setTimeout(60000);
    const { phone, shot, size } = pre(page, info);
    test.skip(!phone, "the card of a phone");
    // 7-9: on a phone, the card that comes up for an item of Today, and "Deep dive" pressed in it.
    {
      await resetAtNoon(request, page, opts);
      await size();
      await signIn(page, "/");
      await page.locator('li.today-row[data-item="it_worth"] a.tcard').click();
      await expect(page.getByTestId("item-sheet")).toBeVisible();
      await shot("7-9-sheet");
      await page.getByTestId("item-sheet").locator('[data-act="deep_dive"]').click();
      await expect(page.getByTestId("item-sheet")).toHaveCount(0);
      await expect(page.locator(".said")).toBeVisible();
      await shot("7-9-sheet-pressed");
    }

  });
  test(`C (${lang})`, async ({ page, request }, info) => {
    test.setTimeout(60000);
    const { shot, size } = pre(page, info);
    // 7-3: nobody has read any entry ahead: the page's one line over the cards. 7-4: the small line at the foot.
    await resetAtNoon(request, page, opts);
    await size();
    await answerQueue(page, [E.waiting, E.none]);
    await signIn(page, "/notes/queue");
    await expect(page.getByTestId("queue-lead")).toBeVisible();
    await shot("7-3-nobody-read");
    await page.evaluate(() => { const s = [...document.querySelectorAll<HTMLElement>("*")].filter((n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)); for (const n of s) n.scrollTop = n.scrollHeight; window.scrollTo(0, document.documentElement.scrollHeight); });
    await shot("7-4-foot-line");
    await page.unroute(/\/v1\/deep-read-queue$/);

    // 7-5: the cards before their items are read: the bars that hold the place.
    await answerQueue(page, [E.waiting, E.reading]);
    let letGo: () => void = () => {};
    const held = new Promise<void>((r) => (letGo = r));
    await page.route(/\/v1\/items\/(it_queued|it_worth)$/, async (route) => (await held, route.fallback().catch(() => undefined)));
    await page.goto("/notes/queue");
    await expect(page.locator("li.queue-item")).toHaveCount(2);
    await shot("7-5-place-held", false);
    letGo();
    await page.unroute(/\/v1\/items\/(it_queued|it_worth)$/);
    await page.unroute(/\/v1\/deep-read-queue$/);

    // 7-6: "Paste the result back", once the user went; and its form.
    await answerQueue(page, [{ ...E.waiting, went_at: ago(3 * H) }]);
    await page.goto("/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-paste")).toBeVisible();
    await shot("7-6-paste-offered");
    await page.getByTestId("entry-paste").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot("7-6-paste-form");
    await page.keyboard.press("Escape");
    await page.unroute(/\/v1\/deep-read-queue$/);

  });
  test(`D (${lang})`, async ({ page, request }, info) => {
    test.setTimeout(60000);
    const { shot, size } = pre(page, info);
    // 7-7: a core with no conversation about an item: the three states that are not read.
    await resetAtNoon(request, page, { ...opts, no_can_chat: true });
    await size();
    await answerQueue(page, [E.waiting, E.reading, E.none]);
    await signIn(page, "/notes/queue");
    for (const s of ["waiting", "reading", "none"] as const) {
      await page.goto(`/notes/queue?read=${E[s].item_id}`);
      await expect(page.getByTestId("queue-entry")).toHaveAttribute("data-state", s);
      await expect(page.getByTestId("entry-item")).toBeVisible();
      await shot(`7-7-no-chat-${s}`);
    }
  });
}
