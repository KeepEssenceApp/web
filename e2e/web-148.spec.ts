import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { DROPPED_QUIET_MS, DROPPED_READ_MS } from "../src/approve-latest";
import { FAKE, reset, signIn, state } from "./helpers";

// web#148: the short approval page the iPhone shortcut opens (see approve-shortcut.spec.ts), on its refusing side.
// - Once "Refuse" was pressed it says, in a plain sentence and not as an error, what became of what was waiting on the
//   phone and how to save it after all; the way on is a button to Today, not the link to Devices. Which sentence goes
//   by what the shortcut says in the address: a build before r7.6 (every phone today) keeps what was being saved; from
//   `v=706` on a refusal means it is not saved, all of it, or with `keep=1` some of it while the rest stays.
// - From `v=706` on, under each of the two buttons a small line says what pressing it does.
// - The same short code opened in more than one tab: the tab opened earlier takes the address of the one opened last
//   before it is answered, so its words are the newest ones.
// - A press on a page that takes a newer address at that moment is not carried out, and the page says so right under
//   the buttons, in one of three sentences by what there is to read under them after the change. For one second after
//   it neither button takes a press; the page is not scrolled by the change, and the two buttons do not move.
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
// The sentence after "Refuse" is two paragraphs; these are the words the second one starts with (zh, en).
const SECOND: Record<Words, readonly string[]> = {
  before: ["还想存的话", "If you still want it saved"],
  all: ["还想存哪一条", "If there’s one you still want saved"],
  some: ["没存的那些", "If you still want one that wasn’t saved"],
};
/** The two paragraphs of a sentence as it was set: the same words, broken where the second one starts. */
const paragraphs = (sentence: string, words: Words) => {
  const at = sentence.indexOf(SECOND[words].find((start) => sentence.includes(start))!);
  return [sentence.slice(0, at).trimEnd(), sentence.slice(at)];
};

const box = (page: Page) => page.locator(".standalone-box");
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};
async function ask(request: APIRequestContext, client = "shortcut", tier = "save") {
  return (await request.post("/__test/device-code", { data: { device_name: "iPhone 的分享菜单", client, requested_tier: tier } })).json() as Promise<{ code: string; poll_secret: string }>;
}
const fromShortcut = (code: string, more = "") => `/approve?code=${code}&from=shortcut&name=${encodeURIComponent(NAME)}${more}`;
const poll = async (request: APIRequestContext, made: { code: string; poll_secret: string }) =>
  (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
const allowNote = (page: Page) => page.getByTestId("approve-allow-note");
// What the page says when a press was not carried out because it took a newer address at that moment.
const updated = (page: Page) => page.getByTestId("approve-updated");
const UPDATED = { zh: "这一页刚更新了，请再点一次按钮。", en: "This page has just been updated. Please tap the button again." };
// "Refuse" was pressed and what a refusal does changed with the address: only the line under "Refuse" is another one ...
const UPDATED_REFUSE = {
  zh: "刚才那一下没有执行，等着的内容都还在。「拒绝」之后怎么处理，和你刚才看到的不一样了，请先看「拒绝」下面那行小字，再决定点哪个。",
  en: "Your tap just now didn’t go through. Everything waiting is still here. What happens after you tap “Refuse” is no longer what you just saw. Check the line under “Refuse” first, then decide which one to tap.",
};
// ... or more than that line is new (both lines appeared).
const UPDATED_BOTH = {
  zh: "刚才那一下没有执行，等着的内容都还在。按钮下面的小字刚刚更新了。请先看两个按钮下面的小字，再决定点哪个。",
  en: "Your tap just now didn’t go through. Everything waiting is still here. The words under the buttons have just been updated. Check the words under the buttons first, then decide which one to tap.",
};
/** For this long after a press that was dropped neither button takes a press: the page's own figure. */
const QUIET = DROPPED_QUIET_MS;
/** Lets that moment pass, as someone does who reads what the page says before pressing again. */
const pastQuiet = (page: Page) => page.waitForTimeout(QUIET + 150);
/** Where the top of each of the two buttons is on the screen. */
const tops = async (page: Page, allow: string, refuse: string) => [(await rect(page.getByRole("button", { name: allow }))).y, (await rect(page.getByRole("button", { name: refuse }))).y];
const refuseNote = (page: Page) => page.getByTestId("approve-refuse-note");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const rect = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!;
/** How many lines of text an element's words take. */
const lines = (l: import("@playwright/test").Locator) => l.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));

/** The short page once "Refuse" was pressed: that one sentence, in two paragraphs, and one button, to Today, and nothing of an error. */
async function isRefused(page: Page, sentence: string, words: Words, see = SEE) {
  const refused = page.getByTestId("approve-refused");
  await expect(refused).toHaveAttribute("data-words", words);
  // The words as they were set, broken once: what became of what was waiting, then how to save it after all.
  const parts = paragraphs(sentence, words);
  expect(parts.join(/[a-z]/i.test(parts[1][0]) ? " " : "")).toBe(sentence);
  await expect(refused.locator("p")).toHaveText(parts);
  await expect(box(page)).toHaveText(parts.join("") + see);
  const [one, two] = [await rect(refused.locator("p").first()), await rect(refused.locator("p").last())];
  // The second paragraph starts on a line of its own, clear of the first, at the same left edge and in the same print.
  expect(two.y - (one.y + one.height)).toBeGreaterThanOrEqual(10);
  expect(Math.abs(two.x - one.x)).toBeLessThan(1);
  expect(await refused.locator("p").evaluateAll((all) => new Set(all.map((el) => getComputedStyle(el).fontSize + getComputedStyle(el).color)).size)).toBe(1);
  // No title and no heading, no link to Devices or anywhere else (the logo aside), no buttons of the question left.
  await expect(page.locator("h1")).toHaveCount(0);
  await expect(box(page).locator("a, button, input")).toHaveCount(1);
  await expect(page.getByTestId("approve-result")).toHaveCount(0);
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  const go = page.getByTestId("approve-refused-see");
  await expect(go).toHaveText(see);
  await expect(go).toHaveAttribute("href", "/");
  expect((await go.boundingBox())!.y).toBeGreaterThanOrEqual(two.y + two.height);
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // Not in red, and not announced as an alert.
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  await expect(page.locator(".standalone-box .bad")).toHaveCount(0);
  expect(await refused.locator("p").first().evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest(".standalone-box")!).color)).toBe(true);
  expect(await fits(page)).toBe(true);
}

