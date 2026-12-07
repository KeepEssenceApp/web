// PICTURES ONLY, for web#186 on its head (not part of the PR; copied into a detached checkout's e2e/ for one run).
// The five places a row says 「没读出来」 / "Couldn't read", each with rows that were read beside rows that were not,
// with a title and without one. The samples are made exactly as e2e/unreadable-mark.spec.ts makes them.
//   SHOTS=<absolute folder> playwright test e2e/zz-186-pictures.spec.ts
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's hooks");

const OUT = process.env.SHOTS ?? "";
const WORDS = {
  zh: { mark: "没读出来", untitled: "你存的网页", handled: (n: number) => `今天处理过的 · ${n} 条`, rest: (n: number) => `其余的 · ${n} 条` },
  en: { mark: "Couldn't read", untitled: "A page you saved", handled: (n: number) => `Handled today · ${n}`, rest: (n: number) => `The rest · ${n}` },
};
type Lang = keyof typeof WORDS;
type How = "fetch" | "tries" | "read";

const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const mark = (row: Locator) => row.getByTestId("unreadable-mark");

async function make(request: APIRequestContext, how: How, title: string, worth = false): Promise<string> {
  const res = await request.post("/__test/unreadable", { data: { how, title, worth } });
  expect(res.ok()).toBe(true);
  return (await res.json()).id;
}
async function emptyToday(request: APIRequestContext) {
  expect((await request.post("/__test/today-list", { data: { analysed: 0, waiting: 0 } })).ok()).toBe(true);
}
async function samples(request: APIRequestContext, lang: Lang, worth = false) {
  const w = WORDS[lang];
  const t = (s: string) => (worth ? `${s}（值得深挖的一行）` : s);
  return {
    fetchTitled: await make(request, "fetch", t("合成样本：有标题，什么也没取到"), worth),
    fetchUntitled: await make(request, "fetch", w.untitled, worth),
    triesTitled: worth ? "" : await make(request, "tries", "合成样本：有标题，解读三回没成"),
    triesUntitled: worth ? "" : await make(request, "tries", w.untitled),
    readTitled: await make(request, "read", t("合成样本：有标题，读出来了"), worth),
    readUntitled: await make(request, "read", w.untitled, worth),
  };
}
const notRead = (s: Awaited<ReturnType<typeof samples>>) => [s.fetchTitled, s.fetchUntitled, s.triesTitled, s.triesUntitled].filter(Boolean);
const wasRead = (s: Awaited<ReturnType<typeof samples>>) => [s.readTitled, s.readUntitled];

/** One picture of the place alone and one of the whole page it stands on. */
async function shoot(page: Page, place: Locator, name: string) {
  await place.scrollIntoViewIfNeeded();
  await place.screenshot({ path: `${OUT}/${name}.png` });
  await page.screenshot({ path: `${OUT}/${name}-page.png`, fullPage: true });
}

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];
  test.describe(`pictures of the five places (${lang})`, () => {
    test.skip(!OUT, "SHOTS is not set");
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    test("1 Handled today", async ({ page, request }, info) => {
      const screen = info.project.name;
      await signIn(page);
      await emptyToday(request);
      const s = await samples(request, lang);
      const headers = await auth(page);
      const seen = (id: string, signal = "seen") => request.put(`/v1/items/${id}/signal`, { headers, data: { signal } });
      for (const id of [s.fetchTitled, s.triesTitled, s.readTitled]) expect((await seen(id)).ok()).toBe(true);
      for (const id of [s.fetchUntitled, s.readUntitled]) expect((await seen(id, "not_interested")).ok()).toBe(true);
      expect((await request.put(`/v1/deep-read-queue/${s.triesUntitled}`, { headers })).ok()).toBe(true);
      await page.goto("/");
      const box = page.locator("details.handled");
      await expect(box.locator("summary")).toHaveText(w.handled(6));
      await box.locator("summary").click();
      const line = (id: string) => page.locator(`.handled .rest-line[data-handled="${id}"]`);
      for (const id of notRead(s)) await expect(mark(line(id))).toHaveText(w.mark);
      for (const id of wasRead(s)) await expect(mark(line(id))).toHaveCount(0);
      await shoot(page, page.locator('section[data-part="handled"]'), `1-handled-today-${lang}-${screen}`);
    });

    test("2 the deep-read queue in Notes, 3 the short list beside it", async ({ page, request }, info) => {
      const screen = info.project.name;
      await signIn(page);
      await emptyToday(request);
      const s = await samples(request, lang);
      const headers = await auth(page);
      for (const id of [...notRead(s), ...wasRead(s)]) expect((await request.put(`/v1/deep-read-queue/${id}`, { headers })).ok()).toBe(true);
      await page.goto("/notes");
      await expect(page.locator(".queue-row")).toHaveCount(6);
      const row = (id: string) => page.locator(`.queue-row[data-item="${id}"]`);
      for (const id of notRead(s)) await expect(mark(row(id))).toHaveText(w.mark);
      for (const id of wasRead(s)) await expect(mark(row(id))).toHaveCount(0);
      await shoot(page, page.locator("ul.queue"), `2-queue-row-notes-${lang}-${screen}`);
      if ((page.viewportSize()?.width ?? 0) >= 1100) {
        const short = page.getByTestId("queue-summary");
        await expect(short.locator(".queue-line")).toHaveCount(6);
        await expect(mark(short)).toHaveCount(4);
        await short.scrollIntoViewIfNeeded();
        await short.screenshot({ path: `${OUT}/3-queue-short-list-${lang}-${screen}.png` });
      }
    });

    test("4 a daily digest: worth a deep dive, 5 the rest", async ({ page, request }, info) => {
      const screen = info.project.name;
      await signIn(page);
      await emptyToday(request);
      const worth = await samples(request, lang, true);
      const rest = await samples(request, lang);
      const headers = await auth(page);
      for (const id of [rest.fetchTitled, rest.readTitled]) expect((await request.put(`/v1/items/${id}/signal`, { headers, data: { signal: "seen" } })).ok()).toBe(true);
      expect((await request.post("/__test/digest-today")).ok()).toBe(true);
      await page.goto("/digest");
      await expect(page.locator(".card.worth")).toHaveCount(4);
      const box = page.locator('[data-part="rest"] details');
      await expect(box.locator("summary")).toHaveText(w.rest(6));
      await box.locator("summary").click();
      const card = (id: string) => page.locator(`.card.worth[data-item="${id}"]`);
      const line = (id: string) => page.locator(`[data-part="rest"] .rest-line[data-item="${id}"]`);
      for (const id of notRead(worth)) await expect(mark(card(id))).toHaveText(w.mark);
      for (const id of wasRead(worth)) await expect(mark(card(id))).toHaveCount(0);
      for (const id of notRead(rest)) await expect(mark(line(id))).toHaveText(w.mark);
      for (const id of wasRead(rest)) await expect(mark(line(id))).toHaveCount(0);
      const worthPart = page.locator('section[data-part="worth"]');
      await worthPart.scrollIntoViewIfNeeded();
      await worthPart.screenshot({ path: `${OUT}/4-digest-worth-${lang}-${screen}.png` });
      await shoot(page, page.locator('section[data-part="rest"]'), `5-digest-rest-${lang}-${screen}`);
    });
  });
}
