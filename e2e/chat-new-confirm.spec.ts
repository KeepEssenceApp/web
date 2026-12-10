// project#8 c7579953441 (user experience, after the S23): the red button of "new conversation" never lies under the
// composer. The question is asked under the turns, in the part that scrolls; on the S23's English page the button's lower
// edge was about 8px under the composer's upper edge. The rule: from the button's lower edge to the composer's upper edge
// at least 12 CSS px, with the label on two lines, on a screen 320 wide, with the keyboard up (a shorter viewport), in
// Chinese and in English. What is measured is the distance between the two boxes; no picture is compared.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");
test.beforeEach(async ({ request }) => reset(request));

type Lang = "zh" | "en";
const pickLang = (page: Page, lang: Lang) => page.addInitScript((l) => localStorage.setItem("ke.lang", l), lang);
const YES = { zh: "清掉，开始新对话", en: "Clear chat" };
const GAP = 12;
// A phone, and the same phone with its keyboard up: what is left of the height for the page.
const PHONE = { width: 390, height: 760 };
const KEYBOARD_UP = { width: 390, height: 430 };
const NARROW = { width: 320, height: 640 };

/** The two boxes: how far the red button's lower edge is above the composer's upper edge, and whether all of the button is in what is seen of the transcript. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const yes = document.querySelector('[data-testid="ask-new-yes"]')!.getBoundingClientRect();
    const no = document.querySelector('[data-testid="ask-new-no"]')!.getBoundingClientRect();
    const composer = document.querySelector(".chat-composer")!.getBoundingClientRect();
    const seen = document.querySelector(".chat-scroll")!.getBoundingClientRect();
    return {
      gap: composer.top - Math.max(yes.bottom, no.bottom),
      whole: yes.top >= seen.top && yes.bottom <= seen.bottom && yes.left >= 0 && yes.right <= window.innerWidth,
      height: yes.height,
      fits: document.documentElement.scrollWidth <= window.innerWidth,
    };
  });
async function clear(page: Page) {
  // The page scrolls on its own after the layout changes: the measure is taken once it has come to rest.
  await expect.poll(async () => (await measured(page)).gap).toBeGreaterThanOrEqual(GAP);
  const m = await measured(page);
  expect(m.gap).toBeGreaterThanOrEqual(GAP);
  expect(m.whole).toBe(true);
  expect(m.fits).toBe(true);
  return m;
}
/** A conversation longer than the screen, with "new conversation" just in sight: its lower edge on the transcript's lower edge, the place where the question it opens has the least room. */
async function atNewConversation(page: Page, lang: Lang, size: { width: number; height: number }) {
  await pickLang(page, lang);
  await page.setViewportSize(size);
  await signIn(page, "/item/it_worth/chat");
  for (let n = 1; n <= 3; n++) {
    await page.getByTestId("ask-box").fill(`第 ${n} 轮的问题`);
    await page.getByTestId("ask-send").click();
    await expect(page.getByTestId("ask-answer")).toHaveCount(n);
  }
  await page.locator(".chat-scroll").evaluate((el) => {
    if (el.scrollHeight <= el.clientHeight) throw new Error("the conversation is not longer than the screen");
    el.scrollTop += document.querySelector('[data-testid="ask-new"]')!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
  });
}
async function askToClear(page: Page, lang: Lang) {
  await page.getByTestId("ask-new").click();
  await expect(page.getByTestId("ask-new-yes")).toHaveText(YES[lang]);
}

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: the red button of 'new conversation' is whole and at least 12px above the composer; its words are '${YES[lang]}'`, async ({ page }) => {
    await atNewConversation(page, lang, PHONE);
    await askToClear(page, lang);
    await clear(page);
  });

  test(`${lang}, the keyboard up: asked with the keyboard up, and asked first with the keyboard coming up after, the button stays whole and 12px above the composer`, async ({ page }) => {
    // Asked on the short viewport.
    await atNewConversation(page, lang, KEYBOARD_UP);
    await askToClear(page, lang);
    await clear(page);
    // Asked on the whole screen; then the keyboard comes up and the room for the transcript shrinks from below.
    await page.getByTestId("ask-new-no").click();
    await page.setViewportSize(PHONE);
    await page.locator(".chat-scroll").evaluate((el) => {
      el.scrollTop += document.querySelector('[data-testid="ask-new"]')!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
    });
    await askToClear(page, lang);
    await clear(page);
    await page.setViewportSize(KEYBOARD_UP);
    await clear(page);
    // And down again.
    await page.setViewportSize(PHONE);
    await clear(page);
  });

  test(`${lang}, a screen 320 wide: the button is whole, inside the screen's width, and 12px above the composer`, async ({ page }) => {
    await atNewConversation(page, lang, NARROW);
    await askToClear(page, lang);
    await clear(page);
    await page.setViewportSize({ width: 320, height: 380 });
    await clear(page);
  });

  test(`${lang}, the label on two lines (a longer one, 320 wide): the button is still whole and 12px above the composer`, async ({ page }) => {
    await atNewConversation(page, lang, NARROW);
    await askToClear(page, lang);
    await clear(page);
    // A label too long for one line, put in after the question came up: the button grows under the page's feet.
    await page.getByTestId("ask-new-yes").evaluate((el, lang) => {
      el.textContent = lang === "zh" ? "清掉关于这一条的全部对话，然后从头开始一段新的对话" : "Clear this whole conversation and start a new one from the beginning";
    }, lang);
    // The words are on two lines or more, inside the button (a touch screen's button is tall enough for two as it is).
    const lines = () =>
      page.getByTestId("ask-new-yes").evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        return new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size;
      });
    await expect.poll(lines).toBeGreaterThanOrEqual(2);
    await clear(page);
  });
}

test("while the old conversation is being deleted a line comes up over the box: the button, still there, stays 12px above the composer", async ({ page }) => {
  await atNewConversation(page, "en", KEYBOARD_UP);
  await askToClear(page, "en");
  let letGo = () => {};
  const held = new Promise<void>((done) => (letGo = done));
  await page.route("**/v1/items/it_worth/thread", async (route) => {
    if (route.request().method() === "DELETE") await held;
    await route.continue();
  });
  await page.getByTestId("ask-new-yes").click();
  await expect(page.getByTestId("ask-clearing")).toBeVisible();
  await clear(page);
  letGo();
  await expect(page.getByTestId("ask-new-confirm")).toHaveCount(0);
});
