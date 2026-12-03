import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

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

/**
 * Today's list, in whichever layout the project shows it (internal-qa#145). On one column (below 1100 px: the phone project)
 * the items with an analysis are cards and the others the lighter rows under them. Beside the panel (from 1100 px: the desktop
 * project) both are rows of one list, newest saved first, and `data-stage` says how far each got.
 */
export const TODAY_WAITING = '.waiting-list li.waiting, .today-rows .today-row:not([data-stage="analysed"])';
export const TODAY_ANALYSED = '.cards .card.analysis, .today-rows .today-row[data-stage="analysed"]';
/** The rows of Today's items nobody has analysed yet; with `id`, that item's. */
export const todayWaiting = (page: Page, id?: string) =>
  page.locator(id ? `.waiting-list li.waiting[data-item="${id}"], .today-rows .today-row:not([data-stage="analysed"])[data-item="${id}"]` : TODAY_WAITING);
/** Today's items that have an analysis and are not handled: the cards, or their rows; with `id`, that item's. */
export const todayAnalysed = (page: Page, id?: string) =>
  page.locator(id ? `.cards .card.analysis[data-item="${id}"], .today-rows .today-row[data-stage="analysed"][data-item="${id}"]` : TODAY_ANALYSED);

/** Whether this project shows Today beside the panel (the two-column layout, from 1100 px). */
export const besidePanel = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1100;
/**
 * Where an analysed item of Today shows its four fields and its three actions (internal-qa#145). On one column that is its card
 * in the list. Beside the panel the row has neither: this opens the item the way a user does, and gives what the panel shows.
 */
export async function todayReading(page: Page, id: string): Promise<Locator> {
  if (!besidePanel(page)) return page.locator(`.card.analysis[data-item="${id}"]`);
  const shown = page.getByTestId("panel").locator(`[data-open-item="${id}"]`);
  if ((await shown.count()) === 0) await page.locator(`.today-row[data-item="${id}"] a.title-clip`).click();
  await expect(shown.locator(".item-title")).toBeVisible();
  return shown;
}
/** Presses one of an analysed item's three actions in Today: on its card, or in the panel beside the list. */
export async function pressToday(page: Page, id: string, action: string) {
  await (await todayReading(page, id)).locator(".actions button", { hasText: action }).click();
}

export const credentialOf = (page: Page) => page.evaluate(() => localStorage.getItem("ke.credential") ?? "");

export async function state(request: APIRequestContext) {
  return (await request.get("/__test/state")).json();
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
