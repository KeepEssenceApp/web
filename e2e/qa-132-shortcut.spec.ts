import { expect, test } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

// internal-qa#132: the iPhone shortcut asks for its save-only permission once, through
// /approve?code=…&from=shortcut&name=…. After "Allow" its owner runs it once more in the Shortcuts app, from its
// card, and it finishes the save it kept. The page runs nothing by a name (web#417, internal-qa#196: the card on a
// phone may be named otherwise than the shortcut says, and an address with that name finds nothing): it says which
// card to tap, by how its name begins, and its button opens the app. The name is said only when it is one of ours.
test.skip(!FAKE, "needs the fake's device-code hook");

const NAME = "存入 KeepEssence";
// Where the button goes: the Shortcuts app, and no shortcut by a name; nothing is handed over, the short code least of all.
const APP = "shortcuts://";
const PLAY = "\u25B6\uFE0E";
/** The sentence after "Allow", for a shortcut that says `name` (settled by user experience as drafted, web#417 c7792358247). */
const allowed = (name: string) =>
  `已允许，还差一步。点下面的按钮打开「快捷指令」，找到名字以「${name}」开头的那一条（后面可能带个数字），点它右上角的 ${PLAY}；没有 ${PLAY} 就点它本身。点一次就够，它会接着存。`;

async function shortcutCode(request: import("@playwright/test").APIRequestContext, client = "shortcut", tier = "save") {
  return (await request.post("/__test/device-code", { data: { device_name: "KeepEssence iPhone 快捷指令", client, requested_tier: tier } })).json();
}

/**
 * Where the page went, or tried to go, in the Shortcuts app: by itself or by a press of a link. The browser here
 * cannot open `shortcuts:`; each such navigation is kept and not followed (the Navigation API sees both kinds).
 */
const watchLeaving = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { ran: string[]; navigation?: EventTarget };
    w.ran = [];
    w.navigation?.addEventListener("navigate", (e) => {
      const to = (e as unknown as { destination: { url: string } }).destination.url;
      if (!to.startsWith("shortcuts:")) return;
      w.ran.push(to);
      e.preventDefault();
    });
  });
const ran = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { ran: string[] }).ran);

test("#132: signed out, sign in, allow: the page says which card to tap and offers a button that opens the Shortcuts app; it does not leave by itself, and no address names a shortcut or carries the short code", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await watchLeaving(page);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  // The short page: someone sent here by a share saw no short code, so there is none to compare and no tier to pick.
  await expect(page.getByTestId("approve-ask")).toBeVisible();
  await expect(page.getByTestId("short-code")).toHaveCount(0);
  await expect(page.locator('input[name="tier"]')).toHaveCount(0);
  await page.getByRole("button", { name: "允许" }).click();
  const said = page.getByTestId("approve-result");
  await expect(said).toHaveText(allowed(NAME));
  // The mark of the button that runs a shortcut from its card is drawn as on the install page: read out by the button's name.
  await expect(said.getByRole("img", { name: "播放" })).toHaveCount(2);
  const button = page.getByTestId("shortcut-return");
  await expect(button).toHaveAttribute("href", APP);
  await expect(button).toHaveText("打开快捷指令");
  // The sentence is read first: it stands above the button, and the page has not gone anywhere by itself.
  expect((await said.boundingBox())!.y + (await said.boundingBox())!.height).toBeLessThanOrEqual((await button.boundingBox())!.y + 1);
  await page.waitForTimeout(600);
  expect(await ran(page)).toEqual([]);
  await expect(page).toHaveURL(/\/approve\?code=/);
  // The one link to the Shortcuts app on the page, and nothing on it runs or opens a shortcut by a name.
  await expect(page.locator("a[href^='shortcuts:']")).toHaveCount(1);
  await expect(page.locator("[href*='run-shortcut'], [href*='open-shortcut'], [href*='name='], [href*='input='], [href*='keepessence-approve']")).toHaveCount(0);
  expect(await button.getAttribute("href")).not.toContain(made.code);
  // Pressed, it asks for the app and nothing else.
  await button.click();
  await expect.poll(() => ran(page)).toEqual([APP]);
  await expect(page).toHaveURL(/\/approve\?code=/);

  // The shortcut gets its save-only credential once; the page never shows it.
  const poll = await (await request.get(`/v1/device-codes/${made.code}`, { headers: { Authorization: `Bearer ${made.poll_secret}` } })).json();
  expect(poll.status).toBe("approved");
  expect(poll.grant.device.tier).toBe("save");
  expect(await page.content()).not.toContain(poll.grant.credential);
});

