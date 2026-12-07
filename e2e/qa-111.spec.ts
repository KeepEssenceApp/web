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
//    heading of the part it is in.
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

/** What the switch's row says beside the switch's name while the switch is on. Off, the row says nothing more (below). */
const SCOPE = { en: "On for your account (all your devices).", zh: "账户里开着，对你所有设备生效。" };
/**
 * With the switch off the row used to say "Off for your account (all your devices)." and the line under the switch said
 * that nothing is sent to any device: the account's being off twice. Since 2026-12-07 (user experience) the row says
 * nothing then, and the line under the switch says it once.
 */
const SCOPE_OFF_GONE = { en: "Off for your account", zh: "账户里关着" };
const ACCOUNT_OFF = { en: "Notifications are off; nothing is sent to any device.", zh: "通知关着，所有设备都不发。" };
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
    expect(place.between).toEqual([THIS[lang]]);
    await shot(page, info, `qa-111-not-allowed-${lang}`);

    // Turning the account's switch off is the account's doing; this device's sentence is as true as before.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    // Off: the switch's row says its name and nothing more; that the account's notifications are off is said once on
    // the page, by the line under the switch.
    await expect(scope).toHaveCount(0);
    await expect(page.getByText(SCOPE_OFF_GONE[lang])).toHaveCount(0);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(1);
    await expect(here).toHaveText(off);
    await expect(then).toHaveText([after]);
    await expect(page.getByTestId("notify-here")).toHaveCount(0);
    expect((await state(request)).settings.notify).toBe(false);
    // With the account's switch off, the line that says so is the account's and comes first; the device's follows.
    // The sentence about "turned off" that came up at the press has gone before the picture is taken.
    await expect(page.locator(".said")).toHaveCount(0, { timeout: 8000 });
    const offPlace = await nextToSwitch(page);
    console.log(`QA #111 ${info.project.name} ${lang} not allowed, switch off: ${JSON.stringify(offPlace)}`);
    expect(offPlace.between).toEqual([ACCOUNT_OFF[lang], THIS[lang]]);
    expect(offPlace.scrolled).toBe(0);
    expect(offPlace.sentenceEnds).toBeLessThanOrEqual(offPlace.screen);
    // What turning the switch moves: how high its row is, where the switch itself is, and where the device's part
    // begins. Logged for user experience, who looks at the two pictures; not held to a number here.
    console.log(`QA #111 ${info.project.name} ${lang} switch on → off: row ${place.rowHeight} → ${offPlace.rowHeight} px high, the switch's top ${place.switchTop} → ${offPlace.switchTop} px, the heading of the device's part begins at ${place.headingTop} → ${offPlace.headingTop} px`);
    await shot(page, info, `qa-111-not-allowed-switch-off-${lang}`);
    // And on again: still nothing about the browser touched the account, and the row says whose switch it is again.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(scope).toHaveText(SCOPE[lang]);
    await expect(page.getByText(ACCOUNT_OFF[lang])).toHaveCount(0);
    expect((await state(request)).settings.notify).toBe(true);
    // Nothing asked the browser.
    expect(await page.evaluate(() => (window as unknown as { asks: number }).asks)).toBe(0);
  });
}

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
    expect(place.between).toEqual([THIS[lang]]);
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
