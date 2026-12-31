// web#926: the notice of a text saved from the inbox counts its characters, and in English one is "1 character",
// not "1 characters". Several are "characters" as before, and Chinese has one form.
//
// The text is typed into the inbox's box by the case: nothing is read from a clipboard. It is made up.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, openInbox, reset, saidSentence, signIn } from "./helpers";

test.skip(!FAKE, "saves through the fake core");

async function saveTyped(page: Page, words: string) {
  await openInbox(page);
  await page.locator(".inbox-box").fill(words);
  await page.getByTestId("inbox-save").click();
}
const english = (page: Page) => page.addInitScript(() => localStorage.setItem("ke.lang", "en"));

test.beforeEach(async ({ request }) => reset(request));

test("English, a text of one character saved from the inbox: \"Saved: text (1 character)\"", async ({ page }) => {
  await english(page);
  await signIn(page, "/");
  await saveTyped(page, "a");
  await expect(saidSentence(page)).toHaveText("Saved: text (1 character)");
});

test("English, a text of two characters: \"Saved: text (2 characters)\", as before", async ({ page }) => {
  await english(page);
  await signIn(page, "/");
  await saveTyped(page, "ab");
  await expect(saidSentence(page)).toHaveText("Saved: text (2 characters)");
});

test("Chinese, a text of one character: the sentence is as it was", async ({ page }) => {
  await signIn(page, "/");
  await saveTyped(page, "字");
  await expect(saidSentence(page)).toHaveText("已存入：一段文字（1 字）");
});