/** The two buttons of the short page: side by side, each as wide as its half of the box, with more than half a button's height between them. */
async function buttonsFillHalves(page: Page, allow: string, refuse: string) {
  const [a, r] = [await rect(page.getByRole("button", { name: allow })), await rect(page.getByRole("button", { name: refuse }))];
  expect(Math.abs(a.y - r.y)).toBeLessThan(1);
  expect(Math.abs(a.width - r.width)).toBeLessThan(1);
  const between = r.x - (a.x + a.width);
  expect(between).toBeGreaterThanOrEqual(a.height / 2);
  // Together with the space between them they take the whole width there is inside the box.
  const inside = await box(page).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { left: r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight) };
  });
  expect(Math.abs(a.x - inside.left)).toBeLessThan(1);
  expect(Math.abs(r.x + r.width - inside.right)).toBeLessThan(1);
  // Neither button's word is cut.
  for (const name of [allow, refuse]) expect(await page.getByRole("button", { name }).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  return { a, r, between };
}

/** Each small line sits under its own button, is as wide as that button, and the two do not run into each other. */
async function linesUnderButtons(page: Page, allow: string, refuse: string) {
  const { a, r, between } = await buttonsFillHalves(page, allow, refuse);
  const [an, rn] = [await rect(allowNote(page)), await rect(refuseNote(page))];
  for (const [button, note] of [[a, an], [r, rn]] as const) {
    expect(note.y).toBeGreaterThanOrEqual(button.y + button.height);
    expect(Math.abs(note.x - button.x)).toBeLessThan(1);
    // No wider than its button: the words of one line never reach under the other button.
    expect(note.width).toBeLessThanOrEqual(button.width + 1);
  }
  // Between the two lines, as between the two buttons: more than half a button's height, so they are not read across.
  expect(rn.x - (an.x + an.width)).toBeGreaterThanOrEqual(between - 1);
  expect(rn.x - (an.x + an.width)).toBeGreaterThanOrEqual(a.height / 2);
  // No word of either line is cut.
  for (const note of [allowNote(page), refuseNote(page)]) expect(await note.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await fits(page)).toBe(true);
  return { a, r, an, rn };
}

test("refused, by a shortcut that says no build of r7.6 (every phone today): what was being saved stays on the phone, said in a plain sentence with a button to Today; no small lines under the buttons", async ({ page, request }) => {
  let first = true;
  for (const v of ["", "&v=705", "&v=7.6", "&v=abc", "&keep=1", "&v=705&keep=1"]) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, v));
    else await page.goto(fromShortcut(made.code, v));
    first = false;
    await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
    // The words as the page had them: the two buttons, and under them the one small line there was. Only the buttons'
    // width is new: each as wide as its half, by the same rule as from build 706 on.
    await expect(allowNote(page), v).toHaveCount(0);
    await expect(refuseNote(page), v).toHaveCount(0);
    await expect(page.getByTestId("approve-after")).toHaveText(AFTER);
    const { a } = await buttonsFillHalves(page, "允许", "拒绝");
    // That one line is where it was: at the distance under the buttons that everything in the box keeps.
    expect((await rect(page.getByTestId("approve-after"))).y - (a.y + a.height)).toBeLessThan(20);
    if (v === "") await shot(page, "choices-before-zh");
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
    const { a, an, rn } = await linesUnderButtons(page, "允许", "拒绝");
    // The line that was under the buttons is still there, under the two new ones, and stands apart from them: farther
    // from the lower of the two than three times what is between a button and its own line.
    const after = page.getByTestId("approve-after");
    await expect(after).toHaveText(AFTER);
    const under = Math.max(an.y + an.height, rn.y + rn.height);
    expect((await rect(after)).y - under).toBeGreaterThanOrEqual(3 * (an.y - (a.y + a.height)));
    expect((await rect(after)).y - under).toBeGreaterThanOrEqual(28);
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
    // The full page's two buttons are a row at their own width, as they were.
    await expect(page.locator(".approve-choices")).toHaveCount(0);
    const [allow, refuse] = [await rect(page.getByRole("button", { name: "允许" })), await rect(page.getByRole("button", { name: "拒绝" }))];
    expect(refuse.x - (allow.x + allow.width)).toBeLessThan(12);
    expect(allow.width).toBeLessThan(120);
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
  // No press was dropped here, so the page does not ask for one more.
  await expect(updated(page)).toHaveCount(0);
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
    await expect(updated(page)).toHaveCount(0);
    const where = await rect(page.getByRole("button", { name: press }));
    await page.getByRole("button", { name: press }).click();
    await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
    await expect(page).toHaveURL(/&v=706&keep=1$/);
    // The press looked as if it did nothing: the page says so, right under the two buttons and above the small lines,
    // as a status and not an error. "Refuse" was pressed and the line under it is another one now (the one under
    // "Allow" is not): the sentence says that what a refusal does has changed and sends the reader to that line. For
    // "Allow" nothing about it changed: the page only asks for the press once more.
    await expect(updated(page)).toHaveText(press === "拒绝" ? UPDATED_REFUSE.zh : UPDATED.zh);
    await expect(updated(page)).toHaveAttribute("data-words", press === "拒绝" ? "refuse" : "plain");
    await expect(allowNote(page)).toHaveText(ZH.allow);
    await expect(updated(page)).toHaveAttribute("role", "status");
    await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
    const [said, button, note] = [await rect(updated(page)), await rect(page.getByRole("button", { name: press })), await rect(refuseNote(page))];
    // The button is exactly where it was pressed: the box grew downwards only.
    expect(button.x).toBe(where.x);
    expect(button.y).toBe(where.y);
    expect(said.y).toBeGreaterThanOrEqual(button.y + button.height);
    expect(said.y - (button.y + button.height)).toBeLessThan(12);
    expect(note.y).toBeGreaterThanOrEqual(said.y + said.height);
    await linesUnderButtons(page, "允许", "拒绝");
    expect(await updated(page).evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest(".standalone-box")!).color)).toBe(true);
    // One picture with the sentence and the new line under "Refuse" in it.
    await shot(page, press === "拒绝" ? "said-refuse-zh" : "said-plain-zh");
    // Nothing was answered by that press, and both buttons are still there.
    expect((await poll(request, made)).status).toBe("pending");
    await expect(page.getByRole("button", { name: "允许" })).toBeEnabled();
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await pastQuiet(page);
    await page.getByRole("button", { name: press }).click();
    // The next press is carried out, and the sentence is gone with it.
    await expect(updated(page)).toHaveCount(0);
    if (press === "拒绝") await isRefused(page, ZH.some, "some");
    else await expect(page.getByTestId("shortcut-return")).toBeVisible();
    expect((await poll(request, made)).status).toBe(press === "拒绝" ? "denied" : "approved");
    await later.close();
  }
});

