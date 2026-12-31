import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { FAKE, reset, signIn, state, resetAtNoon } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

test("W4: quick find, the line to the deep-dive queue, notes newest first, the month only beside the list; the queue's rows on its own page", async ({ page, isMobile }) => {
  await signIn(page, "/notes");
  // Order on the page: quick find, the line to the queue, notes.
  await expect(page.locator(".note-groups li.note-item")).toHaveCount(4);
  const tops = await Promise.all([".find", '[data-testid="notes-queue-row"]', ".note-groups"].map(async (s) => (await page.locator(s).boundingBox())!.y));
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  await expect(page.getByTestId("notes-queue-row")).toHaveText("在等深挖3 条 ›");
  // The notes are under the names of their groups; the queue itself is not on this page.
  await expect(page.locator(".note-group > h2.label").first()).toHaveText(/^(本周|更早)$/);
  await expect(page.locator(".page.notes li.queue-item, .page.notes .queue-row")).toHaveCount(0);
  // The calendar card is not on the page (web#281). On a wide screen (from 1024 px) the column beside the list has
  // the newest note open (web#285), not the month it had with nothing open (QA #17): that is still what the column
  // shows when there is no note, and beside the deep-dive queue.
  await expect(page.locator(".month-card")).toHaveCount(0);
  if (!isMobile) await expect(page.getByTestId("panel").locator('article[data-note="n1"]')).toBeVisible();

  // Notes newest first.
  const hrefs = await page.locator("li.note-item a.tcard").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
  expect(hrefs).toEqual(["/notes/n1", "/notes/n2", "/notes/n3", "/notes/n4"]);

  // Quick find looks only at notes.
  await page.locator(".find").fill("租约");
  await expect(page.locator("li.note-item a.tcard")).toHaveCount(1);
  await expect(page.locator("li.note-item a.tcard")).toHaveAttribute("href", "/notes/n1");
  await page.locator(".find").fill("没有这样的字眼zzz");
  await expect(page.getByTestId("notes-empty")).toHaveText("没有找到笔记。");
  await page.locator(".find").fill("");

  // The line leads to the queue's own page.
  await page.getByTestId("notes-queue-row").click();
  await expect(page).toHaveURL(/\/notes\/queue$/);
  // Queue (web#286): one card an entry, its label says how far the deep read got, and nothing on a card is pressed.
  const ready = page.locator('li.queue-item[data-item="d2_q1"]');
  await expect(ready.getByTestId("mark")).toHaveText("读好了");
  await expect(page.locator('li.queue-item[data-item="it_queued"]').getByTestId("mark")).toHaveText("等着读");
  await expect(page.locator('li.queue-item[data-item="d3_q1"]').getByTestId("mark")).toHaveText("正在读");
  await expect(page.locator("li.queue-item button")).toHaveCount(0);
  // What can be done is on the entry's own page, which the card opens.
  await ready.locator("a.tcard").click();
  const entry = page.getByTestId("queue-entry");
  await expect(entry.locator(".report .label")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
  await expect(entry.getByTestId("entry-chat")).toBeVisible();
  await expect(entry.getByTestId("entry-elsewhere")).toHaveText("复制开场白，去别的助手那边聊");
  // Only an entry the user went to offers pasting back; leaving the queue is always there.
  await expect(entry.getByTestId("entry-paste")).toHaveText("把结果贴回来");
  await expect(entry.getByTestId("entry-remove")).toHaveText("移出队列");
  await page.goto("/notes/queue?read=it_queued");
  await expect(entry.getByTestId("entry-said")).toBeVisible();
  await expect(entry.getByTestId("entry-paste")).toHaveCount(0);
  await expect(entry.getByTestId("entry-remove")).toHaveText("移出队列");
});

test("W4: start a deep dive from the queue; remove from the queue", async ({ page }) => {
  await signIn(page, "/notes/queue");
  // web#286: the card, then "copy an opening line": the line is there, with nothing chosen in between.
  await page.locator('li.queue-item[data-item="it_queued"] a.tcard').click();
  const entry = page.getByTestId("queue-entry");
  await entry.getByTestId("entry-elsewhere").click();
  const sheet = page.getByTestId("dive-elsewhere");
  await expect(sheet.getByRole("button", { name: "加入深挖队列" })).toHaveCount(0);
  await expect(sheet.getByTestId("opening-line")).toContainText("深挖这一条：");
  // The line is copied: that is going (web#651; looking at it is not).
  await sheet.getByTestId("opening-copy").click();
  await sheet.getByRole("button", { name: "关闭" }).click();
  // Now the user went: pasting back appears, above the way out of the queue.
  await expect(entry.getByTestId("entry-paste")).toBeVisible();
  await entry.getByTestId("entry-remove").click();
  await expect(page).toHaveURL(/\/notes\/queue$/);
  await expect(page.locator('li.queue-item[data-item="it_queued"]')).toHaveCount(0);
  await expect(page.locator(".said")).toContainText("已移出队列。");
});

test("W4: paste the result back saves a note", async ({ page, request }) => {
  await signIn(page, "/notes/queue?read=d2_q1");
  const before = (await state(request)).counts.notes;
  await page.getByTestId("entry-paste").click();
  const sheet = page.getByRole("dialog");
  await sheet.locator('input[type="text"]').fill("贴回来的结论");
  await sheet.locator("textarea").fill("## 结论\n\n- 第一条\n- 第二条\n\n**要紧的**在这里。");
  await sheet.getByRole("button", { name: "存成笔记" }).click();
  await expect(page).toHaveURL(/\/notes\/[\w-]+$/);
  await expect(page.locator(".note-title")).toHaveText("贴回来的结论");
  await expect(page.locator(".prose h3, .prose h2").first()).toHaveText("结论");
  await expect(page.locator(".prose li")).toHaveCount(2);
  await expect(page.locator("article header")).toContainText("你存的");
  expect((await state(request)).counts.notes).toBe(before + 1);
  // It left the queue and is first in the list.
  await page.goto("/notes/queue");
  await expect(page.locator("li.queue-item")).toHaveCount(2);
  await expect(page.locator('li.queue-item[data-item="d2_q1"]')).toHaveCount(0);
  await page.goto("/notes");
  await expect(page.locator("li.note-item .tcard-title").first()).toHaveText("贴回来的结论");
});

test("W4: a note opens as a readable page with download and share", async ({ page, context, isMobile }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "/notes");
  await page.locator('li.note-item a.tcard[href="/notes/n1"]').click();
  await expect(page.locator(".note-title")).toBeVisible();
  await expect(page.locator(".prose")).toBeVisible();
  const title = await page.locator(".note-title").innerText();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "下载" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  const text = fs.readFileSync((await download.path())!, "utf8");
  expect(text.startsWith(`# ${title}`)).toBe(true);

  // Share: the system share sheet where there is one, otherwise the text is copied.
  const hasShare = await page.evaluate(() => typeof navigator.share === "function");
  if (hasShare) {
    await page.evaluate(() => {
      (window as unknown as { shared: unknown }).shared = null;
      navigator.share = async (data) => {
        (window as unknown as { shared: unknown }).shared = data;
      };
    });
    await page.getByRole("button", { name: "分享" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: { title?: string } | null }).shared?.title)).toBe(title);
  } else {
    await page.getByRole("button", { name: "分享" }).click();
    await expect(page.locator(".said")).toContainText("已复制笔记的文字。");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`# ${title}`);
  }
  expect(isMobile).toBeDefined();
});

