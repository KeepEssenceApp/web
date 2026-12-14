// internal-qa#196: what the install part draws on an iPhone where the published shortcut takes its save code by itself
// (`"way": "connect"` in /ios/latest.json), before anything is pressed. Nothing here presses a button that hands the
// save code over: those cases are in `install-connect.spec.ts`, which a Mac leaves out of its runs. The sentences are
// read from the dictionary and not typed again here. Synthetic data only.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, publishedAs, reset, signIn } from "./helpers";
import { zh } from "../src/i18n/zh";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const RUN = "shortcuts://run-shortcut?name=%E5%AD%98%E5%85%A5%20KeepEssence";
const section = (page: Page) => page.getByTestId("install-section");
const card = (page: Page) => page.getByTestId("install-card");
const named = (key: keyof typeof zh) => zh[key].replace("{name}", NAME);
/** The test ids of what is in a fold, in the order drawn. */
const inFold = (page: Page, part = section(page)) =>
  part.locator("details > .stack > *").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid ?? ""));
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};

test.describe("on an iPhone, the site says `way: connect`: before any press", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "a phone's screen");
    await publishedAs(page, { way: "connect" });
  });

  test("Account's part: one sentence, one button that adds the shortcut, nothing that leads to the file yet, and no word of a code or of pasting; the fold names the one thing that stops it on a phone", async ({ page }) => {
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-code-pitch")).toHaveText(zh["install.connect_pitch"]);
    const add = part.getByTestId("install-connect-add");
    await expect(add).toHaveText(zh["install.code_add"]);
    await expect(add).toBeEnabled();
    // The one large button; nothing adds the shortcut without it: no link to the file or to Apple's page.
    await expect(part.locator(".btn.install-button")).toHaveCount(1);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    await expect(part.getByTestId("install-code-copy")).toHaveCount(0);
    await expect(part.locator("a[href$='.shortcut'], a[href*='icloud.com']")).toHaveCount(0);
    // Under it, small, for someone who has added it and is sent back here by the shortcut: the way to connect, a link
    // that runs the shortcut by its name with nothing handed to it. The one such link.
    await expect(part.getByTestId("install-connect-lead")).toHaveText(zh["install.connect_have"]);
    await expect(part.getByTestId("install-connect-run")).toHaveText(zh["install.connect_run"]);
    await expect(part.getByTestId("install-connect-run")).toHaveAttribute("href", RUN);
    await expect(part.locator("a[href^='shortcuts:']")).toHaveCount(1);
    expect((await add.boundingBox())!.y).toBeLessThan((await part.getByTestId("install-connect-run").boundingBox())!.y);
    await expect(part.getByTestId("install-have-it")).toHaveText(zh["install.code_have_it"]);
    for (const word of ["Safari", "粘贴", "存入码", "剪贴板"]) await expect(part).not.toContainText(word);
    // The fold: shut; in it, first, what an error box after tapping the shortcut most likely is.
    const fold = part.getByTestId("install-help");
    await expect(fold).not.toHaveAttribute("open", "");
    await part.locator("summary").click();
    const drive = part.getByTestId("install-help-drive");
    await expect(drive.locator("h3")).toHaveText(named("install.connect_drive_title"));
    await expect(drive.locator("p")).toHaveText(zh["install.connect_drive"]);
    expect((await inFold(page)).slice(0, 2)).toEqual(["install-help-drive", "install-help-empty"]);
    expect(new URL(page.url()).pathname).toBe("/assistants/account");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "connect-1-first");
  });

  test("the card on Today: the same sentence and the same one button", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await signIn(page);
    await expect(card(page).getByTestId("install-code-pitch")).toHaveText(zh["install.connect_pitch"]);
    await expect(card(page).getByTestId("install-connect-add")).toHaveText(zh["install.code_add"]);
    await expect(card(page).locator(".btn.install-button")).toHaveCount(1);
    await expect(card(page).getByTestId("install-connect-lead")).toHaveText(zh["install.connect_have"]);
    await expect(card(page).getByTestId("install-main")).toHaveCount(0);
    await shot(page, "connect-1-card");
  });

  test("a phone that has it: no button in view; in the fold, first the way to connect again (a link that runs the shortcut by its name, with nothing handed to it), then installing again", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("ke.install.saved", "1");
      localStorage.setItem("ke.install.saved.code", "1");
    });
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-ready")).toBeVisible();
    await expect(part.getByTestId("install-connect-add")).toBeHidden();
    await expect(part.getByTestId("install-reconnect-run")).toBeHidden();
    await part.locator("summary").click();
    await expect(part.getByTestId("install-reconnect-lead")).toHaveText(zh["install.connect_broken"]);
    const run = part.getByTestId("install-reconnect-run");
    await expect(run).toHaveText(zh["install.connect_run"]);
    await expect(run).toHaveAttribute("href", RUN);
    await expect(part.getByTestId("install-reinstall")).toHaveText(named("install.ready_again"));
    await expect(part.getByTestId("install-connect-add")).toHaveText(zh["install.code_add"]);
    expect(await inFold(page)).toEqual(["install-reconnect", "install-reinstall", "install-code", "install-ready-more"]);
    await expect(part.getByTestId("install-main")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "connect-has-it-fold");
  });

  test("a phone that saved with an older shortcut only: the button is in view, not in a fold, with the line that says to delete the old one first", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
    await signIn(page, "/account");
    const part = section(page);
    await expect(part.getByTestId("install-ready")).toHaveCount(0);
    await expect(part.getByTestId("install-code-pitch")).toHaveText(zh["install.connect_pitch"]);
    await expect(part.getByTestId("install-connect-add")).toBeVisible();
    await expect(part.getByTestId("install-have-it")).toHaveText(zh["install.code_have_it"]);
  });

  test("a device that does not manage the account: a sentence in the place of the button, which says nothing of a code; and no way to connect is drawn", async ({ page, request }) => {
    await signIn(page);
    const res = await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${await credentialOf(page)}` } });
    expect(res.ok()).toBe(true);
    await page.goto("/account");
    const part = section(page);
    await expect(part.getByTestId("install-code-no-manage")).toHaveText(zh["install.connect_no_manage"]);
    await expect(part.getByTestId("install-connect-add")).toHaveCount(0);
    await expect(part.locator("a[href^='shortcuts:']")).toHaveCount(0);
    await expect(part).not.toContainText("存入码");
    await shot(page, "connect-no-manage");
  });

  test("the card on Today, pressed on a page since left, then back: no \"save your first one\" step (the shortcut saves nothing before it is connected); a minute on, what to tap next and the way to connect, in the place of the line about running it once more", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
    await page.clock.install();
    await signIn(page);
    await page.evaluate(() => localStorage.setItem("ke.install.pressed", new Date().toISOString()));
    await page.reload();
    await expect(card(page)).toHaveAttribute("data-step", "install");
    await expect(card(page).getByTestId("install-try")).toHaveCount(0);
    await expect(card(page).getByTestId("install-next")).toHaveText(zh["install.connect_waits"]);
    await expect(card(page).getByTestId("install-connect-lead")).toHaveText(zh["install.connect_stuck"]);
    await page.clock.runFor(70000);
    await expect(card(page).getByTestId("install-late")).toHaveText(zh["install.connect_waits"]);
    await expect(card(page).getByTestId("install-late-connect-lead")).toHaveText(zh["install.connect_stuck"]);
    await expect(card(page).getByTestId("install-late-connect-run")).toHaveAttribute("href", RUN);
    await expect(card(page).getByTestId("install-late-carry-on")).toHaveCount(0);
    await expect(card(page).getByTestId("install-late-several")).toBeVisible();
    await expect(card(page).getByTestId("install-try")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await shot(page, "connect-late");
  });
});