test("two pages of one code that differ in the shortcut's name only, neither saying a build (two copies of the shortcut on a phone of today): back on the first, Allow is not carried out and the page asks for the press once more; the next press is carried out", async ({ page, request }) => {
  // The other name is one the page takes for ours too (the copy that shows every step), so it is the one that is run back.
  const OTHER = "存入 KeepEssence 调试";
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code));
  await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
  const later = await page.context().newPage();
  await later.goto(`/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(OTHER)}`);
  await expect(later.getByTestId("approve-ask")).toHaveText(ASK);
  // No small lines on either page: nothing a reader can see differs. The whole address is compared, not the build.
  await expect(refuseNote(page)).toHaveCount(0);
  const where = await rect(page.getByRole("button", { name: "允许" }));
  await page.getByRole("button", { name: "允许" }).click();
  await expect(updated(page)).toHaveText(UPDATED.zh);
  expect(new URL(page.url()).searchParams.get("name")).toBe(OTHER);
  expect((await poll(request, made)).status).toBe("pending");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  // Right under the two buttons, above the one small line this page has; the spot that was pressed is still on the button.
  const [said, button, after] = [await rect(updated(page)), await rect(page.getByRole("button", { name: "允许" })), await rect(page.getByTestId("approve-after"))];
  expect(button.x).toBe(where.x);
  expect(button.y).toBe(where.y);
  expect(said.y - (button.y + button.height)).toBeLessThan(12);
  expect(said.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(after.y).toBeGreaterThanOrEqual(said.y + said.height);
  await buttonsFillHalves(page, "允许", "拒绝");
  await shot(page, "updated-before-zh");
  // The next press is carried out: save-only is given, and the shortcut that is run back is the one of the newest page.
  await pastQuiet(page);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(updated(page)).toHaveCount(0);
  expect(await page.getByTestId("shortcut-return").getAttribute("href")).toContain(`run-shortcut?name=${encodeURIComponent(OTHER)}&`);
  expect((await poll(request, made)).status).toBe("approved");
  await later.close();
});

test("a page of a shortcut before r7.6 takes an address of r7.6 with the same code (the shortcut was updated): Refuse is not carried out, both small lines are new, and the sentence sends the reader to what is under both buttons; Allow is only asked for once more", async ({ page, request }) => {
  let first = true;
  for (const [press, more, words] of [["拒绝", "&v=706", "all"], ["拒绝", "&v=706&keep=1", "some"], ["允许", "&v=706", "all"]] as const) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code));
    else await page.goto(fromShortcut(made.code));
    first = false;
    await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
    await expect(refuseNote(page)).toHaveCount(0);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, more));
    await expect(refuseNote(later)).toHaveText(words === "some" ? ZH.refuseKeep : ZH.refuse);
    const before = await tops(page, "允许", "拒绝");
    await page.getByRole("button", { name: press }).click();
    // The page is the newest one now: under each button its line, where there was none.
    await expect(allowNote(page)).toHaveText(ZH.allow);
    expect(page.url().endsWith(more)).toBe(true);
    await expect(refuseNote(page)).toHaveText(words === "some" ? ZH.refuseKeep : ZH.refuse);
    await expect(updated(page)).toHaveText(press === "拒绝" ? UPDATED_BOTH.zh : UPDATED.zh);
    await expect(updated(page)).toHaveAttribute("data-words", press === "拒绝" ? "both" : "plain");
    // Under the buttons and above the two lines; the buttons did not move.
    const [said, note] = [await rect(updated(page)), await rect(refuseNote(page))];
    expect(await tops(page, "允许", "拒绝")).toEqual(before);
    expect(said.y).toBeGreaterThanOrEqual(before[1] + 44);
    expect(note.y).toBeGreaterThanOrEqual(said.y + said.height);
    await linesUnderButtons(page, "允许", "拒绝");
    if (press === "拒绝" && words === "all") await shot(page, "said-both-zh");
    expect((await poll(request, made)).status).toBe("pending");
    await pastQuiet(page);
    await page.getByRole("button", { name: press }).click();
    await expect(updated(page)).toHaveCount(0);
    if (press === "拒绝") await isRefused(page, words === "some" ? ZH.some : ZH.all, words);
    else await expect(page.getByTestId("shortcut-return")).toBeVisible();
    expect((await poll(request, made)).status).toBe(press === "拒绝" ? "denied" : "approved");
    await later.close();
  }
});

