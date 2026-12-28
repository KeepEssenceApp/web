// The way to install on an iPhone, when what the site published says the shortcut saves through the web page
// (`"way": "web"` in /ios/latest.json): it opens `/save` with what was shared and the browser's session saves it. It is
// no device of the account, asks for no approval and keeps nothing on the phone, so the sentences that say what only
// the other kind does are not said. Nor is there a "save your first one" step on the card: its button runs a shortcut
// by the name it was published under, and the one on the phone may be under another (a second download gets a number
// to its name). Everything else of the entry is as in install-entry.spec.ts, where the file has no `way`. Synthetic
// data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { EMAIL, FAKE, credentialOf, loginCode, publishedAs, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const PITCH = "装到分享菜单里，以后看到想留的，点一下就好。";
const NEXT = "在任何 App 里打开分享菜单，选「存入 KeepEssence」。存好后，这一页会告诉你。";
const HAVE_IT = "已经装过了？不用再装，在分享菜单里选「存入 KeepEssence」就行。";
const SEVERAL = "「快捷指令」里有不止一条「存入 KeepEssence」？全部删掉，再装一次，只留一条。";
// The two sentences as they are without `way`.
const ASKS = "装好后第一次存东西，iPhone 会问你几次。有「始终允许」就点它；没有，就点「允许」或「好」。";
const CARRY_ON = "没存进去？打开「快捷指令」，找到「存入 KeepEssence」，点它右上角的 ▶︎（没有 ▶︎ 就点它本身），它会接着存。";
// What is said in place of the first; the second is not said at all.
const ASKS_WEB = "每次存，它会打开 KeepEssence 的网页，在那里存好。要是让你登录，登录一次就行。";
const ASKS_WEB_EN = "Each time you save, it opens the KeepEssence web page and saves there. If it asks you to log in, do that once.";
// The address "save your first one" saves where there is such a step. Here there is none, so an item with it is like any other.
const TRIAL = "https://www.keepessence.app/";
const WAIT_TITLE = "装好后，去存第一条";
const SAVED = "✓ 存好了";
const TRIAL_SAVED = "这是试存的一条";
// web#170: what Account says on a phone that has it, and the one line for installing again inside its fold.
const READY = "这部手机已经装好，不用再装。";
const READY_EN = "This phone has it installed. No need to install it again.";
const REINSTALL = "需要重装？先打开「快捷指令」，把名字以「存入 KeepEssence」开头的都删掉（带数字的也删），再装一次。";
const REINSTALL_EN = "Need to reinstall? First open the Shortcuts app and delete every shortcut whose name starts with “存入 KeepEssence” (the numbered ones too), then install it again.";
/** Something the shortcut is handed in the Share menu. */
const ARTICLE = "https://example.com/installed-says-installed/first";

const card = (page: Page) => page.getByTestId("install-card");
const section = (page: Page) => page.getByTestId("install-section");
const entryOut = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
const todayUp = (page: Page) => expect(page.locator(".page.today")).toBeVisible();
const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
/** Nothing on the page hands over to the Shortcuts app: no "save your first one", and no link with that app's scheme. */
const runsNoShortcut = async (page: Page) => {
  await expect(page.getByTestId("install-try")).toHaveCount(0);
  await expect(page.locator("a[href^='shortcuts:']")).toHaveCount(0);
};
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.locator("[data-testid='install-card'], [data-testid='install-trial'], [data-testid='install-moment'], [data-testid='install-section']").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const press = async (page: Page) => {
  await Promise.all([page.waitForEvent("download"), card(page).getByTestId("install-main").click()]);
  expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
};
/** The account's devices with a shortcut of the other kind among them, used at `last`; `asked` gets, for each reading, the address of the document that asked for it (the request's Referer). */
const withShortcut = (page: Page, last: string, asked: string[]) =>
  page.route("**/v1/devices", async (route) => {
    asked.push(route.request().headers()["referer"] ?? "");
    const res = await route.fetch();
    const body = await res.json();
    body.devices.push({ id: "dev_sc", name: "iPhone", category: "client", client: "shortcut", tier: "save", created_at: last, last_used_at: last });
    await route.fulfill({ response: res, json: body });
  });
