// internal-qa#196: installing on an iPhone where what the site published says the shortcut takes its save code by itself
// (`"way": "connect"` in /ios/latest.json). One button on the page: the press makes a device of the account that may
// only save, puts its credential on the clipboard (never drawn), and only then begins the download. Nobody pastes
// anything: once the shortcut is added, a tap on it in the Shortcuts app takes the code and says that it is connected.
// The way to hand it the code again is one small button, "Connect", which copies the code and runs the shortcut by its
// name. What is drawn before any press is in `install-connect-view.spec.ts`. The sentences are read from the
// dictionary and not typed again here. Synthetic data only.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, publishedAs, reset, signIn } from "./helpers";
import { zh } from "../src/i18n/zh";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const RUN = "shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence";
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
    await expect(part.getByTestId("install-connect-lead")).toHaveText(zh["install.connect_stuck"]);
    expect(await part.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid))).toEqual([
      "install-code-file",
      "install-connect-next",
      "install-asks",
      "install-connect-again",
      "install-code-files-app",
    ]);
    // What the phone asks is said once: among the steps now, no longer over the fold.
    await expect(part.getByTestId("install-asks")).toHaveCount(1);
    // The whole of it, top to bottom: the steps, then "it did not say so" with "Connect", then the line for an older one.
    const tops = async (ids: string[]) => Promise.all(ids.map(async (id) => (await part.getByTestId(id).boundingBox())!.y));
    const order = await tops(["install-main", "install-code-file", "install-connect-next", "install-asks", "install-connect-again", "install-code-files-app", "install-connect-lead", "install-connect-run", "install-have-it"]);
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

    // "Connect": a link to the address that runs the shortcut by its name, with nothing handed to it. Pressed after
    // something else was copied, the same code is on the clipboard again, and no further device was made.
    const run = part.getByTestId("install-connect-run");
    await expect(run).toHaveText(zh["install.connect_run"]);
    await expect(run).toHaveAttribute("href", RUN);
    expect(await ran(page)).toEqual([]);
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await run.click();
    await expect(part.getByTestId("install-connect-sent")).toHaveText(zh["install.connect_run_sent"]);
    await expect.poll(() => clipboard(page)).toBe(code);
    expect(await ran(page)).toEqual([RUN]);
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
    ]);
    await shot(page, "connect-2-card-added", card);
  });

  test("a phone that has it, told by the shortcut that it is not connected: \"Connect\" in the fold makes a code (this page holds none), copies it, and only then opens the address that runs the shortcut", async ({ page }) => {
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
    await expect.poll(() => ran(page)).toEqual([RUN]);
    expect((await shortcuts(page)).length).toBe(before + 1);
    expect(await page.content()).not.toContain(code);
    // Pressed again: the same code, the address once more, no further device.
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await part.getByTestId("install-reconnect-run").click();
    await expect.poll(() => clipboard(page)).toBe(code);
    await expect.poll(() => ran(page)).toEqual([RUN, RUN]);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("\"Connect\" in a browser that will not take the code so long after the press: the shortcut is not run, the page says to press once more; that press copies the code and runs it", async ({ page }) => {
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
    await expect.poll(() => ran(page)).toEqual([RUN]);
    expect(await clipboard(page)).toMatch(CODE);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("\"Connect\" and the core refuses: the core's sentence, or to press \"Connect\" again; the shortcut is not run", async ({ page }) => {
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
});