test("a page with small lines takes an address without any (only a hand-made address does that): Refuse is not carried out, and with nothing under the buttons to read the page only asks for the press once more", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code));
  await expect(later.getByTestId("approve-ask")).toHaveText(ASK);
  const before = await tops(page, "允许", "拒绝");
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(updated(page)).toHaveText(UPDATED.zh);
  await expect(updated(page)).toHaveAttribute("data-words", "plain");
  await expect(allowNote(page)).toHaveCount(0);
  await expect(refuseNote(page)).toHaveCount(0);
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  expect((await poll(request, made)).status).toBe("pending");
  await pastQuiet(page);
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.before, "before");
  expect((await poll(request, made)).status).toBe("denied");
  await later.close();
});

test("a second tap that follows the dropped one at once, on the same spot or on the other button, is not taken: nothing is answered, the sentence stays as it is, the page looks the same; a tap after that moment is carried out", async ({ page, request }) => {
  // When each click reached the page, by the page's own clock: the gap is what the rule goes by.
  const clicks = () => page.evaluate(() => (window as unknown as { __clicks: number[] }).__clicks);
  let first = true;
  for (const [gap, second] of [[0, "拒绝"], [300, "拒绝"], [300, "允许"], [700, "拒绝"]] as const) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, "&v=706"));
    else await page.goto(fromShortcut(made.code, "&v=706"));
    first = false;
    await expect(refuseNote(page)).toHaveText(ZH.refuse);
    await page.evaluate(() => {
      const w = window as unknown as { __clicks: number[] };
      w.__clicks = [];
      document.addEventListener("click", () => w.__clicks.push(performance.now()), true);
    });
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
    await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
    const [refuse, other] = [await rect(page.getByRole("button", { name: "拒绝" })), await rect(page.getByRole("button", { name: second }))];
    const answered = (await state(request)).decisions.length;
    const at = (b: typeof refuse) => [b.x + b.width / 2, b.y + b.height / 2] as const;
    // Two taps, by where they land and not by what is there: the first on "Refuse", the second where that button was.
    await page.mouse.click(...at(refuse));
    if (gap) await page.waitForTimeout(gap);
    await page.mouse.click(...at(other));
    const times = await clicks();
    expect(times.length).toBe(2);
    // The machine kept the two as close as they were meant to be: otherwise this run says nothing.
    expect(times[1] - times[0], "the two taps came farther apart than the quiet moment: the machine was too slow for this case").toBeLessThan(QUIET - 50);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(gap);
    // The first was dropped (the page took the newest address) and said so; the second did nothing at all.
    await expect(updated(page)).toHaveText(UPDATED_REFUSE.zh);
    await expect(updated(page)).toHaveCount(1);
    await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    for (const name of ["允许", "拒绝"]) await expect(page.getByRole("button", { name })).toBeEnabled();
    expect(await tops(page, "允许", "拒绝")).toEqual([refuse.y, refuse.y]);
    expect((await poll(request, made)).status).toBe("pending");
    expect((await state(request)).decisions.length).toBe(answered);
    // Once that moment is over (1.2 s later, for one second) the same tap is carried out, on the words the page has now.
    await page.waitForTimeout(QUIET + 200);
    await page.mouse.click(...at(other));
    await expect(updated(page)).toHaveCount(0);
    if (second === "拒绝") await isRefused(page, ZH.some, "some");
    else await expect(page.getByTestId("shortcut-return")).toBeVisible();
    expect((await poll(request, made)).status).toBe(second === "拒绝" ? "denied" : "approved");
    await later.close();
  }
});

test("a short screen (320 by 450) scrolled down to the buttons: taking the newest address does not scroll the page, at a press and at coming back to the front; the sentence is on the screen and the buttons are where they were", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 450 });
  const scrolled = () => page.evaluate(() => window.scrollY);
  const toButtons = () => page.getByRole("button", { name: "拒绝" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  // At a press.
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
  await toButtons();
  const was = await scrolled();
  // The page is longer than the screen, and is scrolled.
  expect(was).toBeGreaterThan(40);
  const before = await tops(page, "允许", "拒绝");
  const target = await rect(page.getByRole("button", { name: "拒绝" }));
  // The button is on the screen where it is pressed.
  expect(target.y).toBeGreaterThanOrEqual(0);
  expect(target.y + target.height).toBeLessThanOrEqual(450);
  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  await expect(updated(page)).toHaveText(UPDATED_REFUSE.zh);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  expect(await scrolled()).toBe(was);
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  // The sentence is on the screen, whole.
  const said = await rect(updated(page));
  expect(said.y).toBeGreaterThanOrEqual(0);
  expect(said.y + said.height).toBeLessThanOrEqual(450);
  expect(await fits(page)).toBe(true);
  await shot(page, "said-refuse-zh-320x450");
  expect((await poll(request, made)).status).toBe("pending");
  await later.close();
  // At coming back to the front: no press, no sentence, and the page stays where it was scrolled to. (The page takes
  // the longer of the two lines here, so it does not get shorter: a page that got shorter than where it was scrolled
  // to is moved by the browser itself.)
  const two = await ask(request);
  await page.goto(fromShortcut(two.code, "&v=706&keep=1"));
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  const newer = await page.context().newPage();
  await newer.goto(fromShortcut(two.code, "&v=706"));
  await expect(refuseNote(newer)).toHaveText(ZH.refuse);
  await toButtons();
  const then = await scrolled();
  expect(then).toBeGreaterThan(40);
  await comeBack(page);
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  await expect(updated(page)).toHaveCount(0);
  expect(await scrolled()).toBe(then);
  await newer.close();
  // Every other going in the app still starts at the top: from the refused page, scrolled down, to Today.
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.all, "all");
  await page.evaluate(() => window.scrollTo(0, 9999));
  await page.getByTestId("approve-refused-see").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".standalone")).toHaveCount(0);
  expect(await scrolled()).toBe(0);
});

