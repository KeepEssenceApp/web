// web#919 (core#250, points 1 and 2): the record of a key's use has two more kinds of line. `blocked`: a call made
// with a key that works was refused, because a key of its kind may not do that. `tried_after_revoke`: a request came
// with the key after it was revoked. Both are merged lines of a day, with the fields of a line of reading, and neither
// is a use of the key. What is held:
//   1. each is drawn, with the ticket's sentence to the letter, in both languages;
//   2. "Last used: …" in the key's row is as it was: neither line is a use;
//   3. each can be cleared by itself, and is not there again after the page is read again;
//   4. a key that was never used and has a line of being blocked shows the line, not "never used".
// As the user experience owner settled on the pull request (c8250392537): one time is "1 time", as the lines of
// reading have it; a line with no name of who came drops the name, but in English a revoked key with no name
// "was tried" so many more times, so that the sentence has a subject.
//
// The fake core gives the lines as the core does (`daily`: `client`, `day`, `count`, `last_at`). Every name is made up,
// no key's text is anywhere, and nothing here copies: the clipboard is not touched.
//
// A file of its own with a step in `e2e-install-keys`.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake's keys");

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
/** A key that works: read twelve times, and refused three times today and once four days ago. */
const WORKS = {
  name: "书房电脑上的助手", kind: "writer", used_ms: 12 * MIN, by: "Claude Code", action: "save", made_ms: 9 * DAY,
  activity: [
    { action: "blocked", client: "Claude Code", ago_ms: 5 * MIN, count: 3 },
    { action: "save", client: "Claude Code", ago_ms: 12 * MIN, title: "长期主义的三个误会" },
    { action: "blocked", client: "curl/8.5", ago_ms: 4 * DAY, count: 1 },
  ],
};
/** A key revoked two days ago, that was sent twice today and once the day it was revoked. */
const REVOKED = {
  name: "撤掉的那把", kind: "analyzer", used_ms: 3 * DAY, by: "Cursor", action: "read", made_ms: 9 * DAY, revoked_ms: 2 * DAY,
  activity: [
    { action: "tried_after_revoke", client: "Cursor", ago_ms: 7 * MIN, count: 2 },
    { action: "tried_after_revoke", client: "Cursor", ago_ms: 2 * DAY - HOUR, count: 1 },
    { action: "read", client: "Cursor", ago_ms: 3 * DAY, count: 4 },
  ],
};
async function keys(request: APIRequestContext, list: object[]) {
  const res = await request.post("/__test/keys", { data: { none: true, switches: { key_copy: true, analyzer_key_delete: true }, keys: list } });
  expect(res.ok()).toBe(true);
  return (await res.json()).ids as string[];
}

const list = (page: Page) => page.getByTestId("keys-list");
const row = (page: Page, id: string) => list(page).locator(`.key-row[data-key="${id}"]`);
const head = (page: Page, id: string) => row(page, id).locator(".key-row-head");
const lines = (page: Page, id: string) => row(page, id).locator(".key-line");
const what = (page: Page, id: string) => lines(page, id).locator(".key-line-what");
const last = (page: Page, id: string) => row(page, id).locator(".key-row-last");

