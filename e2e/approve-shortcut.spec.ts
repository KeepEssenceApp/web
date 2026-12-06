import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, state } from "./helpers";

// internal-qa#132: someone who tapped Share on an iPhone lands on /approve?code=…&from=shortcut&name=….
// They never saw a short code, so the page shows none and asks nobody to compare one: it asks whether
// the share just now was theirs. That short page is drawn only when the address says the shortcut
// opened it AND the core says the shortcut asks AND the core says it asked for save-only. Anything
// else gets the full page, as before. On that route the title "Allow a device" is not drawn (they only
// tapped Share): the question is the heading. A code that was answered or is too old gets one plain
// sentence and a button to Today, and no way to the page that asks for a short code; any other failure
// gets "Try again". Which sentence goes by the build the shortcut says in the address (`v=706` on: what
// is not saved yet goes in with the next save; before that, every phone today: save it again the way it was saved).
test.skip(!FAKE, "needs the fake's device-code hook");
test.beforeEach(async ({ request }) => reset(request));

const NAME = "存入 KeepEssence";
const ASK = "是你刚在这部 iPhone 上点的分享吗？";
const TITLE = "允许一台设备";
// For a shortcut that says build 706 or later in the address; and for every other, which is every phone today.
const QUEUED = "这一页用不上了。你要存的东西没丢：已经存好的在「今天」里；还没存进去的，下次存东西时会一起存进去。";
const EXPIRED = "这一页用不上了。你要存的东西没丢：已经存好的在「今天」里；还没存进去的，回到刚才的 App，刚才怎么存的，就把它照样再存一次。";
const SEE = "去「今天」看看";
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
async function isExpired(page: Page, sentence = EXPIRED, see = SEE, words = "again") {
  const said = page.getByTestId("approve-expired").locator("p");
  await expect(said).toHaveText(sentence);
  // That sentence and one button, to Today, and nothing else: no title, no other link (the logo aside), nothing in the colour of an error.
  await expect(box(page)).toHaveText(sentence + see);
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page).locator("a, button, input")).toHaveCount(1);
  await expect(page.getByTestId("approve-expired")).toHaveAttribute("data-words", words);
  const go = page.getByTestId("approve-expired-see");
  await expect(go).toHaveText(see);
  await expect(go).toHaveAttribute("href", "/");
  expect((await go.boundingBox())!.y).toBeGreaterThan((await said.boundingBox())!.y);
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
  await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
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
  await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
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

test("which sentence a page that cannot be answered shows goes by the build in the address: none, 705, 7.6 or abc, save it again the way it was saved; 706, it goes in with the next save", async ({ page, request }) => {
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

// web#134: from r7.6 the shortcut says `again=1` in the address when this phone was allowed before and is not any more
// (its row was removed from the list of devices, or it was not used for 90 days), and the next save opens this page once
// more. Only the literal `1` says so. On the short page another sentence stands above the buttons and the small line
// under them is not there. It makes no page short, gives nothing, and changes no other page.
const AGAIN = "需要你再确认一次。点「允许」，刚才要存的就接着存。";
const AGAIN_EN = "We need you to confirm once more. Tap Allow, and what you were saving picks up where it left off.";
const ALLOWED = `已允许。正在回到「快捷指令」存入刚才的内容。没有自动回去，就点下面的按钮，或在「快捷指令」里运行一次「${NAME}」。`;
const again = (code: string) => `${fromShortcut(code)}&again=1`;
const runBack = (code: string) => `shortcuts://run-shortcut?name=${encodeURIComponent(NAME)}&input=text&text=${encodeURIComponent(`keepessence-approve:${code}`)}`;
/** A page's words with the blanks between them taken out. */
const bare = (text: string) => text.replace(/\s+/g, "");
/** How a sentence is drawn: its size, weight, colour and class. */
const look = (l: import("@playwright/test").Locator) => l.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight, getComputedStyle(el).color, el.className].join(" "));
/** The short page of one who comes again: the other sentence above the buttons, and nothing under them. */
async function isAgain(page: Page, sentence = AGAIN, allow = "允许", refuse = "拒绝") {
  await expect(page.getByTestId("approve-again")).toHaveText(sentence);
  await expect(page.getByTestId("approve-note")).toHaveCount(0);
  await expect(page.getByTestId("approve-after")).toHaveCount(0);
  // The row of the two buttons is the last thing on the page, and the sentence is right above it.
  const last = page.getByTestId("approve-simple").locator("> *").last();
  await expect(last).toHaveClass("row");
  await expect(last.locator("button")).toHaveText([allow, refuse]);
  expect(await last.evaluate((el) => (el.previousElementSibling as HTMLElement | null)?.dataset.testid)).toBe("approve-again");
  expect(bare(await box(page).innerText()).endsWith(bare(sentence + allow + refuse))).toBe(true);
}