// User experience's rule for the sentence (web#155 c7450983824): when it appears the two buttons are where they were on
// the screen, and the box only grows downwards. Measured at the top edge of each button, before and after, at three
// widths in both languages; the difference is 0. Once the page is answered it is in the middle of the screen again.
for (const [lang, allow, refuse, said, note] of [
  ["zh", "允许", "拒绝", UPDATED_REFUSE.zh, ZH.refuseKeep],
  ["en", "Allow", "Refuse", UPDATED_REFUSE.en, EN.refuseKeep],
] as const) {
  for (const width of [412, 375, 320] as const) {
    test(`the two buttons do not move when the sentence appears: ${lang}, ${width} wide`, async ({ page, request }) => {
      if (lang === "en") await reset(request, { account_lang: "en" });
      const height = 800;
      await page.setViewportSize({ width, height });
      const made = await ask(request);
      await signIn(page, fromShortcut(made.code, "&v=706"));
      await expect(refuseNote(page)).toBeVisible();
      const later = await page.context().newPage();
      await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
      await expect(refuseNote(later)).toHaveText(note);
      // The page is shorter than the screen and stands in the middle of it: as much is left above it as below it.
      const frame = async () => {
        const [logo, inner] = [await rect(page.locator(".standalone-logo")), await rect(box(page))];
        return { above: logo.y, below: height - (inner.y + inner.height), box: inner };
      };
      const start = await frame();
      expect(start.above).toBeGreaterThan(32);
      expect(Math.abs(start.above - start.below)).toBeLessThan(1);
      const before = await tops(page, allow, refuse);
      await shot(page, `hold-${lang}-${width}-before`);
      await page.getByRole("button", { name: refuse }).click();
      await expect(updated(page)).toHaveText(said);
      await expect(refuseNote(page)).toHaveText(note);
      // The buttons: not a pixel. The box: longer, and its top where it was.
      expect(await tops(page, allow, refuse)).toEqual(before);
      const grown = await frame();
      expect(grown.box.y).toBe(start.box.y);
      expect(grown.above).toBe(start.above);
      expect(grown.box.height).toBeGreaterThan(start.box.height + 20);
      await linesUnderButtons(page, allow, refuse);
      expect(await fits(page)).toBe(true);
      // Nothing of the sentence is cut, at any of the three widths.
      expect(await updated(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await shot(page, `said-refuse-${lang}-${width}`);
      // The next press is carried out from the same place too: while the answer is on its way the sentence is gone
      // and the buttons are still where they were.
      await pastQuiet(page);
      await page.route(`**/v1/device-codes/${made.code}/deny`, async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue();
      });
      await page.getByRole("button", { name: refuse }).click();
      await expect(updated(page)).toHaveCount(0);
      expect(await tops(page, allow, refuse)).toEqual(before);
      // Answered: the page that says what became of it stands in the middle of the screen, as it always did.
      await expect(page.getByTestId("approve-refused")).toBeVisible();
      const done = await frame();
      expect(Math.abs(done.above - done.below)).toBeLessThan(1);
      expect((await poll(request, made)).status).toBe("denied");
      await later.close();
    });
  }
}

test("Refuse was dropped and its line changed: until the core has said that the code still waits the page says the plain sentence, then the one of its own; the buttons stay where they were through both", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
  // The core's answer is held back long enough to look at the page in between.
  await page.route(`**/v1/device-codes/${made.code}/request`, async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  const before = await tops(page, "允许", "拒绝");
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(updated(page)).toHaveAttribute("data-words", "plain");
  await expect(updated(page)).toHaveText(UPDATED.zh);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  await shot(page, "first-the-plain-sentence-zh");
  // The core says the code still waits: what was waiting is still there, and the page says so and where to look.
  await expect(updated(page)).toHaveText(UPDATED_REFUSE.zh);
  await expect(updated(page)).toHaveAttribute("data-words", "refuse");
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  await linesUnderButtons(page, "允许", "拒绝");
  await shot(page, "then-the-sentence-of-its-own-zh");
  expect((await poll(request, made)).status).toBe("pending");
  // The quiet second is counted from the press, not from the answer: by now it is over, and the next press is carried out.
  await page.getByRole("button", { name: "拒绝" }).click();
  await isRefused(page, ZH.some, "some");
  await later.close();
});

// A dropped press asks the core once whether the code is still there to be answered (cto, web#155 c7451393751 (h)).
/** What the page sends about short codes from now on, as "METHOD path". */
const codeAsks = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/v1/device-codes/")) sent.push(`${r.method()} ${path}`);
  });
  return sent;
};

test("the code was refused on the page opened last; a press on the page opened first is not carried out and that page says at once that it cannot be used, not that it has changed", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await later.getByRole("button", { name: "拒绝" }).click();
  await isRefused(later, ZH.some, "some");
  expect((await poll(request, made)).status).toBe("denied");
  // Nothing has told the first page. "Allow" is pressed on it.
  await expect(page.getByRole("button", { name: "允许" })).toBeEnabled();
  const sent = codeAsks(page);
  await page.getByRole("button", { name: "允许" }).click();
  // The plain sentence of a page that cannot be used, of the kind the address the page has taken says, and its two buttons.
  const expired = page.getByTestId("approve-expired");
  await expect(expired).toBeVisible();
  await expect(expired).toHaveAttribute("data-words", "queued");
  await expect(page).toHaveURL(/&v=706&keep=1$/);
  await expect(updated(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "允许" })).toHaveCount(0);
  await expect(page.getByTestId("approve-expired-see")).toHaveText(SEE);
  await expect(page.getByTestId("approve-expired-digest")).toHaveText("看每日摘要");
  await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
  await shot(page, "expired-after-dropped-press-zh");
  // The press sent one ask, the reading of the code, and no answer: the code is as the other page left it.
  expect(sent).toEqual([`GET /v1/device-codes/${made.code}/request`]);
  expect((await poll(request, made)).status).toBe("denied");
  expect((await state(request)).decisions).toEqual([{ kind: "device_code", code: made.code, allowed: false }]);
  // That page stands in the middle of the screen, as it always did.
  const [logo, inner] = [await rect(page.locator(".standalone-logo")), await rect(box(page))];
  expect(Math.abs(logo.y - (page.viewportSize()!.height - (inner.y + inner.height)))).toBeLessThan(1);
  await later.close();
});