test("#132: allowed, and nothing seen to come in after twenty seconds in front: the card that says so keeps the button that opens the Shortcuts app; pressed there, it asks for the app and nothing else", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await watchLeaving(page);
  await page.clock.install();
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(NAME)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(allowed(NAME));
  // Someone who reads the sentence slowly is still on the page when it turns: the twenty seconds are as they were.
  await page.clock.runFor(15000);
  await expect(page.getByTestId("approve-late")).toHaveCount(0);
  await page.clock.runFor(10000);
  const late = page.getByTestId("approve-late");
  await expect(late).toBeVisible();
  await expect(page.getByTestId("approve-result")).toHaveCount(0);
  // The same button, by the same name, to the same address; the one link to the Shortcuts app on the page.
  const button = late.getByTestId("shortcut-return");
  await expect(button).toHaveText("打开快捷指令");
  await expect(button).toHaveAttribute("href", APP);
  await expect(page.locator("a[href^='shortcuts:']")).toHaveCount(1);
  await expect(page.locator("[href*='run-shortcut'], [href*='open-shortcut'], [href*='name='], [href*='input='], [href*='keepessence-approve']")).toHaveCount(0);
  // Under the two small lines about the Shortcuts app, above the way to Today.
  const at = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!;
  expect((await at(late.getByTestId("approve-late-several"))).y + (await at(late.getByTestId("approve-late-several"))).height).toBeLessThanOrEqual((await at(button)).y);
  expect((await at(button)).y + (await at(button)).height).toBeLessThanOrEqual((await at(late.getByTestId("approve-late-see"))).y);
  // The card did not leave by itself; pressed, the button asks for the app and nothing else.
  expect(await ran(page)).toEqual([]);
  await button.click();
  await expect.poll(() => ran(page)).toEqual([APP]);
  await expect(page).toHaveURL(/\/approve\?code=/);
  await expect(late).toBeVisible();
});

test("#132: a name that is not one of ours is not said; ours is, and the button is the same", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent("Delete Everything")}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(allowed(NAME));
  expect(await page.content()).not.toContain("Delete Everything");
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", APP);
});

test("#132: a card with a number after its name (a second download) is told by how its name begins; the numbered name itself is not one of ours and is not said", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  // The shortcut says the name it was built with, whatever its card is called; were it to say the card's, it is not on the list.
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(`${NAME} 11`)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(allowed(NAME));
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", APP);
});

test("#132: a numbered test build is named by its own name", async ({ page, request }) => {
  await reset(request);
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent("存入 KeepEssence r5")}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(allowed("存入 KeepEssence r5"));
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", APP);
});

test("#132 r7: the debug build is named by its own exact name, and only that one", async ({ page, request }) => {
  await reset(request);
  const DEBUG = `${NAME} 调试`;
  const made = await shortcutCode(request);
  await signIn(page, `/approve?code=${made.code}&from=shortcut&name=${encodeURIComponent(DEBUG)}`);
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.getByTestId("approve-result")).toHaveText(allowed(DEBUG));
  await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", APP);
  for (const near of [`${NAME} 调试版`, `${NAME}（调试）`, `${NAME} Debug`, `${NAME} 调试 `]) {
    const other = await shortcutCode(request);
    await page.goto(`/approve?code=${other.code}&from=shortcut&name=${encodeURIComponent(near)}`);
    await page.getByRole("button", { name: "允许" }).click();
    await expect(page.getByTestId("approve-result")).toHaveText(allowed(NAME));
    await expect(page.getByTestId("shortcut-return")).toHaveAttribute("href", APP);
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

test("#132: refusing never offers the way to the Shortcuts app", async ({ page, request }) => {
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
