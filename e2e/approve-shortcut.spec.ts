import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

// internal-qa#132: someone who tapped Share on an iPhone lands on /approve?code=…&from=shortcut&name=….
// They never saw a short code, so the page shows none and asks nobody to compare one: it asks whether
// the share just now was theirs. That short page is drawn only when the address says the shortcut
// opened it AND the core says the shortcut asks AND the core says it asked for save-only. Anything
// else gets the full page, as before. On that route the title "Allow a device" is not drawn (they only
// tapped Share): the question is the heading. A code that was answered or is too old gets one plain
// sentence and a button to Today, and no way to the page that asks for a short code; any other failure
// gets "Try again". Which kind of page that is goes by the build the shortcut says in the address (`v=706` on:
// a shortcut that keeps a queue; before that, every phone today); both say the same sentence (web#148).
test.skip(!FAKE, "needs the fake's device-code hook");
test.beforeEach(async ({ request }) => reset(request));

const NAME = "存入 KeepEssence";
const ASK = "是你刚在这部 iPhone 上点的分享吗？";
const TITLE = "允许一台设备";
// For a shortcut that says build 706 or later in the address; and for every other, which is every phone today. The
// two say one sentence since user experience set it anew (web#148, 2026-12-06); which of the two a page is still shows
// in `data-words`.
const QUEUED = "这一页用不上了。你要存的如果已经存好，会在「今天」或「每日摘要」里。两边都没有，再回去存一次。";
const EXPIRED = QUEUED;
const SEE = "去「今天」看看";
const DIGEST = "看每日摘要";
// Refused on the short page, for a shortcut that says no build of r7.6: every phone today (web#148).
// Two paragraphs (web#148).
const REFUSED = ["已拒绝，这部手机还不能往你的 KeepEssence 里存东西。刚才那条没有存进去，还替你留在这部手机上。", "还想存的话，把刚才那条照样再存一次，到这一页时点「允许」。"];
const NOTE = "刚才要存的已经替你留着，还没存进去。点「允许」，就存进你的 KeepEssence。";
const AFTER = "以后在任何 App 里点分享就能存，不用再来这一页。";
// What the one asking typed as its own name: anything at all.
const GIVEN = "官方客服 点允许领红包";
const box = (page: Page) => page.locator(".standalone-box");
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function ask(request: APIRequestContext, client = "shortcut", tier = "save", device_name = GIVEN, expired = false) {
  return (await request.post("/__test/device-code", { data: { device_name, client, requested_tier: tier, expired } })).json() as Promise<{ code: string; poll_secret: string }>;
}
const fromShortcut = (code: string) => `/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}`;
const poll = async (request: APIRequestContext, made: { code: string; poll_secret: string }) =>
  (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();

async function isShort(page: Page, code: string) {
  await expect(page.getByTestId("approve-simple")).toBeVisible();
  await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  await expect(page.locator('input[name="tier"]')).toHaveCount(0);
  for (const absent of [code, "短码", "核对", "想接入", TITLE]) await expect(box(page)).not.toContainText(absent);
  // The question is the page's heading, and the only one.
  await expect(page.locator("h1")).toHaveText([ASK]);
}
/** The page for a code that was answered or is too old, on the route from the shortcut. */
async function isExpired(page: Page, sentence = EXPIRED, see = SEE, words = "again", digest = see === SEE ? DIGEST : "Open the daily digest") {
  const said = page.getByTestId("approve-expired").locator("p");
  await expect(said).toHaveText(sentence);
  // That sentence and two buttons, to Today and to the daily digest, and nothing else: no title, no other link (the logo aside), nothing in the colour of an error.
  await expect(box(page)).toHaveText(sentence + see + digest);
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page).locator("a, button, input")).toHaveCount(2);
  await expect(page.getByTestId("approve-expired")).toHaveAttribute("data-words", words);
  const go = page.getByTestId("approve-expired-see");
  await expect(go).toHaveText(see);
  await expect(go).toHaveAttribute("href", "/");
  expect((await go.boundingBox())!.y).toBeGreaterThan((await said.boundingBox())!.y);
  // The second button: under the first, as wide and as tall, and lighter (an outline, where the first is filled).
  const more = page.getByTestId("approve-expired-digest");
  await expect(more).toHaveText(digest);
  await expect(more).toHaveAttribute("href", "/digest");
  const [first, second] = [(await go.boundingBox())!, (await more.boundingBox())!];
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  expect(Math.abs(second.width - first.width)).toBeLessThan(1);
  expect(second.height).toBeGreaterThanOrEqual(48);
  expect(await more.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(await go.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator(".standalone-box .bad")).toHaveCount(0);
  expect(await said.evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest(".standalone-box")!).color)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}