test("the code still waits and a press is dropped: the page asks the core once, about the code and nothing else, and stays as it is whatever comes back (it waits, too many asks, no connection, no answer at all); coming back to the front asks nothing", async ({ page, request }) => {
  let first = true;
  for (const answer of ["waits", "too many", "no connection", "no answer"] as const) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, "&v=706"));
    else await page.goto(fromShortcut(made.code, "&v=706"));
    first = false;
    await expect(refuseNote(page)).toHaveText(ZH.refuse);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
    await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
    // From here on the reading of the code gets this answer (the page itself read it when it was opened, before).
    const reading = `**/v1/device-codes/${made.code}/request`;
    if (answer === "too many") await page.route(reading, (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited", message: "x" } }) }));
    if (answer === "no connection") await page.route(reading, (route) => route.abort());
    // Never answered: the ask is left hanging for as long as the page is there.
    if (answer === "no answer") await page.route(reading, () => {});
    const sent = codeAsks(page);
    const before = await tops(page, "允许", "拒绝");
    await page.getByRole("button", { name: "拒绝" }).click();
    // Only when the core has said that the code still waits does the page say the sentence that is this press's own
    // ("what was waiting is still there"); with any other answer, and with none, it stays with the plain one.
    const said = answer === "waits" ? UPDATED_REFUSE.zh : UPDATED.zh;
    await expect(updated(page)).toHaveText(said);
    // Never answered: the page has stopped waiting after three seconds, and is still the one with the sentence.
    if (answer === "no answer") await page.waitForTimeout(DROPPED_READ_MS + 300);
    else await pastQuiet(page);
    // One ask, the reading; the page is the one with the sentence and the two buttons, where they were; no error shown.
    expect(sent, answer).toEqual([`GET /v1/device-codes/${made.code}/request`]);
    await expect(updated(page)).toHaveText(said);
    await expect(updated(page)).toHaveAttribute("data-words", answer === "waits" ? "refuse" : "plain");
    await expect(page.getByTestId("approve-expired")).toHaveCount(0);
    await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
    expect(await tops(page, "允许", "拒绝")).toEqual(before);
    expect((await poll(request, made)).status).toBe("pending");
    await page.unroute(reading);
    // The next press is carried out.
    await page.getByRole("button", { name: "拒绝" }).click();
    await isRefused(page, ZH.some, "some");
    expect(sent, answer).toEqual([`GET /v1/device-codes/${made.code}/request`, `POST /v1/device-codes/${made.code}/deny`]);
    await later.close();
  }
  // Coming back to the front takes the newest address too, and asks the core nothing.
  const two = await ask(request);
  await page.goto(fromShortcut(two.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const newer = await page.context().newPage();
  await newer.goto(fromShortcut(two.code, "&v=706&keep=1"));
  await expect(refuseNote(newer)).toHaveText(ZH.refuseKeep);
  const sent = codeAsks(page);
  await comeBack(page);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await newer.close();
});

test("the code was refused elsewhere, and what the core says of it after a dropped press comes back later than the page waits for it (three seconds): the page is not turned into the one that cannot be used; the next press, carried out, is told so by the core", async ({ page, request }) => {
  test.setTimeout(60000);
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await later.getByRole("button", { name: "拒绝" }).click();
  await isRefused(later, ZH.some, "some");
  const reading = `**/v1/device-codes/${made.code}/request`;
  await page.route(reading, async (route) => {
    await new Promise((done) => setTimeout(done, DROPPED_READ_MS + 600));
    await route.continue();
  });
  const read = page.waitForResponse((r) => r.url().endsWith(`/v1/device-codes/${made.code}/request`), { timeout: 20000 });
  const before = await tops(page, "允许", "拒绝");
  await page.getByRole("button", { name: "允许" }).click();
  await expect(updated(page)).toHaveText(UPDATED.zh);
  // The answer comes, and says the code is not there to be answered; nobody waits for it any more.
  expect([404, 410]).toContain((await read).status());
  await page.waitForTimeout(300);
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  await expect(updated(page)).toHaveText(UPDATED.zh);
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  await page.unroute(reading);
  // The press that is carried out gets the core's own answer, and then the page says it cannot be used.
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-expired")).toBeVisible();
  expect((await poll(request, made)).status).toBe("denied");
  await later.close();
});

// For user experience to see the moment itself (cto, web#155 c7451699543 point 3, c7451851957 point 1): the code was
// refused on the page opened last, "Refuse" is pressed on the page opened first. What the page says at the press is
// there at once; once the core has answered, the page is the one that cannot be used. Three times:
// as it is (the core on this machine answers at once; only when each was drawn is measured, nothing is asked of the
// first one, which may be gone before anything looks); with the answer held back a second and a half, for three still
// pictures; and with it held back about half a second, which is the part of the recording to look at, with a small
// clock in the corner that counts from the press.
test("the moment a dropped press turns into the page that cannot be used: when each of the two is drawn, counted from the press; pictures and a recording of it", async ({ browser, request }) => {
  {
    // A browser of its own for this case, as the project's is, that records what it shows.
    const use = test.info().project.use;
    const context = await browser.newContext({
      baseURL: use.baseURL,
      viewport: use.viewport,
      userAgent: use.userAgent,
      deviceScaleFactor: use.deviceScaleFactor,
      isMobile: use.isMobile,
      hasTouch: use.hasTouch,
      locale: use.locale,
      timezoneId: use.timezoneId,
      recordVideo: { dir: test.info().outputPath("recording") },
    });
    const page = await context.newPage();
    const watch = (clock = false) =>
      page.evaluate((withClock) => {
        const w = window as unknown as { __seen: Record<string, number>; __pressed: number };
        w.__seen = {};
        w.__pressed = 0;
        document.addEventListener("click", () => (w.__pressed ||= performance.now()), true);
        new MutationObserver(() => {
          for (const id of ["approve-updated", "approve-expired"]) if (!(id in w.__seen) && document.querySelector(`[data-testid="${id}"]`)) w.__seen[id] = performance.now() - w.__pressed;
        }).observe(document.body, { childList: true, subtree: true });
        if (!withClock) return;
        // Not of the page: a clock for the recording, in a corner, over everything.
        const tag = document.createElement("div");
        tag.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99999;font:600 15px ui-monospace,Menlo,monospace;background:#fff;color:#000;border:1px solid #888;padding:3px 8px;border-radius:4px;";
        tag.textContent = "按下之前";
        document.body.appendChild(tag);
        const tick = () => {
          if (w.__pressed) tag.textContent = `按下后 ${((performance.now() - w.__pressed) / 1000).toFixed(2)} 秒`;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, clock);
    const seen = () => page.evaluate(() => (window as unknown as { __seen: Record<string, number> }).__seen);
    const refusedElsewhere = async (first: boolean, clock = false) => {
      const made = await ask(request);
      if (first) await signIn(page, fromShortcut(made.code, "&v=706"));
      else await page.goto(fromShortcut(made.code, "&v=706"));
      await expect(refuseNote(page)).toHaveText(ZH.refuse);
      const later = await page.context().newPage();
      await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
      await later.getByRole("button", { name: "拒绝" }).click();
      await isRefused(later, ZH.some, "some");
      await later.close();
      await watch(clock);
      return made;
    };
    const heldBack = (code: string, ms: number) =>
      page.route(`**/v1/device-codes/${code}/request`, async (route) => {
        await new Promise((done) => setTimeout(done, ms));
        await route.continue();
      });
    const expired = page.getByTestId("approve-expired");

    // As it is. Once the page that cannot be used is there, the sentence of the press is not; within the second.
    await refusedElsewhere(true);
    await page.getByRole("button", { name: "拒绝" }).click();
    await expect(expired).toBeVisible();
    await expect(updated(page)).toHaveCount(0);
    const quick = await seen();
    expect(quick["approve-expired"]).toBeLessThan(1000);

    // Held back a second and a half: three still pictures.
    const still = await refusedElsewhere(false);
    await heldBack(still.code, 1500);
    await shot(page, "moment-1-before-the-press");
    await page.getByRole("button", { name: "拒绝" }).click();
    // Until the core has answered, the plain sentence: nothing in it would be untrue of a code refused elsewhere.
    await expect(updated(page)).toHaveText(UPDATED.zh);
    await shot(page, "moment-2-at-the-press");
    await expect(expired).toBeVisible();
    await expect(updated(page)).toHaveCount(0);
    await shot(page, "moment-3-after-the-answer");
    const held = await seen();
    expect(held["approve-expired"]).toBeGreaterThanOrEqual(1500);
    expect(held["approve-expired"]).toBeLessThan(DROPPED_READ_MS);

    // Held back about half a second, with the clock: first the sentence of the press, then the page that cannot be
    // used and the sentence gone. One reading was sent and nothing was answered: the code is as the other page left it.
    const made = await refusedElsewhere(false, true);
    await heldBack(made.code, 500);
    const sent = codeAsks(page);
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "拒绝" }).click();
    await expect(updated(page)).toHaveText(UPDATED.zh);
    await expect(expired).toBeVisible();
    await expect(updated(page)).toHaveCount(0);
    const half = await seen();
    expect(half["approve-updated"]).toBeLessThan(half["approve-expired"]);
    expect(half["approve-expired"]).toBeGreaterThanOrEqual(500);
    expect(half["approve-expired"]).toBeLessThan(DROPPED_READ_MS);
    expect(sent).toEqual([`GET /v1/device-codes/${made.code}/request`]);
    expect((await poll(request, made)).status).toBe("denied");
    await page.waitForTimeout(1500);
    const recording = await page.video()?.path();
    await context.close();
    console.log(`MOMENT ${test.info().project.name} ${JSON.stringify({ quick, held, half })} VIDEO ${recording}`);
  }
});

test("what the core says of the code after a dropped press comes back only after the next press was carried out: it is not listened to, and the page says what that press did", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
  // The reading of the code is held back for longer than it takes to press again.
  const reading = `**/v1/device-codes/${made.code}/request`;
  await page.route(reading, async (route) => {
    await new Promise((done) => setTimeout(done, QUIET + 1500));
    await route.continue();
  });
  const read = page.waitForResponse((r) => r.url().endsWith(`/v1/device-codes/${made.code}/request`));
  await page.getByRole("button", { name: "允许" }).click();
  await expect(updated(page)).toHaveText(UPDATED.zh);
  await pastQuiet(page);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  expect((await poll(request, made)).status).toBe("approved");
  // The held-back reading now comes back and says the code is not there to be answered: it was just allowed.
  expect([404, 410]).toContain((await read).status());
  await page.waitForTimeout(300);
  await expect(page.getByTestId("approve-expired")).toHaveCount(0);
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  await later.close();
});

