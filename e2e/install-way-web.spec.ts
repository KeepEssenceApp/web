// The way to install on an iPhone, when what the site published says the shortcut saves through the web page
// (`"way": "web"` in /ios/latest.json): it opens `/save` with what was shared and the browser's session saves it. It is
// no device of the account, asks for no approval and keeps nothing on the phone, so the sentences that say what only
// the other kind does are not said. Nor is there a "save your first one" step on the card: its button runs a shortcut
// by the name it was published under, and the one on the phone may be under another (a second download gets a number
// to its name). Everything else of the entry is as in install-entry.spec.ts, where the file has no `way`. Synthetic
// data only.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, publishedAs, reset, signIn, state } from "./helpers";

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
const CARRY_ON = "没存进去？打开「快捷指令」，点一下「存入 KeepEssence」，它会接着存。";
// What is said in place of the first; the second is not said at all.
const ASKS_WEB = "每次存，它会打开 KeepEssence 的网页，在那里存好。要是让你登录，登录一次就行。";
const ASKS_WEB_EN = "Each time you save, it opens the KeepEssence web page and saves there. If it asks you to log in, do that once.";
// The address "save your first one" saves where there is such a step. Here there is none, so an item with it is like any other.
const TRIAL = "https://www.keepessence.app/";
const WAIT_TITLE = "装好后，去存第一条";
const SAVED = "✓ 存好了";
const TRIAL_SAVED = "这是试存的一条";

const card = (page: Page) => page.getByTestId("install-card");
const section = (page: Page) => page.getByTestId("install-section");
const entryOut = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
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
/** The account's devices with a shortcut of the other kind among them, used at `last`; `asked` counts the readings. */
const withShortcut = (page: Page, last: string, asked: { n: number }) =>
  page.route("**/v1/devices", async (route) => {
    asked.n++;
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
      // Nothing about questions, allowing or approving.
      for (const word of ["问你", "同意", "始终", "Always", "允许", "批准"]) await expect(part).not.toContainText(word);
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
      const asked = { n: 0 };
      await withShortcut(page, new Date(Date.now() - 180000).toISOString(), asked);
      await page.addInitScript(() => localStorage.setItem("ke.install.saved", "1"));
      await signIn(page);
      await expect(page.locator(".page.today")).toBeVisible();
      asked.n = 0;
      await page.goto("/account");
      const part = section(page);
      await expect(part.getByTestId("install-ready")).toHaveText("这部手机已经装好。");
      await expect(part.getByTestId("install-asks")).toHaveCount(0);
      await expect(part.locator("summary")).toHaveText("遇到问题？");
      await page.waitForTimeout(500);
      await expect(part.getByTestId("install-ready")).toHaveText("这部手机已经装好。");
      await expect(part).not.toContainText("最近一次");
      expect(asked.n).toBe(0);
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
      await saver.goto(`/save#u=${encodeURIComponent(TRIAL)}&s=sc`);
      const said = saver.getByTestId("save-link-result");
      await expect(said).toHaveAttribute("data-state", "saved");
      // The sentence itself is held by save-link.spec.ts; here, that it is one, and that the page names what it saved.
      await expect(said).not.toHaveText("");
      await expect(saver.getByTestId("save-link-name")).toHaveText("www.keepessence.app");
      await expect(saver).toHaveURL(/\/save$/);
      const s = await state(request);
      expect(s.last_saved).toMatchObject({ kind: "link", url: TRIAL, entry: "save-link-sc" });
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
