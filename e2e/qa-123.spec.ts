// QA #123 (web#49): the core had saved, the page got something else back than the core's answer, said 「没存入」, and
// saving the same thing again added a second entry. Now the page says that it does not know whether the save went
// through, keeps what was to be saved in the box, and sends it again under the same Idempotency-Key, so the core adds
// nothing the second time. Read off the rendered page, in Chinese and in English:
//   1. a text whose answer is lost after the core wrote it: as a page under 200, and as a connection that breaks;
//   2. the control: the same page comes back before the core wrote anything;
//   3. a Markdown file whose answer is lost after the core wrote it;
//   4. a text saved, and saved again on purpose: a new key;
//   5. the share page, which cannot be pressed again, does not say that saving again adds nothing;
//   6. no connection at all (the browser says so) is still "not saved", with its reason;
//   7. after an answer was lost, a try with no connection does not turn the entry that is there into "not saved".
// The core's own refusal of a save is e2e/qa-46.spec.ts (1 and 4, the JSON 502).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, openInbox, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "counts what was saved through the fake, and uses its seed");

const WORDS = {
  zh: { saved: "已存入。", unsure: "不确定有没有存入，再存一次不会重复。", shareUnsure: "不确定有没有存入。", offline: "没存入：连不上，请稍后再试。" },
  en: { saved: "Saved.", unsure: "Not sure whether this was saved. Saving it again will not add it twice.", shareUnsure: "Not sure whether this was saved.", offline: "Not saved: No connection. Try again later." },
} as const;

const TYPED = "一段合成的文字，从收件区存入。Synthetic note.";
const SHARED = "一段合成的文字，从别的应用分享过来。Synthetic share.";
const MARKDOWN = "# 合成的 Markdown\n\n一段文字，作为文件存入。\n";
/** What stands where the core's answer should be: a page, answered as a success. */
const PAGE = '<!doctype html>\n<html><head><meta charset="utf-8"><title>Synthetic page</title></head><body><p>synthetic gateway page</p></body></html>\n';
/** A code, a status, the browser's own words, anything of the page that came: none of them belongs on the page. */
const MACHINERY = /[a-z]+_[a-z]+|\b[1-5]\d\d\b|Failed to fetch|TypeError|SyntaxError|NetworkError|Load failed|Unexpected|JSON|doctype|gateway|\berror\b|\[object|undefined/i;

interface Lost {
  /** The `Idempotency-Key` of every save of this kind the page sent, in order. */
  keys: string[];
}
/**
 * The first `times` saves of this kind do not bring the core's answer back. `after`: the core carries the request out
 * first. `before`: the request does not reach the core. `page`: a page under 200 comes instead; `cut`: the connection
 * breaks. Every later save goes through.
 */
async function lose(page: Page, kind: "text" | "file", when: "after" | "before", how: "page" | "cut", times = 1): Promise<Lost> {
  const lost: Lost = { keys: [] };
  await page.route(/\/v1\/items$/, async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || (req.postDataJSON() ?? {}).kind !== kind) return route.fallback();
    lost.keys.push(req.headers()["idempotency-key"] ?? "");
    if (lost.keys.length > times) return route.fallback();
    if (when === "after") expect((await route.fetch()).status()).toBe(201);
    return how === "cut" ? route.abort("connectionreset") : route.fulfill({ status: 200, contentType: "text/html", body: PAGE });
  });
  return lost;
}

