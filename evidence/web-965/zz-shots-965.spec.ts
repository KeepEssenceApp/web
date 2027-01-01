// Scratch, not committed: the pictures of ticket 965. The fake core; every name and key is made up; no key's text is anywhere.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { credentialOf, reset, saidSentence, signIn } from "./helpers";

test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, colorScheme: "light" });
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const KEYS = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "delete", made_ms: 2 * HOUR },
];
async function keys(request: APIRequestContext) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true }, keys: KEYS } });
  return (await res.json()).ids as string[];
}
const rest = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML))).toBe(false);
test.beforeEach(async ({ request }) => reset(request));

test("shot 1: the row after the 409, the list not read", async ({ page, request }) => {
  const ids = await keys(request);
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
  const row = page.getByTestId("keys-list").locator(`.key-row[data-key="${ids[2]}"]`);
  await row.locator(".key-row-head").click();
  await row.getByTestId("key-rename-open").click();
  await row.locator(".key-rename input").fill("书房电脑");
  await row.scrollIntoViewIfNeeded();
  await rest(page);
  await page.screenshot({ path: ".scratch/shots/1a-zh-390-before-the-press.png" });
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  expect((await page.request.delete(`/v1/keys/${ids[2]}`, { headers })).status()).toBe(204);
  await page.route("**/v1/keys", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
  await row.getByTestId("key-rename-save").click();
  await expect(saidSentence(page)).toHaveText("这把钥匙已经撤掉了，名字改不了。");
  await expect(row).toHaveAttribute("data-standing", "revoked");
  await expect(row.getByTestId("key-log")).toHaveAttribute("aria-busy", "false");
  await row.scrollIntoViewIfNeeded();
  await rest(page);
  await nowhere(page);
  await page.screenshot({ path: ".scratch/shots/1b-zh-390-after-409-list-not-read.png" });
  await row.screenshot({ path: ".scratch/shots/1c-zh-390-after-409-the-row.png" });
});

for (const lang of ["zh", "en"] as const) {
  test(`shot 2 ${lang}: left, then the browser does not let the page copy`, async ({ page, request }) => {
    await keys(request);
    if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
    await page.addInitScript(() => {
      const clipboard = {
        write: async (items: ClipboardItem[]) => {
          await Promise.all(items.map((item) => item.getType("text/plain")));
          throw new DOMException("not here", "NotAllowedError");
        },
        writeText: async () => {
          throw new DOMException("not here", "NotAllowedError");
        },
        readText: () => Promise.reject(new DOMException("not read here", "NotAllowedError")),
      };
      Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    });
    await signIn(page, "/assistants/devices");
    await expect(page.getByTestId("keys-block")).toHaveAttribute("data-state", "has");
    let go: () => void = () => {};
    const until = new Promise<void>((r) => (go = r));
    await page.route(/\/v1\/keys\/[^/]+\/copy$/, async (route) => {
      await until;
      await route.continue();
    });
    await page.getByTestId("key-copy-key").click();
    await page.locator('a[href="/"]:visible').first().click();
    await expect(page.getByTestId("keys-block")).toHaveCount(0);
    go();
    await expect(saidSentence(page)).toHaveText(lang === "zh" ? "这个浏览器没让我们复制钥匙，什么都没复制。换个浏览器，到「设备」页再复制。" : "This browser didn’t let us copy the key, so nothing was copied. Try another browser and copy it again from Devices.");
    await rest(page);
    await nowhere(page);
    const box = await page.getByTestId("said").boundingBox();
    console.log(`SAID ${lang} ${JSON.stringify(box)} scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)}`);
    await page.screenshot({ path: `.scratch/shots/2-${lang}-390-left-then-refused.png` });
  });
}
