// Internal QA #111: the notification switch.
//
// 1. Its "On" / "Off" (开 / 关) is one word on one line at every width. Before, the page's
//    overflow-wrap: anywhere reached the switch and let the row squeeze it to one letter: English
//    "On" came out as "O" over "n" at 1440 and 360 px (not at 1280), "Off" lost its "f" at 360 px.
//    A test of the phone widths alone misses the desktop failure, and one at 1280 alone misses both.
// 2. The switch is the account's (all devices) and the browser's permission is this device's: a
//    browser that did not allow notifications does not turn the switch off, and the page says that
//    this device gets none. It said so in a sentence of its own right after the one about the
//    account, and again under "This device"; since 2026-12-07 (cto 17:48, user experience) it
//    says it once, under "This device", which also says where to turn them on. The same for a
//    browser without notifications. What the ticket asked for must not be lost: that sentence and
//    the switch are on one screen as the page opens, and nothing stands between the two but the
//    heading of the part it is in (and the one line under the switch that says what the account's switch does).
// 3. Turning the switch moves nothing: not the switch, not "This device" under it. The sentence about the account
//    followed the switch's name in the row while the switch was on; in English on a phone it took a second line, and
//    turning the switch off moved the switch itself up by 13 px under the finger. Since 2026-12-07 (user experience)
//    the row is the name and the switch, and one line under it says the account's sentence, on or off, in one place
//    that is as high either way. Held to the pixel at the phone's width, on a computer and at 320 px, in both languages.
//
// Only simulated permission (the page's Notification.permission and requestPermission are replaced
// before it loads): nothing asks the browser, registers a push, or sends a notification.
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
type Permission = "default" | "granted" | "denied" | "unsupported";

/** 1440 / 1280 / 360 are the widths the ticket names; 1280 passed before the fix and must still pass. 320 / 960 / 900 failed too. */
const WIDTHS = [1440, 1280, 960, 900, 360, 320];

const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

/** The page's idea of the browser's permission, without asking the browser for anything. */
async function simulate(page: Page, permission: Permission) {
  await page.addInitScript((perm) => {
    const w = window as unknown as { asks: number };
    w.asks = 0;
    if (perm === "unsupported") {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
      return;
    }
    Object.defineProperty(Notification, "permission", { get: () => perm });
    Notification.requestPermission = async () => {
      w.asks++;
      return perm;
    };
  }, permission);
}

/** What is wrong with the switches on the page right now (empty: every label is whole, on one line, and on the screen). */
async function squeezed(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const out: string[] = [];
    for (const sw of document.querySelectorAll<HTMLElement>(".switch")) {
      const name = sw.getAttribute("aria-label");
      const label = [...sw.children].find((c) => !c.classList.contains("switch-knob")) as HTMLElement;
      const text = label.firstChild as Text;
      const range = document.createRange();
      // Each letter's own line: "O" over "n" has two different tops.
      const tops = new Set<number>();
      for (let i = 0; i < text.data.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        tops.add(Math.round(range.getBoundingClientRect().top));
      }
      range.selectNodeContents(label);
      const lines = Math.max(tops.size, range.getClientRects().length);
      if (lines !== 1) out.push(`${name}: "${text.data}" is on ${lines} lines (switch ${Math.round(sw.getBoundingClientRect().width)}px wide)`);
      const box = sw.getBoundingClientRect();
      if (box.left < -0.5 || box.right > window.innerWidth + 0.5) out.push(`${name}: the switch spans ${Math.round(box.left)}..${Math.round(box.right)} in a ${window.innerWidth}px window`);
    }
    return out;
  });
}

async function sweep(page: Page, tag: string, found: string[]) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    for (const problem of await squeezed(page)) found.push(`${tag} @${width}px  ${problem}`);
  }
}