interface Held {
  text: number;
  file: number;
  entries: number;
  stored: number;
}
/** What the account holds now: the entries by kind, and the files stored. The fake's seed has entries of its own. */
async function held(page: Page, request: APIRequestContext): Promise<Held> {
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  const items = (await (await request.get("/v1/items?state=today&limit=100", { headers })).json()).items as { kind: string }[];
  const of = (kind: string) => items.filter((i) => i.kind === kind).length;
  return { text: of("text"), file: of("file"), entries: items.length, stored: (await state(request)).counts.assets as number };
}
/** What the account gained since `before`. */
async function gained(page: Page, request: APIRequestContext, before: Held): Promise<Held> {
  const now = await held(page, request);
  return { text: now.text - before.text, file: now.file - before.file, entries: now.entries - before.entries, stored: now.stored - before.stored };
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];

  test.describe(`QA #123 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language, so the app is in it from the sign-in page on.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, { account_lang: lang }));

    const problem = (page: Page) => page.locator(".inbox-result");
    const sheet = (page: Page) => page.getByTestId("inbox-sheet");
    const box = (page: Page) => page.locator(".inbox-box");
    const saveButton = (page: Page) => page.getByTestId("inbox-save");

    /** The box says that it is not known, in exactly these words and marked as a problem, with nothing of what came. */
    async function notKnown(page: Page) {
      await expect(problem(page)).toHaveText(w.unsure);
      await expect(problem(page)).toHaveClass(/\bbad\b/);
      expect(await sheet(page).innerText()).not.toMatch(MACHINERY);
      if (lang === "zh") expect(await problem(page).innerText()).not.toMatch(/[A-Za-z]/);
    }

    for (const [how, name] of [
      ["page", "a page under 200 comes back"],
      ["cut", "the connection breaks"],
    ] as const) {
      test(`1. a text, the core saves it and ${name}: not known, what was typed waits, Save again says saved, one entry, the same key`, async ({ page, request }) => {
        await signIn(page);
        const before = await held(page, request);
        const lost = await lose(page, "text", "after", how);
        await openInbox(page);
        await box(page).fill(TYPED);
        await saveButton(page).click();
        await notKnown(page);
        // The core has it. The box still holds the words and Save can be pressed.
        expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
        await expect(box(page)).toHaveValue(TYPED);
        await expect(saveButton(page)).toBeEnabled();

        await saveButton(page).click();
        await expect(page.locator(".said")).toHaveText(w.saved);
        await expect(sheet(page)).toHaveCount(0);
        expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
        expect(lost.keys).toHaveLength(2);
        expect(lost.keys[0].length).toBeGreaterThanOrEqual(8);
        expect(lost.keys[1]).toBe(lost.keys[0]);
      });
    }

    test("2. a text, the same page comes back before the core wrote anything: not known, nothing saved yet, Save again saves it once, the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "text", "before", "page");
      await openInbox(page);
      await box(page).fill(TYPED);
      await saveButton(page).click();
      await notKnown(page);
      expect(await gained(page, request, before)).toEqual({ text: 0, file: 0, entries: 0, stored: 0 });
      await expect(box(page)).toHaveValue(TYPED);

      await saveButton(page).click();
      await expect(page.locator(".said")).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).toBe(lost.keys[0]);
    });

    test("3. a Markdown file, the core saves it and a page under 200 comes back: not known, the file waits, Save again says saved, one entry, one stored file, the same key", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "file", "after", "page");
      await openInbox(page);
      await page.getByTestId("inbox-file").setInputFiles({ name: "note.md", mimeType: "text/markdown", buffer: Buffer.from(MARKDOWN) });
      await expect(page.locator(".inbox-files li")).toHaveCount(1);
      await saveButton(page).click();
      await notKnown(page);
      expect(await gained(page, request, before)).toEqual({ text: 0, file: 1, entries: 1, stored: 1 });
      await expect(page.locator(".inbox-files li")).toHaveCount(1);

      await saveButton(page).click();
      await expect(page.locator(".said")).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ text: 0, file: 1, entries: 1, stored: 1 });
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).toBe(lost.keys[0]);
    });

    test("4. a text saved, and the same text saved again on purpose: a new key, and a second entry", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      // Nothing is lost here: the keys are read off the requests.
      const lost = await lose(page, "text", "after", "page", 0);
      for (const n of [1, 2]) {
        await openInbox(page);
        await box(page).fill(TYPED);
        await saveButton(page).click();
        await expect(page.locator(".said")).toHaveText(w.saved);
        await expect(sheet(page)).toHaveCount(0);
        // A second entry is the fake core's answer to a text saved again. The contract swallows one with the same words,
        // and the core does. What the page owes is the new key, below.
        expect(await gained(page, request, before)).toEqual({ text: n, file: 0, entries: n, stored: 0 });
      }
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).not.toBe(lost.keys[0]);
    });

    test("5. the share page, the core saves the text and a page under 200 comes back: not known, and no word about saving again, which there would be a new save", async ({ page, request }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "text", "after", "page", 2);
      const result = page.getByTestId("share-result");
      await page.goto(`/share?text=${encodeURIComponent(SHARED)}`);
      await expect(result).toHaveText(w.shareUnsure);
      await expect(result).toHaveClass(/\bbad\b/);
      expect(await page.locator("body").innerText()).not.toMatch(MACHINERY);
      if (lang === "zh") expect(await result.innerText()).not.toMatch(/[A-Za-z]/);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
      // Sharing the same thing again opens the page anew, and the save goes out under another key: the reason this page
      // does not say what the inbox says.
      await page.goto(`/share?text=${encodeURIComponent(SHARED)}`);
      await expect(result).toHaveText(w.shareUnsure);
      expect(lost.keys).toHaveLength(2);
      expect(lost.keys[1]).not.toBe(lost.keys[0]);
    });

    test("6. no connection at all: not saved, with that reason, nothing saved, and Save saves it once when the connection is back", async ({ page, request, context }) => {
      await signIn(page);
      const before = await held(page, request);
      await openInbox(page);
      await box(page).fill(TYPED);
      await context.setOffline(true);
      await saveButton(page).click();
      await expect(problem(page)).toHaveText(w.offline);
      await expect(problem(page)).toHaveClass(/\bbad\b/);
      await expect(box(page)).toHaveValue(TYPED);
      await context.setOffline(false);
      expect(await gained(page, request, before)).toEqual({ text: 0, file: 0, entries: 0, stored: 0 });

      await saveButton(page).click();
      await expect(page.locator(".said")).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
    });

    test("7. the core saves a text and the answer is lost, then a try with no connection at all: still not known, never not saved, and one entry in the end", async ({ page, request, context }) => {
      await signIn(page);
      const before = await held(page, request);
      const lost = await lose(page, "text", "after", "page");
      await openInbox(page);
      await box(page).fill(TYPED);
      await saveButton(page).click();
      await notKnown(page);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });

      // The entry is in the core. A try that cannot leave says nothing new about it.
      await context.setOffline(true);
      await saveButton(page).click();
      await expect(saveButton(page)).toBeEnabled();
      await notKnown(page);
      await context.setOffline(false);

      await saveButton(page).click();
      await expect(page.locator(".said")).toHaveText(w.saved);
      expect(await gained(page, request, before)).toEqual({ text: 1, file: 0, entries: 1, stored: 0 });
      expect(new Set(lost.keys).size).toBe(1);
    });
  });
}
