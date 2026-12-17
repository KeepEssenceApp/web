// internal-qa#196: installing on an iPhone where what the site published says the shortcut takes its save code by itself
// (`"way": "connect"` in /ios/latest.json). One button on the page: the press makes a device of the account that may
// only save, puts its credential on the clipboard (never drawn), and only then begins the download. Nobody pastes
// anything: once the shortcut is added, running it once in the Shortcuts app takes the code and says, in a box, that it
// is connected. What to tap there is said for both systems: the mark in the card's corner where there is one (iOS 27.0,
// where a tap on the card opens the shortcut), else the card; and a line for someone who opened it.
// The way to hand it the code again is one small button, "Connect", which copies the code and opens the Shortcuts
// app, where its owner runs the shortcut from its card: by no name, the card may be named otherwise than the file
// was published (a second download gets a number; internal-qa#196 c7787813767). What is drawn before any press is
// in `install-connect-view.spec.ts`. The sentences are read from the dictionary and not typed again here, but for
// one: what to tap in the Shortcuts app (`RUN_THEN`). Synthetic data only.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, publishedAs, reset, signIn } from "./helpers";
import { zh } from "../src/i18n/zh";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
/**
 * What to tap once "Connect" has opened the Shortcuts app (`install.connect_run_then`), typed here in full: user
 * experience's settled sentence (web#417, 2026-12-17: the draft, and after it the sentence about several cards), with
 * the name put in as the page puts it in. It is NOT read from the dictionary: a sentence compared with the dictionary
 * it came from is still equal to it once words are taken out of the dictionary, and with the last sentence deleted
 * there every case in a browser passed (web#435). Whoever changes these words changes them here too.
 */
const RUN_THEN = "「快捷指令」打开后，找到名字以「{name}」开头的那一条（后面可能带个数字），点它右上角的 \u25B6\uFE0E；没有 \u25B6\uFE0E 就点它本身。有好几条，就点数字最大的那一条。".replace("{name}", NAME);
const APP = "shortcuts://";
const CODE = /^kd_[A-Za-z0-9_-]{32,64}$/;
const section = (page: Page) => page.getByTestId("install-section");
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
/** The account's shortcuts, as its list of devices has them. */
const shortcuts = async (page: Page) => {
  const res = await page.request.get("/v1/devices", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  return ((await res.json()).devices as { name: string; client?: string; tier: string }[]).filter((d) => d.client === "shortcut");
};
/**
 * This browser has no Shortcuts app. Every time the page sets out for an address of that app's, by a press on a link or
 * by itself, the address is written down (`ran`) and the page stays where it is.
 */
const noShortcutsApp = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { ran: string[]; navigation?: EventTarget };
    w.ran = [];
    w.navigation?.addEventListener("navigate", (e) => {
      const to = (e as unknown as { destination: { url: string } }).destination.url;
      if (!to.startsWith("shortcuts:")) return;
      w.ran.push(to);
      e.preventDefault();
    });
  });