test("the shortcut says it comes again (again=1): above the buttons the short page says that a confirmation is needed once more and that Allow carries on with what was being saved, and under them it says nothing; the rest of the page, what Allow gives and what follows it are those of the first time", async ({ page, request }) => {
  const made = await ask(request);
  // The first time, to set beside it: the same waiting code, the address without `again`.
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  const first = await look(page.getByTestId("approve-note"));
  await page.goto(again(made.code));
  await isShort(page, made.code);
  await isAgain(page);
  for (const absent of [NOTE, AFTER, "已经替你留着", "不用再来这一页"]) await expect(box(page)).not.toContainText(absent);
  await expect(page.getByTestId("approve-give")).toHaveText("这次给的权限");
  await expect(page.getByTestId("approve-tier")).toHaveText(/^只存入\s*只能存入，看不到任何内容$/);
  // The sentence is drawn as the one it stands in for: not small, not in the colour of an error.
  expect(await look(page.getByTestId("approve-again"))).toBe(first);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  // The word it says to tap is the word on the button, letter for letter.
  const allow = page.getByRole("button", { name: "允许" });
  const refuse = page.getByRole("button", { name: "拒绝" });
  expect(AGAIN).toContain(`点「${await allow.innerText()}」`);
  // In reading order: the question, the permission, the sentence, the two buttons side by side.
  const y = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
  const order = [await y(page.getByTestId("approve-ask")), await y(page.getByTestId("approve-tier")), await y(page.getByTestId("approve-again")), await y(allow)];
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(await y(refuse)).toBe(await y(allow));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-again-zh");
  // Allow gives save-only, says what it said, and runs the shortcut back with the short code and nothing else.
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${made.code}/approve`));
  await allow.click();
  expect((await sent).postDataJSON()).toEqual({ tier: "save" });
  await expect(page.getByTestId("approve-result")).toHaveText(ALLOWED);
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", runBack(made.code));
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page)).not.toContainText(AGAIN);
  const answer = await poll(request, made);
  expect(answer.status).toBe("approved");
  expect(answer.grant.device.tier).toBe("save");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: true, tier: "save" }]);
});

test("only the literal 1 says \"again\": without it, with again=0, again=true, 01, a 1 with a space, or nothing after the equals sign, the short page is the first-time one, word for word", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await isShort(page, made.code);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
  const first = await box(page).innerText();
  for (const said of ["again=0", "again=true", "again=01", "again=%201", "again=1%20", "again=", "again", "again=TRUE", "again=yes", "again=11"]) {
    await page.goto(`${fromShortcut(made.code)}&${said}`);
    await isShort(page, made.code);
    await expect(page.getByTestId("approve-note"), said).toHaveText(NOTE);
    await expect(page.getByTestId("approve-after"), said).toHaveText(AFTER);
    await expect(page.getByTestId("approve-again"), said).toHaveCount(0);
    await expect(box(page), said).not.toContainText(AGAIN);
    expect(await box(page).innerText(), said).toBe(first);
  }
  // The same code with the one value that says it.
  await page.goto(again(made.code));
  await isShort(page, made.code);
  await isAgain(page);
  expect((await state(request)).decisions).toEqual([]);
});

test("again=1 makes no page short and changes no other page: the full page, the page for a code that cannot be answered, and the way in that is not the shortcut's are word for word what they are without it; Allow on the full page gives what it gave", async ({ page, request }) => {
  await signIn(page);
  /** The page at this address, and at the same address with again=1: the same words. */
  const same = async (path: string, is: () => Promise<void>) => {
    await page.goto(path);
    await is();
    const without = await box(page).innerText();
    await page.goto(`${path}&again=1`);
    await is();
    await expect(page.getByTestId("approve-again")).toHaveCount(0);
    await expect(box(page)).not.toContainText(AGAIN);
    expect(await box(page).innerText(), path).toBe(without);
  };
  // The shortcut's own save-only request, but the page was not opened by the shortcut.
  const typed = await ask(request);
  await same(`/approve?code=${typed.code}`, () => isFull(page, typed.code, GIVEN, 1));
  // Opened with from=shortcut, but the core says a browser extension asks.
  const other = await ask(request, "extension", "save", "Chrome 扩展");
  await same(fromShortcut(other.code), () => isFull(page, other.code, "Chrome 扩展", 1));
  // Opened with from=shortcut, the core says the shortcut asks, but for more than save-only.
  const read = await ask(request, "shortcut", "read");
  await same(fromShortcut(read.code), () => isFull(page, read.code, GIVEN, 2));
  const manage = await ask(request, "shortcut", "manage");
  await same(fromShortcut(manage.code), () => isFull(page, manage.code, GIVEN, 3));
  // Allow there, with again=1 in the address: the tier that was asked for, the full page's own words, and no way back to Shortcuts.
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${manage.code}/approve`));
  await page.getByRole("button", { name: "允许" }).click();
  expect((await sent).postDataJSON()).toEqual({ tier: "manage" });
  await expect(page.getByTestId("approve-result")).toHaveText(`已允许。${GIVEN} 可以用了。`);
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  expect((await poll(request, manage)).grant.device.tier).toBe("manage");
  // A code past its ten minutes on the route from the shortcut: the sentence the build picks, with again=1 and without.
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await same(fromShortcut(old.code), () => isExpired(page, EXPIRED, SEE, "again"));
  await same(`${fromShortcut(old.code)}&v=706`, () => isExpired(page, QUEUED, SEE, "queued"));
  // The same code, not opened by the shortcut: what the core says, as before.
  await same(`/approve?code=${old.code}`, async () => {
    await expect(page.locator('[role="alert"]')).toHaveText("它已经不在了。");
    await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  });
  // One decision, the one made on the full page.
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: manage.code, allowed: true, tier: "manage" }]);
});