/** What `/save` does with the address the shortcut hands it: an item saved by this browser's own session, under the entry of that page. */
const savedByThePage = async (page: Page, request: APIRequestContext, url: string) => {
  const saved = await request.post("/v1/items", { data: { kind: "link", url, entry: "save-link-sc" }, headers: { Authorization: `Bearer ${await credentialOf(page)}`, "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` } });
  expect(saved.ok()).toBe(true);
  return (await saved.json()).item_id as string;
};

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test.describe("the site says `way: web`", () => {
    test.beforeEach(async ({ page }) => void (await publishedAs(page, { way: "web" })));

    test("Account's part: in place of what the phone asks the first time, that each save opens the web page and may ask to sign in once; every other word and the button are as they were", async ({ page }) => {
      await signIn(page, "/account");
      const part = section(page);
      await expect(part.locator(".install-pitch")).toHaveText(PITCH);
      const main = part.getByTestId("install-main");
      await expect(main).toHaveText("安装到 iPhone");
      await expect(main).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
      await expect(part.getByTestId("install-have-it")).toHaveText(HAVE_IT);
      await expect(part.getByTestId("install-asks")).toHaveText(ASKS_WEB);
      await expect(part.getByTestId("install-asks")).toHaveAttribute("data-saves", "web");
      await expect(part.locator("summary")).toHaveText("装不上？");
      // Nothing about the phone's questions, allowing or approving. ("会问你", not "问你": the fold's part on Shortcuts that
      // "didn't ask to add anything" is about installing, and is there under either way.)
      for (const word of ["会问你", "同意", "始终", "Always", "允许", "批准"]) await expect(part).not.toContainText(word);
      expect(await part.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`安装到手机${PITCH}安装到 iPhone${HAVE_IT}${ASKS_WEB}装不上？`.replace(/\s+/g, ""));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await shot(page, "way-web-account");
    });

    test("Account's part, in English", async ({ page, request }) => {
      await reset(request, { account_lang: "en" });
      await signIn(page, "/account");
      await expect(section(page).getByTestId("install-asks")).toHaveText(ASKS_WEB_EN);
    });

    test("Account's part on a phone that has seen it work: it says this phone has it and no time of a last save (the account's older shortcut is not what saves now), and the account's devices are not read for it", async ({ page }) => {
      const asked: string[] = [];
      await withShortcut(page, new Date(Date.now() - 180000).toISOString(), asked);
      await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
      await signIn(page);
      await expect(page.locator(".page.today")).toBeVisible();
      // Today reads the account's devices itself, for its line about the last save, and only once it is drawn: that reading
      // can reach the route after Today is seen, and after the next step is called (web#336). So the readings are not
      // counted from a moment on: each is told by the document that asked for it, and Today's are left out. One with
      // no Referer is nobody's, and counts. `told`: the Referer of everything asked for from here on.
      const today = page.url();
      const told: string[] = [];
      page.on("request", (asks) => void told.push(asks.headers()["referer"] ?? ""));
      await page.goto("/account");
      const part = section(page);
      await expect(part.getByTestId("install-ready")).toHaveText(READY);
      await expect(part.getByTestId("install-asks")).toHaveCount(0);
      await expect(part.locator("summary")).toHaveText("遇到问题？");
      await page.waitForTimeout(500);
      await expect(part.getByTestId("install-ready")).toHaveText(READY);
      await expect(part).not.toContainText("最近一次");
      // A Referer does tell the two pages apart: what the Account page asked for names an address that is not Today's.
      expect(told.some((from) => from !== "" && from !== today)).toBe(true);
      expect(asked.filter((from) => from !== today)).toEqual([]);
      await shot(page, "way-web-account-ready");
    });

    test("the card on Today, a minute after coming back with nothing in: it does not say to run the shortcut from the Shortcuts app (this kind keeps nothing to carry on with); the lines around it are as they were", async ({ page }) => {
      await entryOut(page);
      await page.clock.install();
      await signIn(page);
      await expect(card(page).locator(".install-pitch")).toHaveText(PITCH);
      await expect(card(page).getByTestId("install-have-it")).toHaveText(HAVE_IT);
      await expect(card(page).getByTestId("install-asks")).toHaveCount(0);
      await press(page);
      await comeBack(page);
      // No second step in between: the card stays the one with the install button until the minute has passed.
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
      await runsNoShortcut(page);
      await page.clock.runFor(70000);
      await expect(card(page).getByTestId("install-late")).toHaveText(NEXT);
      await expect(card(page).getByTestId("install-late-carry-on")).toHaveCount(0);
      await expect(card(page).getByTestId("install-late-several")).toHaveText(SEVERAL);
      await expect(card(page).getByTestId("install-have-it")).toHaveText(HAVE_IT);
      for (const word of ["接着存", "没存进去"]) await expect(card(page)).not.toContainText(word);
      await runsNoShortcut(page);
      await shot(page, "way-web-today-late");
    });

    // web#168. Here the card stays the same one from the press to the minute's end (no second step in between), and the
    // press opened its fold. The late card's fold is its own and closed: right under "already installed? no need to
    // install it again" there is no line in view that installs once more.
    for (const [lang, again] of [["zh", "快捷指令里确实没有它，再装一次。"], ["en", "If it really isn’t in Shortcuts, install it again."]] as const) {
      test(`pressed the install button, stayed on the page, and seventy seconds passed: the late card's fold is closed, and its line that installs again is hidden; "can't install it?" still opens it (${lang})`, async ({ page, request }) => {
        if (lang === "en") await reset(request, { account_lang: "en" });
        await entryOut(page);
        await page.clock.install();
        await signIn(page);
        const fold = card(page).getByTestId("install-help");
        await expect(fold).not.toHaveAttribute("open", "");
        await press(page);
        // Right after the press the fold opens by itself, as before: where the downloaded file is is in there.
        await expect(fold).toHaveAttribute("open", "");
        await expect(card(page).getByTestId("install-help-tap")).toBeVisible();
        await comeBack(page);
        await expect(card(page)).toHaveAttribute("data-step", "install");
        await expect(fold).toHaveAttribute("open", "");
        await page.clock.runFor(70000);
        await expect(card(page).getByTestId("install-late")).toBeVisible();
        const line = card(page).getByTestId("install-again");
        await expect(line).toHaveCount(1);
        await expect(line).toBeHidden();
        await expect(fold).not.toHaveAttribute("open", "");
        await expect(card(page).locator("a:visible, button:visible")).toHaveCount(1); // "got it"
        await shot(page, `way-web-today-late-stayed-${lang}`);
        // Asked for, it opens, with its one line.
        await fold.locator("summary").click();
        await expect(fold).toHaveAttribute("open", "");
        await expect(line).toBeVisible();
        await expect(line).toHaveText(again);
      });
    }

    test("pressed the install button and came back: there is no \"save your first one\" step, the card is the one that says what to do once it is installed, and nothing on Today or in Account runs a shortcut by its name; an item the web page then saves with this browser's session is the owner's own, even with the address that step saves: the card says \"saved\" and asks nothing about a trial", async ({ page, request }) => {
      await entryOut(page);
      await signIn(page);
      await press(page);
      await comeBack(page);
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await expect(card(page).locator(".install-title")).toHaveText(WAIT_TITLE);
      await expect(card(page).getByTestId("install-next")).toHaveText(NEXT);
      await expect(card(page).getByTestId("install-main")).toHaveText("安装到 iPhone");
      await runsNoShortcut(page);
      await shot(page, "way-web-today-back");
      await page.goto("/account");
      await expect(section(page).getByTestId("install-asks")).toHaveText(ASKS_WEB);
      await runsNoShortcut(page);
      // Today loaded anew, with the press kept on the device: the same card from its first drawing.
      await page.goto("/");
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await expect(card(page).locator(".install-title")).toHaveText(WAIT_TITLE);
      await runsNoShortcut(page);
      expect(await page.evaluate(() => localStorage.getItem("ke.install.tried"))).toBeNull();
      const id = await savedByThePage(page, request, TRIAL);
      await comeBack(page);
      const moment = page.getByTestId("install-moment");
      await expect(moment).toHaveAttribute("data-kind", "saved");
      await expect(moment.locator(".install-saved")).toHaveText(SAVED);
      await expect(moment.getByTestId("install-see")).toHaveAttribute("href", `/item/${id}`);
      await expect(page.getByTestId("install-trial")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(TRIAL_SAVED);
      await runsNoShortcut(page);
      expect(await page.evaluate(() => [localStorage.getItem("ke.install.saved"), localStorage.getItem("ke.install.trial")])).toEqual(["1", null]);
      await shot(page, "way-web-today-saved");
    });

    test("the whole way of a first save: the shortcut, chosen in the Share menu, opens `/save` with what was shared in another tab; that page saves it with this browser's session and says so; \"Today\" on that page leads to the card saying \"saved\", with nothing about a trial", async ({ page, request, context }) => {
      await entryOut(page);
      await signIn(page);
      await press(page);
      await comeBack(page);
      await expect(card(page)).toHaveAttribute("data-step", "install");
      await runsNoShortcut(page);
      // As on a phone, the first tab is behind while the other one is in front: it does not look for what came in.
      await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }));
      // What the shortcut does with what was shared to it: the browser is opened at `/save`, the address after `#`.
      const saver = await context.newPage();
      // (Not the address "save your first one" saves: that is a page of this site, which `/save` does not save, web#173.)
      await saver.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      const said = saver.getByTestId("save-link-result");
      await expect(said).toHaveAttribute("data-state", "saved");
      // The sentence itself is held by save-link.spec.ts; here, that it is one, and that the page names what it saved.
      await expect(said).not.toHaveText("");
      await expect(saver.getByTestId("save-link-name")).toHaveText("example.com/installed-says-installed/first");
      await expect(saver).toHaveURL(/\/save$/);
      const s = await state(request);
      expect(s.last_saved).toMatchObject({ kind: "link", url: ARTICLE, entry: "save-link-sc" });
      if (process.env.SHOTS) await saver.screenshot({ path: `${process.env.SHOTS}/way-web-save-page.png` });
      // "Today" on that page leads to the card that says it is in.
      await saver.getByTestId("save-link-today").click();
      const moment = saver.getByTestId("install-moment");
      await expect(moment).toHaveAttribute("data-kind", "saved");
      await expect(moment.locator(".install-saved")).toHaveText(SAVED);
      await expect(saver.getByTestId("install-trial")).toHaveCount(0);
      await expect(saver.locator("body")).not.toContainText(TRIAL_SAVED);
      await runsNoShortcut(saver);
      expect(await saver.evaluate(() => [localStorage.getItem("ke.install.saved"), localStorage.getItem("ke.install.trial")])).toEqual(["1", null]);
      // Said once: after "OK" this device has no card, on this page and on one loaded anew.
      await moment.getByTestId("install-ok").click();
      await expect(card(saver)).toHaveCount(0);
      await saver.reload();
      await todayUp(saver);
      await expect(card(saver)).toHaveCount(0);
      await expect(saver.getByTestId("install-moment")).toHaveCount(0);
    });

    // ---------------------------------------------------------- web#170: installed is said once the shortcut has saved here
    // Someone who installs from Account is never shown the card on Today (it is not put in front of an iPhone that was
    // told nothing), so nothing there sees their first save. The page the shortcut opens does: once the core has
    // answered it "saved" or "saved before", this browser keeps that this phone has it.
    for (const [what, twice] of [["saved", false], ["there already", true]] as const) {
      test(`installed from Account, and the shortcut's page is answered "${what}": Account says this phone has it, with no button and no question, and Today has no card`, async ({ page, context, request }) => {
        await signIn(page, "/account");
        await expect(section(page).getByTestId("install-main")).toBeVisible();
        await expect(section(page).getByTestId("install-ready")).toHaveCount(0);
        if (twice) await savedByThePage(page, request, ARTICLE);
        const saver = await context.newPage();
        await saver.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
        await expect(saver.getByTestId("save-link-result")).toHaveAttribute("data-state", twice ? "duplicate" : "saved");
        expect(await saver.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
        await saver.close();
        await page.goto("/account");
        const part = section(page);
        await expect(part.getByTestId("install-ready")).toHaveText(READY);
        await expect(part.getByTestId("install-main")).toHaveCount(0);
        await expect(part.getByTestId("install-have-it")).toHaveCount(0);
        await expect(part.getByTestId("install-asks")).toHaveCount(0);
        await expect(part).not.toContainText("安装到 iPhone");
        await expect(part).not.toContainText("最近一次");
        await expect(part.locator("summary")).toHaveText("遇到问题？");
        await part.locator("summary").click();
        await expect(part.getByTestId("install-reinstall")).toHaveText(REINSTALL);
        await shot(page, `way-web-account-ready-after-${twice ? "duplicate" : "saved"}`);
        // Today: no card, on a phone that was told nothing and on one that was told to have the entry.
        await page.goto("/");
        await todayUp(page);
        await expect(card(page)).toHaveCount(0);
        await page.evaluate(() => localStorage.setItem("ke.install.entry", "1"));
        await page.reload();
        await todayUp(page);
        await expect(card(page)).toHaveCount(0);
        await expect(page.getByTestId("install-moment")).toHaveCount(0);
      });
    }

    // Pressed at once, the item is within the few seconds the two clocks may differ by, and the card would take it for the
    // press's first save; pressed days later, the card would be back with its install step and the large button.
    for (const [when, days] of [["at once", 0], ["ten days later", 10]] as const) {
      test(`never pressed the install button, and the shortcut's page is answered "saved"; then, ${when}, "install it again" is pressed inside the fold in Account: Today has no card and says nothing, on a phone that was told to have the entry, then and on a page loaded anew (web#142)`, async ({ page, context }) => {
        await entryOut(page);
        await signIn(page);
        // Told to have the entry and nothing pressed: the card is there, and no press is kept.
        await expect(card(page)).toHaveAttribute("data-step", "install");
        expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toBeNull();
        const saver = await context.newPage();
        await saver.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
        await expect(saver.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
        expect(await saver.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
        await saver.close();
        // The page's clock from here on: the days that went by before installing again.
        if (days) await page.clock.install({ time: Date.now() + days * 24 * 60 * 60 * 1000 });
        await page.goto("/account");
        const part = section(page);
        await expect(part.getByTestId("install-ready")).toHaveText(READY);
        await part.locator("summary").click();
        const again = part.getByTestId("install-reinstall");
        await expect(again).toHaveText(REINSTALL);
        await Promise.all([page.waitForEvent("download"), again.click()]);
        // The press is kept, as every press is, and it is after the moment the page saw the item in.
        await expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
        await page.goto("/");
        await todayUp(page);
        // What it saved is there (days later it is no longer among today's).
        if (!days) await expect(page.locator(".page.today")).toContainText("example.com");
        await expect(card(page)).toHaveCount(0);
        await expect(page.getByTestId("install-main")).toHaveCount(0);
        await expect(page.getByTestId("install-moment")).toHaveCount(0);
        await comeBack(page);
        await page.reload();
        await todayUp(page);
        await expect(card(page)).toHaveCount(0);
        await expect(page.getByTestId("install-moment")).toHaveCount(0);
        // Account still says this phone has it.
        await page.goto("/account");
        await expect(section(page).getByTestId("install-ready")).toHaveText(READY);
        await expect(section(page).getByTestId("install-main")).toHaveCount(0);
      });
    }

    test("installed from Account, in English: the same one sentence", async ({ page, context, request }) => {
      await reset(request, { account_lang: "en" });
      await signIn(page, "/account");
      const saver = await context.newPage();
      await saver.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      await expect(saver.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
      await saver.close();
      await page.goto("/account");
      const part = section(page);
      await expect(part.getByTestId("install-ready")).toHaveText(READY_EN);
      await expect(part.getByTestId("install-main")).toHaveCount(0);
      await expect(part).not.toContainText("Install on iPhone");
      await part.locator("summary").click();
      await expect(part.getByTestId("install-reinstall")).toHaveText(REINSTALL_EN);
    });

    test("not signed in when the shortcut's page opens, then signed in on that page and saved: Account says this phone has it", async ({ page, request }) => {
      await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "signin");
      expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBeNull();
      await page.getByTestId("save-link-signin").click();
      await page.locator('input[type="email"]').fill(EMAIL);
      await page.locator('button[type="submit"]').click();
      await expect(page.locator('input[name="code"]')).toBeVisible();
      await page.locator('input[name="code"]').fill(await loginCode(request));
      await page.locator('button[type="submit"]').click();
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
      await page.goto("/account");
      await expect(section(page).getByTestId("install-ready")).toHaveText(READY);
      await expect(section(page).getByTestId("install-main")).toHaveCount(0);
    });

    /** Account still has the button and the question, and this browser keeps nothing about this phone having it. */
    const stillAsks = async (page: Page) => {
      expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBeNull();
      await page.goto("/account");
      const part = section(page);
      await expect(part.getByTestId("install-main")).toHaveText("安装到 iPhone");
      await expect(part.getByTestId("install-have-it")).toHaveText(HAVE_IT);
      await expect(part.getByTestId("install-ready")).toHaveCount(0);
    };

    test("the shortcut's page came up and the core refused the save: nothing is kept, Account still has the button", async ({ page, request }) => {
      await signIn(page);
      await request.post("/__test/fail-next", { data: { method: "POST", path: "^/v1/items$" } });
      await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "failed");
      await stillAsks(page);
    });

    test("the shortcut's page came up and no answer of the core's came back: nothing is kept, Account still has the button", async ({ page }) => {
      await signIn(page);
      await page.route("**/v1/items", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" }), { times: 1 });
      await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "unsure");
      await stillAsks(page);
    });

    test("the shortcut's page came up with nobody signed in, and nothing is saved yet: nothing is kept, and once signed in Account still has the button", async ({ page }) => {
      await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc`);
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "signin");
      expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBeNull();
      await signIn(page, "/account");
      await stillAsks(page);
    });

    for (const [what, tail] of [["no `s`", ""], ["an `s` that is not `sc`", "&s=web"], ["an `s` that only looks like it", "&s=SC"]] as const) {
      test(`the page saved an address with ${what} (it is anyone's to write, not the shortcut's): nothing is kept, Account still has the button`, async ({ page, request }) => {
        await signIn(page);
        await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}${tail}`);
        await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
        expect((await state(request)).last_saved).toMatchObject({ url: ARTICLE, entry: "save-link" });
        await stillAsks(page);
      });
    }

    // ---------------------------------------------------------- web#173: the clipboard, and this site's own page
    /** The browser's clipboard answers `readText()` with `text`, or refuses when it is null. */
    const clipboard = (page: Page, text: string | null) =>
      page.addInitScript((clip) => {
        const readText = () => (clip === null ? Promise.reject(new DOMException("Read permission denied.", "NotAllowedError")) : Promise.resolve(clip));
        Object.defineProperty(navigator, "clipboard", { value: { readText }, configurable: true });
      }, text);
    /** Account says this phone has it, with no button. */
    const saysReady = async (page: Page) => {
      expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBe("1");
      await page.goto("/account");
      const part = section(page);
      await expect(part.getByTestId("install-ready")).toHaveText(READY);
      await expect(part.getByTestId("install-main")).toHaveCount(0);
      await expect(part.getByTestId("install-have-it")).toHaveCount(0);
    };

    test("the shortcut read the clipboard and handed that over (`s=sc` with `c=1`), and it is saved: Account says this phone has it", async ({ page, request }) => {
      await signIn(page);
      await page.goto(`/save#u=${encodeURIComponent(ARTICLE)}&s=sc&c=1`);
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
      await expect(page.getByTestId("save-link-result")).toHaveText("剪贴板里的链接已存入");
      expect((await state(request)).last_saved).toMatchObject({ url: ARTICLE, entry: "save-link-sc" });
      await saysReady(page);
    });

    test("the shortcut opened the page with empty hands (`s=sc`), and \"Paste and save\" there saved what was copied: the shortcut is on this phone all the same, and Account says this phone has it", async ({ page, request }) => {
      await signIn(page);
      await clipboard(page, ARTICLE);
      await page.goto("/save#u=&t=&x=&s=sc");
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "nothing");
      // Coming with nothing says nothing about this phone yet: only the answer to a save does.
      expect(await page.evaluate(() => localStorage.getItem("ke.install.saved"))).toBeNull();
      await page.getByTestId("save-link-paste").click();
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
      await expect(page.getByTestId("save-link-result")).toHaveText("剪贴板里的链接已存入");
      expect((await state(request)).last_saved).toMatchObject({ url: ARTICLE, entry: "save-link-sc" });
      await saysReady(page);
    });

    test("the shortcut handed over a page of this site itself, which is not saved: nothing is kept, Account still has the button", async ({ page, request, baseURL }) => {
      await signIn(page);
      const before = (await state(request)).counts.items;
      const own = `${baseURL}/save#u=&t=&x=&s=sc`;
      for (const address of [`/save#u=${encodeURIComponent(own)}&t=KeepEssence&x=${encodeURIComponent(own)}&s=sc`, `/save#u=${encodeURIComponent(`${baseURL}/today`)}&s=sc&c=1`]) {
        await page.goto("/");
        await page.goto(address);
        await expect(page.getByTestId("save-link-result"), address).toHaveAttribute("data-state", "own");
        expect(await page.evaluate(() => localStorage.getItem("ke.install.saved")), address).toBeNull();
      }
      expect((await state(request)).counts.items).toBe(before);
      await stillAsks(page);
    });

    for (const [what, clip] of [["an empty clipboard", ""], ["a clipboard that was not read", null]] as const) {
      test(`the shortcut opened the page with empty hands, and "Paste and save" met ${what}: nothing was saved, nothing is kept, Account still has the button`, async ({ page, request }) => {
        await signIn(page);
        const before = (await state(request)).counts.items;
        await clipboard(page, clip);
        await page.goto("/save#u=&t=&x=&s=sc");
        await page.getByTestId("save-link-paste").click();
        await expect(page.getByTestId(clip === null ? "save-link-paste-unread" : "save-link-paste-empty")).toBeVisible();
        expect((await state(request)).counts.items).toBe(before);
        await stillAsks(page);
      });
    }

    test("\"Paste and save\" on the page opened by hand, with no `s` (anyone can open it; no shortcut is known of): what was copied is saved, nothing is kept, Account still has the button", async ({ page, request }) => {
      await signIn(page);
      await clipboard(page, ARTICLE);
      await page.goto("/save");
      await page.getByTestId("save-link-paste").click();
      await expect(page.getByTestId("save-link-result")).toHaveAttribute("data-state", "saved");
      expect((await state(request)).last_saved).toMatchObject({ url: ARTICLE, entry: "save-link" });
      await stillAsks(page);
    });
  });

  // The same places, with a file that names no `way`, or one that is not the word "web": not one word differs.
  for (const [what, change] of [["no `way`", {}], ["a `way` that is not \"web\"", { way: "WEB" }], ["an empty `way`", { way: "" }]] as const) {
    test(`the site says ${what}: Account's part says what the phone asks the first time, and the late card says to run the shortcut from the Shortcuts app, word for word`, async ({ page }) => {
      await publishedAs(page, change);
      await entryOut(page);
      await page.clock.install();
      await signIn(page, "/account");
      const part = section(page);
      await expect(part.getByTestId("install-asks")).toHaveText(ASKS);
      expect(await part.getByTestId("install-asks").getAttribute("data-saves")).toBeNull();
      expect(await part.evaluate((el) => (el as HTMLElement).innerText.replace(/\s+/g, ""))).toBe(`安装到手机${PITCH}安装到 iPhone${HAVE_IT}${ASKS}装不上？`.replace(/\s+/g, ""));
      await page.goto("/");
      await press(page);
      await comeBack(page);
      await page.clock.runFor(70000);
      await expect(card(page).getByTestId("install-late")).toHaveText(NEXT);
      await expect(card(page).getByTestId("install-late-carry-on")).toHaveText(CARRY_ON);
      await expect(card(page).getByTestId("install-late-several")).toHaveText(SEVERAL);
      await expect(card(page).getByTestId("install-have-it")).toHaveText(HAVE_IT);
    });
  }
});