// The longer of the sentences on the narrowest phone, where both small lines are new as well: nothing runs out of the
// page, no word is cut, and the buttons are where they were.
for (const [lang, allow, refuse, said, words] of [
  ["zh", "允许", "拒绝", UPDATED_BOTH.zh, ZH],
  ["en", "Allow", "Refuse", UPDATED_BOTH.en, EN],
] as const) {
  test(`a narrow phone, 320 wide, ${lang}: a page of a shortcut before r7.6 takes an address of r7.6 at a press on "Refuse"; the sentence and the two new lines fit, and the buttons do not move`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    await page.setViewportSize({ width: 320, height: 800 });
    const made = await ask(request);
    await signIn(page, fromShortcut(made.code));
    await expect(page.getByTestId("approve-ask")).toBeVisible();
    await expect(refuseNote(page)).toHaveCount(0);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, "&v=706"));
    await expect(refuseNote(later)).toHaveText(words.refuse);
    const before = await tops(page, allow, refuse);
    await page.getByRole("button", { name: refuse }).click();
    await expect(updated(page)).toHaveText(said);
    await expect(allowNote(page)).toHaveText(words.allow);
    await expect(refuseNote(page)).toHaveText(words.refuse);
    expect(await tops(page, allow, refuse)).toEqual(before);
    await linesUnderButtons(page, allow, refuse);
    expect(await updated(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await box(page).evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > r.right + 0.5 || x.getBoundingClientRect().left < r.left - 0.5).length; })).toBe(0);
    expect(await fits(page)).toBe(true);
    await shot(page, `said-both-${lang}-320`);
    expect((await poll(request, made)).status).toBe("pending");
    await later.close();
  });
}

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
  await buttonsFillHalves(page, "Allow", "Refuse");
  await shot(page, "choices-before-en");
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
  // A press on a page that takes a newer address at that moment: the page asks for the press once more.
  const two = await ask(request);
  await page.goto(fromShortcut(two.code, "&v=706"));
  const later = await page.context().newPage();
  await later.goto(fromShortcut(two.code, "&v=706&keep=1"));
  await expect(refuseNote(later)).toHaveText(EN.refuseKeep);
  await page.getByRole("button", { name: "Refuse" }).click();
  await expect(updated(page)).toHaveText(UPDATED_REFUSE.en);
  await expect(refuseNote(page)).toHaveText(EN.refuseKeep);
  await linesUnderButtons(page, "Allow", "Refuse");
  await shot(page, "said-refuse-en");
  await pastQuiet(page);
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.some, "some", "Go to Today");
  await later.close();
});