test("again=1 together with v=706: each does its own. \"again\" picks the words around the buttons, the build picks the sentence of a page that cannot be answered, and both are still in the address after signing in on the way", async ({ page, request }) => {
  const made = await ask(request);
  const both = `${fromShortcut(made.code)}&v=706&again=1`;
  // Not signed in yet: the page that asks to sign in first is the one it is without `again`.
  await page.goto(`${fromShortcut(made.code)}&v=706`);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  const signInFirst = await page.locator("body").innerText();
  await page.goto(both);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  expect(await page.locator("body").innerText()).toBe(signInFirst);
  await expect(page.locator("body")).not.toContainText(AGAIN);
  await signIn(page, both);
  const said = new URL(page.url()).searchParams;
  expect(["code", "from", "name", "v", "again"].map((k) => said.get(k))).toEqual([made.code, "shortcut", NAME, "706", "1"]);
  await isShort(page, made.code);
  await isAgain(page);
  // In another order.
  await page.goto(`/approve?again=1&v=706&name=${encodeURIComponent(NAME)}&from=shortcut&code=${made.code}`);
  await isShort(page, made.code);
  await isAgain(page);
  // The build without `again`: the first-time words, as they were.
  await page.goto(`${fromShortcut(made.code)}&v=706`);
  await isShort(page, made.code);
  await expect(page.getByTestId("approve-note")).toHaveText(NOTE);
  await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
  await expect(page.getByTestId("approve-again")).toHaveCount(0);
  // Allow with both: save-only, and the shortcut is run back with the short code and neither of the two.
  await page.goto(both);
  await isAgain(page);
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${made.code}/approve`));
  await page.getByRole("button", { name: "允许" }).click();
  expect((await sent).postDataJSON()).toEqual({ tier: "save" });
  await expect(page.getByTestId("approve-result")).toHaveText(ALLOWED);
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", runBack(made.code));
  expect((await poll(request, made)).grant.device.tier).toBe("save");
  // The build does its own, with `again` beside it: the code is answered now, and the sentence goes by `v`, not by `again`.
  await page.goto(both);
  await isExpired(page, QUEUED, SEE, "queued");
  await page.goto(`${fromShortcut(made.code)}&v=705&again=1`);
  await isExpired(page, EXPIRED, SEE, "again");
  await page.goto(again(made.code));
  await isExpired(page, EXPIRED, SEE, "again");
  // And when a button is pressed on a page of one who comes again whose code was answered meanwhile.
  const left = await ask(request);
  await page.goto(`${fromShortcut(left.code)}&v=706&again=1`);
  await isAgain(page);
  expect((await request.post(`/v1/device-codes/${left.code}/deny`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).status()).toBe(204);
  await page.getByRole("button", { name: "允许" }).click();
  await isExpired(page, QUEUED, SEE, "queued");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
});

test("the page of one who comes again cannot be opened (no connection): what went wrong and \"Try again\", as without again=1; once it opens it is the short page with the sentence for coming again", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page);
  let cut = true;
  await page.route("**/v1/device-codes/*/request", (route) => (cut ? route.abort() : route.continue()));
  await page.goto(fromShortcut(made.code));
  await expect(page.locator('[role="alert"]')).toHaveText("连不上，请稍后再试。");
  await expect(page.getByTestId("approve-retry")).toHaveText("再试一次");
  const without = await box(page).innerText();
  await page.goto(again(made.code));
  await expect(page.locator('[role="alert"]')).toHaveText("连不上，请稍后再试。");
  await expect(page.getByTestId("approve-retry")).toHaveText("再试一次");
  expect(await box(page).innerText()).toBe(without);
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(page.getByTestId("approve-again")).toHaveCount(0);
  // The connection is back: "Try again" asks again, and the page it draws still knows the address said `again`.
  cut = false;
  await page.getByTestId("approve-retry").click();
  await isShort(page, made.code);
  await isAgain(page);
  expect((await state(request)).decisions).toEqual([]);
});

test("one who comes again, in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const made = await ask(request);
  await signIn(page, again(made.code));
  await expect(page.locator("h1")).toHaveText(["Did you just share something from this iPhone?"]);
  await expect(box(page)).not.toContainText("Allow a device");
  await expect(page.getByTestId("approve-give")).toHaveText("Permission given this time");
  await expect(page.getByTestId("approve-tier")).toHaveText(/^Save only\s*can only save and sees no content$/);
  await isAgain(page, AGAIN_EN, "Allow", "Refuse");
  for (const absent of ["being kept for you", "From then on", "short code", "Short code", made.code, GIVEN]) await expect(box(page)).not.toContainText(absent);
  // The word it says to tap is the word on the button.
  expect(AGAIN_EN).toContain(`Tap ${await page.getByRole("button", { name: "Allow" }).innerText()},`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-again-en");
  // The same code without `again`: the first-time words in English, as they were.
  await page.goto(fromShortcut(made.code));
  await expect(page.getByTestId("approve-note")).toHaveText("What you were about to save is being kept for you. It isn’t saved yet. Tap Allow, and it’s saved to your KeepEssence.");
  await expect(page.getByTestId("approve-after")).toHaveText("From then on, you can save from any app by tapping Share, and you won’t need this page again.");
  await expect(page.getByTestId("approve-again")).toHaveCount(0);
});

// web#134, user experience's ruling of 2026-12-06 (comment 7449450761): once what was being saved is in, the page says
// "saved", and under the item a sentence that from now on saving stays where it was done and does not interrupt, and
// that what is saved is in Today (web#146). One who comes again read that the last time and has just been interrupted
// by this page: with `again=1` only the second half is said. Without it the sentence is whole, as it was.
const STAY = "以后在哪儿存，就留在哪儿，不打断你。存好的都在「今天」里。";
const IN_TODAY = "存好的都在「今天」里。";
const IN_TODAY_EN = "Everything you save is in Today.";
const savedPage = (page: Page) => page.getByTestId("approve-saved");
/** "Allow" on the short page, and the page has set off back to Shortcuts. */
async function allowed(page: Page, allow = "允许") {
  await page.getByRole("button", { name: allow }).click();
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  await expect(savedPage(page)).toHaveCount(0);
}
/** What the shortcut does once it is run back: it saves the link that was shared. Then the owner comes back to the page. */
async function comesIn(page: Page, request: APIRequestContext) {
  const res = await request.post("/v1/items", { data: { kind: "link", url: "https://example.org/shared-and-then-allowed" }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-134-${Date.now()}-${Math.random()}` } });
  expect(res.ok()).toBe(true);
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await expect(savedPage(page)).toHaveAttribute("data-kind", "saved");
}