test("W4: the month opens the large month, from the panel beside the notes or, on a phone, at its address; paging; a day opens its digest", async ({ page, request, isMobile }) => {
  // The day is one day whatever day the machine has (web#933): what is counted in days from now, and whether a date
  // is of this year, does not change with the night the case runs in.
  await resetAtNoon(request, page);
  await signIn(page, "/notes");
  await expect(page.locator("li.note-item")).toHaveCount(4);
  // A phone's notes have no month card any more (web#281): the large month is opened at its address. On a wide screen
  // the column beside the notes has a note open (web#285); the month's card (QA #24: its four numbers beside the dots,
  // and it opens the month) is in the column beside the deep-dive queue, with nothing of the queue open.
  await expect(page.locator(".month-card")).toHaveCount(0);
  if (isMobile) await page.goto("/calendar");
  else {
    await page.getByTestId("notes-queue-row").click();
    await expect(page.locator(".month-card").getByTestId("month-counts").locator(".stat-label")).toHaveText(["存入", "每日摘要", "读了的摘要", "笔记"]);
    await page.locator(".month-card").click();
  }
  await expect(page).toHaveURL(/\/calendar$/);
  const month = await page.locator("[data-month]").getAttribute("data-month");
  // One dot a day, as many as the month has days (the days to come are neutral dots, QA #15); today has the thin square frame.
  const now = new Date(Date.now() + 8 * 3600e3);
  await expect(page.locator(".cal-large .cal-day")).toHaveCount(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate());
  await expect(page.locator(".cal-large .is-today")).toHaveCount(1);
  expect(await page.locator(".cal-large .mark-note").count()).toBeGreaterThan(0);
  // A day without a digest cannot be pressed. (On a wide screen every day is chosen instead, QA #24.)
  if (isMobile) expect(await page.locator(".cal-large span.cal-day").count()).toBeGreaterThan(0);

  await page.getByRole("link", { name: /上个月/ }).click();
  await expect(page.locator("[data-month]")).not.toHaveAttribute("data-month", month!);
  await page.getByRole("link", { name: /下个月/ }).click();
  await expect(page.locator("[data-month]")).toHaveAttribute("data-month", month!);

  // A day with a daily digest opens it: as its own page on a narrow screen, beside the month on a wide one.
  const day = page.locator(isMobile ? ".cal-large a.cal-day" : ".cal-large a.cal-day.mark-digest_unread, .cal-large a.cal-day.mark-digest_read").last();
  const href = await day.getAttribute("href");
  const date = (await day.getAttribute("data-day"))!;
  await day.click();
  await expect(page).toHaveURL(new RegExp(`${href!.replace("?", "\\?")}$`));
  expect(href).toBe(isMobile ? `/digest/${date}` : `/calendar/${month}?day=${date}`);
  await expect(page.locator("article[data-day]")).toHaveAttribute("data-day", date);
});
