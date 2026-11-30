import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const FAKE = !process.env.BASE_URL || process.env.FAKE === "1";
export const EMAIL = process.env.LOGIN_EMAIL ?? "reader@example.com";

/** Put the fake back to its seed. Against a real core this does nothing. */
export async function reset(request: APIRequestContext, body: Record<string, unknown> = {}) {
  if (FAKE) expect((await request.post("/__test/reset", { data: body })).ok()).toBe(true);
}

/** The sign-in code: fixed in the fake; from the environment or the admin interface otherwise. */
export async function loginCode(request: APIRequestContext): Promise<string> {
  if (FAKE) return "246810";
  if (process.env.LOGIN_CODE) return process.env.LOGIN_CODE;
  // The core's operator interface (not part of the contract): invite, then mint a code.
  const headers = { Authorization: `Bearer ${process.env.ADMIN_SECRET ?? ""}` };
  // ADMIN_URL: the core itself, when BASE_URL is a dev server that does not forward /admin.
  const admin = (process.env.ADMIN_URL ?? "").replace(/\/$/, "");
  await request.post(`${admin}/admin/invites`, { headers, data: { email: EMAIL } });
  const res = await request.post(`${admin}/admin/login-codes`, { headers, data: { email: EMAIL } });
  expect(res.ok(), "set LOGIN_CODE or ADMIN_SECRET to sign in against a real core").toBe(true);
  return (await res.json()).code;
}

export async function signIn(page: Page, path = "/") {
  await page.goto(path);
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('button[type="submit"]').click();
  // The page's own request makes a fresh code. Wait until it has answered (the code field is
  // shown) before fetching the code the operator would pass on, or the page's request can land
  // second and replace it.
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toHaveCount(0);
}

export const credentialOf = (page: Page) => page.evaluate(() => localStorage.getItem("ke.credential") ?? "");

export async function state(request: APIRequestContext) {
  return (await request.get("/__test/state")).json();
}

/** The day `n` days before today, where the fake's seeded user lives (Asia/Shanghai). */
export const dayAgo = (n: number) => new Date(Date.now() + 8 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);

/**
 * The opened calendar shows the month of `day`: when that is not the month on screen it pages one month back, the way a
 * user does, and says so. The fake's seed counts back from today (a daily digest on each of the five days before it, a
 * note on the day before), so early in a month the day a test needs is in the month before: on the 1st this month has
 * nothing but today, and on the 2nd its only digest day carries a note, whose mark comes first (web#61).
 */
export async function showMonthOf(page: Page, day: string): Promise<boolean> {
  const shown = page.locator("[data-month]");
  if ((await shown.getAttribute("data-month")) === day.slice(0, 7)) return false;
  await page.locator('.month-nav a[rel="prev"]').click();
  await expect(shown).toHaveAttribute("data-month", day.slice(0, 7));
  return true;
}

/** A real finger swipe through the browser's touch input. */
export async function swipe(page: Page, selector: string, dx: number) {
  await page.locator(selector).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await page.locator(selector).first().boundingBox())!;
  const y = box.y + Math.min(60, box.height / 2);
  const x0 = box.x + box.width / 2;
  const cdp = await page.context().newCDPSession(page);
  const point = (x: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x0) });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x0 + (dx * i) / 8) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** The box to type or paste into opens from the small round button at the foot of Today (and of the save-only page). */
export async function openInbox(page: Page) {
  const sheet = page.getByTestId("inbox-sheet");
  if (!(await sheet.isVisible())) await page.getByTestId("inbox-open").click();
  await expect(sheet).toBeVisible();
}

/** The original of an item is shut when there is a reading to start from: open it, the way a user does. */
export async function openOriginal(page: Page) {
  const d = page.locator("details.original");
  if ((await d.getAttribute("open")) === null) await d.locator("> summary").click();
  await expect(d).toHaveAttribute("open", "");
}
