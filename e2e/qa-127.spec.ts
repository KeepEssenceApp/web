// QA #127: a digest whose worth-a-deep-dive items are all in the deep-dive queue said "0 … not dealt with yet" and
// "Everything worth a deep dive is handled", which read as "the deep reads are done". The count is right and stays:
// an item added to the queue leaves it at once. Now the empty group says where to see whether a deep read is ready, and
// the help under the header says what the second number counts.
// Synthetic data only (the fake core's seed). The digest of two days ago has two items worth a deep dive that are not
// dealt with (d2_w1, d2_w2) and one more that is in the queue with its deep read ready (d2_q1). The header says 9 and 2.
// What a digest covers (`digest-scope-body`, QA #110) is not changed; its text is held by e2e/qa-110.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn, digestLine, digestRows, openDigestItem, openDigestSummary } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

/** The seeded user lives in Asia/Shanghai. */
const dayAgo = (n: number) => new Date(Date.now() + 8 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);

const ZH = {
  header: (worth: number) => `这份每日摘要里有 9 条。${worth} 条值得深挖的还没处理。`,
  none: "值得深挖的都处理过了。加入了深挖队列的，精读好没好，去笔记页的深挖队列看。",
  note: "页眉第二个数只算判定为「值得深挖」、你还没加入深挖队列、也没标不感兴趣或看过了的条目。点「深挖」再选「加入深挖队列」，这一条就移到「其余的」，标「在深挖队列里」，不再算进去。这时精读可能还没做，精读好没好，去笔记页的深挖队列看。",
  dive: "深挖",
  queue: "加入深挖队列",
  seen: "看过了",
  restore: "挽回",
  inQueue: "在深挖队列里",
  waiting: "在队列里。等精读",
  ready: "精读好了",
};
const EN: typeof ZH = {
  header: (worth: number) => `9 in this daily digest. ${worth} worth a deep dive not dealt with yet.`,
  none: "Everything worth a deep dive is handled. For anything you added to the deep-dive queue, see the deep-dive queue in Notes to check whether its deep read is ready.",
  note: "The header's second number counts only items judged worth a deep dive that you haven't yet added to the deep-dive queue, marked not interested, or marked seen. Once you choose Deep dive and then Add to the deep-dive queue, the item moves to The rest, marked “In the deep-dive queue”, and stops being counted. Its deep read may not have happened yet; check the deep-dive queue in Notes to see whether it's ready.",
  dive: "Deep dive",
  queue: "Add to the deep-dive queue",
  seen: "Seen",
  restore: "Restore",
  inQueue: "In the deep-dive queue",
  waiting: "Queued. Waiting for a deep read",
  ready: "Deep read ready",
};

const header = (page: Page) => page.getByTestId("digest-header");
/** What is worth a deep dive and not dealt with: cards on a phone, rows from 761 px wide (web#350). */
const cards = (page: Page) => page.locator(digestRows(page) ? '[data-part="worth"] a.drow' : '[data-part="worth"] .card');
/** The sentence of the group when nothing is left in it: the group's own paragraph, not a line of a card. */
const none = (page: Page) => page.locator('[data-part="worth"] > p');

/** The way a user adds a card to the queue: the card's "Deep dive", then the first choice of what it opens. */
async function addToQueue(page: Page, id: string, w: typeof ZH) {
  // From 761 px wide the item is opened beside the rows and "Deep dive" is at the column's foot; afterwards the
  // summary's row is opened again, since the digest's header is beside it.
  if (digestRows(page)) {
    await openDigestItem(page, id);
    await page.getByTestId("panel-foot").getByRole("button", { name: w.dive }).click();
  } else await page.locator(`[data-part="worth"] [data-item="${id}"] .actions button`, { hasText: w.dive }).click();
  await page.getByRole("dialog").getByRole("button", { name: w.queue }).click();
  await expect(page.locator(`[data-part="worth"] [data-item="${id}"]`)).toHaveCount(0);
  if (digestRows(page)) await openDigestSummary(page);
}

