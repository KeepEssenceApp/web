import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { FAKE, reset, signIn, state } from "./helpers";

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
  await expect(page.locator(".page.notes .queue-row")).toHaveCount(0);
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
  // Queue: the deep-read state as a dot plus words, and what can be done.
  const ready = page.locator('.queue-row[data-item="d2_q1"]');
  await expect(ready.locator(".state")).toHaveText("精读好了");
  await expect(ready.getByRole("button", { name: "看精读" })).toBeVisible();
  await expect(ready.getByRole("button", { name: "开始深挖" })).toBeVisible();
  // Only an entry the user went to offers these two.
  await expect(ready.getByRole("button", { name: "把结果贴回来" })).toBeVisible();
  await expect(ready.getByRole("button", { name: "移出队列" })).toBeVisible();
  const waiting = page.locator('.queue-row[data-item="it_queued"]');
  await expect(waiting.locator(".state")).toHaveText("在队列里。等精读");
  await expect(waiting.getByRole("button", { name: "把结果贴回来" })).toHaveCount(0);
  await expect(page.locator('.queue-row[data-item="d3_q1"] .state')).toHaveText("在队列里。精读中");

  await ready.getByRole("button", { name: "看精读" }).click();
  await expect(page.getByRole("dialog").locator(".label")).toHaveText(["读出来的", "另外查到的", "可以接着问的"]);
  await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
});

test("W4: start a deep dive from the queue; remove from the queue", async ({ page }) => {
  await signIn(page, "/notes/queue");
  const row = page.locator('.queue-row[data-item="it_queued"]');
  await row.getByRole("button", { name: "开始深挖" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "加入深挖队列" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "开始深挖" }).click();
  await expect(sheet.getByTestId("opening-line")).toContainText("深挖这一条：");
  await sheet.getByRole("button", { name: "关闭" }).click();
  // Now the user went: the two quiet exits appear.
  await expect(row.getByRole("button", { name: "把结果贴回来" })).toBeVisible();
  await row.getByRole("button", { name: "移出队列" }).click();
  await expect(page.locator('.queue-row[data-item="it_queued"]')).toHaveCount(0);
  await expect(page.locator(".said")).toContainText("已移出队列。");
});

test("W4: paste the result back saves a note", async ({ page, request }) => {
  await signIn(page, "/notes/queue");
  const before = (await state(request)).counts.notes;
  await page.locator('.queue-row[data-item="d2_q1"]').getByRole("button", { name: "把结果贴回来" }).click();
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
  await expect(page.locator(".queue-row")).toHaveCount(2);
  await expect(page.locator('.queue-row[data-item="d2_q1"]')).toHaveCount(0);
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

test("W4: the month opens the large month, from the panel beside the notes or, on a phone, at its address; paging; a day opens its digest", async ({ page, isMobile }) => {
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