for (const lang of ["en", "zh"] as const) {
  test(`QA #111: the notification switch's On and Off stay on one line from 1440 to 320 px (${lang})`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "sets its own viewports");
    await pickLang(page, lang);
    await simulate(page, "denied");
    await signIn(page, "/assistants/notify");
    const sw = page.getByRole("switch", { name: lang === "en" ? "Notifications" : "通知" });
    const on = lang === "en" ? "On" : "开";
    const off = lang === "en" ? "Off" : "关";
    const found: string[] = [];

    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(sw).toHaveText(on);
    await sweep(page, "On ", found);

    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(sw).toHaveText(off);
    await sweep(page, "Off", found);

    expect(found, "the switch's word is split over lines, or pushed off the screen").toEqual([]);
  });
}

// The same rule serves every switch, so the others are held to it too (found as they are).
test("QA #111: the other switches (Account, My calendar) keep their word whole too", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "sets its own viewports");
  await pickLang(page, "en");
  await signIn(page, "/assistants/account");
  await expect(page.locator(".switch")).not.toHaveCount(0);
  const found: string[] = [];
  await sweep(page, "account", found);
  await page.goto("/assistants/calendar");
  await expect(page.locator(".switch")).not.toHaveCount(0);
  await sweep(page, "calendar", found);
  expect(found).toEqual([]);
});

/** What the line under the switch says while the switch is on: whose switch it is. (It followed the switch's name in the row until 2026-12-07.) */
const SCOPE = { en: "On for your account (all your devices).", zh: "账户里开着，对你所有设备生效。" };
/**
 * What the same line says while the switch is off. In English it is the sentence for "on" with one word changed (user
 * experience, 2026-12-07 night; before, "Notifications are off; nothing is sent to any device.", two lines at 320 px
 * where the other took one).
 */
const ACCOUNT_OFF = { en: "Off for your account (all your devices).", zh: "通知关着，所有设备都不发。" };
/**
 * With the switch off the row used to say that the account's notifications are off as well, beside the switch's name,
 * and the line under the switch said it again: the account's being off twice. Since 2026-12-07 (user experience) the
 * row says nothing about the account, on or off. Chinese: the row's old words are nowhere on the page. English: the
 * row's old words are the very sentence the line says now, so there the guard is that the row is the name and the
 * switch and nothing else, and that the sentence is on the page once.
 */
const ROW_OFF_GONE_ZH = "账户里关着";
/** The switch's row, read whole: the switch's name and the switch's word, nothing between or after. */
const ROW = {
  on: { en: /^Notifications\s*On$/, zh: /^通知\s*开$/ },
  off: { en: /^Notifications\s*Off$/, zh: /^通知\s*关$/ },
};
/** The short notice that comes up at the top of the screen when the switch has been turned, and goes after five seconds. */
const TURNED = { off: { en: "Notifications are off.", zh: "通知已关闭。" }, on: { en: "Notifications are on.", zh: "通知已打开。" } };
/** What "This device" says for a browser without notifications. */
const NONE = { en: "This device cannot receive notifications: this browser does not support them.", zh: "这台设备收不到通知：这个浏览器不支持。" };
const THIS = { en: "This device", zh: "这台设备" };
/**
 * The switch and the sentence about this device, as the page opens (nothing scrolled): where each ends on the screen,
 * how far below the switch the sentence begins, and what the page has between the two, in the order it is read.
 */
const nextToSwitch = (page: Page) =>
  page.evaluate(() => {
    const sw = document.querySelector<HTMLElement>('[role="switch"]')!;
    const sentence = document.querySelector<HTMLElement>('[data-testid="notify-state"]')!;
    const between: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, main p, main button, main a")) {
      const after = sw.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
      const before = sentence.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING;
      if (after && before && !sw.contains(el) && !el.contains(sentence) && el.offsetParent !== null) between.push((el.textContent ?? "").trim());
    }
    const a = sw.getBoundingClientRect();
    const b = sentence.getBoundingClientRect();
    // The switch's row (its name, what the row says beside it, the switch) and the heading of the device's part: how
    // high the row is and where the heading begins, so that turning the switch can be seen to move things or not.
    const row = sw.closest(".row")!.getBoundingClientRect();
    const heading = sentence.closest("section")!.querySelector("h3")!.getBoundingClientRect();
    return { scrolled: Math.round(window.scrollY), screen: window.innerHeight, switchEnds: Math.round(a.bottom), sentenceEnds: Math.round(b.bottom), below: Math.round(b.top - a.bottom), beside: b.left >= a.right - 1 || b.top < a.bottom, between, rowHeight: Math.round(row.height * 10) / 10, rowTop: Math.round(row.top), switchTop: Math.round(a.top), headingTop: Math.round(heading.top) };
  });
