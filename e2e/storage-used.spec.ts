// core#97: the account page says how much of the storage is used, for the manage tier (Assistants > Account, under
// "your data") and for the other tiers (the small account page), from `storage` in GET /v1/settings.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's storage hook");
test.beforeEach(async ({ request }) => reset(request));

const MB = 1024 * 1024;
const GB = 1024 * MB;
const storage = async (request: APIRequestContext, data: object) => expect((await request.post("/__test/storage", { data })).ok()).toBe(true);
async function asReadDevice(page: Page, request: APIRequestContext) {
  const cred = await credentialOf(page);
  expect((await request.post("/__test/set-tier", { data: { tier: "read" }, headers: { Authorization: `Bearer ${cred}` } })).ok()).toBe(true);
}

const NEAR = "快满了。满了以后，新的图片和文件存不进来。";
const FULL = "空间满了，新的图片和文件存不进来。文字和链接照常能存。删掉一些带图片或文件的条目，腾出空间就能再存。";

test("manage tier: the line is under 'your data', in its forms, with the small line from nine tenths on", async ({ page, request }) => {
  await signIn(page);
  await page.goto("/assistants/account");
  const line = page.getByTestId("your-data").getByTestId("storage-used");
  const hint = page.getByTestId("your-data").getByTestId("storage-hint");
  await expect(line).toHaveText("已用 320 MB / 1 GB");
  await expect(hint).toHaveCount(0);
  for (const [used, text, small] of [
    [0, "已用 不到 1 MB / 1 GB", null],
    [1000 * MB, "已用 1000 MB / 1 GB", NEAR],
    [GB * 0.9 - 1, "已用 921 MB / 1 GB", null],
    [GB * 0.9, "已用 921 MB / 1 GB", NEAR],
    [GB - 1, "已用 1023 MB / 1 GB", NEAR],
    [GB, "已用 1.0 GB / 1 GB", FULL],
    [GB + 200 * MB, "已用 1.1 GB / 1 GB", FULL],
  ] as const) {
    await storage(request, { used_bytes: Math.ceil(used) });
    await page.reload();
    await expect(line).toHaveText(text);
    if (small) await expect(hint).toHaveText(small);
    else await expect(hint).toHaveCount(0);
  }
  // The small line is the usage line's size and colour, and the text about the download stands apart from both.
  const [a, b] = await Promise.all([line, hint].map((l) => l.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).fontSize].join())));
  expect(b).toBe(a);
  const gap = async () => (await page.getByTestId("data-in").boundingBox())!.y - (await hint.or(line).last().boundingBox())!.y - (await hint.or(line).last().boundingBox())!.height;
  expect(await gap()).toBeGreaterThanOrEqual(16);
  await storage(request, { used_bytes: 320 * MB });
  await page.reload();
  await expect(line).toHaveText("已用 320 MB / 1 GB");
  expect(await gap()).toBeGreaterThanOrEqual(16);
  // The total is the core's number.
  await storage(request, { used_bytes: 320 * MB, quota_bytes: 5 * GB });
  await page.reload();
  await expect(line).toHaveText("已用 320 MB / 5 GB");
});

test("read tier: this device with the way out, the language, then your data: the line, and what needs the manage tier", async ({ page, request }) => {
  await signIn(page);
  await asReadDevice(page, request);
  await page.goto("/account");
  const account = page.getByTestId("device-account");
  const data = account.locator('[data-part="storage"]');
  await expect(data.getByTestId("storage-used")).toHaveText("已用 320 MB / 1 GB");
  await expect(account.locator("section > h2").first()).toHaveText("这台设备");
  expect((await account.locator("section > h2").allTextContents()).slice(0, 3)).toEqual(["这台设备", "语言", "你的数据"]);
  // Signing out, and what it does, are in "this device".
  const device = account.locator('[data-part="device"]');
  await expect(device.getByTestId("device-name")).toBeVisible();
  await expect(device.getByTestId("sign-out")).toBeVisible();
  await expect(device).toContainText("退出会撤掉这台设备。");
  // Under "your data": the usage line, and on the next line where the download and the deletion are.
  await expect(data.locator("p")).toHaveText(["已用 320 MB / 1 GB", "下载数据和删除账户，要用管理档的设备。"]);
  await storage(request, { used_bytes: GB });
  await page.reload();
  await expect(data.locator("p")).toHaveText(["已用 1.0 GB / 1 GB", "空间满了，新的图片和文件存不进来。文字和链接照常能存。要腾出空间，得在管理档的设备上删掉一些带图片或文件的条目。", "下载数据和删除账户，要用管理档的设备。"]);
  // The same in English.
  await reset(request, { account_lang: "en" });
  await storage(request, { used_bytes: GB });
  await signIn(page);
  await asReadDevice(page, request);
  await page.goto("/account");
  await expect(page.locator('[data-part="storage"] p')).toHaveText(["1.0 GB of 1 GB used", "Your storage is full, so new images and files can’t be saved. Text and links can still be saved. To make room, you need a device with the manage tier to delete some items with images or files.", "Downloading the data and deleting the account need a device with the manage tier."]);
});

test("English: '320 MB of 1 GB used', 'Less than 1 MB of 1 GB used', a comma in 1,023, and the small lines", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  await signIn(page);
  await page.goto("/assistants/account");
  const line = page.getByTestId("storage-used");
  await expect(line).toHaveText("320 MB of 1 GB used");
  await storage(request, { used_bytes: 12 });
  await page.reload();
  await expect(line).toHaveText("Less than 1 MB of 1 GB used");
  await storage(request, { used_bytes: GB - 1 });
  await page.reload();
  await expect(line).toHaveText("1,023 MB of 1 GB used");
  await expect(page.getByTestId("storage-hint")).toHaveText("Your storage is almost full. Once it’s full, new images and files can’t be saved.");
  await storage(request, { used_bytes: GB + 200 * MB });
  await page.reload();
  await expect(line).toHaveText("1.1 GB of 1 GB used");
  await expect(page.getByTestId("storage-hint")).toHaveText("Your storage is full, so new images and files can’t be saved. Text and links can still be saved. Delete some items with images or files to make room for new ones.");
});

test("a core that sends no storage numbers: no line, nothing said to have failed", async ({ page, request }) => {
  await storage(request, { none: true });
  await signIn(page);
  await page.goto("/assistants/account");
  await expect(page.getByTestId("your-data")).toBeVisible();
  await expect(page.getByTestId("storage-used")).toHaveCount(0);
  expect(await page.locator(".said, [role=alert]").count()).toBe(0);
  await asReadDevice(page, request);
  await page.goto("/account");
  await expect(page.getByTestId("device-account")).toBeVisible();
  await expect(page.getByTestId("storage-used")).toHaveCount(0);
  await expect(page.getByTestId("storage-hint")).toHaveCount(0);
  // "Your data" is still there, with the one sentence it always has.
  await expect(page.locator('[data-part="storage"] p')).toHaveText(["下载数据和删除账户，要用管理档的设备。"]);
  expect(await page.locator(".said, [role=alert]").count()).toBe(0);
});