// The ticket's sentences, as it has them.
const SAYS = {
  zh: { blocked: "{who} 被挡住 {n} 次 · 最后一次 {time}", tried: "撤掉之后，{who} 还来连过 {n} 次 · 最后一次 {time}" },
  en: { blocked: "{who} was blocked {n} times · last at {time}", tried: "After it was revoked, {who} tried {n} more times · last at {time}" },
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A sentence of the ticket with who and how often put in, and any time of day where it has `{time}`. */
const sentence = (words: string, who: string, n: number) => new RegExp(`^${esc(words.replace("{who}", who).replace("{n}", String(n))).replace("\\{time\\}", "\\d\\d:\\d\\d")}$`);

async function open(page: Page, lang: "zh" | "en" = "zh") {
  if (lang === "en") await page.addInitScript(() => localStorage.setItem("ke.lang", "en"));
  await signIn(page, "/assistants/devices");
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
}
const nowhere = async (page: Page) => expect(await page.evaluate(() => /k[aw]_FAKE-/.test(document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href))).toBe(false);

test.beforeEach(async ({ request }) => reset(request));

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: a key that was refused says so in its record, and a key that was sent after it was revoked says so, each with the ticket's sentence; what the key did last is as it was`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request, [REVOKED, WORKS]);
    await open(page, lang);
    const S = SAYS[lang];

    await head(page, ids[1]).click();
    await expect(lines(page, ids[1])).toHaveCount(3);
    await expect(lines(page, ids[1]).nth(0)).toHaveAttribute("data-action", "blocked");
    await expect(what(page, ids[1]).nth(0)).toHaveText(sentence(S.blocked, "Claude Code", 3));
    await expect(lines(page, ids[1]).nth(0).locator(".key-line-when")).toHaveText(/^(今天|昨天|Today|Yesterday)$/);
    // Who came is written as in the other lines: heavier, and nothing else is.
    await expect(what(page, ids[1]).nth(0).locator("b")).toHaveText(["Claude Code"]);
    // It is not a use: the line of what the key did last is the save, as the core says.
    await expect(last(page, ids[1])).toHaveText(lang === "zh" ? "上次：Claude Code · 存入 · 12 分钟前" : "Last used: Claude Code · Saved · 12 min ago");
    await expect(lines(page, ids[1]).getByRole("button", { name: lang === "zh" ? "清掉这一条" : "Clear this entry" })).toHaveCount(3);

    await head(page, ids[0]).click();
    await expect(lines(page, ids[0])).toHaveCount(3);
    await expect(lines(page, ids[0]).nth(0)).toHaveAttribute("data-action", "tried_after_revoke");
    await expect(what(page, ids[0]).nth(0)).toHaveText(sentence(S.tried, "Cursor", 2));
    await expect(what(page, ids[0]).nth(0).locator("b")).toHaveText(["Cursor"]);
    await expect(last(page, ids[0])).toHaveText(lang === "zh" ? /^上次：Cursor · 读取 · / : /^Last used: Cursor · Read · /);
    // The word the interface does not use is not in it.
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/标签/);
    await nowhere(page);
  });
}