/**
 * Where everything that must not move is, as the browser laid it out (not rounded): the switch's row (left, top, width,
 * height), the switch (its top, height and right edge), the line under the row, the device's part with its heading
 * and its sentence, and how long the page is. Compared only with another reading of the same page in the same run:
 * the numbers themselves differ from one machine's fonts to another's.
 * Told, not compared: how many lines the sentence that is shown takes (`lines`) and how many the line under the row has
 * room for (`slot`), and where the switch begins on the left (its word, "On" or "Off", is part of it, and the two
 * words are not one width).
 */
const where = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    const sw = document.querySelector('[role="switch"]')!;
    const line = document.querySelector(".notify-account")!;
    const sentence = document.querySelector('[data-testid="notify-state"]')!;
    const part = sentence.closest("section")!;
    const a = sw.getBoundingClientRect();
    const shown = document.createRange();
    shown.selectNodeContents(line.querySelector("span")!);
    const still = { row: box(sw.closest(".row")!), switchTop: a.top, switchHeight: a.height, switchRight: a.right, line: box(line), part: box(part), heading: box(part.querySelector("h3")!), sentence: box(sentence), page: document.documentElement.scrollHeight, scrolled: window.scrollY };
    const slot = Math.round(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight));
    return { still, lines: new Set([...shown.getClientRects()].map((r) => Math.round(r.top))).size, slot, switchLeft: a.left, width: window.innerWidth };
  });
type Where = Awaited<ReturnType<typeof where>>;
/** One line for the log: where the switch and the heading of the device's part are, and how the line under the switch stands. */
const told = (w: Where) => `row top ${w.still.row[1]} height ${w.still.row[3]}, switch top ${w.still.switchTop} left ${w.switchLeft}, heading top ${w.still.heading[1]}, the line ${w.still.line[3]} px high: room for ${w.slot} line(s), ${w.lines} shown`;

/** What "This device" says when the browser does not allow notifications, for a device that never had them on: that they are not on (nothing was "turned off" there), where they are turned on, and what to do then. */
const OFF = {
  en: ["Notifications aren't on for this device. To turn them on, you'll need to do it in your browser settings — we can't do it from here.", "Once it's on, come back here and choose Notify me."],
  zh: ["这台设备没开通知。想开，要去浏览器的设置里打开，这里替你开不了。", "打开之后回到这里，点「通知我」。"],
};
const shot = async (page: Page, info: TestInfo, name: string) => {
  if (process.env.KE_SHOTS) await page.screenshot({ path: `${process.env.KE_SHOTS}/${name}-${info.project.name}.png` });
};