/** Not dealt with, then in the queue: what the header, the group, the rest and the queue in Notes say at each step. */
async function throughTheQueue(page: Page, w: typeof ZH) {
  const day = dayAgo(2);
  await signIn(page, `/digest/${day}`);
  // Not dealt with: two are counted, both are cards, and the sentence of the empty group is not there.
  await expect(header(page)).toHaveText(w.header(2));
  await expect(cards(page)).toHaveCount(2);
  await expect(none(page)).toHaveCount(0);

  // One of the two goes to the queue: it leaves the count, and the group is not empty yet.
  await addToQueue(page, "d2_w1", w);
  await expect(header(page)).toHaveText(w.header(1));
  await expect(cards(page)).toHaveCount(1);
  await expect(none(page)).toHaveCount(0);

  // The other one too: nothing is counted, and the group says so without saying that anything was read.
  await addToQueue(page, "d2_w2", w);
  await expect(header(page)).toHaveText(w.header(0));
  await expect(cards(page)).toHaveCount(0);
  await expect(none(page)).toHaveText(w.none);
  await expect(none(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // The same after the page is read again: this is the core's count, not something the page kept.
  await page.reload();
  await expect(header(page)).toHaveText(w.header(0));
  await expect(none(page)).toHaveText(w.none);
  // In the rest, the one just added and the one whose deep read is ready carry the same mark.
  if (!digestRows(page)) await page.locator('[data-part="rest"] summary').click();
  for (const id of ["d2_w1", "d2_w2", "d2_q1"]) {
    await expect(digestLine(page, id).getByTestId("rest-state")).toHaveText(w.inQueue);
  }

  // Where the sentence sends the user: the queue in Notes, on its own page, tells the two apart.
  await page.goto("/notes/queue");
  await expect(page.locator('.queue-row[data-item="d2_w1"] .state')).toHaveText(w.waiting);
  await expect(page.locator('.queue-row[data-item="d2_w2"] .state')).toHaveText(w.waiting);
  await expect(page.locator('.queue-row[data-item="d2_q1"] .state')).toHaveText(w.ready);
}

/** The help is shut until asked; open, it has what a digest covers and then, as a paragraph of its own, what is counted. */
async function expectNote(page: Page, root: ReturnType<Page["locator"]>, w: typeof ZH) {
  const scope = root.getByTestId("digest-scope");
  const note = root.getByTestId("digest-count-note");
  await expect(scope).not.toHaveAttribute("open", "");
  await expect(note).toBeHidden();
  await scope.locator("summary").click();
  await expect(scope).toHaveAttribute("open", "");
  await expect(note).toBeVisible();
  await expect(note).toHaveText(w.note);
  // The step it names as the one that moves an item is the dialog's button `addToQueue` presses, not the card's alone.
  await expect(note).toContainText(w.queue);
  expect(await scope.evaluate((d) => [...d.children].map((c) => `${c.tagName}:${c.getAttribute("data-testid") ?? ""}`))).toEqual([
    "SUMMARY:",
    "P:digest-scope-body",
    "P:digest-count-note",
  ]);
  // Under what a digest covers, with a gap between the two, and inside the window.
  const body = (await root.getByTestId("digest-scope-body").boundingBox())!;
  const box = (await note.boundingBox())!;
  expect(box.y).toBeGreaterThan(body.y + body.height);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe("QA #127: what the digest's second number counts, and the deep-dive queue", () => {
  test("in Chinese: not dealt with 2, one in the queue 1, both in the queue 0 and the new sentence; Notes tells queued from ready", async ({ page, request }) => {
    await reset(request);
    await throughTheQueue(page, ZH);
  });

  test("the same in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await throughTheQueue(page, EN);
  });

  test("the help under the header says what is counted, in Chinese", async ({ page, request }) => {
    await reset(request);
    await signIn(page, `/digest/${dayAgo(2)}`);
    await expect(header(page)).toHaveText(ZH.header(2));
    await expectNote(page, page.locator("article[data-day]").locator(".."), ZH);
  });

  test("and in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, `/digest/${dayAgo(2)}`);
    await expect(header(page)).toHaveText(EN.header(2));
    await expectNote(page, page.locator("article[data-day]").locator(".."), EN);
  });

  test("the day's digest in the Calendar's panel has the same paragraph", async ({ page, request, isMobile }) => {
    // On a phone the month has no panel: a day with a digest opens the digest's own page, which the tests above cover.
    test.skip(isMobile, "the panel beside the month is on a wide screen only");
    await reset(request);
    const day = dayAgo(2);
    await signIn(page, `/calendar/${day.slice(0, 7)}?day=${day}`);
    const panel = page.getByTestId("day-panel");
    await expect(panel).toHaveAttribute("data-day", day);
    await expect(panel.getByTestId("digest-header")).toHaveText(ZH.header(2));
    await expectNote(page, panel, ZH);
  });

  test("#62 holds: marked seen leaves the count, restored comes back; the sentence is only there when the group is empty", async ({ page, request }) => {
    await reset(request);
    await signIn(page, `/digest/${dayAgo(2)}`);
    await expect(header(page)).toHaveText(ZH.header(2));
    // From 761 px wide: the item beside the rows, its actions at the column's foot, then the summary's row again.
    const mark = async (id: string) => {
      if (!digestRows(page)) return page.locator(`[data-part="worth"] [data-item="${id}"] .actions button`, { hasText: ZH.seen }).click();
      await openDigestItem(page, id);
      await page.getByTestId("panel-foot").getByRole("button", { name: ZH.seen }).click();
      await expect(page.locator(`[data-part="worth"] [data-item="${id}"]`)).toHaveCount(0);
      await openDigestSummary(page);
    };
    await mark("d2_w1");
    await expect(header(page)).toHaveText(ZH.header(1));
    await expect(none(page)).toHaveCount(0);
    await mark("d2_w2");
    await expect(header(page)).toHaveText(ZH.header(0));
    await expect(none(page)).toHaveText(ZH.none);
    // Back: the card is in the group again, it is counted, and the sentence is gone.
    if (digestRows(page)) {
      await openDigestItem(page, "d2_w2");
      await page.getByTestId("item-state").getByRole("button", { name: ZH.restore }).click();
      await expect(page.locator('[data-part="worth"] [data-item="d2_w2"]')).toBeVisible();
      await openDigestSummary(page);
    } else {
      await page.locator('[data-part="rest"] summary').click();
      await page.locator('.rest-line[data-item="d2_w2"]').getByRole("button", { name: ZH.restore }).click();
    }
    await expect(page.locator('[data-part="worth"] [data-item="d2_w2"]')).toBeVisible();
    await expect(header(page)).toHaveText(ZH.header(1));
    await expect(none(page)).toHaveCount(0);
  });
});
