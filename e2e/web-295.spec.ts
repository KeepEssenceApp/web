// web#295 (user experience, c8303533293): a note is deleted from its own page.
//
// The way in is on the note's page only, the last of the row "Download", "Share" (beside the list on a wide screen:
// the last of the column's foot); a row of the list has none. It looks as an item's "Delete" does. It asks first,
// in a layer: "删除这篇笔记？", "删除后马上消失，不能恢复。" and, for a note that came out of an item, "它出自的条目
// 不受影响。"; "取消" has the keyboard, and Escape or a press outside is "取消". From the press of "删除" to the
// core's answer neither button does anything and one request is sent. Deleted: the layer closes, the list is there
// without the note and with one fewer counted, "已删除。" is said once and nothing offers to take it back; a phone's
// list stands where it stood. Not deleted: the layer closes, the note stays as it was, and a sentence names it. A
// note that was deleted elsewhere already is deleted: nothing is said to be wrong. A device without the manage
// tier has no button, as for an item. An answer kept again after its note was deleted is a note with the same id,
// and the page shows it as any note.
//
// The core: contract `deleteNote` (core ticket 148), 204 without a body, 404 for a note that is not there, the
// manage tier only. The fake does the same.
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { FAKE, credentialOf, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

/** The fake's seed, all of it made up: a note that came out of an item of a daily digest, and one that came out of none. */
const OF_ITEM = { id: "n2", title: "评审意见的写法", item: "d4_w1" };
const OF_NONE = { id: "n3", title: "向量检索的边界" };
const NEWEST = "n1";
const W = {
  zh: {
    ask: "删除",
    title: "删除这篇笔记？",
    body: "删除后马上消失，不能恢复。",
    bodyItem: "删除后马上消失，不能恢复。它出自的条目不受影响。",
    cancel: "取消",
    deleted: "已删除。",
    not: (t: string) => `「${t}」没删成，笔记还在。请稍后再试。`,
    offline: (t: string) => `「${t}」没删成：连不上，笔记还在。请稍后再试。`,
    none: "没有这篇笔记。",
    pick: "打开一篇笔记，或深挖队列里的一条，在这里看。",
    count: (n: number) => `${n} 篇`,
  },
  en: {
    ask: "Delete",
    title: "Delete this note?",
    body: "It disappears at once and can’t be undone.",
    bodyItem: "It disappears at once and can’t be undone. The item it came from isn’t affected.",
    cancel: "Cancel",
    deleted: "Deleted.",
    not: (t: string) => `Couldn’t delete “${t}”. The note is still here. Please try again later.`,
    offline: (t: string) => `Couldn’t delete “${t}”: no connection. The note is still here. Please try again later.`,
  },
};

const phone = (info: TestInfo) => test.skip(info.project.name !== "phone", "a phone's layout");
const desk = (info: TestInfo) => test.skip(info.project.name !== "desktop", "a desk's layout");
const auth = async (page: Page) => ({ Authorization: `Bearer ${await credentialOf(page)}` });
const ask = (page: Page) => page.getByTestId("note-delete-ask");
const layer = (page: Page) => page.getByTestId("note-delete");
const cancel = (page: Page) => page.getByTestId("note-delete-cancel");
const doIt = (page: Page) => page.getByTestId("note-delete-do");
const said = (page: Page) => page.locator(".said");
/** The requests to delete a note that the page sends from here on. */
function deletes(page: Page) {
  const sent: string[] = [];
  page.on("request", (r) => r.method() === "DELETE" && /\/v1\/notes\//.test(r.url()) && sent.push(new URL(r.url()).pathname));
  return sent;
}
const there = async (page: Page, request: APIRequestContext, id: string) => (await request.get(`/v1/notes/${id}`, { headers: await auth(page) })).status();
async function open(page: Page, request: APIRequestContext, size: [number, number], path: string, lang: "zh" | "en" = "zh") {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, path);
}
const fill = (el: import("@playwright/test").Locator) => el.evaluate((b) => getComputedStyle(b).backgroundColor);
const token = (page: Page, name: string) =>
  page.evaluate((v) => {
    const probe = document.createElement("i");
    probe.style.color = `var(${v})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);

test.describe("web#295: the way in, and the question", () => {
  test("390 wide: \"删除\" is the last of the note's row of buttons and is no solid red; the list's rows have none; the question has its words, \"取消\" has the keyboard and \"删除\" is the danger colour", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], "/notes");
    await expect(page.locator("li.note-item")).toHaveCount(4);
    expect(await page.locator("li.note-item button").count()).toBe(0);
    expect(await page.getByTestId("note-delete-ask").count()).toBe(0);
    await page.locator(`li.note-item[data-note="${OF_ITEM.id}"] a`).click();
    await expect(page.locator(`article[data-note="${OF_ITEM.id}"]`)).toBeVisible();
    const row = page.locator("article.note header .row .btn");
    await expect(row).toHaveText(["下载", "分享", W.zh.ask]);
    const danger = await token(page, "--ke-danger");
    expect(await fill(ask(page))).not.toBe(danger);
    await ask(page).click();
    await expect(layer(page)).toBeVisible();
    await expect(layer(page)).toHaveAttribute("aria-label", W.zh.title);
    await expect(layer(page).locator(".sheet-head h2")).toHaveText(W.zh.title);
    await expect(page.getByTestId("note-delete-body")).toHaveText(W.zh.bodyItem);
    await expect(cancel(page)).toHaveText(W.zh.cancel);
    await expect(doIt(page)).toHaveText(W.zh.ask);
    await expect(cancel(page)).toBeFocused();
    expect(await fill(doIt(page))).toBe(danger);
    // No word of taking it back, and nothing of a label.
    expect(await layer(page).getByText("撤销").count()).toBe(0);
    expect(await page.getByText("标签").count()).toBe(0);
  });

  test("390 wide: Escape, a press outside the layer and \"取消\" each close it, nothing is asked of the core and the note is as it was", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`);
    const sent = deletes(page);
    await ask(page).click();
    await expect(layer(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(layer(page)).toHaveCount(0);
    await ask(page).click();
    await expect(layer(page)).toBeVisible();
    await page.mouse.click(195, 60);
    await expect(layer(page)).toHaveCount(0);
    await ask(page).click();
    await cancel(page).click();
    await expect(layer(page)).toHaveCount(0);
    expect(sent).toEqual([]);
    await expect(page.locator("h1.note-title")).toHaveText(OF_ITEM.title);
    expect(await there(page, request, OF_ITEM.id)).toBe(200);
    expect(await said(page).count()).toBe(0);
  });

  test("a note that came out of no item: the question says only that it cannot be restored", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_NONE.id}`);
    await ask(page).click();
    await expect(page.getByTestId("note-delete-body")).toHaveText(W.zh.body);
  });

  test("390 wide in English: the button, the question and its two buttons", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`, "en");
    await expect(ask(page)).toHaveText(W.en.ask);
    await ask(page).click();
    await expect(layer(page).locator(".sheet-head h2")).toHaveText(W.en.title);
    await expect(page.getByTestId("note-delete-body")).toHaveText(W.en.bodyItem);
    await expect(cancel(page)).toHaveText(W.en.cancel);
    await expect(doIt(page)).toHaveText(W.en.ask);
  });

  test("1280 wide: the note beside the list has \"删除\" as the last of its foot, and the question is the same", async ({ page, request }, info) => {
    desk(info);
    await open(page, request, [1280, 860], `/notes/${OF_ITEM.id}`);
    await expect(page.getByTestId("panel-foot").locator(".actions .btn")).toHaveText(["分享", "下载", W.zh.ask]);
    expect(await page.getByTestId("split-list").getByTestId("note-delete-ask").count()).toBe(0);
    await ask(page).click();
    await expect(layer(page).locator(".sheet-head h2")).toHaveText(W.zh.title);
    await expect(page.getByTestId("note-delete-body")).toHaveText(W.zh.bodyItem);
    await expect(cancel(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(layer(page)).toHaveCount(0);
    expect(await there(page, request, OF_ITEM.id)).toBe(200);
  });

  test("a device without the manage tier has no \"删除\" on a note, on a phone or beside the list, and the core refuses it the deletion", async ({ page, request }) => {
    await reset(request);
    await signIn(page, "/notes");
    expect((await request.post("/__test/set-tier", { data: { tier: "read" }, headers: await auth(page) })).ok()).toBe(true);
    await page.goto(`/notes/${OF_ITEM.id}`);
    await expect(page.locator(`article[data-note="${OF_ITEM.id}"]`)).toBeVisible();
    await expect(page.getByRole("button", { name: "下载" })).toBeVisible();
    expect(await ask(page).count()).toBe(0);
    expect((await request.delete(`/v1/notes/${OF_ITEM.id}`, { headers: await auth(page) })).status()).toBe(403);
    expect(await there(page, request, OF_ITEM.id)).toBe(200);
  });
});

