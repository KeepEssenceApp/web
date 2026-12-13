// QA #49: the header's "saved today" count moves with the save, not later. On a wide screen the same numbers stand in the
// column beside the list too, and the month there says whether anything was saved today: after a save all of them change
// in one step, and none is ever ahead of another.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, openInbox } from "./helpers";

test.beforeEach(async ({ request }) => {
  await reset(request);
});


test("QA #49: the header count follows a save at once", async ({ page, isMobile }) => {
  await signIn(page, "/");
  // A phone has no status bar since web#282: the count there is the one above the list, of the items on it.
  const head = isMobile ? page.getByTestId("today-list-head") : page.locator('[role="status"]').first();
  const said = isMobile ? /共 (\d+) 条/ : /今天存入了 (\d+) 条/;
  await expect(head).toContainText(said);
  const before = Number(said.exec((await head.textContent()) ?? "")?.[1] ?? NaN);
  for (let i = 1; i <= 3; i++) {
    await openInbox(page);
    await page.locator(".inbox-box").fill(`第 ${i} 条，用来数数 ${Date.now()}`);
    await page.locator(".inbox-box").press("Meta+Enter");
    await expect(head).toContainText(isMobile ? `共 ${before + i} 条` : `今天存入了 ${before + i} 条`, { timeout: 3000 });
  }
});

test.describe("on a wide screen, where the column beside the list shows the same numbers", () => {
  test.skip(!FAKE, "needs an account that has saved nothing today, and answers that can be held");
  test.beforeEach(async ({}, info) => {
    test.skip(info.project.name !== "desktop", "the column beside the list is on wide screens only");
  });

  /**
   * What the three places say, as one line: the status line's two numbers, the column's "saved today" and "waiting", and
   * in the column's month the mark of today and the month's count of saves. Runs in the page.
   */
  const reading = () => {
    const line = /(\d+)\D+?(\d+)/.exec(document.querySelector('.status[data-layout="wide"] .status-cell .quiet')?.textContent ?? "");
    const stat = (box: string, id: string) => document.querySelector(`[data-testid="${box}"] [data-stat="${id}"] .stat-n`)?.textContent ?? "-";
    const today = document.querySelector('[data-testid="month-panel"] .cal-day.is-today');
    const mark = today ? [...today.classList].find((c) => c.startsWith("mark-")) : "-";
    return `line ${line ? `${line[1]}/${line[2]}` : "-"} | column ${stat("today-counts", "saved_today")}/${stat("today-counts", "waiting")} | today ${mark} | month ${stat("month-counts", "saved")}`;
  };
  const said = (saved: number, waiting: number) => `line ${saved}/${waiting} | column ${saved}/${waiting} | today ${saved > 0 ? "mark-saved" : "mark-empty"} | month ${saved}`;

  /** From now on every state the three places go through is written down, however short it lasts. Runs in the page. */
  const record = (now: () => string) => {
    const states = [now()];
    (window as unknown as { __states: string[] }).__states = states;
    new MutationObserver(() => {
      const state = now();
      if (state !== states[states.length - 1]) states.push(state);
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  };
  const watch = (page: Page) => page.evaluate(`(${record.toString()})(${reading.toString()})`);
  const states = (page: Page) => page.evaluate(() => (window as unknown as { __states: string[] }).__states);

  /** A new account on a wide Today: nothing saved today, nothing waiting, nothing saved this month. */
  async function emptyDay(page: Page) {
    await reset(page.request, { empty: true });
    await signIn(page, "/");
    await expect(page.getByTestId("today-counts")).toBeVisible();
    await expect(page.getByTestId("month-panel")).toBeVisible();
    await expect.poll(() => page.evaluate(reading)).toBe(said(0, 0));
  }

  async function saveFromTheBox(page: Page) {
    await openInbox(page);
    await page.locator(".inbox-box").fill(`同一页上的三处 ${Date.now()}`);
    await page.getByTestId("inbox-save").click();
  }

  // The core's answers do not come back in the order they were asked: each place that reads for itself changes when its
  // own answer comes. Whichever of the two answers is the later one, the page has two states only: before and after.
  for (const late of ["calendar", "status"] as const) {
    test(`QA #49: after a save the status line, the column's numbers and its month change in one step (the ${late} answers last)`, async ({ page }) => {
      await emptyDay(page);
      await watch(page);
      await page.route(late === "calendar" ? "**/v1/calendar*" : "**/v1/status", async (route: Route) => {
        await new Promise((r) => setTimeout(r, 400));
        await route.continue().catch(() => undefined);
      });
      await saveFromTheBox(page);
      await expect.poll(() => page.evaluate(reading)).toBe(said(1, 1));
      // The page is not left, and nothing changes afterwards.
      await page.waitForTimeout(800);
      expect(await states(page)).toEqual([said(0, 0), said(1, 1)]);
    });
  }

  test("QA #49: three saves in a row, staying on the page: after each one the three places say the same", async ({ page }) => {
    await emptyDay(page);
    await watch(page);
    for (let n = 1; n <= 3; n++) {
      await saveFromTheBox(page);
      await expect.poll(() => page.evaluate(reading)).toBe(said(n, n));
    }
    expect(await states(page)).toEqual([said(0, 0), said(1, 1), said(2, 2), said(3, 3)]);
  });

  test("QA #49: what the status line finds on its own look, once a minute, is in the column's numbers in the same step", async ({ page, request }) => {
    await page.clock.install();
    await emptyDay(page);
    // Saved from another device: this page is not told.
    const headers = { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `qa49-${Date.now()}` };
    expect((await request.post("/v1/items", { headers, data: { kind: "text", text: `别处存入的一条 ${Date.now()}`, entry: "qa49" } })).ok()).toBe(true);
    await watch(page);
    await page.clock.fastForward(61000);
    // The look reads the status alone: the two numbers are the line's and the column's alike. The month is not read then.
    await expect.poll(() => page.evaluate(reading)).toBe("line 1/1 | column 1/1 | today mark-empty | month 0");
    expect(await states(page)).toEqual([said(0, 0), "line 1/1 | column 1/1 | today mark-empty | month 0"]);
  });

  test("QA #49: when that look gets no answer the status line alone goes blank, as it did, and the column keeps its numbers", async ({ page }) => {
    await page.clock.install();
    await emptyDay(page);
    let fail = true;
    await page.route("**/v1/status", (route: Route) => (fail ? route.abort("connectionreset") : route.continue()));
    await page.clock.fastForward(61000);
    await expect(page.locator(".status[aria-busy='true']")).toBeVisible();
    await expect(page.getByTestId("today-counts").locator('[data-stat="saved_today"] .stat-n')).toHaveText("0");
    await expect(page.getByTestId("month-panel")).toBeVisible();
    // The next look answers: the line is back.
    fail = false;
    await page.clock.fastForward(61000);
    await expect.poll(() => page.evaluate(reading)).toBe(said(0, 0));
  });
});