for (const lang of ["en", "zh"] as const) {
  test(`QA #111: the account's switch and this device's permission are told apart, and stay apart; that the browser does not allow them is said once, under This device (${lang})`, async ({ page, request }, info) => {
    await pickLang(page, lang);
    await simulate(page, "denied");
    await signIn(page, "/assistants/notify");
    const sw = page.getByRole("switch", { name: lang === "en" ? "Notifications" : "通知" });
    const scope = page.getByTestId("notify-scope");
    // What is said about this device: its state, and the lines under it.
    const here = page.getByTestId("notify-state");
    const then = page.getByTestId("notify-more");
    const [off, after] = OFF[lang];

    // The browser said no, and the account's switch is still on: it is not turned off or disabled for it.
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(sw).toBeEnabled();
    await expect(scope).toHaveText(SCOPE[lang]);
    expect((await state(request)).settings.notify).toBe(true);
    // That this device gets none is said under "This device", once on the page: the line that said it right after
    // the switch as well is not there.
    await expect(here).toHaveText(off);
    await expect(then).toHaveText([after]);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByText(off)).toHaveCount(1);
    // What the ticket asked for is still there: the sentence and the switch are on one screen as the page opens, and
    // between the two the page has only the heading of the part the sentence is in.
    const place = await nextToSwitch(page);
    console.log(`QA #111 ${info.project.name} ${lang} not allowed: ${JSON.stringify(place)}`);
    expect(place.scrolled).toBe(0);
    expect(place.switchEnds).toBeLessThanOrEqual(place.screen);
    expect(place.sentenceEnds).toBeLessThanOrEqual(place.screen);
    expect(place.between).toEqual([SCOPE[lang], THIS[lang]]);
    // The row is the switch's name and the switch: the sentence about the account is not in it.
    await expect(sw.locator("xpath=..")).toHaveText(ROW.on[lang]);
    const whenOn = await where(page);
    await shot(page, info, `qa-111-not-allowed-${lang}`);

    // Turning the account's switch off is the account's doing; this device's sentence is as true as before.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    // The moment the switch has turned, under the finger: nothing has moved, not the switch and not "This device".
    await expect(page.locator(".notify-account")).toHaveText(ACCOUNT_OFF[lang]);
    const pressed = await where(page);
    expect(pressed.still, "turning the switch off moved something").toEqual(whenOn.still);
    // Off: the switch's row says its name and nothing more; that the account's notifications are off is said once on
    // the page, by the line under the switch, where the other sentence was (which is not on the page now).
    await expect(scope).toHaveCount(0);
    await expect(page.getByText(SCOPE[lang])).toHaveCount(0);
    await expect(sw.locator("xpath=..")).toHaveText(ROW.off[lang]);
    await expect(page.getByText(ROW_OFF_GONE_ZH)).toHaveCount(0);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(1);
    await expect(here).toHaveText(off);
    await expect(then).toHaveText([after]);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    expect((await state(request)).settings.notify).toBe(false);
    // With the account's switch off, the line that says so is the account's and comes first; the device's follows.
    // The notice about "turned off" comes up once the core has answered and goes after five seconds: it has come and
    // gone before the picture is taken. (Waiting only for it to be gone took the picture while it was coming up.)
    await expect(page.locator(".said")).toHaveText(TURNED.off[lang]);
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
    const whenOff = await where(page);
    expect(whenOff.still, "with the switch off something is not where it was with the switch on").toEqual(whenOn.still);
    // The line has room for the taller of its two sentences, and for no more than that.
    expect([whenOn.slot, whenOff.slot]).toEqual([Math.max(whenOn.lines, whenOff.lines), Math.max(whenOn.lines, whenOff.lines)]);
    const offPlace = await nextToSwitch(page);
    console.log(`QA #111 ${info.project.name} ${lang} not allowed, switch off: ${JSON.stringify(offPlace)}`);
    expect(offPlace.between).toEqual([ACCOUNT_OFF[lang], THIS[lang]]);
    expect(offPlace.scrolled).toBe(0);
    expect(offPlace.sentenceEnds).toBeLessThanOrEqual(offPlace.screen);
    // What turning the switch moves: nothing. Held above, not rounded; and here by the four readings that were only
    // logged before: where the row begins and how high it is, where the switch begins, where the device's part begins.
    expect([offPlace.rowTop, offPlace.rowHeight, offPlace.switchTop, offPlace.headingTop]).toEqual([place.rowTop, place.rowHeight, place.switchTop, place.headingTop]);
    console.log(`QA #111 ${info.project.name} ${lang} ${whenOn.width} px wide, switch on: ${told(whenOn)}; off: ${told(whenOff)}`);
    await shot(page, info, `qa-111-not-allowed-switch-off-${lang}`);
    // And on again: still nothing about the browser touched the account, the line says whose switch it is again, and
    // everything is where it was.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(scope).toHaveText(SCOPE[lang]);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(0);
    expect((await where(page)).still, "turning the switch on again moved something").toEqual(whenOn.still);
    const again = await nextToSwitch(page);
    expect([again.rowTop, again.rowHeight, again.switchTop, again.headingTop]).toEqual([place.rowTop, place.rowHeight, place.switchTop, place.headingTop]);
    expect((await state(request)).settings.notify).toBe(true);
    // Nothing asked the browser.
    expect(await page.evaluate(() => (window as unknown as { asks: number }).asks)).toBe(0);
  });
}

