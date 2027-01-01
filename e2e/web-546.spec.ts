// web#546 (user experience, c8245937541): a key made on "Settings › Devices" that cannot be copied said "This key was
// copied once, when it was created". The page cannot know that: a key made while copies were kept, on a deployment
// that has since stopped keeping them, was never "copied once", and the core's answer does not tell the two apart.
// So a key that cannot be copied says only what is true now and the way out. What is held:
//   1. `key_copy` switched from on to off: the keys made before say the new sentence, picked and in their row, and
//      "copied once" is said of none of them;
//   2. a key made while no copy was kept, where copies are kept now: the same sentence (the page cannot tell);
//   3. under the sentence nothing offers to copy the key, picked or in the row;
//   4. what is said of a key about to be made (`keys.never_shown_once`) is as it was;
//   5. nowhere is a key's text in the page.
//
// The clipboard is not touched by these cases: nothing here copies. Every name is made up.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const BEFORE = [
  { name: "Chrome 里的扩展", kind: "writer", source: "extension", used_ms: 3 * DAY, by: "浏览器扩展", action: "save", made_ms: 8 * DAY },
  { name: "只管收集的", kind: "writer", used_ms: 2 * DAY, by: "curl/8.5", action: "save", made_ms: 1 * HOUR },
  { name: "书房电脑上的助手", kind: "analyzer", used_ms: 8 * MIN, by: "Claude Code", action: "edit", made_ms: 2 * HOUR },
];
type Switches = Partial<Record<"key_copy" | "analyzer_key_delete" | "key_delete_keeps_title", boolean>>;
async function keys(request: APIRequestContext, switches: Switches, list: object[]) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true, ...switches }, keys: list } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}
/** The deployment's switches change, the keys stay as they are. */
const switched = async (request: APIRequestContext, switches: Switches) => expect((await request.post("/__test/keys", { data: { switches } })).ok()).toBe(true);

const block = (page: Page) => page.getByTestId("keys-block");
const pick = (page: Page) => page.getByTestId("key-pick");
const row = (page: Page, id: string) => page.locator(`.key-row[data-key="${id}"]`);
const head = (page: Page, id: string) => row(page, id).locator(".key-row-head");

const NOW = "这把钥匙现在复制不了。要给别的助手用，就新建一把；这把照常能用，直到你撤掉它。";
const NOW_EN = "This key can’t be copied now. To use one elsewhere, create a new key. This one keeps working until you revoke it.";

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, "/assistants/devices");
  await expect(block(page)).not.toHaveAttribute("data-state", "reading");
}
/** One look at all the page says. */
const all = (page: Page) => page.evaluate(() => document.body.innerText);
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href))).toBe(false);

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: the deployment stops keeping copies: the keys made before say that they cannot be copied now and the way out, picked and in their row, never that they were copied once, and nothing offers to copy them`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request, {}, BEFORE);
    await open(page, lang);
    // While copies are kept the key made here can be copied, and nothing is said of it.
    await expect(pick(page)).toHaveValue(ids[2]);
    await expect(page.getByTestId("key-copy-key")).toHaveCount(1);
    await expect(page.getByTestId("key-once")).toHaveCount(0);

    await switched(request, { key_copy: false });
    await page.reload();
    await expect(block(page)).not.toHaveAttribute("data-state", "reading");
    for (const id of [ids[2], ids[1]]) {
      await pick(page).selectOption(id);
      await expect(page.getByTestId("key-once")).toHaveText(lang === "zh" ? NOW : NOW_EN);
      // Nothing under the sentence offers to copy the key, or to swap it.
      expect(await page.getByTestId("key-copy-key").count()).toBe(0);
      expect(await page.getByTestId("key-swap-open").count()).toBe(0);
      await expect(block(page).locator(".key-acts.main .btn")).toHaveText([lang === "zh" ? "复制这段话" : "Copy this note"]);
      // What is said of a key about to be made is as it was.
      await expect(page.getByTestId("key-never-shown")).toHaveText(lang === "zh" ? "钥匙不会显示在屏幕上，只在建好的那一刻复制一次。" : "The key is never shown on screen. It is copied once, when you create it.");
      await head(page, id).click();
      await expect(row(page, id).getByTestId("key-row-once")).toHaveText(lang === "zh" ? NOW : NOW_EN);
      expect(await row(page, id).getByTestId("key-row-copy").count()).toBe(0);
      expect(await row(page, id).getByTestId("key-row-swap").count()).toBe(0);
      // "Copied once" is said of no key that is there.
      expect(await all(page)).not.toMatch(/复制过一次|was copied once/);
      await head(page, id).click();
    }
    // A device connected earlier is not a key made here: the sentence is not for it.
    await pick(page).selectOption(ids[0]);
    expect(await page.getByTestId("key-once").count()).toBe(0);
    await nowhere(page);
  });
}

test("a key made while no copy was kept, where copies are kept now: the same sentence, picked and in its row, with nothing that offers to copy it; a key beside it that can be copied says nothing of the kind", async ({ page, request }) => {
  const ids = await keys(request, {}, [...BEFORE, { name: "那时候建的", kind: "analyzer", no_copy: true, used_ms: 1 * MIN, by: "Cursor", action: "save", made_ms: 30 * MIN }]);
  await open(page);
  await expect(pick(page)).toHaveValue(ids[3]);
  await expect(page.getByTestId("key-once")).toHaveText(NOW);
  expect(await page.getByTestId("key-copy-key").count()).toBe(0);
  expect(await page.getByTestId("key-swap-open").count()).toBe(0);
  expect(await page.getByTestId("key-never-shown").count()).toBe(0);
  await head(page, ids[3]).click();
  await expect(row(page, ids[3]).getByTestId("key-row-once")).toHaveText(NOW);
  expect(await row(page, ids[3]).getByTestId("key-row-copy").count()).toBe(0);
  expect(await all(page)).not.toMatch(/复制过一次/);
  await pick(page).selectOption(ids[2]);
  await expect(page.getByTestId("key-copy-key")).toHaveCount(1);
  expect(await page.getByTestId("key-once").count()).toBe(0);
  await nowhere(page);
});