for (const [said, how] of [["", "again is not said"], ["&again=0", "again=0"], ["&again=true", "again=true"]]) {
  test(`once what was being saved is in, without again=1 (${how}): the page that says "saved" has the whole sentence about from now on, and is word for word what it was`, async ({ page, request }) => {
    const made = await ask(request);
    await signIn(page, `${fromShortcut(made.code)}${said}`);
    await isShort(page, made.code);
    await allowed(page);
    await comesIn(page, request);
    await expect(page.locator("h1")).toHaveText([/^✓ 存好了$/]);
    await expect(savedPage(page).getByTestId("approve-saved-stay")).toHaveText(STAY);
    await expect(savedPage(page).getByTestId("approve-saved-today")).toHaveCount(0);
    // The whole page: "saved", the item, that sentence, the way to Today.
    expect(bare(await box(page).innerText())).toBe(bare(`✓ 存好了 example.org ${STAY} 去看看`));
  });
}

test("one who comes again, once what was being saved is in: the page that says \"saved\" says only that what is saved is in Today, where the whole sentence stands for everyone else; the rest of that page is the same", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, again(made.code));
  await isShort(page, made.code);
  await isAgain(page);
  await allowed(page);
  await comesIn(page, request);
  await expect(page.locator("h1")).toHaveText([/^✓ 存好了$/]);
  const half = savedPage(page).getByTestId("approve-saved-today");
  await expect(half).toHaveText(IN_TODAY);
  await expect(savedPage(page).getByTestId("approve-saved-stay")).toHaveCount(0);
  for (const absent of ["以后在哪儿存", "留在哪儿", "不打断你", AGAIN]) await expect(box(page)).not.toContainText(absent);
  // The whole page: what it is for everyone else, with the first half of that sentence left out.
  expect(bare(await box(page).innerText())).toBe(bare(`✓ 存好了 example.org ${IN_TODAY} 去看看`));
  expect(STAY.endsWith(IN_TODAY)).toBe(true);
  // An ordinary sentence of the page, between the item and the one button.
  await expect(half).toHaveClass("sentence");
  const item = (await savedPage(page).getByTestId("approve-saved-item").boundingBox())!;
  const at = (await half.boundingBox())!;
  const see = savedPage(page).getByTestId("approve-see");
  expect(at.y).toBeGreaterThanOrEqual(item.y + item.height);
  expect(at.y + at.height).toBeLessThanOrEqual((await see.boundingBox())!.y);
  await expect(see).toHaveText("去看看");
  await expect(see).toHaveAttribute("href", "/");
  await expect(box(page).locator("a, button")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-saved-again-zh");
  // What "Allow" gave is what it gives: save-only.
  expect((await poll(request, made)).grant.device.tier).toBe("save");
});

