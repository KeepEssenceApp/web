import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

// web#148: the short approval page the iPhone shortcut opens (see approve-shortcut.spec.ts), on its refusing side.
// - Once "Refuse" was pressed it says, in a plain sentence and not as an error, what became of what was waiting on the
//   phone and how to save it after all; the way on is a button to Today, not the link to Devices. Which sentence goes
//   by what the shortcut says in the address: a build before r7.6 (every phone today) keeps what was being saved; from
//   `v=706` on a refusal means it is not saved, all of it, or with `keep=1` some of it while the rest stays.
// - From `v=706` on, under each of the two buttons a small line says what pressing it does.
// - The same short code opened in more than one tab: the tab opened earlier takes the address of the one opened last
//   before it is answered, so its words are the newest ones.
test.skip(!FAKE, "needs the fake's device-code hook");
test.beforeEach(async ({ request }) => reset(request));

const NAME = "存入 KeepEssence";
const ASK = "是你刚在这部 iPhone 上点的分享吗？";
const SEE = "去「今天」看看";
const AFTER = "以后在任何 App 里点分享就能存，不用再来这一页。";
const ZH = {
  allow: "这部手机上等着的内容，都存进去",
  refuse: "打开这一页时，这部手机上等着的都不存",
  refuseKeep: "一部分不存，另一部分先留着",
  before: "已拒绝，这部手机还不能往你的 KeepEssence 里存东西。刚才那条没有存进去，还替你留在这部手机上。还想存的话，把刚才那条照样再存一次，到这一页时点「允许」。",
  all: "打开这一页时，这部手机上等着的内容都没有存。还想存哪一条，回去再存一次，然后点「允许」。",
  some: "这部手机上等着的内容，一部分没有存。另一部分还在，下次点「允许」时一起存进去。没存的那些，还想存哪一条，回去再存一次，然后点「允许」。",
};
const EN = {
  allow: "Everything waiting on this phone will go in",
  refuse: "Nothing waiting on this phone when you opened this page will be saved",
  refuseKeep: "Some won’t be saved; the rest stays for now",
  before: "Refused. This phone can’t save anything to your KeepEssence yet. What you were saving didn’t go in. It’s still kept for you on this phone. If you still want it saved, save it again the same way, then tap “Allow” when you reach this page.",
  all: "Nothing that was waiting on this phone when you opened this page was saved. If there’s one you still want saved, just go back, save it again, then tap “Allow”.",
  some: "Some of what was waiting on this phone wasn’t saved. The rest is still here and will go in next time you tap “Allow”. If you still want one that wasn’t saved, just go back, save it again, then tap “Allow”.",
};
type Words = "before" | "all" | "some";

const box = (page: Page) => page.locator(".standalone-box");
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
async function ask(request: APIRequestContext, client = "shortcut", tier = "save") {
  return (await request.post("/__test/device-code", { data: { device_name: "iPhone 的分享菜单", client, requested_tier: tier } })).json() as Promise<{ code: string; poll_secret: string }>;
}
const fromShortcut = (code: string, more = "") => `/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}${more}`;
const poll = async (request: APIRequestContext, made: { code: string; poll_secret: string }) =>
  (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
const allowNote = (page: Page) => page.getByTestId("approve-allow-note");
const refuseNote = (page: Page) => page.getByTestId("approve-refuse-note");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** The short page once "Refuse" was pressed: that one sentence and one button, to Today, and nothing of an error. */
async function isRefused(page: Page, sentence: string, words: Words, see = SEE) {
  const refused = page.getByTestId("approve-refused");
  await expect(refused).toHaveAttribute("data-words", words);
  await expect(refused.locator("p")).toHaveText([sentence]);
  await expect(box(page)).toHaveText(sentence + see);
  // No title and no heading, no link to Devices or anywhere else (the logo aside), no buttons of the question left.
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page).locator("a, button, input")).toHaveCount(1);
  await expect(page.getByTestId("approve-result")).toHaveCount(0);
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  const go = page.getByTestId("approve-refused-see");
  await expect(go).toHaveText(see);
  await expect(go).toHaveAttribute("href", "/");
  expect((await go.boundingBox())!.y).toBeGreaterThan((await refused.locator("p").boundingBox())!.y);
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // Not in red, and not announced as an alert.
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator(".standalone-box .bad")).toHaveCount(0);
  expect(await refused.locator("p").evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest(".standalone-box")!).color)).toBe(true);
  expect(await fits(page)).toBe(true);
}

