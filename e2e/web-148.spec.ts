import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { DROPPED_HELD_MAX_MS, DROPPED_QUIET_MS, DROPPED_READ_MS } from "../src/approve-latest";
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
// - The page then asks the core once whether the code still waits. Until that is answered it says the plain sentence;
//   and where "Refuse" was pressed and what it does has changed, neither button takes a press for that long, and for
//   one more second after the page has changed its sentence: four seconds at the longest.
// - While the two buttons take no press both are fainter, and nothing else about them changes; the moment they take
//   one again they are as they were.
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
// The same two when the core has not said that the code still waits: without "everything waiting is still here".
const UPDATED_REFUSE_UNSURE = {
  zh: "刚才那一下没有执行。「拒绝」之后怎么处理，和你刚才看到的不一样了，请先看「拒绝」下面那行小字，再决定点哪个。",
  en: "Your tap just now didn’t go through. What happens after you tap “Refuse” is no longer what you just saw. Check the line under “Refuse” first, then decide which one to tap.",
};
const UPDATED_BOTH_UNSURE = {
  zh: "刚才那一下没有执行。按钮下面的小字刚刚更新了。请先看两个按钮下面的小字，再决定点哪个。",
  en: "Your tap just now didn’t go through. The words under the buttons have just been updated. Check the words under the buttons first, then decide which one to tap.",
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

// While the two buttons take no press (after a press the page did not carry out) both are fainter, together, and
// nothing else about them changes: where they are, how large, their words; no spinner, no new word. The moment they
// take a press again they are as they were (user experience, 2026-12-06).
/** As faint as a button that cannot be pressed (`.btn:disabled`). */
const FAINT = "0.45";
type Drawn = { x: number; y: number; width: number; height: number; text: string | null; faint: string; held: string | null };
/** The two buttons as they are drawn: where, how large, with which words, how faint, and whether they say they take no press. */
const drawn = (page: Page, allow: string, refuse: string): Promise<Drawn[]> =>
  Promise.all(
    [allow, refuse].map(async (name) => {
      const b = page.getByRole("button", { name });
      return { ...(await rect(b)), text: await b.textContent(), faint: await b.evaluate((el) => getComputedStyle(el).opacity), held: await b.getAttribute("aria-disabled") };
    }),
  );
const place = (b: Drawn) => [b.x, b.y, b.width, b.height, b.text];
/** Both take no press: fainter, the same way, and otherwise exactly as `was`; nothing turns, and the buttons are not disabled. */
async function bothHeld(page: Page, allow: string, refuse: string, was: Drawn[]) {
  const now = await drawn(page, allow, refuse);
  expect(now.map((b) => [b.faint, b.held])).toEqual([[FAINT, "true"], [FAINT, "true"]]);
  expect(now.map(place)).toEqual(was.map(place));
  await expect(box(page).locator('svg, progress, [role="progressbar"], [aria-busy="true"], button:disabled')).toHaveCount(0);
}
/** Both take a press again, and are exactly as `was`. */
async function bothFree(page: Page, allow: string, refuse: string, was: Drawn[]) {
  for (const name of [allow, refuse]) await expect(page.getByRole("button", { name })).not.toHaveAttribute("aria-disabled", "true");
  const now = await drawn(page, allow, refuse);
  expect(now.map((b) => [b.faint, b.held])).toEqual([["1", null], ["1", null]]);
  expect(now.map(place)).toEqual(was.map(place));
}
// What happened on the page, by the page's own clock: every tap as it reaches the page (before the page acts on it), and
// every change of what the page knows of the code (`read`) or of whether the two buttons take a press (`held`, one
// for each button).
type Seen = { at: number; what: "tap" | "change"; read: string | null; held: boolean[] };
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __seen: { at: number; what: string; read: string | null; held: boolean[] }[] };
    w.__seen = [];
    const read = () => document.querySelector('[data-testid="approve-updated"]')?.getAttribute("data-read") ?? null;
    const held = () => [...document.querySelectorAll(".standalone-box button.btn")].map((b) => b.getAttribute("aria-disabled") === "true");
    let last = JSON.stringify([read(), held()]);
    document.addEventListener("click", () => w.__seen.push({ at: performance.now(), what: "tap", read: read(), held: held() }), true);
    new MutationObserver(() => {
      const now = JSON.stringify([read(), held()]);
      if (now === last) return;
      last = now;
      w.__seen.push({ at: performance.now(), what: "change", read: read(), held: held() });
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-read", "aria-disabled"] });
  });
