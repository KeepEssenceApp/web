// Internal QA #118, Project's addition (comment 7247431029): the allow page of a request that is gone.
//
// After a request lapsed, was refused or was used, the page said only "Allow an assistant / It is no longer
// available." and its one link took you to Today. Someone who opened that link from outside (a pasted tab) did
// not know where to start again. The page now adds one sentence under the core's own: go back to the product
// you are connecting and connect again there, and it opens a new allow page.
//
// Kept apart from the connect guide's "when it did not connect" block and from the candidate wording, so each
// is checked on its own. The sentence is not a link (the page does not know which product), the way back to
// Today is not offered as the recovery, and a failure that is not "gone" does not get it.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seeded authorization requests");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const WORDS: Record<Lang, { title: string; gone: string; next: string; refuse: string; allow: string }> = {
  zh: {
    title: "允许一个助手",
    gone: "它已经不在了。",
    next: "回到你正在接入的那个产品，在那边重新连接，它会打开一个新的允许页。",
    refuse: "拒绝",
    allow: "允许",
  },
  en: {
    title: "Allow an assistant",
    gone: "It is no longer available.",
    next: "Go back to the product you are connecting, connect again there, and it will open a new allow page.",
    refuse: "Refuse",
    allow: "Allow",
  },
};
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);

/** What is on the page of a request that is gone: the core's sentence, then the one that says where to start again. */
async function expectGone(page: Page, lang: Lang) {
  const w = WORDS[lang];
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(w.title);
  await expect(page.locator('[role="alert"]')).toHaveText(w.gone);
  const next = page.getByTestId("authorize-gone-next");
  await expect(next).toHaveText(w.next);
  // Not a link, and nothing in the box takes you anywhere: the only link on the page is the logo, to Today.
  await expect(next.locator("a")).toHaveCount(0);
  await expect(page.locator(".standalone-box a")).toHaveCount(0);
  await expect(page.locator("a")).toHaveCount(1);
  // The core's sentence comes first, the new one right below it.
  const alert = (await page.locator('[role="alert"]').boundingBox())!;
  const below = (await next.boundingBox())!;
  expect(below.y).toBeGreaterThan(alert.y);
}

for (const lang of ["zh", "en"] as const) {
  test(`#118: a refused request, opened again from outside, says where to start again (${lang}, 390 x 844)`, async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await pickLang(page, lang);
    await signIn(page, "/authorize?request=req_demo");
    const before = (await state(request)).counts.assistants;
    await page.getByRole("button", { name: WORDS[lang].refuse }).click();
    await expect(page).toHaveURL(/\/__test\/oauth-done\?allowed=0/);

    // The link just used, pasted into a tab: not reached from anywhere inside the app.
    await page.goto("/authorize?request=req_demo");
    await expectGone(page, lang);
    // Both sentences are on the first screen and nothing is wider than it.
    const next = (await page.getByTestId("authorize-gone-next").boundingBox())!;
    expect(next.y + next.height).toBeLessThan(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Nothing was added to the list by looking at it or refusing.
    expect((await state(request)).counts.assistants).toBe(before);
  });

  test(`#118: a request used by another tab gets the same sentence when Allow is pressed (${lang})`, async ({ page, context }) => {
    await pickLang(page, lang);
    await signIn(page, "/authorize?request=req_demo");
    await expect(page.locator(".who")).toBeVisible();
    // The same request is decided in another tab while this form is still open.
    const other = await context.newPage();
    await other.goto("/authorize?request=req_demo");
    await other.getByRole("button", { name: WORDS[lang].refuse }).click();
    await expect(other).toHaveURL(/\/__test\/oauth-done\?allowed=0/);
    await other.close();

    await page.locator('.standalone-box input[type="text"]').fill("阿聊");
    await page.getByRole("button", { name: WORDS[lang].allow }).click();
    await expect(page.locator('[role="alert"]')).toHaveText(WORDS[lang].gone);
    await expect(page.getByTestId("authorize-gone-next")).toHaveText(WORDS[lang].next);
    await expect(page.locator(".standalone-box a")).toHaveCount(0);
  });
}

test("#118: a failure that is not 'gone' does not get the sentence (a name that is taken, a read that cannot be made)", async ({ page }) => {
  await signIn(page, "/authorize?request=req_demo");
  // The core refuses a name that is taken, and says so; the request is still there.
  await page.locator('.standalone-box input[type="text"]').fill("阿读");
  await page.getByRole("button", { name: "允许" }).click();
  await expect(page.locator('[role="alert"]')).not.toBeEmpty();
  await expect(page.locator('[role="alert"]')).not.toHaveText(WORDS.zh.gone);
  await expect(page.getByTestId("authorize-gone-next")).toHaveCount(0);

  // The request cannot be read at all (no answer): that is "offline", not "gone".
  await page.route("**/v1/oauth/requests/req_agent", (route) => route.abort());
  await page.goto("/authorize?request=req_agent");
  await expect(page.locator('[role="alert"]')).toBeVisible();
  await expect(page.locator('[role="alert"]')).not.toHaveText(WORDS.zh.gone);
  await expect(page.getByTestId("authorize-gone-next")).toHaveCount(0);
});