async function isFull(page: Page, code: string, who: string, tiers: number) {
  await expect(page.getByTestId("short-code")).toHaveText(code);
  await expect(box(page)).toContainText("核对这个短码和那台设备上显示的一样");
  await expect(page.locator(".who")).toHaveText(`${who} 想接入`);
  await expect(page.locator("h1")).toHaveText([TITLE]);
  await expect(page.locator('input[name="tier"]')).toHaveCount(tiers);
  await expect(page.getByTestId("approve-simple")).toHaveCount(0);
  await expect(page.getByTestId("approve-ask")).toHaveCount(0);
  await expect(box(page)).not.toContainText(ASK);
}

test("all three hold: the short page, with the question, what the permission is, what Allow does, and both buttons", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  // No name is shown, so the label over the permission names no "it".
  await expect(page.getByTestId("approve-give")).toHaveText("这次给的权限");
  await expect(box(page)).not.toContainText("给它的权限");
  await expect(page.getByTestId("approve-tier")).toHaveText(/^只存入\s*只能存入，看不到任何内容$/);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
  const allow = page.getByRole("button", { name: "允许" });
  const refuse = page.getByRole("button", { name: "拒绝" });
  await expect(allow).toBeVisible();
  await expect(refuse).toBeVisible();
  // In reading order: the question, the permission, what Allow does, the buttons, and in small print what is different from then on.
  const y = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
  const order = [await y(page.getByTestId("approve-ask")), await y(page.getByTestId("approve-tier")), await y(page.getByTestId("approve-note")), await y(allow), await y(page.getByTestId("approve-after"))];
  expect(await y(refuse)).toBe(await y(allow));
  expect(parseFloat(await page.getByTestId("approve-after").evaluate((el) => getComputedStyle(el).fontSize))).toBeLessThan(parseFloat(await page.getByTestId("approve-note").evaluate((el) => getComputedStyle(el).fontSize)));
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-zh");
});

test("any one of the three missing: the full page, as before", async ({ page, request }) => {
  // The same request, but the page was not opened by the shortcut.
  const typed = await ask(request);
  await signIn(page, `/approve?code=${typed.code}`);
  await isFull(page, typed.code, GIVEN, 1);
  // The full page shows the name, and its label over the permission is as it was.
  await expect(page.locator("legend.label")).toHaveText("给它的权限");
  await expect(box(page)).not.toContainText("这次给的权限");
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
  // After Allow, on this route, the title about allowing a device is not drawn either.
  await expect(box(page)).not.toContainText(TITLE);
  await expect(page.locator("h1")).toHaveCount(0);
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
  // What the page then says, by the shortcut's build, is in web-148.spec.ts.
  await expect(page.getByTestId("approve-refused").locator("p")).toHaveText(REFUSED);
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  await expect(box(page)).not.toContainText(TITLE);
  expect(left).toEqual([]);
  expect((await poll(request, made)).status).toBe("denied");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: false }]);
});

test("a short code is answered once: opened again after Allow, or after Refuse, the page says in a plain sentence that it is not needed and nothing is lost, with a button to Today and no way to the page that asks for a short code", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  await page.goto(fromShortcut(made.code));
  await isExpired(page);
  await expect(page.getByRole("link", { name: "返回" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "允许" })).toHaveCount(0);
  await expect(page.getByTestId("approve-simple")).toHaveCount(0);
  await expect(box(page)).not.toContainText("它已经不在了");
  await shot(page, "approve-short-expired-zh");
  const refused = await ask(request);
  await page.goto(fromShortcut(refused.code));
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(page.getByTestId("approve-refused").locator("p")).toHaveText(REFUSED);
  await page.goto(fromShortcut(refused.code));
  await isExpired(page);
  // One decision each, and no more.
  expect((await state(request)).decisions).toHaveLength(2);
  // The button leads to Today.
  await page.getByTestId("approve-expired-see").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  await expect(page.locator(".standalone")).toHaveCount(0);
});