const seen = (page: Page) => page.evaluate(() => (window as unknown as { __seen: unknown }).__seen) as Promise<Seen[]>;
/** Waits until the page's own clock is `ms` past `from`. */
const until = (page: Page, from: number, ms: number) => page.evaluate(([t, d]) => new Promise<void>((done) => setTimeout(done, Math.max(0, t + d - performance.now()))), [from, ms]);
/** The page goes behind something else, and comes back in front. */
const putAway = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
const bringBack = (page: Page) =>
  page.evaluate(() => {
    delete (document as unknown as { visibilityState?: string }).visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
    return performance.now();
  });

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

test("a second tap that follows the dropped one at once, on the same spot or on the other button, is not taken: nothing is answered, the sentence stays as it is, nothing on the page moves, and both buttons are fainter; once they are as they were, the same tap is carried out", async ({ page, request }) => {
  let first = true;
  for (const [gap, second] of [[0, "拒绝"], [300, "拒绝"], [300, "允许"], [700, "拒绝"]] as const) {
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, "&v=706"));
    else await page.goto(fromShortcut(made.code, "&v=706"));
    first = false;
    await expect(refuseNote(page)).toHaveText(ZH.refuse);
    // When each tap reached the page, by the page's own clock: the gap is what the rule goes by.
    await watch(page);
    const was = await drawn(page, "允许", "拒绝");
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
    const taps = (await seen(page)).filter((x) => x.what === "tap");
    const times = taps.map((x) => x.at);
    expect(times.length).toBe(2);
    // At the first tap the buttons were as ever; at the second both were fainter and took no press.
    expect(taps.map((x) => x.held)).toEqual([[false, false], [true, true]]);
    // The machine kept the two as close as they were meant to be: otherwise this run says nothing.
    expect(times[1] - times[0], "the two taps came farther apart than the quiet moment: the machine was too slow for this case").toBeLessThan(QUIET - 50);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(gap);
    // The first was dropped (the page took the newest address) and said so; the second did nothing at all.
    await expect(updated(page)).toHaveText(UPDATED_REFUSE.zh);
    await expect(updated(page)).toHaveCount(1);
    await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    expect(await tops(page, "允许", "拒绝")).toEqual([refuse.y, refuse.y]);
    expect((await poll(request, made)).status).toBe("pending");
    expect((await state(request)).decisions.length).toBe(answered);
    // Once the buttons are as they were (a second after the page has said the sentence of this press) the same tap is
    // carried out, on the words the page has now.
    await bothFree(page, "允许", "拒绝", was);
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
// Measured twice in each of the six: with the sentence the page says when the core has said that the code still waits,
// and with the one it says when the core has not (the same sentence short of "everything waiting is still here";
// cto, web#155 c7452641698 pt 5). In both the plain sentence stands there first, and the buttons are fainter until a
// second after the page has changed it: through all of that they are where and as large as they were.
for (const [lang, allow, refuse, whole, unsure, plain, note] of [
  ["zh", "允许", "拒绝", UPDATED_REFUSE.zh, UPDATED_REFUSE_UNSURE.zh, UPDATED.zh, ZH.refuseKeep],
  ["en", "Allow", "Refuse", UPDATED_REFUSE.en, UPDATED_REFUSE_UNSURE.en, UPDATED.en, EN.refuseKeep],
] as const) {
  for (const width of [412, 375, 320] as const) for (const answer of ["waits", "no connection"] as const) {
    const said = answer === "waits" ? whole : unsure;
    test(`the two buttons do not move when the sentence appears, nor when it changes (the core says ${answer === "waits" ? "the code still waits" : "nothing"}), nor while they are fainter: ${lang}, ${width} wide`, async ({ page, request }) => {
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
      const was = await drawn(page, allow, refuse);
      await shot(page, `hold-${lang}-${width}-before`);
      // The core's answer is held back a little, so that the plain sentence and the fainter buttons are measured too.
      const reading = `**/v1/device-codes/${made.code}/request`;
      await page.route(reading, async (route) => {
        await new Promise((done) => setTimeout(done, 700));
        if (answer === "waits") await route.continue();
        else await route.abort();
      });
      await page.getByRole("button", { name: refuse }).click();
      await expect(updated(page)).toHaveText(plain);
      expect(await tops(page, allow, refuse)).toEqual(before);
      await bothHeld(page, allow, refuse, was);
      if (answer === "waits") await shot(page, `held-${lang}-${width}`);
      await expect(updated(page)).toHaveText(said);
      await expect(updated(page)).toHaveAttribute("data-read", answer === "waits" ? "waits" : "unknown");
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
      await shot(page, `said-refuse-${answer === "waits" ? "" : "unsure-"}${lang}-${width}`);
      // A second after the sentence changed the buttons are as they were, to the pixel.
      await bothFree(page, allow, refuse, was);
      await page.unroute(reading);
      // The next press is carried out from the same place too: while the answer is on its way the sentence is gone
      // and the buttons are still where they were.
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
  const was = await drawn(page, "允许", "拒绝");
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(updated(page)).toHaveAttribute("data-words", "plain");
  await expect(updated(page)).toHaveText(UPDATED.zh);
  await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  // Neither button takes a press while the core is asked: both are fainter, and nothing else about them is different.
  await bothHeld(page, "允许", "拒绝", was);
  await shot(page, "first-the-plain-sentence-zh");
  // The core says the code still waits: what was waiting is still there, and the page says so and where to look.
  await expect(updated(page)).toHaveText(UPDATED_REFUSE.zh);
  await expect(updated(page)).toHaveAttribute("data-words", "refuse");
  expect(await tops(page, "允许", "拒绝")).toEqual(before);
  await linesUnderButtons(page, "允许", "拒绝");
  await shot(page, "then-the-sentence-of-its-own-zh");
  expect((await poll(request, made)).status).toBe("pending");
  // One more second from the moment the sentence changed; then the buttons are as they were and the next press is carried out.
  await bothFree(page, "允许", "拒绝", was);
  await shot(page, "then-the-buttons-as-they-were-zh");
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

// User experience's case (2026-12-06, after web#148 c7452145640), with cto's times (web#155 c7452641698 pt 1). The plain
// sentence asks for the press once more; the quiet moment after the press is over after one second; the core may take
// up to three to answer. A "Refuse" given in between would be carried out the changed way before the page has said
// that it changed. So while the core is being asked about a dropped "Refuse" whose effect has changed, neither button
// takes a press; nor does it for one more second from the moment the page has changed its sentence, which is new to
// the reader then. Here the core's answer is held back 1.5 seconds: taps 1.2 and 1.6 seconds after the first are not
// taken, the one at 2.6 seconds is.
test("Refuse was dropped, what it does has changed, and the core's answer is held back a second and a half: taps 1.2 and 1.6 seconds after the first, on Refuse or on Allow, are not taken and the code still waits; all that time both buttons are fainter and nothing else about them changes; a second after the page has changed its sentence they are as they were, and the tap at 2.6 seconds is carried out", async ({ page, request }) => {
  test.setTimeout(120000);
  let first = true;
  for (const [was, now, second, said, words] of [
    // Only the line under "Refuse" is another one ...
    ["&v=706", "&v=706&keep=1", "拒绝", UPDATED_REFUSE.zh, "refuse"],
    ["&v=706", "&v=706&keep=1", "允许", UPDATED_REFUSE.zh, "refuse"],
    // ... or both lines are new (a page of a shortcut before r7.6 that takes an address of r7.6).
    ["", "&v=706", "拒绝", UPDATED_BOTH.zh, "both"],
  ] as const) {
    const kind = now.includes("keep") ? "some" : "all";
    const made = await ask(request);
    if (first) await signIn(page, fromShortcut(made.code, was));
    else await page.goto(fromShortcut(made.code, was));
    first = false;
    await expect(page.getByTestId("approve-ask")).toHaveText(ASK);
    await watch(page);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, now));
    await expect(refuseNote(later)).toHaveText(kind === "some" ? ZH.refuseKeep : ZH.refuse);
    const reading = `**/v1/device-codes/${made.code}/request`;
    await page.route(reading, async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    const start = await drawn(page, "允许", "拒绝");
    const [refuse, other] = [await rect(page.getByRole("button", { name: "拒绝" })), await rect(page.getByRole("button", { name: second }))];
    const at = (b: typeof refuse) => [b.x + b.width / 2, b.y + b.height / 2] as const;
    const answered = (await state(request)).decisions.length;
    const sent = codeAsks(page);
    // Four taps, by where they land: "Refuse", then the same spot or the other button 1.2, 1.6 and 2.6 seconds later.
    await page.mouse.click(...at(refuse));
    const t0 = (await seen(page)).find((x) => x.what === "tap")!.at;
    // While the core is asked: the plain sentence, and both buttons fainter, where and as they were.
    await expect(updated(page)).toHaveText(UPDATED.zh);
    await bothHeld(page, "允许", "拒绝", start);
    if (second === "拒绝" && words === "refuse") await shot(page, "held-while-the-core-is-asked-zh");
    await until(page, t0, 1200);
    await page.mouse.click(...at(other));
    // The core says the code still waits: the sentence of the press, whole, and the two lines it sends the reader to.
    await expect(updated(page)).toHaveAttribute("data-read", "waits");
    await until(page, t0, 1600);
    await page.mouse.click(...at(other));
    await expect(updated(page)).toHaveText(said);
    await expect(updated(page)).toHaveAttribute("data-words", words);
    await expect(refuseNote(page)).toHaveText(kind === "some" ? ZH.refuseKeep : ZH.refuse);
    // Neither of the two taps did anything: nothing was answered, one ask went out (the reading), the code still waits,
    // the page is the one with the two buttons, and they are where they were.
    await expect(page.getByTestId("approve-refused")).toHaveCount(0);
    await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
    await expect(page.getByTestId("approve-expired")).toHaveCount(0);
    expect(await tops(page, "允许", "拒绝")).toEqual([refuse.y, refuse.y]);
    expect((await poll(request, made)).status).toBe("pending");
    expect((await state(request)).decisions.length).toBe(answered);
    expect(sent).toEqual([`GET /v1/device-codes/${made.code}/request`]);
    // The buttons are as they were again, and not before a second has passed since the sentence changed.
    await bothFree(page, "允许", "拒绝", start);
    const all = await seen(page);
    const taps = all.filter((x) => x.what === "tap");
    const changes = all.filter((x) => x.what === "change");
    expect(taps.length).toBe(3);
    // The two buttons are fainter together and take a press again together, every time.
    for (const x of all) expect(x.held[0], JSON.stringify(x)).toBe(x.held[1]);
    const swapped = changes.find((x) => x.read === "waits")!.at;
    const freed = changes.find((x) => x.at >= swapped && !x.held[0])!.at;
    // The second tap came after the quiet second after the press was over, while the core was still being asked ...
    expect(taps[1].at - t0, "the second tap came within the quiet second").toBeGreaterThanOrEqual(QUIET);
    expect(taps[1].read, "the second tap came after the core had answered: the machine was too slow for this case").toBe("asking");
    // ... and the third after the core had answered, within a second of the sentence changing: otherwise this run
    // says nothing about either rule. At both, the buttons were fainter and took no press.
    expect(taps[2].read, "the third tap came before the core had answered").toBe("waits");
    expect(taps[2].at - swapped, "the third tap came more than a second after the sentence changed: the machine was too slow for this case").toBeLessThan(QUIET - 50);
    expect(taps.map((x) => x.held)).toEqual([[false, false], [true, true], [true, true]]);
    // From the press to the sentence changing they were fainter all the time, and for a second after it; never
    // longer than four seconds in all.
    expect(changes.filter((x) => x.at < freed).every((x) => x.held[0])).toBe(true);
    expect(freed - swapped).toBeGreaterThanOrEqual(QUIET - 5);
    expect(freed - swapped).toBeLessThan(QUIET + 800);
    expect(freed - t0).toBeLessThan(DROPPED_HELD_MAX_MS);
    // 2.6 seconds after the first tap (and the buttons are as they were): the same tap is carried out, on the words
    // the page has now.
    await until(page, t0, 2600);
    await page.mouse.click(...at(other));
    await expect(updated(page)).toHaveCount(0);
    if (second === "拒绝") await isRefused(page, kind === "some" ? ZH.some : ZH.all, kind);
    else await expect(page.getByTestId("shortcut-return")).toBeVisible();
    expect((await poll(request, made)).status).toBe(second === "拒绝" ? "denied" : "approved");
    await page.unroute(reading);
    await later.close();
  }
});

// cto's case (web#155 c7452641698 pt 2). The page ends its wait for the core by a clock of its own, which rings three
// seconds after the press. A page that is behind something else may not hear that clock in time (a phone stops the
// clocks of a tab it has put away): back in front it makes up for it by the clock that kept going.
for (const clock of ["rang in time", "was held back"] as const) {
  test(`Refuse was dropped, what it does has changed, the core never answers, and the page is behind something else for five seconds (its clock ${clock}): back in front it says the sentence of the press without "everything waiting is still here", and the buttons take a press again; coming back asks the core nothing`, async ({ page, request }) => {
    test.setTimeout(60000);
    const made = await ask(request);
    await signIn(page, fromShortcut(made.code, "&v=706"));
    await expect(refuseNote(page)).toHaveText(ZH.refuse);
    const later = await page.context().newPage();
    await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
    await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
    // Never answered: the ask is left hanging for as long as the page is there.
    await page.route(`**/v1/device-codes/${made.code}/request`, () => {});
    // The page's clock for the end of the wait is never set: what a put-away tab's clocks do on a phone.
    if (clock === "was held back")
      await page.evaluate((ms) => {
        const set = window.setTimeout.bind(window);
        (window as unknown as { setTimeout: unknown }).setTimeout = (run: () => void, after?: number, ...more: unknown[]) => (after === ms ? 0 : set(run, after, ...more));
      }, DROPPED_READ_MS);
    const was = await drawn(page, "允许", "拒绝");
    await watch(page);
    const sent = codeAsks(page);
    await page.getByRole("button", { name: "拒绝" }).click();
    await expect(updated(page)).toHaveText(UPDATED.zh);
    await putAway(page);
    await page.waitForTimeout(5000);
    if (clock === "was held back") {
      // Nothing has told the page that its wait is over: it is as it was a moment after the press.
      await expect(updated(page)).toHaveAttribute("data-read", "asking");
      await expect(updated(page)).toHaveText(UPDATED.zh);
      await bothHeld(page, "允许", "拒绝", was);
    }
    const back = await bringBack(page);
    // Back in front: the sentence of the press, short of what the page does not know.
    await expect(updated(page)).toHaveText(UPDATED_REFUSE_UNSURE.zh);
    await expect(updated(page)).toHaveAttribute("data-words", "refuse");
    await expect(updated(page)).toHaveAttribute("data-read", "unknown");
    await expect(refuseNote(page)).toHaveText(ZH.refuseKeep);
    // And the buttons are let go: at once where the clock rang while the page was away (the second after the sentence
    // changed is long over); where it did not, the sentence is new to the reader now, and they are let go a second on.
    await bothFree(page, "允许", "拒绝", was);
    const all = await seen(page);
    const t0 = all.find((x) => x.what === "tap")!.at;
    const changes = all.filter((x) => x.what === "change");
    const [gaveUp, freed] = [changes.find((x) => x.read === "unknown")!.at, changes.find((x) => x.read === "unknown" && !x.held[0])!.at];
    if (clock === "rang in time") {
      expect(gaveUp - t0).toBeGreaterThanOrEqual(DROPPED_READ_MS - 5);
      expect(gaveUp).toBeLessThan(back);
      expect(freed).toBeLessThan(back);
      expect(freed - t0).toBeLessThan(DROPPED_HELD_MAX_MS + 1200);
    } else {
      expect(gaveUp).toBeGreaterThanOrEqual(back);
      expect(gaveUp - back).toBeLessThan(500);
      expect(freed - gaveUp).toBeGreaterThanOrEqual(QUIET - 5);
    }
    expect(freed - gaveUp).toBeGreaterThanOrEqual(QUIET - 5);
    await shot(page, `back-in-front-after-five-seconds-clock-${clock === "rang in time" ? "rang" : "held-back"}-zh`);
    // Coming back asked the core nothing: one ask in all, the reading at the press. The code still waits.
    expect(sent).toEqual([`GET /v1/device-codes/${made.code}/request`]);
    await expect(page.getByTestId("approve-expired")).toHaveCount(0);
    await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
    expect((await poll(request, made)).status).toBe("pending");
    // The next press is carried out.
    await page.getByRole("button", { name: "拒绝" }).click();
    await isRefused(page, ZH.some, "some");
    await later.close();
  });
}

// A press that is only asked for once more ("Allow", or a "Refuse" that does what it did): the buttons take no press
// for one second from that press, and are fainter for exactly that long. What is fainter takes no press, and what
// takes a press is not fainter.
test("Allow was dropped and is only asked for once more: for one second both buttons are fainter and take no press, where and as large as they were and with the same words; then they are as they were, and the next press is carried out", async ({ page, request }) => {
  const made = await ask(request);
  await signIn(page, fromShortcut(made.code, "&v=706"));
  await expect(refuseNote(page)).toHaveText(ZH.refuse);
  const later = await page.context().newPage();
  await later.goto(fromShortcut(made.code, "&v=706&keep=1"));
  await expect(refuseNote(later)).toHaveText(ZH.refuseKeep);
  // The core's answer is held back past that second: it changes nothing about a press that is only asked for again.
  await page.route(`**/v1/device-codes/${made.code}/request`, async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  const was = await drawn(page, "允许", "拒绝");
  await watch(page);
  const spot = await rect(page.getByRole("button", { name: "允许" }));
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(updated(page)).toHaveText(UPDATED.zh);
  await bothHeld(page, "允许", "拒绝", was);
  await shot(page, "fainter-for-a-second-after-a-dropped-allow-zh");
  // A tap in that second, on the same spot: not taken.
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await bothFree(page, "允许", "拒绝", was);
  await expect(updated(page)).toHaveText(UPDATED.zh);
  const all = await seen(page);
  const taps = all.filter((x) => x.what === "tap");
  const freed = all.find((x) => x.what === "change" && x.at > taps[0].at && !x.held[0])!.at;
  expect(taps.map((x) => x.held)).toEqual([[false, false], [true, true]]);
  expect(taps[1].at - taps[0].at, "the second tap came after that second: the machine was too slow for this case").toBeLessThan(QUIET - 50);
  for (const x of all) expect(x.held[0], JSON.stringify(x)).toBe(x.held[1]);
  // One second from the press, and the core had not answered yet: its answer is not what lets them go.
  expect(freed - taps[0].at).toBeGreaterThanOrEqual(QUIET - 5);
  expect(freed - taps[0].at).toBeLessThan(QUIET + 800);
  await expect(updated(page)).toHaveAttribute("data-read", "asking");
  expect((await poll(request, made)).status).toBe("pending");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  // The next press is carried out.
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(page.getByTestId("shortcut-return")).toBeVisible();
  expect((await poll(request, made)).status).toBe("approved");
  await later.close();
});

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

test("the code still waits and a Refuse whose line has changed is dropped: the page asks the core once, about the code and nothing else. It waits: the sentence of the press, whole. Too many asks, no connection, no answer in three seconds: that sentence without \"everything waiting is still here\". While the core is asked the page says the plain sentence and takes no press; coming back to the front asks nothing", async ({ page, request }) => {
  test.setTimeout(90000);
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
    const was = await drawn(page, "允许", "拒绝");
    await watch(page);
    const spot = await rect(page.getByRole("button", { name: "拒绝" }));
    await page.getByRole("button", { name: "拒绝" }).click();
    if (answer === "no answer") {
      // Nothing comes back. For as long as the page waits it says the plain sentence, and neither button takes a
      // press: one given after the quiet second is over does nothing. Both are fainter all that time.
      await expect(updated(page)).toHaveText(UPDATED.zh);
      await expect(updated(page)).toHaveAttribute("data-read", "asking");
      expect(await tops(page, "允许", "拒绝")).toEqual(before);
      await pastQuiet(page);
      await bothHeld(page, "允许", "拒绝", was);
      await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
      await expect(updated(page)).toHaveText(UPDATED.zh);
      await expect(updated(page)).toHaveAttribute("data-read", "asking");
      await expect(page.getByTestId("approve-refused")).toHaveCount(0);
      expect((await poll(request, made)).status).toBe("pending");
      // After three seconds, and not before, the page's own clock ends the wait (cto, web#155 c7452641698 pt 2): the
      // sentence of the press without "still here". One more second, and the buttons are as they were: four seconds
      // after the press, the longest they are ever held.
      await expect(updated(page)).toHaveAttribute("data-read", "unknown");
      await bothFree(page, "允许", "拒绝", was);
      const all = await seen(page);
      const [t0, t1] = all.filter((x) => x.what === "tap").map((x) => x.at);
      const changes = all.filter((x) => x.what === "change");
      const [gaveUp, freed] = [changes.find((x) => x.read === "unknown")!.at, changes.find((x) => x.read === "unknown" && !x.held[0])!.at];
      expect(t1 - t0).toBeGreaterThanOrEqual(QUIET);
      expect(gaveUp - t0).toBeGreaterThanOrEqual(DROPPED_READ_MS - 5);
      expect(gaveUp - t0).toBeLessThan(DROPPED_READ_MS + 800);
      expect(freed - gaveUp).toBeGreaterThanOrEqual(QUIET - 5);
      expect(freed - t0).toBeGreaterThanOrEqual(DROPPED_HELD_MAX_MS - 10);
      expect(freed - t0).toBeLessThan(DROPPED_HELD_MAX_MS + 1200);
      // Fainter from the press until then, both together, without a break.
      expect(changes.filter((x) => x.at < freed).every((x) => x.held[0] && x.held[1])).toBe(true);
    }
    // Only when the core has said that the code still waits does the page say that what was waiting is still there.
    // With any other answer, and with none in three seconds, it says the sentence of the press without that half.
    const said = answer === "waits" ? UPDATED_REFUSE.zh : UPDATED_REFUSE_UNSURE.zh;
    await expect(updated(page)).toHaveText(said);
    await expect(updated(page)).toHaveAttribute("data-words", "refuse");
    await expect(updated(page)).toHaveAttribute("data-read", answer === "waits" ? "waits" : "unknown");
    if (answer === "no answer") await shot(page, "after-three-seconds-without-an-answer-zh");
    // Whatever came back: a second after the page has changed its sentence the buttons are as they were.
    else await bothFree(page, "允许", "拒绝", was);
    // One ask, the reading; the page is the one with the sentence and the two buttons, where they were; no error shown.
    expect(sent, answer).toEqual([`GET /v1/device-codes/${made.code}/request`]);
    await expect(updated(page)).toHaveText(said);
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

// The two sentences without "everything waiting is still here", in both languages, as they take the plain one's place:
// the core's answer is held back a little so that the plain sentence is seen first; then it says "too many asks", or
// the connection fails. The buttons are where they were through both.
for (const [lang, allow, refuse, plain, refuseSaid, bothSaid, words] of [
  ["zh", "允许", "拒绝", UPDATED.zh, UPDATED_REFUSE_UNSURE.zh, UPDATED_BOTH_UNSURE.zh, ZH],
  ["en", "Allow", "Refuse", UPDATED.en, UPDATED_REFUSE_UNSURE.en, UPDATED_BOTH_UNSURE.en, EN],
] as const) {
  test(`the core does not say whether the code still waits, ${lang}: first the plain sentence, then the sentence of the dropped Refuse without "everything waiting is still here", where only its line changed and where both lines are new; the buttons do not move`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    let first = true;
    for (const [was, now, answer, said, cell] of [
      ["&v=706", "&v=706&keep=1", "too many", refuseSaid, "refuse"],
      ["", "&v=706", "no connection", bothSaid, "both"],
    ] as const) {
      const kind = now.includes("keep") ? "some" : "all";
      const made = await ask(request);
      if (first) await signIn(page, fromShortcut(made.code, was));
      else await page.goto(fromShortcut(made.code, was));
      first = false;
      await expect(page.getByTestId("approve-ask")).toBeVisible();
      const later = await page.context().newPage();
      await later.goto(fromShortcut(made.code, now));
      await expect(refuseNote(later)).toHaveText(kind === "some" ? words.refuseKeep : words.refuse);
      const reading = `**/v1/device-codes/${made.code}/request`;
      await page.route(reading, async (route) => {
        await new Promise((done) => setTimeout(done, 700));
        if (answer === "too many") await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited", message: "x" } }) });
        else await route.abort();
      });
      const before = await tops(page, allow, refuse);
      await page.getByRole("button", { name: refuse }).click();
      await expect(updated(page)).toHaveText(plain);
      await expect(updated(page)).toHaveAttribute("data-read", "asking");
      expect(await tops(page, allow, refuse)).toEqual(before);
      // No word from the core that the code still waits: the sentence of the press, short of that half.
      await expect(updated(page)).toHaveText(said);
      await expect(updated(page)).toHaveAttribute("data-words", cell);
      await expect(updated(page)).toHaveAttribute("data-read", "unknown");
      expect(await updated(page).textContent()).not.toMatch(/等着|还在|waiting|still/i);
      expect(await tops(page, allow, refuse)).toEqual(before);
      await expect(refuseNote(page)).toHaveText(kind === "some" ? words.refuseKeep : words.refuse);
      await linesUnderButtons(page, allow, refuse);
      await expect(page.getByTestId("approve-expired")).toHaveCount(0);
      await expect(page.locator('[role="alert"], .standalone-box .bad')).toHaveCount(0);
      await shot(page, `without-still-here-${cell}-${lang}`);
      expect((await poll(request, made)).status).toBe("pending");
      await page.unroute(reading);
      // Let go once that is said (and the quiet second is over): the next press is carried out.
      await pastQuiet(page);
      await page.getByRole("button", { name: refuse }).click();
      await isRefused(page, kind === "some" ? words.some : words.all, kind, lang === "en" ? "Go to Today" : SEE);
      await later.close();
    }
  });
}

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
