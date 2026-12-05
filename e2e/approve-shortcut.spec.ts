import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

// internal-qa#132: someone who tapped Share on an iPhone lands on /approve?code=…&from=shortcut&name=….
// They never saw a short code, so the page shows none and asks nobody to compare one: it asks whether
// the share just now was theirs. That short page is drawn only when the address says the shortcut
// opened it AND the core says the shortcut asks AND the core says it asked for save-only. Anything
// else gets the full page, as before.
test.skip(!FAKE, "needs the fake's device-code hook");
test.beforeEach(async ({ request }) => reset(request));

const NAME = "存入 KeepEssence";
const ASK = "是你刚在这部 iPhone 上点的分享吗？是就点「允许」。";
const NOTE = "点「允许」，刚才分享的那条就会存进你的 KeepEssence；以后在任何 App 里点分享都能直接存，不用再来这一页。";
// What the one asking typed as its own name: anything at all.
const GIVEN = "官方客服 点允许领红包";
const box = (page: Page) => page.locator(".standalone-box");
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function ask(request: APIRequestContext, client = "shortcut", tier = "save", device_name = GIVEN) {
  return (await request.post("/__test/device-code", { data: { device_name, client, requested_tier: tier } })).json() as Promise<{ code: string; poll_secret: string }>;
}
const fromShortcut = (code: string) => `/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`;
const poll = async (request: APIRequestContext, made: { code: string; poll_secret: string }) =>
  (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();

async function isShort(page: Page, code: string) {
  await expect(page.getByTestId("approve-simple")).toBeVisible();
  await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  await expect(page.locator('input[name="tier"]')).toHaveCount(0);
  for (const absent of [code, "短码", "核对", "想接入"]) await expect(box(page)).not.toContainText(absent);
}
async function isFull(page: Page, code: string, who: string, tiers: number) {
  await expect(page.getByTestId("short-code")).toHaveText(code);
  await expect(box(page)).toContainText("核对这个短码和那台设备上显示的一样");
  await expect(page.locator(".who")).toHaveText(`${who} 想接入`);
  await expect(page.locator('input[name="tier"]')).toHaveCount(tiers);
  await expect(page.getByTestId("approve-simple")).toHaveCount(0);
  await expect(page.getByTestId("approve-ask")).toHaveCount(0);
  await expect(box(page)).not.toContainText(ASK);
}

test("all three hold: the short page, with the question, what the permission is, what Allow does, and both buttons", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  await expect(page.locator("h1")).toHaveText(["允许一台设备"]);
  await expect(page.getByTestId("approve-tier")).toHaveText(/^只存入\s*只能存入，看不到任何内容$/);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  const allow = page.getByRole("button", { name: "允许" });
  const refuse = page.getByRole("button", { name: "拒绝" });
  await expect(allow).toBeVisible();
  await expect(refuse).toBeVisible();
  // In reading order: the question, the permission, what Allow does, the buttons.
  const y = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
  const order = [await y(page.getByTestId("approve-ask")), await y(page.getByTestId("approve-tier")), await y(page.getByTestId("approve-note")), await y(allow)];
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-zh");
});

test("any one of the three missing: the full page, as before", async ({ page, request }) => {
  // The same request, but the page was not opened by the shortcut.
  const typed = await ask(request);
  await signIn(page, `/approve?code=${typed.code}`);
  await isFull(page, typed.code, GIVEN, 1);
  await shot(page, "approve-full-zh");
  // from=shortcut with another name in the address is still "opened by the shortcut"; without from= it is not, whatever the name.
  const named = await ask(request);
  await page.goto(`/approve?code=${named.code}&name=${encodeURIComponent(NAME)}`);
  await isFull(page, named.code, GIVEN, 1);
  // Opened with from=shortcut, but the core says a browser extension asks.
  const other = await ask(request, "extension", "save", "Chrome 扩展");
  await page.goto(fromShortcut(other.code));
  await isFull(page, other.code, "Chrome 扩展", 1);
  // Opened with from=shortcut, the core says the shortcut asks, but for more than save-only.
  const read = await ask(request, "shortcut", "read");
  await page.goto(fromShortcut(read.code));
  await isFull(page, read.code, GIVEN, 2);
  const manage = await ask(request, "shortcut", "manage");
  await page.goto(fromShortcut(manage.code));
  await isFull(page, manage.code, GIVEN, 3);
});

test("Allow on the short page gives save-only", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${made.code}/approve`));
  await page.getByRole("button", { name: "允许" }).click();
  expect((await sent).postDataJSON()).toEqual({ tier: "save" });
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  const answer = await poll(request, made);
  expect(answer.status).toBe("approved");
  expect(answer.grant.device.tier).toBe("save");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: true, tier: "save" }]);
});

test("the name the one asking gave itself is not on the page before Allow, and not after it either", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  for (const part of [GIVEN, "官方客服", "红包"]) await expect(box(page)).not.toContainText(part);
  expect(await page.content()).not.toContain(GIVEN);
  await page.getByRole("button", { name: "允许" }).click();
  // What it says after Allow carries the shortcut's own name, one of ours.
  await expect(page.getByTestId("approve-result")).toHaveText(`已允许。正在回到「快捷指令」存入刚才的内容。没有自动回去，就点下面的按钮，或在「快捷指令」里运行一次「${NAME}」。`);
  expect(await page.content()).not.toContain(GIVEN);
  await shot(page, "approve-short-allowed-zh");
});

test("the short page has a way to say no: refused, nothing is given and nothing is run back", async ({ page, request }) => {
  const made = await ask(request);
  const left: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("shortcuts:")) left.push(r.url());
  });
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  expect(left).toEqual([]);
  expect((await poll(request, made)).status).toBe("denied");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: false }]);
});

test("a short code is answered once: opened again after Allow, or after Refuse, the page has nothing to allow", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  await page.goto(fromShortcut(made.code));
  await expect(page.getByRole("link", { name: "返回" })).toBeVisible();
  await expect(page.getByRole("button", { name: "允许" })).toHaveCount(0);
  await expect(page.getByTestId("approve-simple")).toHaveCount(0);
  await shot(page, "approve-short-used-zh");
  const refused = await ask(request);
  await page.goto(fromShortcut(refused.code));
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
  await page.goto(fromShortcut(refused.code));
  await expect(page.getByRole("link", { name: "返回" })).toBeVisible();
  await expect(page.getByRole("button", { name: "允许" })).toHaveCount(0);
  // One decision each, and no more.
  expect((await state(request)).decisions).toHaveLength(2);
});

test("in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await expect(page.getByTestId("approve-ask")).toHaveText("Did you just share something from this iPhone? If so, tap Allow.");
  await expect(page.getByTestId("approve-tier")).toHaveText(/^Save only\s*can only save and sees no content$/);
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  for (const absent of [made.code, "short code", "Short code", GIVEN]) await expect(box(page)).not.toContainText(absent);
  await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refuse" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-en");
});