/** Each small line sits under its own button, starts where that button starts, and the two do not run into each other. */
async function linesUnderButtons(page: Page, allow: string, refuse: string) {
  const [a, r, an, rn] = await Promise.all([page.getByRole("button", { name: allow }), page.getByRole("button", { name: refuse }), allowNote(page), refuseNote(page)].map(async (l) => (await l.boundingBox())!));
  // The two buttons are side by side, as before.
  expect(Math.abs(a.y - r.y)).toBeLessThan(1);
  expect(r.x).toBeGreaterThan(a.x + a.width);
  for (const [button, note] of [[a, an], [r, rn]] as const) {
    expect(note.y).toBeGreaterThanOrEqual(button.y + button.height);
    expect(Math.abs(note.x - button.x)).toBeLessThan(1);
  }
  expect(an.x + an.width).toBeLessThanOrEqual(rn.x);
  expect(await fits(page)).toBe(true);
}

test("refused, by a shortcut that says no build of r7.6 (every phone today): what was being saved stays on the phone, said in a plain sentence with a button to Today; no small lines under the buttons", async ({ page, request }) => {
  let first = true;
  for (const v of ["", "&v=705", "&v=7.6", "&v=abc", "&keep=1", "&v=705&keep=1"]) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, v));
    else await page.goto(fromShortcut(made.code, v));
    first = false;
    await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
    // As the page was: the two buttons in a row, and under them the one small line there was.
    await expect(allowNote(page), v).toHaveCount(0);
    await expect(refuseNote(page), v).toHaveCount(0);
    await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
    await page.getByRole("button", { name: "拒绝" }).click();
    await isRefused(page, ZH.before, "before");
    expect((await poll(request, made)).status).toBe("denied");
    if (v === "") await shot(page, "refused-before-zh");
  }
  // The button leads to Today.
  await page.getByTestId("approve-refused-see").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".standalone")).toHaveCount(0);
});

test("a shortcut that says build 706 or later: under each button a small line says what pressing it does; refused, nothing that was waiting when the page was opened is saved", async ({ page, request }) => {
  let first = true;
  for (const v of ["&v=706", "&v=707", "&v=1000", "&v=706&keep=0", "&v=706&keep=true", "&v=706&keep="]) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, v));
    else await page.goto(fromShortcut(made.code, v));
    first = false;
    await expect(allowNote(page), v).toHaveText(ZH.allow);
    await expect(refuseNote(page), v).toHaveText(ZH.refuse);
    await linesUnderButtons(page, "允许", "拒绝");
    // The line that was under the buttons is still there, under the two new ones.
    const after = page.getByTestId("approve-after");
    await expect(after).toHaveText(AFTER);
    for (const note of [allowNote(page), refuseNote(page)]) expect((await after.boundingBox())!.y).toBeGreaterThanOrEqual((await note.boundingBox())!.y + (await note.boundingBox())!.height);
    // Each button is described by its own line, for one who cannot see where it stands.
    await expect(page.getByRole("button", { name: "允许" })).toHaveAccessibleDescription(ZH.allow);
    await expect(page.getByRole("button", { name: "拒绝" })).toHaveAccessibleDescription(ZH.refuse);
    if (v === "&v=706") await shot(page, "choices-v706-zh");
    await page.getByRole("button", { name: "拒绝" }).click();
    await isRefused(page, ZH.all, "all");
    expect((await poll(request, made)).status).toBe("denied");
    if (v === "&v=706") await shot(page, "refused-v706-zh");
  }
});