test.describe("web#295: deleted", () => {
  test("390 wide: the layer closes, the list is there without the note and counts one fewer, \"已删除。\" is said once with nothing to take it back, and the list stands where it stood", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], "/notes");
    // Enough notes for the list to be scrolled: made up, saved through the core.
    // The one that is deleted is in the middle of them: the list is long enough under it to stand where it stood.
    let mid = "";
    for (let i = 0; i < 14; i++) {
      const res = await request.post("/v1/notes", { headers: { ...(await auth(page)), "Idempotency-Key": `web-295-more-${i}-${Date.now()}` }, data: { title: `编的第 ${i + 1} 篇`, body: "编的正文。" } });
      expect(res.ok()).toBe(true);
      if (i === 8) mid = (await res.json()).id;
      await page.waitForTimeout(3);
    }
    await page.goto("/notes");
    await expect(page.getByTestId("notes-count")).toHaveText(W.zh.count(18));
    const card = page.locator(`li.note-item[data-note="${mid}"] a`);
    await card.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 150));
    const stood = await page.evaluate(() => scrollY);
    expect(stood).toBeGreaterThan(200);
    const sent = deletes(page);
    await card.click();
    await expect(page.locator(`article[data-note="${mid}"]`)).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await ask(page).click();
    await doIt(page).click();
    await expect(layer(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.locator(`li.note-item[data-note="${mid}"]`)).toHaveCount(0);
    await expect(page.getByTestId("notes-count")).toHaveText(W.zh.count(17));
    await expect(said(page)).toHaveCount(1);
    await expect(said(page)).toHaveText(W.zh.deleted);
    expect(await said(page).locator("button, a").count()).toBe(0);
    expect(Math.abs((await page.evaluate(() => scrollY)) - stood)).toBeLessThanOrEqual(1);
    expect(sent).toEqual([`/v1/notes/${mid}`]);
    expect(await there(page, request, mid)).toBe(404);
  });

  test("390 wide: between the press of \"删除\" and the core's answer neither button nor Escape does anything, and one request is sent", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`);
    expect((await request.post("/__test/delay", { data: { ms: 1500, method: "DELETE", path: "^/v1/notes/" } })).ok()).toBe(true);
    const sent = deletes(page);
    await ask(page).click();
    await doIt(page).click();
    await expect(doIt(page)).toHaveAttribute("aria-disabled", "true");
    await expect(cancel(page)).toHaveAttribute("aria-disabled", "true");
    // They say they are not to be pressed; pressed all the same, they do nothing.
    await doIt(page).click({ force: true });
    await cancel(page).click({ force: true });
    await page.keyboard.press("Escape");
    await page.mouse.click(195, 60);
    expect(await layer(page).count()).toBe(1);
    await expect(layer(page)).toHaveCount(0);
    await expect(said(page)).toHaveText(W.zh.deleted);
    expect(sent).toEqual([`/v1/notes/${OF_ITEM.id}`]);
    // The item the note came out of is there as it was, and no longer leads to the note.
    await page.goto(`/item/${OF_ITEM.item}`);
    await expect(page.locator(`[data-open-item="${OF_ITEM.item}"] h1`)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.locator(`a[href="/notes/${OF_ITEM.id}"]`).count()).toBe(0);
  });

  test("390 wide: the note was deleted elsewhere already: it is deleted, and nothing is said to be wrong", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`);
    await expect(ask(page)).toBeVisible();
    expect((await request.delete(`/v1/notes/${OF_ITEM.id}`, { headers: await auth(page) })).status()).toBe(204);
    // The same delete again is 404 at the core.
    await ask(page).click();
    await doIt(page).click();
    await expect(layer(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/notes$/);
    await expect(said(page)).toHaveText(W.zh.deleted);
    expect(await page.locator(".said.bad").count()).toBe(0);
    await expect(page.locator(`li.note-item[data-note="${OF_ITEM.id}"]`)).toHaveCount(0);
    expect((await request.delete(`/v1/notes/${OF_ITEM.id}`, { headers: await auth(page) })).status()).toBe(404);
  });

  test("1280 wide: the newest note deleted beside the list: its row is gone, one fewer is counted, \"已删除。\" is said, and the column has the note that is the newest now", async ({ page, request }, info) => {
    desk(info);
    await open(page, request, [1280, 860], "/notes");
    await expect(page.getByTestId("panel").locator(`article[data-note="${NEWEST}"]`)).toBeVisible();
    await expect(page.getByTestId("notes-count")).toHaveText(W.zh.count(4));
    await ask(page).click();
    await doIt(page).click();
    await expect(layer(page)).toHaveCount(0);
    await expect(page.locator(`li.note-item[data-note="${NEWEST}"]`)).toHaveCount(0);
    await expect(page.getByTestId("notes-count")).toHaveText(W.zh.count(3));
    await expect(page.getByTestId("panel").locator(".said")).toHaveText(W.zh.deleted);
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.getByTestId("panel").locator(`article[data-note="${OF_ITEM.id}"]`)).toBeVisible();
    // The note that is gone is never said to be missing on the way.
    expect(await page.getByText(W.zh.none).count()).toBe(0);
  });

  test("1280 wide: the only note deleted: the list has none and the column says \"打开一篇笔记…\"", async ({ page, request }, info) => {
    desk(info);
    await open(page, request, [1280, 860], "/notes");
    for (const id of ["n1", "n3", "n4"]) expect((await request.delete(`/v1/notes/${id}`, { headers: await auth(page) })).status()).toBe(204);
    await page.goto("/notes");
    await expect(page.getByTestId("panel").locator(`article[data-note="${OF_ITEM.id}"]`)).toBeVisible();
    await ask(page).click();
    await doIt(page).click();
    await expect(page.getByTestId("panel-rest").locator("p.sentence")).toHaveText(W.zh.pick);
    await expect(page.locator("li.note-item")).toHaveCount(0);
    await expect(page.getByTestId("notes-empty")).toBeVisible();
  });

  test("an answer kept again after its note was deleted is a note with the same id, and the list and its page show it", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], "/notes");
    const item = "it_worth", turn = "turn-web-295-kept-0001";
    const core = async (path: string, data: unknown) => {
      const res = await request.post(path, { headers: { ...(await auth(page)), "Idempotency-Key": `web-295-${Math.random().toString(36).slice(2)}-${Date.now()}` }, data });
      expect(res.ok(), path).toBe(true);
      return res.json();
    };
    await core(`/v1/items/${item}/thread`, { turn_id: turn, after: null, question: "编的一问：租约为什么是三十分钟？" });
    const kept = async () => (await core(`/v1/items/${item}/thread/${turn}`, { action: "keep", attempt: 1 })).turns.find((t: { id: string }) => t.id === turn).note_id as string;
    const id = await kept();
    expect(id).toBeTruthy();
    await page.goto(`/notes/${id}`);
    await expect(page.locator(`article[data-note="${id}"]`)).toBeVisible();
    await ask(page).click();
    await doIt(page).click();
    await expect(said(page)).toHaveText(W.zh.deleted);
    await expect(page.locator(`li.note-item[data-note="${id}"]`)).toHaveCount(0);
    // The turn no longer names a note, and is kept once more: the same id.
    expect(await kept()).toBe(id);
    await page.goto("/notes");
    await expect(page.locator(`li.note-item[data-note="${id}"]`)).toHaveCount(1);
    await page.locator(`li.note-item[data-note="${id}"] a`).click();
    await expect(page.locator(`article[data-note="${id}"]`)).toBeVisible();
    expect(await page.getByText(W.zh.none).count()).toBe(0);
    await expect(ask(page)).toBeVisible();
  });
});

