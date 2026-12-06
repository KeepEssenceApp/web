import { expect, test } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

// internal-qa#132: the iPhone shortcut asks for its save-only permission once, through
// /approve?code=…&from=shortcut&name=…. After "Allow" the page runs the shortcut back by name with the
// short code, so that it saves the link it was given; it never runs back anything else.
test.skip(!FAKE, "needs the fake's device-code hook");

const NAME = "存入 KeepEssence";
const back = (name: string, code: string) =>
  `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(`keepessence-approve:${code}`)}`;

async function shortcutCode(request: import("@playwright/test").APIRequestContext, client = "shortcut", tier = "save") {
  return (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone 快捷指令", client, requested_tier: tier } })).json();
}

/** Where the page tried to go: the browser cannot open shortcuts: here, but it does ask for it. */
function recordLeaving(page: import("@playwright/test").Page) {
  const left: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith("shortcuts:")) left.push(r.url());
  });
  return left;
}

test("#132: signed out, sign in, allow: the page runs the shortcut back with the short code and offers a button", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  const left = recordLeaving(page);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  // The short page: someone sent here by a share saw no short code, so there is none to compare and no tier to pick.
  await expect(page.getByTestId("approve-ask")).toBeVisible();
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  await expect(page.locator('input[name="tier"]')).toHaveCount(0);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(
    `已允许。正在回到「快捷指令」存入刚才的内容。没有自动回去，就点下面的按钮，或在「快捷指令」里运行一次「${NAME}」。`,
  );
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", back(NAME, made.code));
  await expect(page.getByTestId("shortcut-return")).toHaveText("回到快捷指令");
  // Asked to go there once, by itself; the page stays where it is when the system does not follow.
  await expect.poll(() => left).toEqual([back(NAME, made.code)]);
  await expect(page).toHaveURL(/\/approve\?code=/);

  // The shortcut gets its save-only credential once; the page never shows it.
  const poll = await (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();
  expect(poll.status).toBe("approved");
  expect(poll.grant.device.tier).toBe("save");
  expect(await page.content()).not.toContain(poll.grant.credential);
});

test("#132: a name that is not one of ours is not run back; ours is", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent("Delete Everything")}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", back(NAME, made.code));
});

test("#132: a numbered test build is run back by its own name", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent("存入 KeepEssence r5")}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", back("存入 KeepEssence r5", made.code));
});

test("#132 r7: the debug build is run back by its own exact name, and only that one", async ({ page, request }) => {
  await reset(request);
  const DEBUG = `${NAME} 调试`;
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(DEBUG)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", back(DEBUG, made.code));
  for (const near of [`${NAME} 调试版`, `${NAME}（调试）`, `${NAME} Debug`, `${NAME} 调试 `]) {
    const other = await shortcutCode(request);
    await page.goto(`/approve?code=${other.code}&from=shortcut&name=${encodeURIComponent(near)}`);
    await page.getByRole("button", { name: "允许" }).click();
    await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", back(NAME, other.code));
  }
});

test("#132: without from=shortcut, or for another client or tier, approving is as before", async ({ page, request }) => {
  await reset(request);
  const plain = await shortcutCode(request);
  await signIn(page, `/approve?code=${plain.code}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已允许。KeepEssence iPhone 快捷指令 可以用了。");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "设备" })).toBeVisible();

  const other = await shortcutCode(request, "eink", "save");
  await page.goto(`/approve?code=${other.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已允许。KeepEssence iPhone 快捷指令 可以用了。");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);

  const read = await shortcutCode(request, "shortcut", "read");
  await page.goto(`/approve?code=${read.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
});

test("#132: refusing never runs the shortcut back", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await page.getByRole("button", { name: "拒绝" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText("已拒绝。");
  await expect(page.getByTestId("shortcut-return")).toHaveCount(0);
});

test("#132: the signed shortcut is served for download under its release name", async ({ request }) => {
  const res = await request.get(`/ios/${encodeURIComponent(NAME)}.shortcut`);
  expect(res.status()).toBe(200);
  const body = await res.body();
  // Apple-signed shortcuts are an Apple Encrypted Archive ("AEA1"), not a plain plist.
  expect(body.subarray(0, 4).toString("latin1")).toBe("AEA1");
});

test("#132 r7.8: no debug copy is served beside the published shortcut", async ({ request }) => {
  // The published shortcut saves through the page at /save and has no debug copy. The one that went out with r7.5
  // saves by itself as a device of the account, so it is not left at its old address: whatever answers there
  // (the app's own page, for an address that is no file) is not a signed shortcut.
  const res = await request.get(`/ios/${encodeURIComponent(`${NAME} 调试`)}.shortcut`);
  const body = await res.body();
  expect(body.subarray(0, 4).toString("latin1")).not.toBe("AEA1");
});