const ran = (page: Page) => page.evaluate(() => (window as unknown as { ran: string[] }).ran);
const shot = async (page: Page, name: string, part = section(page)) => {
  if (!process.env.SHOTS) return;
  await part.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test.describe("on an iPhone, the site says `way: connect`", () => {
  test.use({ userAgent: IPHONE, permissions: ["clipboard-read", "clipboard-write"] });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone's screen");
    await publishedAs(page, { way: "connect" });
    await noShortcutsApp(page);
  });

  test("Account's part: one press makes a save-only device, puts its credential on the clipboard and nowhere on the page, and the download begins by itself; then what to tap, and the way to hand the code over again", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    const add = part.getByTestId("install-connect-add");
    await expect(add).toHaveText(zh["install.code_add"]);
    const before = await shortcuts(page);
    // Before the press, what the phone asks is the last small line over the fold.
    await expect(part.getByTestId("install-asks")).toHaveText(zh["install.connect_asks"]);
    expect(await part.locator("[data-testid=install-code] [data-testid=install-asks]").count()).toBe(0);

    // One press: the file comes down without a second one.
    await Promise.all([page.waitForEvent("download"), add.click()]);
    const code = await clipboard(page);
    expect(code).toMatch(CODE);
    expect(code).not.toBe(await credentialOf(page));
    expect((await shortcuts(page)).length).toBe(before.length + 1);
    // Never drawn, never kept in the browser's storage, never in the address.
    expect(await page.content()).not.toContain(code);
    expect(await page.evaluate((c) => JSON.stringify({ ...localStorage }).includes(c) || JSON.stringify({ ...sessionStorage }).includes(c) || location.href.includes(c), code)).toBe(false);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);

    // From then on the button is the link that downloads the file. Under it, first what to do, in the order it is
    // done: where the file is and what to choose there, what to tap once it is added, what the phone asks on the way.
    // Then what to do when something did not happen: the download did not begin, there is no download arrow; and,
    // right under the steps, the shortcut did not say that it is connected, with the way to hand the code over again.
    const main = part.getByTestId("install-main");
    await expect(main).toHaveText(zh["install.code_add"]);
    await expect(main).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
    await expect(part.getByTestId("install-connect-add")).toHaveCount(0);
    await expect(part.getByTestId("install-code-file")).toHaveText(zh["install.connect_file"]);
    await expect(part.getByTestId("install-connect-next")).toHaveText(zh["install.connect_next"].replace("{name}", NAME));
    await expect(part.getByTestId("install-asks")).toHaveText(zh["install.connect_asks"]);
    await expect(part.getByTestId("install-connect-again")).toHaveText(zh["install.connect_again"]);
    await expect(part.getByTestId("install-code-files-app")).toHaveText(zh["install.code_files_app"].replace("{name}", NAME));
    // And for someone whose tap opened the shortcut: nothing to change there, the way back, what to tap this time.
    await expect(part.getByTestId("install-connect-opened")).toHaveText(zh["install.connect_opened"]);
    // The mark of the button that runs it is a sign of its own in the sentence, twice in each of the two that have it:
    // read out by the button's name, and the sentence on the page is still the dictionary's, character for character.
    for (const id of ["install-connect-next", "install-connect-opened"]) {
      const marks = part.getByTestId(id).locator(".play-mark");
      await expect(marks).toHaveCount(2);
      await expect(marks.first()).toHaveText("\u25B6\uFE0E");
      await expect(marks.first()).toHaveAttribute("role", "img");
      await expect(part.getByTestId(id).getByRole("img", { name: zh["install.play_mark"] })).toHaveCount(2);
    }
    await expect(part.getByTestId("install-connect-lead")).toHaveText(zh["install.connect_stuck"]);
    // Under that line and over the button: what to tap once "Connect" has opened the Shortcuts app.
    await expect(part.getByTestId("install-connect-then")).toHaveText(RUN_THEN);
    await expect(part.getByTestId("install-connect-then").getByRole("img", { name: zh["install.play_mark"] })).toHaveCount(2);
    expect(await part.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid))).toEqual([
      "install-code-file",
      "install-connect-next",
      "install-asks",
      "install-connect-again",
      "install-code-files-app",
      "install-connect-opened",
    ]);
    // What the phone asks is said once: among the steps now, no longer over the fold.
    await expect(part.getByTestId("install-asks")).toHaveCount(1);
    // The whole of it, top to bottom: the steps, then "it did not say so" with "Connect", then the line for an older one.
    const tops = async (ids: string[]) => Promise.all(ids.map(async (id) => (await part.getByTestId(id).boundingBox())!.y));
    const order = await tops(["install-main", "install-code-file", "install-connect-next", "install-asks", "install-connect-again", "install-code-files-app", "install-connect-opened", "install-connect-lead", "install-connect-then", "install-connect-run", "install-have-it"]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
    expect(await part.getByTestId("install-connect-run").count()).toBe(1);
    // Nothing of pasting, of a save code, or of another browser.
    await expect(part.getByTestId("install-code-paste")).toHaveCount(0);
    for (const word of ["Safari", "粘贴", "存入码", "剪贴板"]) await expect(part).not.toContainText(word);
    expect(new URL(page.url()).pathname).toBe("/assistants/account");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "connect-2-added");

    // The link pressed again: the file once more, the same code, no further device.
    await Promise.all([page.waitForEvent("download"), main.click()]);
    expect(await clipboard(page)).toBe(code);
    expect((await shortcuts(page)).length).toBe(before.length + 1);

    // "Connect": a link to the address that opens the Shortcuts app, with no shortcut's name in it and nothing handed
    // over. Pressed after something else was copied, the same code is on the clipboard again, and no further device
    // was made.
    const run = part.getByTestId("install-connect-run");
    await expect(run).toHaveText(zh["install.connect_run"]);
    await expect(run).toHaveAttribute("href", APP);
    expect(await ran(page)).toEqual([]);
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await run.click();
    await expect(part.getByTestId("install-connect-sent")).toHaveText(zh["install.connect_run_sent"]);
    await expect.poll(() => clipboard(page)).toBe(code);
    expect(await ran(page)).toEqual([APP]);
    expect((await shortcuts(page)).length).toBe(before.length + 1);
    await shot(page, "connect-3-run");

    // The code is the credential of a device that may only save, named as the shortcut's.
    const me = await (await page.request.get("/v1/devices/me", { headers: { Authorization: `Bearer ${code}` } })).json();
    expect(me.device.tier).toBe("save");
    expect(me.device.client).toBe("shortcut");
    expect(me.device.name).toBe(zh["install.code_device"]);
  });

  test("the site names Apple's share link: the press copies the code and then goes to that link by itself; nothing is said of a downloaded file", async ({ page }) => {
    await page.unroute("**/ios/latest.json");
    await publishedAs(page, { way: "connect", icloud: "https://www.icloud.com/shortcuts/abc123" });
    const asked: string[] = [];
    await page.route("https://www.icloud.com/**", (route) => {
      asked.push(route.request().url());
      return route.fulfill({ status: 204, body: "" });
    });
    await signIn(page, "/account");
    const part = section(page);
    await part.getByTestId("install-connect-add").click();
    await expect(part.getByTestId("install-main")).toHaveAttribute("href", "https://www.icloud.com/shortcuts/abc123");
    await expect.poll(() => asked).toEqual(["https://www.icloud.com/shortcuts/abc123"]);
    expect(await clipboard(page)).toMatch(CODE);
    await expect(part.getByTestId("install-code-file")).toHaveCount(0);
    await expect(part.getByTestId("install-code-files-app")).toHaveCount(0);
    await expect(part.getByTestId("install-connect-next")).toBeVisible();
    await expect(part.getByTestId("install-asks")).toHaveCount(1);
  });

  test("the core refuses (too many), then gives no sentence (a 5xx): nothing is downloaded and no code is on the clipboard; the page says the core's sentence, or to press the same button again; pressed again, it goes through", async ({ page }) => {
    await signIn(page, "/account");
    await page.evaluate(() => navigator.clipboard.writeText("what was there"));
    let answer: 429 | 503 | null = 429;
    await page.route("**/v1/device-codes/*/approve", (route) =>
      answer === 429 ? route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "操作太频繁，请稍后再试。" } } }) : answer === 503 ? route.fulfill({ status: 503, body: "" }) : route.continue(),
    );
    let downloads = 0;
    page.on("download", () => downloads++);
    const part = section(page);
    for (const [status, says] of [[429, "操作太频繁，请稍后再试。"], [503, zh["install.connect_failed"]]] as const) {
      answer = status;
      await part.getByTestId("install-connect-add").click();
      await expect(part.getByTestId("install-code-failed")).toHaveText(says);
      await expect(part.getByTestId("install-connect-add")).toBeEnabled();
      await expect(part.getByTestId("install-main")).toHaveCount(0);
      expect(await clipboard(page)).not.toMatch(/^kd_/);
    }
    expect(downloads).toBe(0);
    // Still signed in: a refusal on the code is not this device signed out.
    expect(await credentialOf(page)).toMatch(/^kd_/);
    answer = null;
    await Promise.all([page.waitForEvent("download"), part.getByTestId("install-connect-add").click()]);
    expect(await clipboard(page)).toMatch(CODE);
  });

  test("a browser that will not take the code so long after the press: nothing is downloaded yet, the page says to press the same button once more; that press copies the code and begins the download, and only one device was made", async ({ page }) => {
    await page.addInitScript(() => {
      let n = 0;
      const real = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.write = () => Promise.reject(new Error("NotAllowedError"));
      navigator.clipboard.writeText = (text: string) => (n++ === 0 ? Promise.reject(new Error("NotAllowedError")) : real(text));
      document.execCommand = () => false;
    });
    await signIn(page, "/account");
    const part = section(page);
    const before = (await shortcuts(page)).length;
    let downloads = 0;
    page.on("download", () => downloads++);
    await part.getByTestId("install-connect-add").click();
    await expect(part.getByTestId("install-code-held")).toHaveText(zh["install.connect_retap"]);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    expect(downloads).toBe(0);
    await shot(page, "connect-held");
    await Promise.all([page.waitForEvent("download"), part.getByTestId("install-connect-add").click()]);
    await expect(part.getByTestId("install-main")).toBeVisible();
    expect(await clipboard(page)).toMatch(CODE);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("the card on Today: the same one press", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await signIn(page);
    const card = page.getByTestId("install-card");
    await expect(card.getByTestId("install-connect-add")).toBeVisible();
    await expect(card.getByTestId("install-main")).toHaveCount(0);
    await Promise.all([page.waitForEvent("download"), card.getByTestId("install-connect-add").click()]);
    expect(await clipboard(page)).toMatch(CODE);
    // Then, on the card as in Account: where the file is, what to tap, and what the phone asks, in that order, once each.
    await expect(card.getByTestId("install-code-file")).toHaveText(zh["install.connect_file"]);
    await expect(card.getByTestId("install-asks")).toHaveCount(1);
    await expect(card.getByTestId("install-asks")).toHaveText(zh["install.connect_asks"]);
    expect(await card.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid))).toEqual([
      "install-code-file",
      "install-connect-next",
      "install-asks",
      "install-connect-again",
      "install-code-files-app",
      "install-connect-opened",
    ]);
    await shot(page, "connect-2-card-added", card);
  });

  // The card's small steps inside "can't install it?", once a minute went by with nothing seen. A press there starts
  // over, as any press of the button that adds does: the card is drawn anew with its steps in view, and those are the
  // steps of a button that was pressed, not of one nobody pressed (internal-qa#196 c7691524203, point 4).
  const pressedSteps = ["install-code-file", "install-connect-next", "install-asks", "install-connect-again", "install-code-files-app", "install-connect-opened"];
  const stepsOf = (card: Locator) => card.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid));
  /** The card after a press in its fold: the link that downloads, large, and under it where the file is and the rest, once each. */
  const pressedLook = async (card: Locator) => {
    await expect(card.getByTestId("install-late")).toHaveCount(0);
    await expect(card.getByTestId("install-code")).toHaveAttribute("data-phase", "copied");
    await expect(card.getByTestId("install-code")).toHaveCount(1);
    const main = card.getByTestId("install-main");
    await expect(main).toHaveText(zh["install.code_add"]);
    await expect(main).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
    await expect(main).toHaveClass(/install-button/);
    await expect(card.getByTestId("install-connect-add")).toHaveCount(0);
    await expect(card.getByTestId("install-code-file")).toHaveText(zh["install.connect_file"]);
    await expect(card.getByTestId("install-code-files-app")).toHaveText(zh["install.code_files_app"].replace("{name}", NAME));
    expect(await stepsOf(card)).toEqual(pressedSteps);
    await expect(card.getByTestId("install-asks")).toHaveCount(1);
    await expect(card.getByTestId("install-next")).toHaveText(zh["install.connect_waits"]);
    await expect(card.getByTestId("install-connect-lead")).toHaveText(zh["install.connect_stuck"]);
    await expect(card.getByTestId("install-connect-run")).toHaveCount(1);
    // The fold under them is a new one, shut, and installing again is no longer a line of it.
    await expect(card.getByTestId("install-help")).not.toHaveAttribute("open", "");
    await expect(card.getByTestId("install-again")).toHaveCount(0);
  };

  test("the late card on Today, pressed on a page since left: \"can't install it?\" opened and the button that adds pressed in it; the file comes down, the code is on the clipboard, and the card drawn after it is the one whose button was pressed, with where the file is", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await page.clock.install();
    await signIn(page);
    await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await page.reload();
    const card = page.getByTestId("install-card");
    await expect(card.getByTestId("install-next")).toBeVisible();
    await page.clock.runFor(70000);
    await expect(card.getByTestId("install-late")).toHaveText(zh["install.connect_waits"]);
    // In the fold: the line that says whom it is for, and the small button that adds. Shut until asked for.
    const add = card.getByTestId("install-connect-add");
    await expect(add).toBeHidden();
    await card.locator("summary").click();
    await expect(card.getByTestId("install-again")).toHaveText(zh["install.again"]);
    await expect(add).toHaveText(zh["install.code_add"]);
    await expect(add).not.toHaveClass(/install-button/);
    await expect(card.getByTestId("install-main")).toHaveCount(0);
    await expect(card.getByTestId("install-code-file")).toHaveCount(0);
    const before = (await shortcuts(page)).length;
    await page.evaluate(() => navigator.clipboard.writeText("what was there"));
    await shot(page, "connect-late-fold-open", card);

    const [download] = await Promise.all([page.waitForEvent("download"), add.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    const code = await clipboard(page);
    expect(code).toMatch(CODE);
    expect((await shortcuts(page)).length).toBe(before + 1);
    await pressedLook(card);
    await expect(card.locator(".install-title")).toHaveText(zh["install.wait_title"]);
    expect(await page.content()).not.toContain(code);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "connect-late-fold-pressed", card);

    // It stays so: the page comes to the front again, and a few seconds go by.
    await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
    await page.clock.runFor(5000);
    await pressedLook(card);
    // The link pressed again: the file once more, the same code, no further device.
    await Promise.all([page.waitForEvent("download"), card.getByTestId("install-main").click()]);
    expect(await clipboard(page)).toBe(code);
    expect((await shortcuts(page)).length).toBe(before + 1);
    await pressedLook(card);
  });

  test("the same, on the page the first press was made on: the fold's button is one that hands the code over again (something else was copied since), not a link that only downloads; then the card whose button was pressed", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await page.clock.install();
    await signIn(page);
    const card = page.getByTestId("install-card");
    await Promise.all([page.waitForEvent("download"), card.getByTestId("install-connect-add").click()]);
    const code = await clipboard(page);
    expect(code).toMatch(CODE);
    await expect(card.getByTestId("install-code-file")).toBeVisible();
    const before = (await shortcuts(page)).length;
    // Away to the Shortcuts app, where the shortcut emptied the clipboard or something else was copied; then back.
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
    await page.clock.runFor(70000);
    await expect(card.getByTestId("install-late")).toHaveText(zh["install.connect_waits"]);
    await card.locator("summary").click();
    // Not the link of the card before it: a press here is to put the code on the clipboard first.
    await expect(card.getByTestId("install-main")).toHaveCount(0);
    await expect(card.getByTestId("install-code")).toHaveAttribute("data-phase", "idle");
    await expect(card.getByTestId("install-code-file")).toHaveCount(0);
    const add = card.getByTestId("install-connect-add");
    await expect(add).toBeVisible();
    await Promise.all([page.waitForEvent("download"), add.click()]);
    expect(await clipboard(page)).toBe(code);
    expect((await shortcuts(page)).length).toBe(before);
    await pressedLook(card);
  });

  test("the late card where the core refuses the press in the fold: the card stays the late one, with the core's sentence in the fold and the same button; pressed again, it goes through and the card is the pressed one", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await page.clock.install();
    await signIn(page);
    await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await page.reload();
    const card = page.getByTestId("install-card");
    await expect(card.getByTestId("install-next")).toBeVisible();
    await page.clock.runFor(70000);
    await expect(card.getByTestId("install-late")).toBeVisible();
    await card.locator("summary").click();
    let refuse = true;
    await page.route("**/v1/device-codes/*/approve", (route) =>
      refuse ? route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "操作太频繁，请稍后再试。" } } }) : route.continue(),
    );
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.evaluate(() => navigator.clipboard.writeText("what was there"));
    const add = card.getByTestId("install-connect-add");
    await add.click();
    await expect(card.getByTestId("install-code-failed")).toHaveText("操作太频繁，请稍后再试。");
    await expect(card.getByTestId("install-late")).toBeVisible();
    await expect(card.getByTestId("install-help")).toHaveAttribute("open", "");
    await expect(add).toBeEnabled();
    await expect(card.getByTestId("install-main")).toHaveCount(0);
    expect(downloads).toBe(0);
    expect(await clipboard(page)).toBe("what was there");
    refuse = false;
    await Promise.all([page.waitForEvent("download"), add.click()]);
    expect(await clipboard(page)).toMatch(CODE);
    await pressedLook(card);
  });

  test("a phone that has it, told by the shortcut that it is not connected: \"Connect\" in the fold makes a code (this page holds none), copies it, and only then opens the Shortcuts app", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.saved", "1");
      localStorage.setItem("ke.install.saved.code", "1");
    });
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-ready")).toBeVisible();
    await part.locator("summary").click();
    const before = (await shortcuts(page)).length;
    await part.getByTestId("install-reconnect-run").click();
    await expect(part.getByTestId("install-reconnect-sent")).toHaveText(zh["install.connect_run_sent"]);
    const code = await clipboard(page);
    expect(code).toMatch(CODE);
    await expect.poll(() => ran(page)).toEqual([APP]);
    expect((await shortcuts(page)).length).toBe(before + 1);
    expect(await page.content()).not.toContain(code);
    // Pressed again: the same code, the address once more, no further device.
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await part.getByTestId("install-reconnect-run").click();
    await expect.poll(() => clipboard(page)).toBe(code);
    await expect.poll(() => ran(page)).toEqual([APP, APP]);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("\"Connect\" in a browser that will not take the code so long after the press: the Shortcuts app is not opened, the page says to press once more; that press copies the code and opens it", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.saved", "1");
      localStorage.setItem("ke.install.saved.code", "1");
      let n = 0;
      const real = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.write = () => Promise.reject(new Error("NotAllowedError"));
      navigator.clipboard.writeText = (text: string) => (n++ === 0 ? Promise.reject(new Error("NotAllowedError")) : real(text));
      document.execCommand = () => false;
    });
    await signIn(page, "/account");
    const part = section(page);
    await part.locator("summary").click();
    const before = (await shortcuts(page)).length;
    await part.getByTestId("install-reconnect-run").click();
    await expect(part.getByTestId("install-reconnect-held")).toHaveText(zh["install.connect_run_retap"]);
    expect(await ran(page)).toEqual([]);
    await part.getByTestId("install-reconnect-run").click();
    await expect(part.getByTestId("install-reconnect-sent")).toBeVisible();
    await expect.poll(() => ran(page)).toEqual([APP]);
    expect(await clipboard(page)).toMatch(CODE);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("\"Connect\" and the core refuses: the core's sentence, or to press \"Connect\" again; the Shortcuts app is not opened", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.saved", "1");
      localStorage.setItem("ke.install.saved.code", "1");
    });
    await signIn(page, "/account");
    let answer: 429 | 503 = 429;
    await page.route("**/v1/device-codes/*/approve", (route) =>
      answer === 429 ? route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "操作太频繁，请稍后再试。" } } }) : route.fulfill({ status: 503, body: "" }),
    );
    const part = section(page);
    await part.locator("summary").click();
    // (The browser's clipboard is one for all the cases of a run: what an earlier case left is put out of the way.)
    await page.evaluate(() => navigator.clipboard.writeText("what was there"));
    for (const [status, says] of [[429, "操作太频繁，请稍后再试。"], [503, zh["install.connect_run_failed"]]] as const) {
      answer = status;
      await part.getByTestId("install-reconnect-run").click();
      await expect(part.getByTestId("install-reconnect-failed")).toHaveText(says);
      await expect(part.getByTestId("install-reconnect-sent")).toHaveCount(0);
    }
    expect(await ran(page)).toEqual([]);
    expect(await clipboard(page)).not.toMatch(/^kd_/);
  });

  // web#444. The site is asked what it published once more each time the page comes back to the front, also where the
  // file was read. Someone who is installing comes back to this page at every step: from the downloads, from the
  // Shortcuts app. When the site cannot be read at such a moment (the request fails, the answer is not a 200, what
  // comes is not the file), what was read stays and nothing on the page changes (KE v2 cto, 2026-12-17): the steps
  // are where they were, the very elements, and the code that was handed over is still the one on the clipboard. What
  // is drawn where a page has read nothing at all is as it was (install-entry.spec.ts, web#428, web#429).
  /** The page comes back to the front, as it does when the owner returns from another app. */
  const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  /** How often the page asked what the site published, and how many of those askings have ended. */
  const askings = (page: Page) => {
    const n = { asked: 0, ended: 0 };
    const ours = (r: { url(): string }) => new URL(r.url()).pathname === "/ios/latest.json";
    page.on("request", (r) => void (ours(r) && n.asked++));
    page.on("requestfinished", (r) => void (ours(r) && n.ended++));
    page.on("requestfailed", (r) => void (ours(r) && n.ended++));
    return n;
  };
  /** There were `asked` askings, every one has ended, and the page has drawn what came of them. */
  const answered = async (page: Page, n: { asked: number; ended: number }, asked: number) => {
    await expect.poll(() => (n.asked === asked && n.ended === n.asked ? "ended" : `${n.ended} ended of ${n.asked} asked, ${asked} looked for`)).toBe("ended");
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
  };
  /** Every element of a part is given a mark of the case's own, by its place: found there again, it is the very element, not one drawn in its place. */
  const mark = (el: Locator) => el.evaluate((root) => [root, ...root.querySelectorAll("*")].map((e, i) => ((e as unknown as { __was?: number }).__was = i)).length);
  /** How many elements the part has now, and how many of them are the marked ones, each still in its place. */
  const kept = (el: Locator) =>
    el.evaluate((root) => {
      const now = [root, ...root.querySelectorAll("*")];
      return { all: now.length, same: now.filter((e, i) => (e as unknown as { __was?: number }).__was === i).length };
    });
  const NOT_READ = [
    ["the request for it fails", (page: Page) => page.route("**/ios/latest.json", (route) => route.abort("failed"))],
    ["the answer is not 200", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 404, body: "no" }))],
    ["what comes is a page, not the file", (page: Page) => page.route("**/ios/latest.json", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>the page" }))],
  ] as const;
  const PLACES = [
    ["the part in Account", "/account", (page: Page) => section(page)],
    ["the card on Today", "/", (page: Page) => page.getByTestId("install-card")],
  ] as const;

  for (const [where, path, entryOf] of PLACES) {
    test(`halfway through installing (the save code handed over, the file come down), back at the front while the site cannot be read, in each of three ways: ${where} stays at the step it was at, every element the one that was there, nothing says "not read", and the code on the clipboard is the one that was handed over; back once more with the site answering, still so`, async ({ page }) => {
      const n = askings(page);
      await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
      await signIn(page, path);
      const entry = entryOf(page);
      await Promise.all([page.waitForEvent("download"), entry.getByTestId("install-connect-add").click()]);
      // The step after the press: the button is the link that downloads, and under it where the file is and what to tap.
      await expect(entry.getByTestId("install-code")).toHaveAttribute("data-phase", "copied");
      await expect(entry.getByTestId("install-code-file")).toHaveText(zh["install.connect_file"]);
      await expect(entry.getByTestId("install-connect-lead")).toHaveText(zh["install.connect_stuck"]);
      await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
      const code = await clipboard(page);
      expect(code).toMatch(CODE);
      const devices = (await shortcuts(page)).length;
      let asked = n.asked;
      await answered(page, n, asked);
      // The first coming back after the press is where the part may still be drawn anew for the press itself: marked after it.
      await comeBack(page);
      await answered(page, n, ++asked);
      await expect(entry.getByTestId("install-code")).toHaveAttribute("data-phase", "copied");
      const all = await mark(entry);
      const whole = await entry.evaluate((el) => el.innerHTML);
      const still = async () => {
        expect(await kept(entry)).toEqual({ all, same: all });
        expect(await entry.evaluate((el) => el.innerHTML)).toBe(whole);
        await expect(entry.getByTestId("install-code")).toHaveAttribute("data-phase", "copied");
        await expect(entry.getByTestId("install-main")).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
        await expect(entry.getByTestId("install-code-file")).toHaveText(zh["install.connect_file"]);
        // Not the button of someone who has not pressed yet, and nothing of a file that could not be read.
        await expect(entry.getByTestId("install-connect-add")).toHaveCount(0);
        await expect(page.getByTestId("install-unread")).toHaveCount(0);
        await expect(page.getByTestId("install-reading")).toHaveCount(0);
        expect(await entry.getAttribute("data-published")).toBeNull();
      };
      for (const [what, set] of NOT_READ) {
        await page.unroute("**/ios/latest.json");
        await set(page);
        await comeBack(page);
        // A request that itself failed is sent once more at once; an answer of any kind is not asked for a second time.
        await answered(page, n, (asked += what === NOT_READ[0][0] ? 2 : 1));
        await still();
      }
      // The site answers again, with the same file: nothing to change.
      await page.unroute("**/ios/latest.json");
      await publishedAs(page, { way: "connect" });
      await comeBack(page);
      await answered(page, n, ++asked);
      await still();
      // No second device was made on the way, and the code is where it was put.
      expect(await clipboard(page)).toBe(code);
      expect((await shortcuts(page)).length).toBe(devices);
    });
  }
});