test("in English: Allow that was not carried out is only asked for once more; a page of a shortcut before r7.6 that takes an address of r7.6 sends the reader to what is under both buttons", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  // "Allow" pressed on a page whose line under "Refuse" then changes: only asked for once more.
  const three = await ask(request);
  await signIn(page, fromShortcut(three.code, "&v=706"));
  const newer = await page.context().newPage();
  await newer.goto(fromShortcut(three.code, "&v=706&keep=1"));
  await expect(refuseNote(newer)).toHaveText(EN.refuseKeep);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(updated(page)).toHaveText(UPDATED.en);
  await shot(page, "said-plain-en");
  await newer.close();
  // A page of a shortcut before r7.6 that takes an address of r7.6: both small lines are new, and the sentence sends
  // the reader to what is under both buttons.
  const four = await ask(request);
  await page.goto(fromShortcut(four.code));
  await expect(page.getByTestId("approve-ask")).toBeVisible();
  const r76 = await page.context().newPage();
  await r76.goto(fromShortcut(four.code, "&v=706"));
  await expect(refuseNote(r76)).toHaveText(EN.refuse);
  await expect(refuseNote(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Refuse" }).click();
  await expect(updated(page)).toHaveText(UPDATED_BOTH.en);
  await expect(allowNote(page)).toHaveText(EN.allow);
  await expect(refuseNote(page)).toHaveText(EN.refuse);
  await linesUnderButtons(page, "Allow", "Refuse");
  await shot(page, "said-both-en");
  await pastQuiet(page);
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.all, "all", "Go to Today");
  await r76.close();
});

// User experience's pass line for the narrowest phones (web#148 c7450255889): at 375 and at 320 wide nothing runs out of
// the page, no word is cut, and the line under "Refuse" (the longer one, on the right) takes four lines at most.
for (const [lang, width, allow, refuse, words] of [
  ["zh", 375, "允许", "拒绝", ZH],
  ["en", 375, "Allow", "Refuse", EN],
  ["en", 320, "Allow", "Refuse", EN],
] as const) {
  test(`a narrow phone, ${width} wide, ${lang}, build 706: nothing runs out of the page, no word is cut, the line under "Refuse" takes four lines at most`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    await page.setViewportSize({ width, height: 667 });
    const made = await ask(request);
    await signIn(page, fromShortcut(made.code, "&v=706"));
    await expect(allowNote(page)).toHaveText(words.allow);
    await expect(refuseNote(page)).toHaveText(words.refuse);
    await linesUnderButtons(page, allow, refuse);
    expect(await lines(refuseNote(page))).toBeLessThanOrEqual(4);
    expect(await lines(allowNote(page))).toBeLessThanOrEqual(4);
    // What is left on each side of the box: 16 as everywhere, and half of that at 320, where the four lines need the width.
    expect((await rect(box(page))).x).toBe(width === 320 ? 8 : 16);
    // Nothing in the box is wider than the box, and nothing in it is cut off.
    expect(await box(page).evaluate((el) => [...el.querySelectorAll("*")].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== "inline").map((x) => x.outerHTML.slice(0, 80)))).toEqual([]);
    expect(await box(page).evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > r.right + 0.5 || x.getBoundingClientRect().left < r.left - 0.5).length; })).toBe(0);
    expect(await fits(page)).toBe(true);
    await shot(page, `choices-v706-${lang}-${width}`);
    // Refused at this width: the two paragraphs, nothing out of the page.
    await page.getByRole("button", { name: refuse }).click();
    await isRefused(page, words.all, "all", lang === "en" ? "Go to Today" : SEE);
    // The same margin as on the page before it.
    expect((await rect(box(page))).x).toBe(width === 320 ? 8 : 16);
    await shot(page, `refused-v706-${lang}-${width}`);
  });
}
