// Internal QA #98: first-run wording. Four things, in both languages:
//  1 an empty account is told the next step, not that the assistant "has not come yet";
//  2 the Rules page has examples, its range for the days, and says "triage";
//  3 what each permission is, as the core really treats it, is said where one is chosen (the Devices page has none since web#434);
//  4 Account says the interface language changed, and promises nothing about later analyses (QA #18 is open).
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, openInbox, wide } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

/**
 * No screen has a status bar (web#282 a phone, web#285 every other width), and Today has no line under its title for an
 * account that has saved nothing or whose assistant is expected on its first visit: the next step is said by Getting
 * started, on the same page. What is still held is that nothing says the assistant has not come.
 */
async function saysNothingOfIt(page: Page) {
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.getByTestId("today-line")).toHaveCount(0);
  await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/还没来过|has not come yet/i);
}
const saveButton = (page: Page) => page.locator(".inbox").getByRole("button", { name: /^(存入|Save)$/ });

test.describe("QA #98 (1): an empty account", () => {
  test("in Chinese Getting started gives the next step, and nothing says the assistant has not come", async ({ page, request }) => {
    await reset(request, { empty: true, never_came: true });
    await signIn(page);
    await expect(page.getByTestId("start")).toBeVisible();
    await saysNothingOfIt(page);
    // Getting started's first step speaks of the "+" at the foot, at every width (web#283, web#285).
    await expect(page.getByTestId("start")).toContainText(wide(page) ? "点左下角的「+」，把链接或文字贴进去，或者直接写。" : "复制一个链接或一段文字，回到这里点下面的「+」，就存进来了。想自己写，按住「+」。");
  });

  test("in English Getting started gives the next step, and nothing says the assistant has not come", async ({ page, request }) => {
    await reset(request, { empty: true, never_came: true, account_lang: "en" });
    await signIn(page);
    await expect(page.getByTestId("start")).toBeVisible();
    await saysNothingOfIt(page);
    await expect(page.getByTestId("start")).toContainText(wide(page) ? "Click “+” at the bottom left, then paste a link or some text, or just write." : "Copy a link or some text, come back here and tap “+” below, and it’s saved. To write your own, press and hold “+”.");
  });

  test("once something is waiting for an assistant that has never come, that is not trouble: no line, no mark, and the card says it was received", async ({ page, request }) => {
    await reset(request, { empty: true, never_came: true });
    await signIn(page);
    await openInbox(page);
    await page.locator(".inbox-box").fill("https://example.com/first-thing-98");
    await saveButton(page).click();
    // The notice says what was saved, a link by its host (web#283, web#285).
    await expect(saidSentence(page)).toHaveText("已存入：链接 example.com");
    // An assistant expected on its first visit is not trouble: no row, no mark, and the card says it was received.
    const cards = page.locator(".page.today li.today-row");
    await expect(cards).toHaveCount(1);
    await expect(cards.getByTestId("mark")).toHaveText("已收到");
    await saysNothingOfIt(page);
  });
});