test("one who comes again, once what was being saved is in, in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const made = await ask(request);
  await signIn(page, again(made.code));
  await isAgain(page, AGAIN_EN, "Allow", "Refuse");
  await allowed(page, "Allow");
  await comesIn(page, request);
  await expect(page.locator("h1")).toHaveText([/^✓ Saved$/]);
  await expect(savedPage(page).getByTestId("approve-saved-today")).toHaveText(IN_TODAY_EN);
  await expect(savedPage(page).getByTestId("approve-saved-stay")).toHaveCount(0);
  for (const absent of ["From now on", "stay right where you are", "interrupt"]) await expect(box(page)).not.toContainText(absent);
  expect(bare(await box(page).innerText())).toBe(bare(`✓ Saved example.org ${IN_TODAY_EN} Take a look`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-saved-again-en");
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
  await expect(page.getByTestId("approve-note")).toHaveText("What you were about to save is being kept for you. It isn’t saved yet. Tap Allow, and it’s saved to your KeepEssence.");
  await expect(page.getByTestId("approve-after")).toHaveText("From then on, you can save from any app by tapping Share, and you won’t need this page again.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await shot(page, "approve-short-en");
  // A code that is too old, and a page that cannot be opened, in English.
  const old = await ask(request, "shortcut", "save", GIVEN, true);
  await page.goto(fromShortcut(old.code));
  await isExpired(page, "This page can’t be used anymore. What you were saving isn’t lost: anything already saved is in Today; for anything not saved yet, go back to the app you were in and save it again the same way you did before.", "Go to Today");
  await shot(page, "approve-short-expired-en");
  await page.goto(`${fromShortcut(old.code)}&v=706`);
  await isExpired(page, "This page can’t be used anymore. What you were saving isn’t lost: anything already saved is in Today, and anything not saved yet will go in with the next thing you save.", "Go to Today", "queued");
  await shot(page, "approve-short-expired-v706-en");
  await page.route("**/v1/device-codes/*/request", (route) => route.abort());
  await page.goto(fromShortcut(made.code));
  await expect(page.getByTestId("approve-retry")).toHaveText("Try again");
  await expect(box(page).locator("a")).toHaveCount(0);
});