test("in English, once (as the lines of reading say one time): \"1 time\" and \"1 more time\"", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request, [REVOKED, WORKS]);
  await open(page, "en");
  await head(page, ids[1]).click();
  await expect(what(page, ids[1]).nth(2)).toHaveText(/^curl\/8\.5 was blocked 1 time · last at \d\d:\d\d$/);
  await head(page, ids[0]).click();
  await expect(what(page, ids[0]).nth(1)).toHaveText(/^After it was revoked, Cursor tried 1 more time · last at \d\d:\d\d$/);
});

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: with no name of who came, the sentences are said without one`, async ({ page, request }) => {
    if (lang === "en") await reset(request, { account_lang: "en" });
    const ids = await keys(request, [
      { ...REVOKED, activity: [{ action: "tried_after_revoke", ago_ms: 7 * MIN, count: 2 }, REVOKED.activity[2]] },
      { ...WORKS, activity: [{ action: "blocked", ago_ms: 5 * MIN, count: 3 }] },
    ]);
    await open(page, lang);
    await head(page, ids[1]).click();
    await expect(what(page, ids[1]).nth(0)).toHaveText(lang === "zh" ? /^被挡住 3 次 · 最后一次 \d\d:\d\d$/ : /^Was blocked 3 times · last at \d\d:\d\d$/);
    await head(page, ids[0]).click();
    await expect(what(page, ids[0]).nth(0)).toHaveText(lang === "zh" ? /^撤掉之后，还来连过 2 次 · 最后一次 \d\d:\d\d$/ : /^After it was revoked, it was tried 2 more times · last at \d\d:\d\d$/);
    expect(await what(page, ids[1]).nth(0).locator("b").count()).toBe(0);
  });
}

test("in English, with no name of who came, once: the key \"was tried 1 more time\"; with a name beside it the sentence with the name is as it was", async ({ page, request }) => {
  await reset(request, { account_lang: "en" });
  const ids = await keys(request, [{ ...REVOKED, activity: [{ action: "tried_after_revoke", ago_ms: 7 * MIN, count: 1 }, { action: "tried_after_revoke", client: "Cursor", ago_ms: 9 * MIN, count: 2 }, REVOKED.activity[2]] }]);
  await open(page, "en");
  await head(page, ids[0]).click();
  await expect(what(page, ids[0]).nth(0)).toHaveText(/^After it was revoked, it was tried 1 more time · last at \d\d:\d\d$/);
  await expect(what(page, ids[0]).nth(1)).toHaveText(/^After it was revoked, Cursor tried 2 more times · last at \d\d:\d\d$/);
});

test("each of the two lines is cleared by itself at a press and is not there after the page is read again; the other lines and what the key did last stay", async ({ page, request }) => {
  const ids = await keys(request, [REVOKED, WORKS]);
  await open(page);
  const before = (await state(request)).key_lines;

  await head(page, ids[1]).click();
  await expect(lines(page, ids[1])).toHaveCount(3);
  await lines(page, ids[1]).nth(0).getByRole("button", { name: "清掉这一条" }).click();
  await expect(lines(page, ids[1])).toHaveCount(2);
  await expect(lines(page, ids[1]).nth(0)).toHaveAttribute("data-action", "save");
  await expect(lines(page, ids[1]).nth(1)).toHaveAttribute("data-action", "blocked");
  await expect(last(page, ids[1])).toHaveText("上次：Claude Code · 存入 · 12 分钟前");

  await head(page, ids[0]).click();
  await expect(lines(page, ids[0])).toHaveCount(3);
  await lines(page, ids[0]).nth(0).getByRole("button", { name: "清掉这一条" }).click();
  await expect(lines(page, ids[0])).toHaveCount(2);
  await expect(what(page, ids[0]).nth(0)).toHaveText(/^撤掉之后，Cursor 还来连过 1 次 · 最后一次 \d\d:\d\d$/);
  await expect.poll(async () => (await state(request)).key_lines).toBe(before - 2);

  await page.reload();
  await expect(page.getByTestId("keys-block")).not.toHaveAttribute("data-state", "reading");
  await head(page, ids[1]).click();
  await expect(lines(page, ids[1])).toHaveCount(2);
  expect(await what(page, ids[1]).filter({ hasText: "被挡住 3 次" }).count()).toBe(0);
  await head(page, ids[0]).click();
  await expect(lines(page, ids[0])).toHaveCount(2);
  expect(await what(page, ids[0]).filter({ hasText: "还来连过 2 次" }).count()).toBe(0);
  await expect(last(page, ids[1])).toHaveText("上次：Claude Code · 存入 · 12 分钟前");
});

test("a key that was never used and was refused shows the line, not that it was never used; its row still says nothing of a last use", async ({ page, request }) => {
  const ids = await keys(request, [{ name: "给新助手留的", kind: "writer", made_ms: 3 * HOUR, activity: [{ action: "blocked", client: "Hermes", ago_ms: 20 * MIN, count: 2 }] }]);
  await open(page);
  await head(page, ids[0]).click();
  await expect(what(page, ids[0])).toHaveText([/^Hermes 被挡住 2 次 · 最后一次 \d\d:\d\d$/]);
  expect(await row(page, ids[0]).getByTestId("key-log-none").count()).toBe(0);
  expect(await last(page, ids[0]).filter({ hasText: "Hermes" }).count()).toBe(0);
  expect(await last(page, ids[0]).filter({ hasText: "挡住" }).count()).toBe(0);
});
