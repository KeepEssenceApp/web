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

test("manage tier: the line is under 'your data', in the three forms", async ({ page, request }) => {
  await signIn(page);
  await page.goto("/assistants/account");
  const line = page.getByTestId("your-data").getByTestId("storage-used");
  await expect(line).toHaveText("已用 320 MB / 1 GB");
  for (const [used, text] of [
    [0, "已用 不到 1 MB / 1 GB"],
    [GB - 1, "已用 1023 MB / 1 GB"],
    [GB, "已用 1.0 GB / 1 GB"],
    [GB + 200 * MB, "已用 1.1 GB / 1 GB"],
  ] as const) {
    await storage(request, { used_bytes: used });
    await page.reload();
    await expect(line).toHaveText(text);
  }
  // The total is the core's number.
  await storage(request, { used_bytes: 320 * MB, quota_bytes: 5 * GB });
  await page.reload();
  await expect(line).toHaveText("已用 320 MB / 5 GB");
});

test("read tier: the small account page has the same line under the same heading", async ({ page, request }) => {
  await signIn(page);
  await asReadDevice(page, request);
  await page.goto("/account");
  const data = page.getByTestId("device-account").locator('[data-part="storage"]');
  await expect(data.locator("h2")).toHaveText("你的数据");
  await expect(data.getByTestId("storage-used")).toHaveText("已用 320 MB / 1 GB");
});

test("English: '320 MB of 1 GB used', 'Less than 1 MB of 1 GB used', and a comma in 1,023", async ({ page, request }) => {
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
});

test("a core that sends no storage numbers: no line, no section for it, nothing said to have failed", async ({ page, request }) => {
  await storage(request, { none: true });
  await signIn(page);
  await page.goto("/assistants/account");
  await expect(page.getByTestId("your-data")).toBeVisible();
  await expect(page.getByTestId("storage-used")).toHaveCount(0);
  await expect(page.locator(".said, [role=alert]")).toHaveCount(0);
  await asReadDevice(page, request);
  await page.goto("/account");
  await expect(page.getByTestId("device-account")).toBeVisible();
  await expect(page.getByTestId("storage-used")).toHaveCount(0);
  await expect(page.locator('[data-part="storage"]')).toHaveCount(0);
  await expect(page.locator(".said, [role=alert]")).toHaveCount(0);
});
