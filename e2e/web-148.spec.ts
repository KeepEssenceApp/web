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
    // The press looked as if it did nothing: the page says it has changed and asks for the press once more. As a
    // status and not an error, right under the two buttons and above the small lines. The box stands in the middle
    // of the screen, so it moves a little when what is in it grows; the spot that was pressed is still on the button.
    await expect(updated(page)).toHaveText(UPDATED.zh);
    await expect(updated(page)).toHaveAttribute("role", "status");
    await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
    const [said, button, note] = [await rect(updated(page)), await rect(page.getByRole("button", { name: press })), await rect(refuseNote(page))];
    expect(button.x).toBe(where.x);
    expect(Math.abs(button.y - where.y)).toBeLessThan(where.height / 2);
    expect(said.y).toBeGreaterThanOrEqual(button.y + button.height);
    expect(said.y - (button.y + button.height)).toBeLessThan(12);
    expect(note.y).toBeGreaterThanOrEqual(said.y + said.height);
    await linesUnderButtons(page, "允许", "拒绝");
    expect(await updated(page).evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest(".standalone-box")!).color)).toBe(true);
    if (press === "拒绝") await shot(page, "updated-v706-keep-zh");
    // Nothing was answered by that press, and both buttons are still there.
    expect((await poll(request, made)).status).toBe("pending");
    await expect(page.getByRole("button", { name: "允许" })).toBeEnabled();
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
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
  expect(Math.abs(button.y - where.y)).toBeLessThan(where.height / 2);
  expect(said.y - (button.y + button.height)).toBeLessThan(12);
  expect(said.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(after.y).toBeGreaterThanOrEqual(said.y + said.height);
  await buttonsFillHalves(page, "允许", "拒绝");
  await shot(page, "updated-before-zh");
  // The next press is carried out: save-only is given, and the shortcut that is run back is the one of the newest page.
  await page.getByRole("button", { name: "允许" }).click();
  await expect(updated(page)).toHaveCount(0);
  expect(await page.getByTestId("shortcut-return").getAttribute("href")).toContain(`run-shortcut?name=${encodeURIComponent(OTHER)}&`);
  expect((await poll(request, made)).status).toBe("approved");
  await later.close();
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
  await expect(updated(page)).toHaveText(UPDATED.en);
  await expect(refuseNote(page)).toHaveText(EN.refuseKeep);
  await linesUnderButtons(page, "Allow", "Refuse");
  await shot(page, "updated-v706-keep-en");
  await page.getByRole("button", { name: "Refuse" }).click();
  await isRefused(page, EN.some, "some", "Go to Today");
  await later.close();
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