test.describe("web#295: not deleted", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`390 wide, ${lang}: the core fails: the layer closes, the person is on the note, which is as it was, and the sentence names it`, async ({ page, request }, info) => {
      phone(info);
      await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`, lang);
      expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/notes/" } })).ok()).toBe(true);
      await ask(page).click();
      await doIt(page).click();
      await expect(layer(page)).toHaveCount(0);
      await expect(said(page)).toHaveText(W[lang].not(OF_ITEM.title));
      await expect(said(page)).toHaveClass(/\bbad\b/);
      await expect(page).toHaveURL(new RegExp(`/notes/${OF_ITEM.id}$`));
      await expect(page.locator("h1.note-title")).toHaveText(OF_ITEM.title);
      await expect(page.locator("article.note")).toContainText("评审意见写给要改的人看");
      expect(await there(page, request, OF_ITEM.id)).toBe(200);
      // It can be asked again.
      await ask(page).click();
      await expect(cancel(page)).toBeFocused();
      await expect(doIt(page)).not.toHaveAttribute("aria-disabled", "true");
    });
  }

  test("390 wide: no connection: the sentence says so, and the note is still there", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/notes/", dropped: true, always: true } })).ok()).toBe(true);
    await ask(page).click();
    await doIt(page).click();
    await expect(layer(page)).toHaveCount(0);
    await expect(said(page)).toHaveText(W.zh.offline(OF_ITEM.title));
    await expect(page.locator("h1.note-title")).toHaveText(OF_ITEM.title);
  });

  test("390 wide: no answer in 20 seconds: the request is given up, the layer closes and the note is said not to be deleted", async ({ page, request }, info) => {
    phone(info);
    await open(page, request, [390, 844], `/notes/${OF_ITEM.id}`);
    await expect(ask(page)).toBeVisible();
    // The core never answers this one: held here, so that nothing of it reaches the fake after the case.
    await page.route(/\/v1\/notes\/n2$/, (route) => (route.request().method() === "DELETE" ? new Promise(() => {}) : route.continue()));
    await page.clock.install();
    await ask(page).click();
    await doIt(page).click();
    await expect(doIt(page)).toHaveAttribute("aria-disabled", "true");
    await page.clock.fastForward(19_000);
    expect(await layer(page).count()).toBe(1);
    await page.clock.fastForward(1_500);
    await expect(layer(page)).toHaveCount(0);
    await expect(said(page)).toHaveText(W.zh.offline(OF_ITEM.title));
    await expect(page.locator("h1.note-title")).toHaveText(OF_ITEM.title);
  });

  test("1280 wide: the core fails: the note stays open beside the list, its row stays, and the sentence is in the column", async ({ page, request }, info) => {
    desk(info);
    await open(page, request, [1280, 860], `/notes/${OF_ITEM.id}`);
    expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/notes/" } })).ok()).toBe(true);
    await ask(page).click();
    await doIt(page).click();
    await expect(layer(page)).toHaveCount(0);
    await expect(page.getByTestId("panel").locator(".said")).toHaveText(W.zh.not(OF_ITEM.title));
    await expect(page.getByTestId("panel").locator(`article[data-note="${OF_ITEM.id}"]`)).toBeVisible();
    await expect(page.locator(`li.note-item[data-note="${OF_ITEM.id}"]`)).toHaveCount(1);
    await expect(page.getByTestId("notes-count")).toHaveText(W.zh.count(4));
  });
});