// A phone 320 px wide. The line under the switch is as high as the taller of its two sentences, so the switch and "This
// device" are where they were even where one sentence takes a line more than the other (the English one for "off" did,
// here, until it was made the one for "on" with one word changed).
for (const lang of ["en", "zh"] as const) {
  test(`QA #111: at 320 px too, turning the account's switch moves neither the switch nor This device (${lang})`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone, 320 px wide: sets its own viewport");
    await page.setViewportSize({ width: 320, height: 800 });
    await pickLang(page, lang);
    await simulate(page, "denied");
    await signIn(page, "/assistants/notify");
    const sw = page.getByRole("switch", { name: lang === "en" ? "Notifications" : "通知" });
    const scope = page.getByTestId("notify-scope");
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(scope).toHaveText(SCOPE[lang]);
    await expect(page.getByTestId("notify-state")).toHaveText(OFF[lang][0]);
    const whenOn = await where(page);
    expect(whenOn.width).toBe(320);
    await shot(page, info, `qa-111-not-allowed-${lang}-320`);

    const place = await nextToSwitch(page);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(page.locator(".notify-account")).toHaveText(ACCOUNT_OFF[lang]);
    await expect(scope).toHaveCount(0);
    await expect(page.getByText(SCOPE[lang])).toHaveCount(0);
    await expect(sw.locator("xpath=..")).toHaveText(ROW.off[lang]);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(1);
    expect((await where(page)).still, "turning the switch off moved something").toEqual(whenOn.still);
    // The notice has come up and gone before the reading and the picture.
    await expect(page.locator(".said")).toHaveText(TURNED.off[lang]);
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
    const whenOff = await where(page);
    expect(whenOff.still, "with the switch off something is not where it was with the switch on").toEqual(whenOn.still);
    // The line has room for the taller of its two sentences, and for no more than that.
    expect([whenOn.slot, whenOff.slot]).toEqual([Math.max(whenOn.lines, whenOff.lines), Math.max(whenOn.lines, whenOff.lines)]);
    const offPlace = await nextToSwitch(page);
    expect([offPlace.rowTop, offPlace.rowHeight, offPlace.switchTop, offPlace.headingTop]).toEqual([place.rowTop, place.rowHeight, place.switchTop, place.headingTop]);
    console.log(`QA #111 ${info.project.name} ${lang} ${whenOn.width} px wide, switch on: ${told(whenOn)}; off: ${told(whenOff)}`);
    await shot(page, info, `qa-111-not-allowed-switch-off-${lang}-320`);

    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(scope).toHaveText(SCOPE[lang]);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(0);
    expect((await where(page)).still, "turning the switch on again moved something").toEqual(whenOn.still);
    const again = await nextToSwitch(page);
    expect([again.rowTop, again.rowHeight, again.switchTop, again.headingTop]).toEqual([place.rowTop, place.rowHeight, place.switchTop, place.headingTop]);
    // Nothing ran off the side.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

// Where one of the two sentences takes a line more than the other. At the letters the page has that does not happen
// at any width: the part the line is in is never narrower than 250 px and both sentences are shorter than that. It
// happens with larger letters. The Chinese sentence for "on" is two characters longer than the one for "off", and a
// Chinese character is as wide as the letters are high on any machine: with the small size at 20 px for 14, at
// 320 px (288 px for the line), "on" is 300 px and takes two lines, "off" is 260 px and takes one. There the line is
// two lines high both times and turning the switch moves nothing: no height in pixels, no smaller letters, no
// ellipsis (user experience, 2026-12-07 night). The two English sentences differ by one word, a pixel or two, and
// which of them is the wider depends on the machine's letters: no size can be named at which they differ by a line
// everywhere, so English has no case of this kind.
test("QA #111: with larger letters the sentence for on takes a line more than the one for off; the line keeps the taller one's room both times and nothing moves (zh)", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "a phone, 320 px wide: sets its own viewport");
  const lang = "zh";
  await page.setViewportSize({ width: 320, height: 800 });
  await pickLang(page, lang);
  await simulate(page, "denied");
  await signIn(page, "/assistants/notify");
  const sw = page.getByRole("switch", { name: "通知" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("notify-scope")).toHaveText(SCOPE[lang]);
  // The size every small line of the page is written in, as a reader's larger letters would have it.
  await page.evaluate(() => document.documentElement.style.setProperty("--ke-size-secondary", "20px"));
  const whenOn = await where(page);
  expect(whenOn.width).toBe(320);
  expect([whenOn.lines, whenOn.slot], "the sentence for on, at 20 px in 288 px: two lines, and the line is as high").toEqual([2, 2]);
  await shot(page, info, "qa-111-larger-letters-zh-on");

  // Off: the shorter sentence is shown, on one line, in a line that is still two lines high; nothing has moved.
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".notify-account")).toHaveText(ACCOUNT_OFF[lang]);
  const pressed = await where(page);
  expect([pressed.lines, pressed.slot], "the sentence for off takes one line, and the line keeps the room of two").toEqual([1, 2]);
  expect(pressed.still, "turning the switch off moved something").toEqual(whenOn.still);
  await expect(page.locator(".said")).toHaveText(TURNED.off[lang]);
  await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
  const whenOff = await where(page);
  expect(whenOff.still, "with the switch off something is not where it was with the switch on").toEqual(whenOn.still);
  console.log(`QA #111 ${info.project.name} ${lang} ${whenOn.width} px wide, small letters at 20 px, switch on: ${told(whenOn)}; off: ${told(whenOff)}`);
  await shot(page, info, "qa-111-larger-letters-zh-off");

  // And on again: where it was.
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("notify-scope")).toHaveText(SCOPE[lang]);
  expect((await where(page)).still, "turning the switch on again moved something").toEqual(whenOn.still);
});

