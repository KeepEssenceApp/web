// The page at `/save`: the iPhone shortcut's fallback opens `/save#u=…&t=…&x=…&s=sc`, and the page saves what the
// address carries with the session this browser is signed in with. Synthetic data only: the fake core's seed and its
// `/__test/state`, `/__test/fail-next` and `/__test/set-tier` hooks.
import { expect, test, type Page } from "@playwright/test";
import { EMAIL, FAKE, credentialOf, loginCode, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake core's hooks");

const e = encodeURIComponent;
const link = (u: string, t?: string, x?: string) => `/save#u=${e(u)}${t ? `&t=${e(t)}` : ""}${x ? `&x=${e(x)}` : ""}&s=sc`;
const result = (page: Page) => page.getByTestId("save-link-result");

test.beforeEach(async ({ request }) => reset(request));

test("signed in: the address is saved at once, the sentence and the title show, and the address loses what it carried", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  // The page is not the app: none of the app's lists is asked for.
  const asked: string[] = [];
  page.on("request", (r) => /\/v1\//.test(r.url()) && asked.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto(link("https://example.com/save-by-link/one", "A page worth keeping", "a line picked on the page"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("存好了 · 链接已存入");
  await expect(page.getByTestId("save-link-cut")).toHaveCount(0);
  await expect(page.getByTestId("save-link-name")).toHaveText("A page worth keeping");
  await expect(page).toHaveURL(/\/save$/);
  const s = await state(request);
  expect(s.counts.items).toBe(before + 1);
  expect(s.last_saved).toMatchObject({ kind: "link", url: "https://example.com/save-by-link/one", title: "A page worth keeping", text: "a line picked on the page", entry: "save-link-sc" });
  await expect(page.getByTestId("save-link-undo")).toBeVisible();
  expect(asked.filter((a) => a !== "POST /v1/items" && a !== "GET /v1/devices/me")).toEqual([]);
});

test("one opening saves once: a reload, the way back and another reload send nothing more", async ({ page, request }) => {
  await signIn(page);
  await page.goto(link("https://example.com/save-by-link/once", "Once"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  const after = (await state(request)).counts.items;
  let saves = 0;
  page.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && saves++);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Once");
  await page.getByTestId("save-link-today").click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect(saves).toBe(0);
  expect((await state(request)).counts.items).toBe(after);
});

test("Undo deletes the item this opening saved, and a reload does not save it back", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  await page.goto(link("https://example.com/save-by-link/undo", "To be undone"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.getByTestId("save-link-undo").click();
  await expect(result(page)).toHaveAttribute("data-state", "undone");
  await expect(result(page)).toHaveText("已撤销，这条没有存。");
  await expect(page.getByTestId("save-link-undo")).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(before);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "undone");
  expect((await state(request)).counts.items).toBe(before);
});

test("an address saved before: the sentence for it, and no Undo, since the item was not saved by this opening", async ({ page, context, request }) => {
  await signIn(page);
  await page.goto(link("https://example.com/save-by-link/twice", "Twice"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  const after = (await state(request)).counts.items;
  // Shared again: the shortcut opens the address in a new tab.
  const second = await context.newPage();
  await second.goto(link("https://example.com/save-by-link/twice", "Twice"));
  await expect(result(second)).toHaveAttribute("data-state", "duplicate");
  await expect(result(second)).toHaveText("这个之前已经存过了。");
  await expect(second.getByTestId("save-link-today")).toBeVisible();
  await expect(second.getByTestId("save-link-undo")).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(after);
});

const SIGN_IN_FIRST = "先登录一下。登录完会自动帮你存好，内容没丢。";

/** Presses "Sign in" on the page and signs in there, as a person does: email, then the code the fake core sends. */
async function signInHere(page: Page) {
  await page.getByTestId("save-link-signin").click();
  await expect(page.locator(".front-tagline")).toHaveText(SIGN_IN_FIRST);
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await loginCode(page.request));
  await page.locator('button[type="submit"]').click();
}

test("not signed in: the sentence and Sign in; signed in on the same page, the save goes on without sharing again", async ({ page, request }) => {
  const before = (await state(request)).counts.items;
  await page.goto(link("https://example.com/save-by-link/after-sign-in", "After signing in"));
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  await expect(result(page)).toHaveText(SIGN_IN_FIRST);
  await expect(page.getByTestId("save-link-signin")).toHaveText("登录");
  // The address still carries it, and a reload asks the same.
  await expect(page).toHaveURL(/\/save#u=/);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  expect((await state(request)).counts.items).toBe(before);
  await signInHere(page);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("存好了 · 链接已存入");
  await expect(page).toHaveURL(/\/save$/);
  await expect(page.getByTestId("save-link-name")).toHaveText("After signing in");
  const s = await state(request);
  expect(s.counts.items).toBe(before + 1);
  expect(s.last_saved).toMatchObject({ url: "https://example.com/save-by-link/after-sign-in", entry: "save-link-sc" });
});

test("a credential the core no longer knows: the page asks to sign in and then saves", async ({ page, request }) => {
  await signIn(page);
  await page.evaluate(() => localStorage.setItem("ke.credential", "not-a-credential"));
  await page.goto(link("https://example.com/save-by-link/stale", "Stale session"));
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  await signInHere(page);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).last_saved.url).toBe("https://example.com/save-by-link/stale");
});

test("not signed in, and the tab keeps nothing: the address keeps what it carries through a reload, and signing in saves it", async ({ page, request }) => {
  const before = (await state(request)).counts.items;
  await page.goto(link("https://example.com/save-by-link/tab-let-go", "Tab let go"));
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  // The browser let go of the tab and loads it again with nothing kept.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  await signInHere(page);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Tab let go");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("a save the core refuses: one sentence and Try again, which saves it; what was to be saved is still in the address until then", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  await request.post("/__test/fail-next", { data: { method: "POST", path: "^/v1/items$" } });
  await page.goto(link("https://example.com/save-by-link/failed", "Failed first"));
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  await expect(result(page)).toHaveText("这次没存上，内容还在。");
  await expect(page.getByTestId("save-link-again")).toHaveText("再试一次");
  await expect(page).toHaveURL(/\/save#u=/);
  // Nothing is lost even when the tab is loaded again with nothing kept: the address is read again.
  await page.evaluate(() => sessionStorage.clear());
  await page.request.post("/__test/fail-next", { data: { method: "POST", path: "^/v1/items$" } });
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  expect((await state(request)).counts.items).toBe(before);
  await page.getByTestId("save-link-again").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Failed first");
  await expect(page).toHaveURL(/\/save$/);
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("no connection: not saved is said, never saved; Try again saves once the connection is back", async ({ page, context, request }) => {
  await signIn(page);
  await page.goto("/save");
  await expect(result(page)).toHaveAttribute("data-state", "nothing");
  const before = (await state(request)).counts.items;
  await context.setOffline(true);
  // The page is open and is given an address to save while there is no connection.
  await page.evaluate((hash) => (location.hash = hash), link("https://example.com/save-by-link/offline", "Offline").slice("/save".length));
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  await expect(result(page)).toHaveText("这次没存上，内容还在。");
  await context.setOffline(false);
  expect((await state(request)).counts.items).toBe(before);
  await page.getByTestId("save-link-again").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("an answer that is not the core's: the same sentence, and trying again adds it once", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  // The save reaches the core; what comes back to the page is a gateway's page.
  await page.route("**/v1/items", async (route) => {
    await route.fetch();
    await route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" });
  }, { times: 1 });
  await page.goto(link("https://example.com/save-by-link/unsure", "Unsure"));
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  await expect(result(page)).toHaveText("这次没存上，内容还在。");
  await page.getByTestId("save-link-again").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("nothing to save, or an address that is not http or https: one sentence, and nothing is sent", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  let saves = 0;
  page.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && saves++);
  for (const address of ["/save", "/save#s=sc", `/save#u=${e("javascript:alert(document.domain)")}&s=sc`, `/save#u=${e("shortcuts://run-shortcut?name=x")}&t=x`]) {
    await page.goto("/");
    await page.goto(address);
    await expect(result(page), address).toHaveAttribute("data-state", "nothing");
    await expect(result(page)).toHaveText("现在只能存链接和文字，这个还存不了。");
  }
  expect(saves).toBe(0);
  expect((await state(request)).counts.items).toBe(before);
});

test("the title and the text are shown as plain text, whatever they hold", async ({ page }) => {
  await signIn(page);
  const title = '<img src=x onerror="window.__hit=1"><a href="https://evil.example/">press</a>';
  await page.goto(link("https://example.com/save-by-link/markup", title));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText(title);
  expect(await page.getByTestId("save-link-name").locator("*").count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __hit?: number }).__hit)).toBeUndefined();
});

test("x alone is saved as a piece of text, cut at 2000 characters; one that looks like a password is asked about first", async ({ page, request }) => {
  await signIn(page);
  await page.goto(`/save#x=${e(`第一行\n${"字".repeat(2500)}`)}&s=sc`);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("存好了 · 文字已存入");
  await expect(page.getByTestId("save-link-cut")).toHaveText("文字比较长，只存了前 2000 字。");
  await expect(page.getByTestId("save-link-name")).toHaveText("第一行");
  // The line about the cut stays through a reload, and goes with the save when it is undone.
  await page.reload();
  await expect(page.getByTestId("save-link-cut")).toBeVisible();
  let s = await state(request);
  expect(s.last_saved).toMatchObject({ kind: "text", url: null, entry: "save-link-sc" });
  expect(s.last_saved.text).toHaveLength(2000);

  const before = s.counts.items;
  const second = await page.context().newPage();
  await second.goto(`/save#x=${e("password = hunter2-hunter2")}&s=sc`);
  await expect(second.getByRole("alertdialog")).toContainText("看起来像密码");
  expect((await state(request)).counts.items).toBe(before);
  await second.getByRole("button", { name: "不存入" }).click();
  await expect(result(second)).toHaveAttribute("data-state", "declined");
  await expect(result(second)).toHaveText("没有存。");
  await second.reload();
  await expect(result(second)).toHaveAttribute("data-state", "nothing");
  expect((await state(request)).counts.items).toBe(before);
});

test("a session that cannot delete items is not offered Undo", async ({ page, request }) => {
  await signIn(page);
  const cred = await credentialOf(page);
  await request.post("/__test/set-tier", { headers: { Authorization: `Bearer ${cred}` }, data: { tier: "read" } });
  await page.goto(link("https://example.com/save-by-link/read-tier", "Read tier"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-today")).toBeVisible();
  await expect(page.getByTestId("save-link-undo")).toHaveCount(0);
});

for (const width of [320, 375]) {
  for (const lang of ["zh", "en"] as const) {
    test(`fits a ${width}px screen in ${lang}: nothing wider than the screen, with a long title and a long address`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await signIn(page);
      await page.evaluate((l) => localStorage.setItem("ke.lang", l), lang);
      await page.route("**/v1/devices/me", async (route) => {
        const res = await route.fetch();
        const me = await res.json();
        await route.fulfill({ response: res, json: { ...me, user: { ...me.user, lang } } });
      });
      const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.goto(link(`https://example.com/${"averylongpathsegmentwithoutanybreak".repeat(6)}`, "一个很长很长的标题".repeat(12)));
      await expect(result(page)).toHaveAttribute("data-state", "saved");
      await expect(result(page)).toHaveText(lang === "zh" ? "存好了 · 链接已存入" : "Saved · The link is saved");
      await expect(page.getByTestId("save-link-undo")).toHaveText(lang === "zh" ? "撤销" : "Undo");
      await fits();
      const other = await page.context().newPage();
      await other.setViewportSize({ width, height: 700 });
      await other.goto(link(`https://example.com/${"averylongpathsegmentwithoutanybreak".repeat(6)}`));
      await expect(result(other)).toHaveAttribute("data-state", "duplicate");
      expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}
