// Scratch, not committed: the pictures of ticket 968. The fake core; every name is made up; no key's text is anywhere.
import { expect, test, type Page } from "@playwright/test";
import { credentialOf, reset, saidSentence, signIn } from "./helpers";

test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, colorScheme: "light" });
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const KEYS = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR },
];
const rest = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML))).toBe(false);
let ids: string[] = [];
test.beforeEach(async ({ request }) => {
  await reset(request);
  ids = (await (await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true }, keys: KEYS } })).json()).ids;
});

for (const lang of ["zh", "en"] as const) {
  test(`shot ${lang}: "Copy this note", left, not copied`, async ({ page }) => {
    if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await page.addInitScript(() => {
      document.execCommand = () => false;
      const clipboard = { writeText: () => new Promise((_, no) => setTimeout(() => no(new DOMException("not here", "NotAllowedError")), 1_500)), readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")) };
      Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    });
    await signIn(page, "/assistants/devices");
    await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
    await page.getByTestId("key-copy-note").click();
    await page.locator('a[href="/"]:visible').first().click();
    await expect(page.getByTestId("keys-block")).toHaveCount(0);
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? "那段话没复制上。回「设备」页再按一次复制。" : "That text wasn’t copied. Go back to Devices and copy it again.");
    await rest(page);
    await nowhere(page);
    console.log(`SAID ${lang} ${JSON.stringify(await page.getByTestId("said").boundingBox())} scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)}`);
    await page.screenshot({ path: `.scratch/shots/2-${lang}-390-note-left-not-copied.png` });
  });
}

test("shot: after the 409 the block above has another key", async ({ page }) => {
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-key", ids[2]);
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[2]}"]`);
  await row.locator(".key-row-head").click();
  await row.getByTestId("key-rename-open").click();
  await row.locator(".key-rename input").fill("书房电脑");
  expect((await page.request.delete(`/v1/keys/${ids[2]}`, { headers: { Authorization: `Bearer ${await credentialOf(page)}` } })).status()).toBe(204);
  await page.route("**/v1/keys", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
  await row.getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-key", ids[2]);
  await page.getByTestId("keys-block").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await rest(page);
  await nowhere(page);
  await page.screenshot({ path: ".scratch/shots/1-zh-390-after-409-the-block.png", fullPage: true });
});
