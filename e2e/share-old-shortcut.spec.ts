// /share, reached the way the shortcut of November reaches it (the address in `url`), on an iPhone.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, publishedAs, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed");
test.beforeEach(async ({ request }) => reset(request));
// The published shortcut is the one that saves by itself (no `way`), whatever the committed file says at the time.
test.beforeEach(async ({ page }) => void (await publishedAs(page)));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NAME = "存入 KeepEssence";
const SHARE = `/share?url=${encodeURIComponent("https://example.org/shared-by-the-old-one")}&title=${encodeURIComponent("旧的那一条存的")}`;
const SHARE_AGAIN = `/share?url=${encodeURIComponent("https://example.org/shared-again")}`;
const SAID = "有更省事的存法了。装上它，以后点分享就直接存好，不用再打开这个网页。";
const ICLOUD = "https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef";
const entryOut = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
const note = (page: Page) => page.getByTestId("old-shortcut");

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test("with the iPhone's entry out: under the result, one sentence that there is a quicker way and one button that downloads it, with \"not now\" beside it; pressed, it says what to do with the file and keeps the press", async ({ page }) => {
    await entryOut(page);
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(note(page).locator("p").first()).toHaveText(SAID);
    expect((await note(page).boundingBox())!.y).toBeGreaterThan((await page.getByTestId("share-result").boundingBox())!.y);
    const button = note(page).getByTestId("old-shortcut-install");
    await expect(button).toHaveText("安装到 iPhone");
    await expect(button).toHaveAttribute("data-way", "download");
    await expect(button).toHaveAttribute("href", `/ios/${NAME}.shortcut`);
    await expect(note(page).getByTestId("old-shortcut-close")).toHaveText("以后再说");
    await expect(note(page).getByTestId("old-shortcut-hint")).toHaveCount(0);
    await expect(note(page)).not.toContainText("旧");
    await expect(note(page)).not.toContainText("替换");
    await expect(note(page)).not.toContainText("删");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/share-old-shortcut.png` });
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    expect(download.suggestedFilename()).toBe(`${NAME}.shortcut`);
    await expect(note(page).getByTestId("old-shortcut-hint")).toHaveText("下载完点地址栏旁的下载箭头，再点刚下载的那一个，选「添加快捷指令」。");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/share-old-shortcut-pressed.png` });
    expect(await page.evaluate(() => localStorage.getItem("ke.install.pressed"))).toMatch(/^\d{4}-\d\d-\d\dT/);
    // The way to Today is still there.
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
  });

  test("the site published Apple's share link: the button is a plain link to it", async ({ page }) => {
    await publishedAs(page, { icloud: ICLOUD });
    await entryOut(page);
    await signIn(page, SHARE);
    const button = note(page).getByTestId("old-shortcut-install");
    await expect(button).toHaveAttribute("data-way", "icloud");
    await expect(button).toHaveAttribute("href", ICLOUD);
    expect(await button.getAttribute("download")).toBeNull();
  });

  test("\"not now\" takes it away, and the next share by the old shortcut does not bring it back", async ({ page }) => {
    await entryOut(page);
    await signIn(page, SHARE);
    await note(page).getByTestId("old-shortcut-close").click();
    await expect(note(page)).toHaveCount(0);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ke.install.old.closed"))).toBe("1");
    await page.goto(SHARE_AGAIN);
    await expect(page.getByTestId("share-result")).toBeVisible();
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
  });

  test("without \"not now\" it is shown on three shares and not on the fourth", async ({ page }) => {
    await entryOut(page);
    await signIn(page, SHARE);
    // The count is written just after the note is drawn: waited for before the page is left.
    const counted = (n: number) => expect.poll(() => page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBe(String(n));
    await expect(note(page)).toBeVisible();
    await counted(1);
    for (const n of [2, 3]) {
      await page.goto(`${SHARE_AGAIN}-${n}`);
      await expect(page.getByTestId("share-result")).toBeVisible();
      await expect(note(page)).toBeVisible();
      await counted(n);
    }
    await page.goto(`${SHARE_AGAIN}-4`);
    await expect(page.getByTestId("share-result")).toBeVisible();
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBe("3");
  });

  // The sentence about the save is the core's, in the language the request asked for, and the request goes out in the
  // phone's own language before the account's is known. So an English page is looked at on an English phone.
  test.describe("in English", () => {
    test.use({ locale: "en-US" });
    test("in English", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await entryOut(page);
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("Saved.");
    await expect(note(page).locator("p").first()).toHaveText("There’s a quicker way to save now. Install it, and sharing saves right away. No need to open this page.");
    await expect(note(page).getByTestId("old-shortcut-install")).toHaveText("Install on iPhone");
    await expect(note(page).getByTestId("old-shortcut-close")).toHaveText("Not now");
    await Promise.all([page.waitForEvent("download"), note(page).getByTestId("old-shortcut-install").click()]);
    await expect(note(page).getByTestId("old-shortcut-hint")).toHaveText("After the download, tap the download arrow next to the address bar, open the file you just downloaded, and choose Add Shortcut.");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/share-old-shortcut-en.png` });
    });
  });

  test("on a device that was told nothing, the page is as it was, and the site is not asked what it published: the note is not put in front of everyone", async ({ page }) => {
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/ios/latest.json" && asked++));
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    expect(asked).toBe(0);
  });

  test("a device that was let in under the name the switch had before is not told either: what it kept then is not read", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ke.install.iphone", "1"));
    let asked = 0;
    page.on("request", (r) => void (new URL(r.url()).pathname === "/ios/latest.json" && asked++));
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    expect(asked).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("ke.install.entry"))).toBeNull();
  });

  test("a share that brought no address in `url` is not taken for the old shortcut's", async ({ page }) => {
    await entryOut(page);
    await signIn(page, `/share?text=${encodeURIComponent("https://example.org/in-the-text")}`);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
  });
});

test.describe("on an iPhone, when the published shortcut itself saves by opening a page of this site (`way` is \"web\")", () => {
  test.use({ userAgent: IPHONE });
  test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "a phone's screen"));

  test("nothing is said under the old shortcut's share: the new one is not a way that does without a web page; the share is saved as ever", async ({ page }) => {
    await publishedAs(page, { way: "web" });
    await entryOut(page);
    const read = page.waitForResponse((r) => new URL(r.url()).pathname === "/ios/latest.json");
    await signIn(page, SHARE);
    await expect(page.getByTestId("share-result")).toHaveText("已存入。");
    await read;
    await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
    await expect(note(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("更省事");
    // Not counted as shown either: it is there again, the full number of times, if the site goes back to the other kind.
    expect(await page.evaluate(() => localStorage.getItem("ke.install.old.shown"))).toBeNull();
  });

  test("a `way` that is not the word \"web\" is as none: the note is there, word for word", async ({ page }) => {
    await publishedAs(page, { way: "Web" });
    await entryOut(page);
    await signIn(page, SHARE);
    await expect(note(page).locator("p").first()).toHaveText(SAID);
  });
});

test("on an Android phone, where the installed app is shared to with the address in `url`, nothing is said", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "the phone project is an Android phone");
  await page.addInitScript(() => localStorage.setItem("ke.install.entry", "1"));
  await signIn(page, SHARE);
  await expect(page.getByTestId("share-result")).toHaveText("已存入。");
  await expect(page.getByRole("link", { name: "去今天" })).toBeVisible();
  await expect(page.getByTestId("old-shortcut")).toHaveCount(0);
});
