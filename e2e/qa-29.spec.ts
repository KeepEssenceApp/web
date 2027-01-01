// QA #29: with no daily digest, no sentence says or implies that no assistant has come.
// Each of the core's four reasons has its own sentence on the digest page, on today's day (ticket 904: a day of the
// past says only that it has no digest, and an account with no digest at all what a digest will be). Today says the reason in one quiet line under
// its title once the digest is due (no screen has a status bar since web#285); before its hour none is missing, and
// Today says nothing.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn, todayHeld } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and its no_digest_reason hook");

const why = (page: Page) => page.getByTestId("digest-why");
/** Today's line about the digest, under its title: at every width. */
const onToday = (page: Page) => page.locator(".page-head").getByTestId("today-no-digest");
/** Today's head says the reason and nothing against it: no status bar, and no line about the assistants. */
async function todaySays(page: Page, reason: string, text: string) {
  await page.goto("/");
  await expect(onToday(page)).toHaveText(text);
  await expect(onToday(page)).toHaveAttribute("data-reason", reason);
  await expect(page.locator(".status")).toHaveCount(0);
  await expect(page.getByTestId("today-line")).toHaveCount(0);
  await expect(page.locator(".page-head")).not.toContainText(CONTRADICTION);
}
/** What the old sentences said or implied: that no assistant has come, or that one is awaited. */
const CONTRADICTION = /没有助手来|助手还没来|等助手|no assistant (has )?c[ao]me|waiting for an assistant/i;

async function clean(page: Page) {
  await expect(page.getByTestId("digest-empty")).toHaveAttribute("data-reason", /.+/);
  await expect(page.getByTestId("digest-empty")).not.toContainText(CONTRADICTION);
  // Neither the rules a digest is made by nor the name of a time zone is on this screen (ticket 904).
  expect(await page.locator("body").innerText()).not.toMatch(/Asia\/Shanghai|至多一份|at most one a day/);
}
/** Today's own day of the daily digest's page. */
const TODAY = async (page: Page) => `/digest/${await todayHeld(page)}`;

test("QA #29: not_yet_time — before 21:00 the sentences speak of the time, not of an assistant", async ({ page, request }) => {
  await reset(request, { empty: true, no_digest_reason: "not_yet_time" });
  await signIn(page, await TODAY(page));
  await expect(page.getByTestId("digest-none")).toHaveText("今天的每日摘要还没写。");
  await expect(why(page)).toHaveText("每天 21:00 以后写。今天还没有解读好的条目。");
  await expect(page.getByTestId("digest-writer")).toHaveCount(0);
  await clean(page);
  // Before its hour no digest is missing: Today has no line about it.
  await page.goto("/");
  await expect(page.locator(".page-head h1")).toBeVisible();
  await expect(page.getByTestId("start")).toBeVisible();
  await expect(onToday(page)).toHaveCount(0);
  await expect(page.getByTestId("today-line")).toHaveCount(0);
  await expect(page.locator(".page-head")).not.toContainText(CONTRADICTION);
});

test("QA #29: nothing_analysed — after 21:00 with no analysis, the sentences say there is nothing to write from", async ({ page, request }) => {
  await reset(request, { empty: true, no_digest_reason: "nothing_analysed" });
  await signIn(page, await TODAY(page));
  await expect(page.getByTestId("digest-none")).toHaveText("今天没有每日摘要。");
  await expect(why(page)).toHaveText("今天没有解读好的条目，所以今晚不写。");
  await expect(page.getByTestId("digest-writer")).toHaveCount(0);
  await clean(page);
  await todaySays(page, "nothing_analysed", "今天还没有解读，所以没有每日摘要");
});

test("QA #29: no_assistant — nobody is set to write the digest; the sentences do not say that no assistant came", async ({ page, request }) => {
  await reset(request, { no_digest_reason: "no_assistant" });
  await signIn(page, await TODAY(page));
  await expect(why(page)).toHaveText("还没有指定写每日摘要的助手，所以不会写。指定一个就有了。");
  await expect(page.getByTestId("digest-empty").getByRole("link", { name: "去设置" })).toHaveAttribute("href", "/assistants");
  await expect(page.getByTestId("digest-writer")).toHaveCount(0);
  await clean(page);
  // The built-in assistant came minutes ago: the reason stands alone, with no mark of trouble on the settings' entry.
  await todaySays(page, "no_assistant", "没有指定出每日摘要的助手，所以今天不会出");
  await expect(page.getByTestId("nav-trouble")).toHaveCount(0);
});

test("QA #29: waiting_for_assistant — the digest is due, and the assistant that writes it is named with its next visit", async ({ page, request }) => {
  await reset(request, { no_digest_reason: "waiting_for_assistant" });
  await signIn(page, await TODAY(page));
  await expect(why(page)).toHaveText(/^已经过了 21:00，今天有 \d+ 条解读。内置助手下次来的时候写。$/);
  // When it last came is said in a way that agrees with the sentence above it.
  await expect(page.getByTestId("digest-writer")).toHaveText(/^内置助手上次是.+来的。$/);
  await clean(page);
  await todaySays(page, "waiting_for_assistant", "今天的每日摘要该出了：内置助手下次来时出");
  await expect(page.getByTestId("nav-trouble")).toHaveCount(0);

  // The name is the one of whoever holds the daily digest role.
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  expect((await page.request.patch("/v1/settings", { headers, data: { roles: { digest: "as_adu" } } })).ok()).toBe(true);
  await page.goto(await TODAY(page));
  await expect(why(page)).toContainText("阿读下次来的时候写。");
  await expect(page.getByTestId("digest-writer")).toHaveText(/^阿读上次是.+来的。$/);

  // A device with the read tier is told the same.
  expect((await page.request.post("/__test/set-tier", { headers, data: { tier: "read" } })).ok()).toBe(true);
  await page.goto(await TODAY(page));
  await expect(why(page)).toContainText("阿读下次来的时候写。");
});

test("QA #29: in English the four reasons read the same way", async ({ browser, baseURL, request }) => {
  const ctx = await browser.newContext({ locale: "en-US", baseURL });
  const page = await ctx.newPage();
  const texts: Record<string, RegExp> = {
    not_yet_time: /^It’s written after 21:00 each day\. \d+ analysed so far today\.$/,
    nothing_analysed: /^Nothing was analysed today, so none is written tonight\.$/,
    no_assistant: /^No assistant is set to write the daily digest, so none will be written\. Choose one and it will be\.$/,
    waiting_for_assistant: /^It’s past 21:00 and today has \d+ analysed\. Built-in assistant writes it on its next visit\.$/,
  };
  for (const [reason, text] of Object.entries(texts)) {
    await reset(request, { no_digest_reason: reason });
    await signIn(page, await TODAY(page));
    await expect(why(page)).toHaveText(text);
    await expect(page.getByTestId("digest-empty")).not.toContainText(CONTRADICTION);
    // Off the app before what it kept is cleared: a page of the app still standing would read itself again once what
    // is under it has changed, and that would cut across the next address gone to.
    await page.goto("/robots.txt");
    await page.evaluate(() => localStorage.clear());
  }
  await ctx.close();
});