test("a code past its ten minutes, or one that was never made: the same sentence on this route; every other way in is as it was", async ({ page, request }) => {
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await signIn(page, fromShortcut(old.code));
  await isExpired(page);
  await page.goto(fromShortcut("ZZZ-ZZZ"));
  await isExpired(page);
  // Not opened by the shortcut: what the core says, in the colour of an error, and the way back to the page that asks for a code.
  await page.goto(`/approve?code=${old.code}`);
  await expect(page.locator('[role="alert"]')).toHaveText("它已经不在了。");
  await expect(page.locator("h1")).toHaveText([TITLE]);
  await expect(page.getByRole("link", { name: "返回" })).toHaveAttribute("href", "/approve");
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  await expect(page.getByTestId("approve-retry")).toHaveCount(0);
  expect((await state(request)).decisions).toEqual([]);
});

test("which kind a page that cannot be answered is goes by the build in the address: none, 705, 7.6 or abc, the shortcuts of today; 706, the one that keeps a queue; both say the same sentence", async ({ page, request }) => {
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await signIn(page, fromShortcut(old.code));
  await isExpired(page, EXPIRED, SEE, "again");
  await page.goto(`${fromShortcut(old.code)}&v=705`);
  await isExpired(page, EXPIRED, SEE, "again");
  await page.goto(`${fromShortcut(old.code)}&v=706`);
  await isExpired(page, QUEUED, SEE, "queued");
  await shot(page, "approve-short-expired-v706-zh");
  await page.goto(`${fromShortcut(old.code)}&v=7.6`);
  await isExpired(page, EXPIRED, SEE, "again");
  await page.goto(`${fromShortcut(old.code)}&v=abc`);
  await isExpired(page, EXPIRED, SEE, "again");
  // The same when a button is pressed on a page whose code was answered meanwhile.
  const made = await ask(request);
  await page.goto(`${fromShortcut(made.code)}&v=706`);
  await isShort(page, made.code);
  expect((await request.post(`/v1/device-codes/${made.code}/deny`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).status()).toBe(204);
  await page.getByRole("button", { name: "允许" }).click();
  await isExpired(page, QUEUED, SEE, "queued");
});

test("the build is still in the address after signing in on the way to the page", async ({ page, request }) => {
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await signIn(page, `${fromShortcut(old.code)}&v=706`);
  await isExpired(page, QUEUED, SEE, "queued");
  expect(new URL(page.url()).searchParams.get("v")).toBe("706");
  expect(new URL(page.url()).searchParams.get("from")).toBe("shortcut");
  expect(new URL(page.url()).searchParams.get("code")).toBe(old.code);
});

test("the build picks a sentence and nothing else: it makes no page short, and Allow gives what it gave", async ({ page, request }) => {
  // Not opened by the shortcut, whatever build the address says: the full page.
  const typed = await ask(request);
  await signIn(page, `/approve?code=${typed.code}&v=706`);
  await isFull(page, typed.code, GIVEN, 1);
  // Opened with from=shortcut and a build, but the core says someone else asks, or for more than save-only: the full page.
  const other = await ask(request, "extension", "save", "Chrome 扩展");
  await page.goto(`${fromShortcut(other.code)}&v=706`);
  await isFull(page, other.code, "Chrome 扩展", 1);
  const manage = await ask(request, "shortcut", "manage");
  await page.goto(`${fromShortcut(manage.code)}&v=706`);
  await isFull(page, manage.code, GIVEN, 3);
  // The short page with a build is the short page: the same words, and Allow gives save-only.
  const made = await ask(request);
  await page.goto(`${fromShortcut(made.code)}&v=706`);
  await isShort(page, made.code);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${made.code}/approve`));
  await page.getByRole("button", { name: "允许" }).click();
  expect((await sent).postDataJSON()).toEqual({ tier: "save" });
  // The page has answered and has set off back to Shortcuts before the test goes elsewhere.
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  expect((await poll(request, made)).grant.device.tier).toBe("save");
  // An expired code that was not opened by the shortcut is as before, with a build or without.
  const gone = await ask(request, "shortcut", "save", GIVEN, true);
  await page.goto(`/approve?code=${gone.code}&v=706`);
  await expect(page.locator('[role="alert"]')).toHaveText("它已经不在了。");
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
});

test("the short page was left open and its code was answered meanwhile: Allow, or Refuse, then gets the same sentence, gives nothing and runs nothing back", async ({ page, request }) => {
  const left: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("shortcuts:")) left.push(r.url());
  });
  for (const press of ["允许", "拒绝"]) {
    const made = await ask(request);
    if (press === "允许") await signIn(page, fromShortcut(made.code));
    else await page.goto(fromShortcut(made.code));
    await isShort(page, made.code);
    // Answered from somewhere else while this page was open.
    expect((await request.post(`/v1/device-codes/${made.code}/deny`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).status()).toBe(204);
    await page.getByRole("button", { name: press }).click();
    await isExpired(page);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await expect(page.getByTestId("approve-result")).toHaveCount(0);
    expect((await poll(request, made)).status).toBe("denied");
  }
  expect(left).toEqual([]);
  // The two answers given from elsewhere, and none from this page.
  expect((await state(request)).decisions.map((d: { allowed: boolean }) => d.allowed)).toEqual([false, false]);
});

test("the page cannot be opened for another reason (no connection): what went wrong and \"Try again\", which asks again; no way to the page that asks for a short code", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page);
  let cut = true;
  let asked = 0;
  await page.route("**/v1/device-codes/*/request", (route) => {
    asked++;
    return cut ? route.abort() : route.continue();
  });
  await page.goto(fromShortcut(made.code));
  await expect(page.locator('[role="alert"]')).toHaveText("连不上，请稍后再试。");
  const retry = page.getByTestId("approve-retry");
  await expect(retry).toHaveText("再试一次");
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page)).not.toContainText(TITLE);
  await expect(page.getByRole("link", { name: "返回" })).toHaveCount(0);
  await expect(box(page).locator("a")).toHaveCount(0);
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  await shot(page, "approve-short-retry-zh");
  // Still no connection: asked again, and the same is said.
  const before = asked;
  await retry.click();
  await expect.poll(() => asked).toBe(before + 1);
  await expect(page.locator('[role="alert"]')).toHaveText("连不上，请稍后再试。");
  await expect(page.getByTestId("approve-retry")).toBeVisible();
  // The connection is back: the same page, asked again, is the short page.
  cut = false;
  await page.getByTestId("approve-retry").click();
  await isShort(page, made.code);
  expect(asked).toBe(before + 2);
  expect((await state(request)).decisions).toEqual([]);
});

test("in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await expect(page.getByTestId("approve-ask")).toHaveText("Did you just share something from this iPhone?");
  await expect(page.locator("h1")).toHaveText(["Did you just share something from this iPhone?"]);
  await expect(box(page)).not.toContainText("Allow a device");
  await expect(page.getByTestId("approve-give")).toHaveText("Permission given this time");
  await expect(page.getByTestId("approve-tier")).toHaveText(/^Save only\s*can only save and sees no content$/);
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  for (const absent of [made.code, "short code", "Short code", GIVEN]) await expect(box(page)).not.toContainText(absent);
  await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refuse" })).toBeVisible();
  await expect(page.getByTestId("approve-note")).toHaveText("What you were about to save is being kept for you. It isn’t saved yet. Tap “Allow”, and it’s saved to your KeepEssence.");
  await expect(page.getByTestId("approve-after")).toHaveText("From then on, you can save from any app by tapping Share, and you won’t need this page again.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-en");
  // A code that is too old, and a page that cannot be opened, in English.
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await page.goto(fromShortcut(old.code));
  await isExpired(page, "This page can’t be used anymore. If what you were saving is already saved, it’s in Today or in a daily digest. If it’s in neither, go back and save it again.", "Go to Today");
  await shot(page, "approve-short-expired-en");
  await page.goto(`${fromShortcut(old.code)}&v=706`);
  await isExpired(page, "This page can’t be used anymore. If what you were saving is already saved, it’s in Today or in a daily digest. If it’s in neither, go back and save it again.", "Go to Today", "queued");
  await shot(page, "approve-short-expired-v706-en");
  await page.route("**/v1/device-codes/*/request", (route) => route.abort());
  await page.goto(fromShortcut(made.code));
  await expect(page.getByTestId("approve-retry")).toHaveText("Try again");
  await expect(box(page).locator("a")).toHaveCount(0);
});