test.describe("QA #98 (2): the Rules page", () => {
  test("in Chinese: two examples, the range for the days, and the saved rule is not replaced by the example", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/assistants/rules");
    const box = page.getByRole("textbox", { name: "规则" });
    await expect(box).toHaveAttribute("placeholder", "例如：\n订阅邮件和促销：保留 7 天。\n来自 arxiv.org 的：保留 365 天。");
    // What is saved stays in the box; the placeholder only shows when the box is empty.
    await expect(box).toHaveValue(/保留 90 天/);
    await expect(page.getByTestId("expiry-note")).toHaveText("1 到 6 个，每个 1 到 365 天，用逗号隔开。");
  });

  test("in English: examples, the range, and it says triage, not the dispatch step or a first sort", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, "/assistants/rules");
    const box = page.getByRole("textbox", { name: "Rules" });
    await expect(box).toHaveAttribute("placeholder", "For example:\nNewsletters and promotions: keep 7 days.\nAnything from arxiv.org: keep 365 days.");
    await expect(page.getByTestId("expiry-note")).toHaveText("1 to 6 values, each 1 to 365 days, separated by commas.");
    const main = page.locator("main");
    await expect(main).toContainText("What you tell triage:");
    await expect(main).toContainText("Where triage says nothing");
    await expect(main).not.toContainText(/dispatch step|first sort/i);
    // The range is enforced as it is said: seven values are refused with the sentence.
    const days = page.getByLabel(/Kept for/);
    await days.fill("1, 2, 3, 4, 5, 6, 7");
    await expect(page.getByTestId("expiry-note")).toHaveText("Enter 1 to 6 numbers, each from 1 to 365.");
  });

  test("an item page in English says triage where it spoke of the dispatch step", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await signIn(page, "/item/it_worth");
    // The page no longer carries a paragraph of explanation; what it says about who set a value is the short note under the control.
    await expect(page.getByTestId("assistant-note")).toHaveText("Set when the item was sorted. Choose another to change it.");
    await expect(page.locator("main")).not.toContainText(/dispatch step/i);
  });
});

// The Devices page no longer has a permission to choose for each device (web#434: signed-in devices are rows, a
// device that only saves is a key). What each permission is, is said where one is chosen: on the page that allows a
// new device.
test.describe("QA #98 (3): what each permission is", () => {
  const ask = async (page: Page, request: import("@playwright/test").APIRequestContext) => {
    const made = await (await request.post("/__test/device-code", { data: { device_name: "Kindle 墨水屏", client: "eink", requested_tier: "manage" } })).json();
    await signIn(page, `/approve?code=${made.code}`);
  };

  test("in Chinese each permission has one sentence where it is chosen, and the Devices page has none to choose", async ({ page, request }) => {
    await reset(request);
    await ask(page, request);
    for (const sentence of ["只能存入，看不到任何内容", "能读，能对解读和每日摘要做动作", "还能管理助手、规则、设备、条目和账户"]) await expect(page.locator(".standalone-box")).toContainText(sentence);
    await page.goto("/assistants/devices");
    await expect(page.getByTestId("device-rows")).toBeVisible();
    await expect(page.getByTestId("tier-legend")).toHaveCount(0);
    await expect(page.getByTestId("tier-hint")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("不能调到");
  });

  test("in English the same three sentences", async ({ page, request }) => {
    await reset(request, { account_lang: "en" });
    await ask(page, request);
    for (const sentence of ["can only save and sees no content", "can read and act on analyses and daily digests", "can also manage assistants, rules, devices, items and the account"]) await expect(page.locator(".standalone-box")).toContainText(sentence);
    await page.goto("/assistants/devices");
    await expect(page.getByTestId("device-rows")).toBeVisible();
    await expect(page.getByTestId("tier-legend")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/above what it asked/i);
  });
});

test.describe("QA #98 (4): the language change", () => {
  test("it says the interface language changed and that what exists is not translated, and promises nothing more", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/assistants/account");
    await expect(page.getByTestId("language-changed")).toHaveCount(0);
    await expect(page.getByTestId("language-hint")).toHaveText("已有的解读和每日摘要不会重新翻译。");

    await page.getByTestId("language").selectOption("en");
    await expect(page.getByTestId("language-changed")).toHaveText("Interface language changed.");
    await expect(page.getByTestId("language-hint")).toHaveText("Analyses and daily digests that already exist are not translated.");
    // No word on what later analyses are written in: that is not promised while QA #18 is open.
    await expect(page.locator("main")).not.toContainText(/New analyses|written in this language|will be written/i);

    await page.getByTestId("language").selectOption("zh");
    await expect(page.getByTestId("language-changed")).toHaveText("界面语言已更改。");
    await expect(page.locator("main")).not.toContainText(/新的解读|用这种语言写/);
  });
});