test("build 706 or later with keep=1: the line under \"Refuse\" says some is not saved and the rest stays; the line under \"Allow\" is the same; refused, the sentence says so and that the rest goes in at the next Allow", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  await expect(allowNote(page)).toHaveText(ZH.allow);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await linesUnderButtons(page, "允许", "拒绝");
  await expect(page.getByRole("button", { name: "拒绝" })).toHaveAccessibleDescription(ZH.refuseKeep);
  await shot(page, "choices-v706-keep-zh");
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.some, "some");
  expect((await poll(request, made)).status).toBe("denied");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: false }]);
  await shot(page, "refused-v706-keep-zh");
});

test("the small lines and keep=1 change nothing else: Allow gives save-only and runs the shortcut back; the full page is as it was, refused there says \"Refused.\" with the link to Devices", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith(`/v1/device-codes/${made.code}/approve`));
  await page.getByRole("button", { name: "允许" }).click();
  expect((await sent).postDataJSON()).toEqual({ tier: "save" });
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  await expect(page.getByTestId("approve-refused")).toHaveCount(0);
  expect((await poll(request, made)).grant.device.tier).toBe("save");
  // Not opened by the shortcut; or opened by it, but the core says someone else asks, or for more than save-only.
  for (const [address, client, tier] of [
    ["/approve?code=CODE&v=706&keep=1", "shortcut", "save"],
    [fromShortcut("CODE", "&v=706&keep=1"), "extension", "save"],
    [fromShortcut("CODE", "&v=706&keep=1"), "shortcut", "manage"],
  ] as const) {
    const full = await ask(request, client, tier);
    await page.goto(address.replace("CODE", full.code));
    await expect(page.getByTestId("short-code")).toHaveText(full.code);
    await expect(allowNote(page)).toHaveCount(0);
    await expect(refuseNote(page)).toHaveCount(0);
    await page.getByRole("button", { name: "拒绝" }).click();
    await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
    await expect(box(page).getByRole("link", { name: "设备" })).toHaveAttribute("href", "/assistants/devices");
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    expect((await poll(request, full)).status).toBe("denied");
  }
});

test("the same code open in two tabs, first with keep=1 and then without: back on the first one, the line under \"Refuse\" is the one without, and so is what a refusal there says", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  // Nothing has told the first tab yet.
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await comeBack(page);
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  await expect(page).toHaveURL(new RegExp(`/approve\\?code=${made.code}&from=shortcut&name=[^&]+&v=706$`));
  // The tab opened last stays as it is when it comes to the front itself.
  await comeBack(later);
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  await expect(later).toHaveURL(/&v=706$/);
  expect((await poll(request, made)).status).toBe("pending");
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.all, "all");
  expect((await poll(request, made)).status).toBe("denied");
  await later.close();
});

test("the first tab was not told it came to the front: a press on it first brings the newest words and answers nothing; the next press answers", async ({ page, request }) => {
  for (const press of ["拒绝", "允许"]) {
    const made = await ask(request);
    if (press === "拒绝") await signIn(page, fromShortcut(made.code, "&v=706"));
    else await page.goto(fromShortcut(made.code, "&v=706"));
    await expect(refuseNote(page)).toHaveText(ZH.refuse);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
    await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
    await page.getByRole("button", { name: press }).click();
    await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
    await expect(page).toHaveURL(/&v=706&keep=1$/);
    // Nothing was answered by that press, and both buttons are still there.
    expect((await poll(request, made)).status).toBe("pending");
    await expect(page.getByRole("button", { name: "允许" })).toBeEnabled();
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await page.getByRole("button", { name: press }).click();
    if (press === "拒绝") await isRefused(page, ZH.some, "some");
    else await expect(page.getByTestId("shortcut-return")).toBeVisible();
    expect((await poll(request, made)).status).toBe(press === "拒绝" ? "denied" : "approved");
    await later.close();
  }
});

test("the first tab is loaded again, which the phone does to a tab it had put away: it is not taken for the newest, and takes the newest address", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  // Loaded again on its own: it is still the newest, and stays as it is.
  await page.reload();
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await expect(page).toHaveURL(/&v=706&keep=1$/);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  await page.reload();
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  await expect(page).toHaveURL(/&v=706$/);
  // The one opened last, loaded again, stays as it is.
  await later.reload();
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  await later.close();
});