for (const lang of ["en", "zh"] as const) {
  test(`QA #111: a browser without notifications is told so once, under This device, on one screen with the switch (${lang})`, async ({ page, request }, info) => {
    await pickLang(page, lang);
    await simulate(page, "unsupported");
    await signIn(page, "/assistants/notify");
    await expect(page.getByTestId("notify-state")).toHaveText(NONE[lang]);
    await expect(page.getByText(NONE[lang])).toHaveCount(1);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    await expect(page.getByTestId("notify-more")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: lang === "en" ? "Notifications" : "通知" })).toHaveAttribute("aria-checked", "true");
    expect((await state(request)).settings.notify).toBe(true);
    const place = await nextToSwitch(page);
    console.log(`QA #111 ${info.project.name} ${lang} not supported: ${JSON.stringify(place)}`);
    expect(place.scrolled).toBe(0);
    expect(place.switchEnds).toBeLessThanOrEqual(place.screen);
    expect(place.sentenceEnds).toBeLessThanOrEqual(place.screen);
    expect(place.between).toEqual([SCOPE[lang], THIS[lang]]);
    await shot(page, info, `qa-111-not-supported-${lang}`);
  });
}

test("QA #111: a browser that has not been asked, or allows them, has no line of its own under the switch either", async ({ page }) => {
  await pickLang(page, "en");
  await simulate(page, "default");
  await signIn(page, "/assistants/notify");

  // Not asked yet / allowed: the device sentence under the switch is not there (the device's own part below still speaks).
  for (const permission of ["default", "granted"] as const) {
    const fresh = await page.context().newPage();
    await pickLang(fresh, "en");
    await simulate(fresh, permission);
    await fresh.goto("/assistants/notify");
    await expect(fresh.getByTestId("notify-state")).toBeVisible();
    await expect(fresh.getByTestId("notify-scope")).toHaveText(SCOPE.en);
    await expect(fresh.getByTestId("notify-here")).toHaveCount(0);
    await fresh.close();
  }
});
