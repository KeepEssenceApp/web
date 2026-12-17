// internal-qa#196: installing on an iPhone where what the site published says the shortcut is given a save code when it
// is added (`"way": "paste"` in /ios/latest.json). The signed-in owner gets the code on the install page itself, in the
// browser they are in: one button copies it (a new device of the account that may only save; its credential goes to the
// clipboard and is never drawn), and only then is there a button that adds the shortcut. Someone not signed in signs in
// on that page and is at the same step. Nothing sends them to another browser or another page. The wording was
// set by user experience (web#289 c7671470051); the sentences are read from the dictionary and not typed again here.
// Synthetic data only.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, publishedAs, reset, signIn } from "./helpers";
import { zh } from "../src/i18n/zh";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const section = (page: Page) => page.getByTestId("install-section");
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
/** The account's shortcuts, as its list of devices has them. */
const shortcuts = async (page: Page) => {
  const res = await page.request.get("/v1/devices", { headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
  return ((await res.json()).devices as { name: string; client?: string; tier: string }[]).filter((d) => d.client === "shortcut");
};
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await section(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test.describe("on an iPhone, the site says `way: paste`", () => {
  test.use({ userAgent: IPHONE, permissions: ["clipboard-read", "clipboard-write"] });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone's screen");
    await publishedAs(page, { way: "paste" });
  });

  test("Account's part: first only \"copy the save code\"; pressed, a save-only device is made and its credential is on the clipboard and nowhere on the page; then the button that adds the shortcut, on the same page", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-code-pitch")).toHaveText(zh["install.code_pitch"]);
    const copy = part.getByTestId("install-code-copy");
    await expect(copy).toHaveText(zh["install.code_copy"]);
    // Nothing adds the shortcut yet: no button, no link to the file or to Apple's page.
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.locator("a[href$='.shortcut'], a[href*='icloud.com']")).toHaveCount(0);
    const before = await shortcuts(page);
    await shot(page, "paste-1-copy");

    await copy.click();
    await expect(part.getByTestId("install-code-copied")).toHaveText(zh["install.code_copied"]);
    const code = await clipboard(page);
    // Exactly what the shortcut takes (KE coder@ms): `kd_` and 32 to 64 letters, digits, `_`, `-`; nothing before or after it.
    expect(code).toMatch(/^kd_[A-Za-z0-9_-]{32,64}$/);
    // Not this browser's own credential, and a device that may only save.
    expect(code).not.toBe(await credentialOf(page));
    // (What device the code is of is asked at the end: asking with the code is the device being used, which is what
    // this part takes for the shortcut having saved.)
    expect((await shortcuts(page)).length).toBe(before.length + 1);
    // Never drawn, never kept in the browser's storage, never in the address.
    expect(await page.content()).not.toContain(code);
    expect(await page.evaluate((c) => JSON.stringify({ ...localStorage }).includes(c) || JSON.stringify({ ...sessionStorage }).includes(c) || location.href.includes(c), code)).toBe(false);

    const add = part.getByTestId("install-main");
    await expect(add).toHaveText(zh["install.code_add"]);
    await expect(add).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
    await expect(part.getByTestId("install-code-paste")).toHaveText(zh["install.code_paste_hint"]);
    // Where the file is, is said once there is a file: not before the press.
    await expect(part.getByTestId("install-code-file")).toHaveCount(0);
    // Still the page they were on (Account is under this address for a device that manages).
    expect(new URL(page.url()).pathname).toBe("/assistants/account");
    // In Safari, no word that sends them to another browser.
    await expect(part).not.toContainText("Safari");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "paste-2-copied");

    // Copied again: the same code, and no further device.
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await part.getByTestId("install-code-again").click();
    await expect.poll(() => clipboard(page)).toBe(code);
    expect((await shortcuts(page)).length).toBe(before.length + 1);

    // Adding: the file comes down, and the press is kept on the device as for any install.
    await Promise.all([page.waitForEvent("download"), add.click()]);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
    // The press left them on this page with a file: the page says where it is and what to tap, then (as before) what
    // the Shortcuts app asks. The button and the way to copy again stay.
    await expect(part.getByTestId("install-code-file")).toHaveText(zh["install.help_tap_only"]);
    await expect(part.getByTestId("install-code-files-app")).toHaveText(zh["install.code_files_app"].replace("{name}", NAME));
    expect(await part.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid))).toEqual(["install-code-copied", "install-code-file", "install-code-files-app", "install-code-paste"]);
    await expect(part.getByTestId("install-main")).toBeVisible();
    await expect(part.getByTestId("install-code-again")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "paste-3-added");

    // The code is the credential of a device that may only save, named as the shortcut's.
    const me = await (await page.request.get("/v1/devices/me", { headers: { Authorization: `Bearer ${code}` } })).json();
    expect(me.device.tier).toBe("save");
    expect(me.device.client).toBe("shortcut");
    expect(me.device.name).toBe(zh["install.code_device"]);
  });

  test("the site names Apple's share link: the button opens it, and nothing is said of a downloaded file", async ({ page }) => {
    await page.unroute("**/ios/latest.json");
    await publishedAs(page, { way: "paste", icloud: "https://www.icloud.com/shortcuts/abc123" });
    await page.route("https://www.icloud.com/**", (route) => route.fulfill({ status: 204, body: "" }));
    await signIn(page, "/account");
    const part = section(page);
    await part.getByTestId("install-code-copy").click();
    const add = part.getByTestId("install-main");
    await expect(add).toHaveAttribute("href", "https://www.icloud.com/shortcuts/abc123");
    await add.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
    await add.click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
    await expect(part.getByTestId("install-code-paste")).toBeVisible();
    await expect(part.getByTestId("install-code-file")).toHaveCount(0);
  });

  test("the late card on Today, \"can't install it?\" opened: the code copied and the button that adds pressed in the fold; the card drawn after that press has its two steps in view as they stood, the code copied and the button that adds, with where the file is, not the first step over again", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    // The second step is drawn only where the browser can open the system's Share sheet, which its button needs
    // (web#417), as an iPhone's Safari can; the browser here has none, so one stands in for it.
    await page.addInitScript(() => Object.defineProperty(navigator, "share", { configurable: true, value: async () => undefined }));
    await page.clock.install();
    await signIn(page);
    await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await page.reload();
    const card = page.getByTestId("install-card");
    await expect(card).toHaveAttribute("data-step", "try");
    await page.clock.runFor(70000);
    await expect(card.getByTestId("install-late")).toHaveText(zh["install.next"]);
    await card.locator("summary").click();
    await expect(card.getByTestId("install-again")).toHaveText(zh["install.again"]);
    const before = (await shortcuts(page)).length;
    await card.getByTestId("install-code-copy").click();
    await expect(card.getByTestId("install-code-copied")).toBeVisible();
    const code = await clipboard(page);
    expect(code).toMatch(/^kd_[A-Za-z0-9_-]{32,64}$/);
    const small = card.getByTestId("install-main");
    await expect(small).not.toHaveClass(/install-button/);
    // Where the file is, is said once there is a file: not before the press.
    await expect(card.getByTestId("install-code-file")).toHaveCount(0);

    const [download] = await Promise.all([page.waitForEvent("download"), small.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(card.getByTestId("install-late")).toHaveCount(0);
    await expect(card).toHaveAttribute("data-step", "install");
    await expect(card.getByTestId("install-next")).toHaveText(zh["install.next"]);
    // The steps in view are that press's: no "copy the save code" to press over again.
    await expect(card.getByTestId("install-code")).toHaveCount(1);
    await expect(card.getByTestId("install-code")).toHaveAttribute("data-phase", "copied");
    await expect(card.getByTestId("install-code-copy")).toHaveCount(0);
    const main = card.getByTestId("install-main");
    await expect(main).toHaveText(zh["install.code_add"]);
    await expect(main).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
    await expect(main).toHaveClass(/install-button/);
    await expect(card.getByTestId("install-code-file")).toHaveText(zh["install.help_tap_only"]);
    await expect(card.getByTestId("install-code-files-app")).toHaveText(zh["install.code_files_app"].replace("{name}", NAME));
    expect(await card.locator("[data-testid=install-code] p").evaluateAll((ps) => ps.map((p) => (p as HTMLElement).dataset.testid))).toEqual(["install-code-copied", "install-code-file", "install-code-files-app", "install-code-paste"]);
    // The fold under them is a new one, shut, and installing again is no longer a line of it.
    await expect(card.getByTestId("install-help")).not.toHaveAttribute("open", "");
    await expect(card.getByTestId("install-again")).toHaveCount(0);
    expect(await clipboard(page)).toBe(code);
    expect(await page.content()).not.toContain(code);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paste-late-fold-pressed.png`, fullPage: true });
    // Copied again from there: the same code, and no further device.
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await card.getByTestId("install-code-again").click();
    await expect.poll(() => clipboard(page)).toBe(code);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("not signed in: they sign in on that page and are at the same step, at the same address", async ({ page }) => {
    await page.goto("/account");
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.getByTestId("install-code-copy")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/account");
    await signIn(page, "/account");
    // Account, where they were going (under this address for a device that manages), and not Today. The address
    // changes once the page knows the device manages, a moment after the code field has gone: waited for.
    await expect.poll(() => new URL(page.url()).pathname).toBe("/assistants/account");
    await expect(section(page).getByTestId("install-code-copy")).toBeVisible();
    await section(page).getByTestId("install-code-copy").click();
    await expect(section(page).getByTestId("install-main")).toBeVisible();
    expect(await clipboard(page)).toMatch(/^kd_/);
  });

  test("the core refuses (too many): the page says so in the core's sentence, the button is there to press again, and nothing adds the shortcut", async ({ page }) => {
    await signIn(page, "/account");
    let refuse = true;
    await page.route("**/v1/device-codes/*/approve", (route) =>
      refuse ? route.fulfill({ status: 429, json: { error: { code: "rate_limited", message: "操作太频繁，请稍后再试。" } } }) : route.continue(),
    );
    const part = section(page);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-failed")).toHaveText("操作太频繁，请稍后再试。");
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.getByTestId("install-code-copy")).toBeEnabled();
    // Still signed in: a refusal on the code is not this device signed out.
    expect(await credentialOf(page)).toMatch(/^kd_/);
    refuse = false;
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-copied")).toBeVisible();
  });

  test("the core gives no sentence (a 5xx): the page says to press the same button again, not to try later; pressed again, the code is copied", async ({ page }) => {
    await signIn(page, "/account");
    let down = true;
    await page.route("**/v1/device-codes/*/approve", (route) => (down ? route.fulfill({ status: 503, body: "" }) : route.continue()));
    const part = section(page);
    await expect(part.getByTestId("install-have-it")).toHaveText(zh["install.code_have_it"]);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-failed")).toHaveText(zh["install.code_failed"]);
    await expect(part.getByTestId("install-code-copy")).toBeEnabled();
    down = false;
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-copied")).toBeVisible();
  });

  test("a browser that will not take the code so long after the press: the code is held, one more press of the same button copies it, and only one device was made", async ({ page }) => {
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
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-held")).toHaveText(zh["install.code_retap"]);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await shot(page, "paste-held");
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-copied")).toBeVisible();
    expect(await clipboard(page)).toMatch(/^kd_/);
    expect((await shortcuts(page)).length).toBe(before + 1);
  });

  test("the card on Today: the same two steps", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await signIn(page);
    const card = page.getByTestId("install-card");
    await expect(card.getByTestId("install-code-copy")).toBeVisible();
    await expect(card.getByTestId("install-main")).toHaveCount(0);
    await card.getByTestId("install-code-copy").click();
    await expect(card.getByTestId("install-main")).toHaveText(zh["install.code_add"]);
    expect(await clipboard(page)).toMatch(/^kd_/);
  });

  test("a phone that saved with an older shortcut (seen before this one was out): the two steps are in view, not in a fold, with the line that says to delete the old one first", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-code-pitch")).toHaveText(zh["install.code_pitch"]);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    await expect(part.getByTestId("install-code-copy")).toBeVisible();
    await expect(part.getByTestId("install-have-it")).toHaveText(zh["install.code_have_it"]);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-main")).toBeVisible();
  });

  test("a phone that has seen the shortcut given a save code work: no button; installing again is inside the fold, and it too starts with the save code", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.saved", "1");
      localStorage.setItem("ke.install.saved.code", "1");
    });
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-ready")).toBeVisible();
    await expect(part.getByTestId("install-code-copy")).toBeHidden();
    await part.locator("summary").click();
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-main")).toBeVisible();
  });
  test("Account's part sees for itself that the new one is on the phone: after the button that adds it was pressed, once a shortcut of the account has been used and the page is in front again, it says this phone has it, with the two steps in a closed fold", async ({ page }) => {
    for (const older of [false, true]) {
      await page.evaluate(() => localStorage.clear()).catch(() => {});
      await signIn(page, "/account");
      if (older) {
        await page.evaluate(() => localStorage.setItem("ke.install.saved", "1"));
        await page.reload();
      }
      const part = section(page);
      await part.getByTestId("install-code-copy").click();
      await expect(part.getByTestId("install-code-copied")).toBeVisible();
      const code = await clipboard(page);
      await page.evaluate(() => document.addEventListener("click", (e) => (e.target as Element).closest?.("a[download], a[href*='icloud.com']") && e.preventDefault(), true));
      await part.getByTestId("install-main").click();
      // Back in front with nothing used yet: still the steps.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(part.getByTestId("install-ready")).toHaveCount(0);
      // The shortcut saves with its code; the owner comes back to the page.
      const saved = await page.request.post("/v1/items", { headers: { Authorization: `Bearer ${code}`, "Idempotency-Key": `acc-${older}-${Date.now()}` }, data: { kind: "link", url: `https://example.com/account-has-${older}`, entry: "shortcut" } });
      expect(saved.ok()).toBe(true);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(part.getByTestId("install-ready")).toBeVisible();
      await expect(part.getByTestId("install-code-copy")).toBeHidden();
      await expect(part.locator("details")).not.toHaveAttribute("open", "");
      expect(await page.evaluate(() => [localStorage.getItem("ke.install.saved"), localStorage.getItem("ke.install.saved.code")])).toEqual(["1", "1"]);
      // And it stays so on a page loaded anew.
      await page.reload();
      await expect(section(page).getByTestId("install-ready")).toBeVisible();
      await shot(page, `paste-account-has-${older ? "older" : "new"}`);
    }
  });

  // web#297: the part goes by the device the code belongs to, whose id this browser keeps, not by half an hour from the press.
  const stop = (page: Page) => page.evaluate(() => document.addEventListener("click", (e) => (e.target as Element).closest?.("a[download], a[href*='icloud.com']") && e.preventDefault(), true));
  const front = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const saveWith = (page: Page, code: string, tag: string) =>
    page.request.post("/v1/items", { headers: { Authorization: `Bearer ${code}`, "Idempotency-Key": `w297-${tag}-${Date.now()}` }, data: { kind: "link", url: `https://example.com/w297-${tag}`, entry: "shortcut" } });

  test("the first save with the code comes more than half an hour after the button that adds the shortcut was pressed: back in front, Account's part says this phone has it, with the two steps in a closed fold; also on a page loaded anew in between", async ({ page }) => {
    for (const reloaded of [false, true]) {
      await page.evaluate(() => localStorage.clear()).catch(() => {});
      await signIn(page, "/account");
      const part = section(page);
      await part.getByTestId("install-code-copy").click();
      await expect(part.getByTestId("install-code-copied")).toBeVisible();
      const code = await clipboard(page);
      await stop(page);
      await part.getByTestId("install-main").click();
      // What is kept of the code is the id of its device: not the code, anywhere in what the browser keeps.
      const mine = (await shortcuts(page) as { id?: string }[]).map((d) => d.id);
      const keptIds: string[] = JSON.parse((await page.evaluate(() => localStorage.getItem("ke.install.code.devices")))!).map((e: string[]) => e[1]);
      expect(keptIds.length).toBe(1);
      expect(mine).toContain(keptIds[0]);
      expect(await page.evaluate((c) => Object.values({ ...localStorage, ...sessionStorage }).some((v) => String(v).includes(c)), code)).toBe(false);
      // The press was 45 minutes ago: it no longer counts.
      await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date(Date.now() - 45 * 60 * 1000).toISOString()));
      if (reloaded) await page.reload();
      // In front with nothing saved yet: still the two steps, not "installed".
      await front(page);
      await expect(section(page).locator('[data-testid="install-code-copy"], [data-testid="install-main"]').first()).toBeVisible();
      await expect(section(page).getByTestId("install-ready")).toHaveCount(0);
      // The first save with the code; the owner comes back to the page.
      expect((await saveWith(page, code, `late-${reloaded}`)).ok()).toBe(true);
      await front(page);
      await expect(section(page).getByTestId("install-ready")).toBeVisible();
      await expect(section(page).getByTestId("install-code-copy")).toBeHidden();
      await expect(section(page).locator("details")).not.toHaveAttribute("open", "");
      expect(await page.evaluate(() => [localStorage.getItem("ke.install.saved"), localStorage.getItem("ke.install.saved.code")])).toEqual(["1", "1"]);
      await shot(page, `paste-account-late-${reloaded ? "reloaded" : "same-page"}`);
    }
  });

  test("another phone of the same account saves with its own shortcut straight after the press here: this phone is not taken to have it; its own code used, it is", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-copied")).toBeVisible();
    const code = await clipboard(page);
    await stop(page);
    await part.getByTestId("install-main").click();
    // The other phone's shortcut is a device of the account too, used now.
    expect((await page.request.post("/__test/last-save", { data: { device_id: "dev_other_phone", name: "另一台 iPhone", last_save: null } })).ok()).toBe(true);
    expect((await shortcuts(page)).length).toBe(2);
    const asked = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/devices" && r.request().method() === "GET");
    await front(page);
    await asked;
    await page.waitForTimeout(300);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    await expect(part.getByTestId("install-main")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ke.install.saved.code"))).toBeNull();
    // This phone's own.
    expect((await saveWith(page, code, "own")).ok()).toBe(true);
    await front(page);
    await expect(part.getByTestId("install-ready")).toBeVisible();
  });

  test("a browser that keeps no device of a code (the code was got elsewhere on this phone): the press is gone by, as before", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    await part.getByTestId("install-code-copy").click();
    await expect(part.getByTestId("install-code-copied")).toBeVisible();
    const code = await clipboard(page);
    await page.evaluate(() => localStorage.removeItem("ke.install.code.devices"));
    await stop(page);
    await part.getByTestId("install-main").click();
    await front(page);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    expect((await saveWith(page, code, "press")).ok()).toBe(true);
    await front(page);
    await expect(part.getByTestId("install-ready")).toBeVisible();
  });
});

const CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
test.describe("on an iPhone in Chrome, the site says `way: paste`", () => {
  test.use({ userAgent: CHROME, permissions: ["clipboard-read", "clipboard-write"] });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone's screen");
    await publishedAs(page, { way: "paste" });
  });

  test("in the place of the two steps: one sentence and a button that opens this page in Safari, with no code in the address and none made; under it the way out, the address drawn and a button that copies it", async ({ page }) => {
    await signIn(page, "/account?install-entry=on#x");
    const part = section(page);
    const before = (await shortcuts(page)).length;
    await expect(part.getByTestId("install-safari-pitch")).toHaveText(zh["install.safari_pitch"]);
    // Nothing of the two steps, and nothing that adds the shortcut here.
    await expect(part.getByTestId("install-code")).toHaveCount(0);
    await expect(part.getByTestId("install-code-pitch")).toHaveCount(0);
    await expect(part.getByTestId("install-have-it")).toHaveCount(0);
    await expect(part.locator("a[href$='.shortcut'], a[href*='icloud.com']")).toHaveCount(0);
    const here = new URL(page.url());
    const open = part.getByTestId("install-safari-open");
    await expect(open).toHaveText(zh["install.safari_open"]);
    // This page, this step: host and path, and nothing else of the address.
    await expect(open).toHaveAttribute("href", `x-safari-http://${here.host}/assistants/account`);
    await expect(part.getByTestId("install-safari-stuck")).toHaveText(zh["install.safari_stuck"]);
    await expect(part.getByTestId("install-safari-address")).toHaveText(`http://${here.host}/assistants/account`);
    await expect(part.getByTestId("install-safari-copied")).toHaveCount(0);
    await part.getByTestId("install-safari-copy").click();
    await expect(part.getByTestId("install-safari-copied")).toHaveText(zh["install.safari_copied"]);
    expect(await clipboard(page)).toBe(`http://${here.host}/assistants/account`);
    // No device was made for a code nobody could use.
    expect((await shortcuts(page)).length).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "paste-other-browser");
  });

  test("the card on Today, and the fold of a phone that has it: the same way to Safari, no step", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await signIn(page);
    const card = page.getByTestId("install-card");
    await expect(card.getByTestId("install-safari-open")).toBeVisible();
    await expect(card.getByTestId("install-code-copy")).toHaveCount(0);
  });
});

test.describe("on an iPhone, the site says nothing of `way`", () => {
  test.use({ userAgent: IPHONE });
  test("no save code: the button installs at once, as before", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone's screen");
    await publishedAs(page);
    await signIn(page, "/account");
    await expect(section(page).getByTestId("install-main")).toBeVisible();
    await expect(section(page).getByTestId("install-code")).toHaveCount(0);
  });
});