test("one tab sent from one address of the code to another and back: each time it is opened, so it is the newest and stays where it was sent; gone back to, it is brought back and takes the newest", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await page.goto(fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  await expect(page).toHaveURL(/&v=706$/);
  // To the address it showed first, as the shortcut would open it once more: an opening, not a page brought back.
  await page.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await expect(page).toHaveURL(/&v=706&keep=1$/);
  // The browser's Back leads to the page without keep. That page is brought back, not opened: it takes the newest.
  await page.goBack();
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await expect(page).toHaveURL(/&v=706&keep=1$/);
  expect((await poll(request, made)).status).toBe("pending");
});

test("another code's page, a page that is answered, and the full page take no address from elsewhere", async ({ page, request }) => {
  const one = await ask(request);
  const two = await ask(request);
  await signIn(page, fromShortcut(one.code, "&v=706&keep=1"));
  const later = await page.context().newPage();
  // Another code opened later: the first tab keeps its own.
  await later.goto(fromShortcut(two.code, "&v=706"));
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  await comeBack(page);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await expect(page).toHaveURL(new RegExp(`code=${one.code}&.*&v=706&keep=1$`));
  // Refused on the first tab; the same code is then opened again without keep. The answered page keeps what it said.
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.some, "some");
  await later.goto(fromShortcut(one.code, "&v=706"));
  await expect(later.getByTestId("approve-expired")).toBeVisible();
  await comeBack(page);
  await isRefused(page, ZH.some, "some");
  await expect(page).toHaveURL(/&v=706&keep=1$/);
  // What is kept is only gone to when it is the approval page for that code as the shortcut opens it, on this site.
  const three = await ask(request);
  await later.goto(fromShortcut(three.code, "&v=706"));
  await expect(refuseNote(later)).toHaveText(ZH.refuse);
  for (const elsewhere of ["/assistants/devices", `https://example.org/approve?from=shortcut&code=${three.code}`, `//example.org/approve?from=shortcut&code=${three.code}`, `/approve?code=${three.code}&v=706&keep=1`, `/approve?code=${two.code}&from=shortcut&v=706&keep=1`]) {
    await later.evaluate(([code, address]) => localStorage.setItem("ke.approve.latest", JSON.stringify([[code, address]])), [three.code, elsewhere]);
    await comeBack(later);
    await later.getByRole("button", { name: "允许" }).focus();
    await expect(later, elsewhere).toHaveURL(new RegExp(`code=${three.code}&.*&v=706$`));
    await expect(refuseNote(later), elsewhere).toHaveText(ZH.refuse);
  }
  // Something that is no list at all is kept there: the page is as it was opened, and answers.
  await later.evaluate(() => localStorage.setItem("ke.approve.latest", "{not json"));
  await later.getByRole("button", { name: "拒绝" }).click();
  await isRefused(later, ZH.all, "all");
  await later.close();
});

test("in English", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const before = await ask(request);
  await signIn(page, fromShortcut(before.code));
  await expect(allowNote(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.before, "before", "Go to Today");
  await shot(page, "refused-before-en");
  const all = await ask(request);
  await page.goto(fromShortcut(all.code, "&v=706"));
  await expect(allowNote(page)).toHaveText(EN.allow);
  await expect(refuseNote(page)).toHaveText(EN.refuse);
  await linesUnderButtons(page, "Allow", "Refuse");
  await shot(page, "choices-v706-en");
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.all, "all", "Go to Today");
  await shot(page, "refused-v706-en");
  const some = await ask(request);
  await page.goto(fromShortcut(some.code, "&v=706&keep=1"));
  await expect(allowNote(page)).toHaveText(EN.allow);
  await expect(refuseNote(page)).toHaveText(EN.refuseKeep);
  await linesUnderButtons(page, "Allow", "Refuse");
  await shot(page, "choices-v706-keep-en");
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.some, "some", "Go to Today");
  await shot(page, "refused-v706-keep-en");
});
