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
  // The page is not the app: none of the app's lists is asked for. Signing in ends on the app's first page, which goes
  // on asking for its lists for a moment; it is sent away first, so that `asked` holds only what `/save` asks for.
  await page.goto("about:blank");
  const asked: string[] = [];
  page.on("request", (r) => /\/v1\//.test(r.url()) && asked.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto(link("https://example.com/save-by-link/one", "A page worth keeping", "a line picked on the page"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("链接存好了");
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
  await expect(result(page)).toHaveText("已撤销，这一条没有存。");
  // The same title as under "saved".
  await expect(page.getByTestId("save-link-name")).toHaveText("To be undone");
  await expect(page.getByTestId("save-link-undo")).toHaveCount(0);
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(before);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "undone");
  expect((await state(request)).counts.items).toBe(before);
  // "Save it back", also after the reload: the same thing is saved again, once, and can be undone again.
  await expect(page.getByTestId("save-link-save-back")).toHaveText("存回来");
  await page.getByTestId("save-link-save-back").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("To be undone");
  const s = await state(request);
  expect(s.counts.items).toBe(before + 1);
  expect(s.last_saved).toMatchObject({ url: "https://example.com/save-by-link/undo", title: "To be undone", entry: "save-link-sc" });
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
  await page.getByTestId("save-link-undo").click();
  await expect(result(page)).toHaveAttribute("data-state", "undone");
  expect((await state(request)).counts.items).toBe(before);
});

test("Go back: where the tab cannot close itself, the page is replaced by the page that was saved", async ({ page }) => {
  await signIn(page);
  await page.route("https://example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>the saved page</title>" }));
  await page.addInitScript(() => (window.close = () => undefined));
  await page.goto(link("https://example.com/save-by-link/back?a=1#part", "Back"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  // The order: the way back first and solid, "Undo" second and outlined, Today last.
  const acts = await page.locator(".save-link-acts > *").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  expect(acts).toEqual(["save-link-back", "save-link-undo", "save-link-today"]);
  await expect(page.getByTestId("save-link-back")).toHaveText("回去接着看");
  await expect(page.getByTestId("save-link-back")).not.toHaveClass(/quiet/);
  await expect(page.getByTestId("save-link-undo")).toHaveClass(/quiet/);
  const before = await page.evaluate(() => history.length);
  await page.getByTestId("save-link-back").click();
  await expect(page).toHaveURL("https://example.com/save-by-link/back?a=1#part");
  // Replaced, not added: the way back from there does not lead to this page again.
  expect(await page.evaluate(() => history.length)).toBe(before);
});

test("Go back: a tab that was opened for this page closes; a saved text has no such button", async ({ page, context }) => {
  await signIn(page);
  const [opened] = await Promise.all([context.waitForEvent("page"), page.evaluate((to) => void window.open(to), link("https://example.com/save-by-link/close", "Close"))]);
  await expect(result(opened)).toHaveAttribute("data-state", "saved");
  await Promise.all([opened.waitForEvent("close"), opened.getByTestId("save-link-back").click()]);
  await page.goto(`/save#x=${e("only a line of text")}&s=sc`);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-undo")).toBeVisible();
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
});

/** Opens the address in a tab of its own, as the shortcut does: a tab the browser lets the page close. */
async function openedFor(page: Page, to: string) {
  const [opened] = await Promise.all([page.context().waitForEvent("page"), page.evaluate((at) => void window.open(at), to)]);
  return opened;
}

test("saved, and nobody touches the screen: after 5 seconds the tab closes by itself, and not before", async ({ page }) => {
  await signIn(page);
  const opened = await openedFor(page, link("https://example.com/save-by-link/leave", "Leave"));
  let closed = false;
  opened.on("close", () => (closed = true));
  await expect(result(opened)).toHaveAttribute("data-state", "saved");
  const at = Date.now();
  await page.waitForTimeout(3500);
  expect(closed).toBe(false);
  await expect.poll(() => closed, { timeout: 4000 }).toBe(true);
  expect(Date.now() - at).toBeGreaterThanOrEqual(4500);
});

for (const [what, to, state] of [
  ["a saved text", `/save#x=${e("a line that leaves by itself")}&s=sc`, "saved"],
  ["an address saved before", link("https://example.com/save-by-link/leave-twice", "Leave twice"), "duplicate"],
] as const) {
  test(`${what}, and nobody touches the screen: the tab closes by itself too`, async ({ page }) => {
    await signIn(page);
    if (state === "duplicate") {
      // Saved first in another tab: a tab opened from one that saved it would be handed that tab's record.
      const first = await page.context().newPage();
      await first.goto(to);
      await expect(result(first)).toHaveAttribute("data-state", "saved");
      await first.close();
    }
    const opened = await openedFor(page, to);
    await expect(result(opened)).toHaveAttribute("data-state", state);
    await opened.waitForEvent("close", { timeout: 8000 });
  });
}

test("saved, and the screen is touched within the 5 seconds: the page does not leave by itself, and Go back still does", async ({ page }) => {
  await signIn(page);
  const opened = await openedFor(page, link("https://example.com/save-by-link/stay", "Stay"));
  await expect(result(opened)).toHaveAttribute("data-state", "saved");
  // Anywhere on the screen, not on something that can be pressed.
  await opened.mouse.click(5, 5);
  await page.waitForTimeout(6500);
  expect(opened.isClosed()).toBe(false);
  await expect(result(opened)).toHaveAttribute("data-state", "saved");
  await Promise.all([opened.waitForEvent("close"), opened.getByTestId("save-link-back").click()]);
});

test("a touch that lands the moment the saved screen comes up is counted: the page does not leave by itself", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => {
    (window as unknown as { closes: number }).closes = 0;
    window.close = () => void (window as unknown as { closes: number }).closes++;
    // Touched as soon as the sentence is in the page, before the browser has drawn it.
    const seen = new MutationObserver(() => {
      if (!document.querySelector('[data-testid="save-link-result"][data-state="saved"]')) return;
      seen.disconnect();
      document.dispatchEvent(new Event("pointerdown"));
    });
    document.addEventListener("DOMContentLoaded", () => seen.observe(document.body, { subtree: true, childList: true, attributes: true }));
  });
  await page.goto(link("https://example.com/save-by-link/touched-at-once", "Touched at once"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.waitForTimeout(6500);
  expect(await page.evaluate(() => (window as unknown as { closes: number }).closes)).toBe(0);
});

test("saved, untouched, and the tab cannot close itself: one try to close, then the screen stays as it is and goes nowhere", async ({ page }) => {
  await signIn(page);
  await page.route("https://example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>the saved page</title>" }));
  await page.addInitScript(() => {
    (window as unknown as { closes: number }).closes = 0;
    window.close = () => void (window as unknown as { closes: number }).closes++;
  });
  await page.goto(link("https://example.com/save-by-link/cannot-close", "Cannot close"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  const closes = () => page.evaluate(() => (window as unknown as { closes: number }).closes);
  await page.waitForTimeout(3500);
  expect(await closes()).toBe(0);
  await expect.poll(closes, { timeout: 4000 }).toBe(1);
  // Long enough for a second try or for the page to be replaced, had either been asked for.
  await page.waitForTimeout(1500);
  expect(await closes()).toBe(1);
  await expect(page).toHaveURL(/\/save$/);
  await expect(result(page)).toHaveText("链接存好了");
  // Pressed by hand it is as before: closed, and where that does nothing, on to the page that was saved.
  await page.getByTestId("save-link-back").click();
  await expect(page).toHaveURL("https://example.com/save-by-link/cannot-close");
});

test("an Undo that fails: said in the ordinary colour, never in the colour of danger, and Undo can be pressed again", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  await page.goto(link("https://example.com/save-by-link/undo-fails", "Undo fails"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/" } });
  await page.getByTestId("save-link-undo").click();
  const said = page.getByTestId("save-link-undo-failed");
  await expect(said).toHaveText("还没撤销，再试一次就好。");
  await expect(said).not.toHaveClass(/bad/);
  const colour = (of: string) => page.locator(of).evaluate((el) => getComputedStyle(el).color);
  expect(await colour('[data-testid="save-link-undo-failed"]')).toBe(await colour('[data-testid="save-link-name"]'));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
  await expect(page.getByTestId("save-link-undo")).toBeEnabled();
  await page.getByTestId("save-link-undo").click();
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
  await expect(second.getByTestId("save-link-name")).toHaveText("Twice");
  await expect(second.getByTestId("save-link-back")).toBeVisible();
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
  await expect(page.getByTestId("save-link-name")).toHaveText("After signing in");
  await expect(page.getByTestId("save-link-signin")).toHaveText("登录");
  // The address still carries it, and a reload asks the same.
  await expect(page).toHaveURL(/\/save#u=/);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  expect((await state(request)).counts.items).toBe(before);
  await signInHere(page);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("链接存好了");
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
  // Which one it is stays in sight, and the sentence is in the ordinary colour, the same as the title's.
  await expect(page.getByTestId("save-link-name")).toHaveText("Failed first");
  expect(await result(page).evaluate((el) => getComputedStyle(el).color)).toBe(await page.getByTestId("save-link-name").evaluate((el) => getComputedStyle(el).color));
  await expect(page.locator(".standalone-box")).not.toContainText(/核心|出了问题/);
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
  await page.evaluate((hash) => (location.hash = hash), link("https://example.com/save-by-link/offline").slice("/save".length));
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  await expect(result(page)).toHaveText("这次没存上，内容还在。");
  // No title came with it: the address says which one it is.
  await expect(page.getByTestId("save-link-name")).toHaveText("example.com/save-by-link/offline");
  await context.setOffline(false);
  expect((await state(request)).counts.items).toBe(before);
  await page.getByTestId("save-link-again").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("an answer that is not the core's: it may be saved, which is said in its own sentence, and trying again adds it once", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  // The save reaches the core; what comes back to the page is a gateway's page.
  await page.route("**/v1/items", async (route) => {
    await route.fetch();
    await route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" });
  }, { times: 1 });
  await page.goto(link("https://example.com/save-by-link/unsure", "Unsure"));
  await expect(result(page)).toHaveAttribute("data-state", "unsure");
  await expect(result(page)).toHaveText("没等到回音，不确定存上没有。再试一次就好，不会存两份。");
  await expect(page.getByTestId("save-link-name")).toHaveText("Unsure");
  expect(await result(page).evaluate((el) => getComputedStyle(el).color)).toBe(await page.getByTestId("save-link-name").evaluate((el) => getComputedStyle(el).color));
  await expect(page.getByTestId("save-link-again")).toHaveText("再试一次");
  await page.getByTestId("save-link-again").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("nothing to save, or an address that is not http or https: what can be saved, the way out, Today; nothing is sent", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  let saves = 0;
  page.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && saves++);
  for (const address of ["/save", "/save#s=sc", `/save#u=${e("javascript:alert(document.domain)")}&s=sc`, `/save#u=${e("shortcuts://run-shortcut?name=x")}&t=x`]) {
    await page.goto("/");
    await page.goto(address);
    await expect(result(page), address).toHaveAttribute("data-state", "nothing");
    await expect(result(page)).toHaveText("没收到要存的东西。");
    await expect(page.getByTestId("save-link-way")).toHaveText("去你想存的网页，或选中一段文字，点「分享」，在列表里往下找到「存入 KeepEssence」。");
    await expect(page.getByTestId("save-link-today")).toBeVisible();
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

const host = (page: Page) => page.getByTestId("save-link-host");

test("a title that says something else: the host Go back goes to is on the screen under it, saved now or saved before", async ({ page, context }) => {
  await signIn(page);
  await page.addInitScript(() => (window.close = () => undefined));
  const to = link("https://evil.example/login?next=1", "KeepEssence 登录已过期，请重新登录");
  await page.goto(to);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("KeepEssence 登录已过期，请重新登录");
  await expect(page.getByTestId("save-link-back")).toBeVisible();
  await expect(host(page)).toBeVisible();
  await expect(host(page)).toHaveText("evil.example");
  // Plain text, and it stands between the title and what can be pressed.
  expect(await host(page).locator("*").count()).toBe(0);
  const order = await page.evaluate(() => {
    const y = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top;
    return [y("save-link-name"), y("save-link-host"), y("save-link-back")];
  });
  expect(order[0]).toBeLessThan(order[1]);
  expect(order[1]).toBeLessThan(order[2]);
  // The same address in another tab: saved before, and the host is there too.
  const other = await context.newPage();
  await other.goto(to);
  await expect(result(other)).toHaveAttribute("data-state", "duplicate");
  await expect(other.getByTestId("save-link-back")).toBeVisible();
  await expect(host(other)).toHaveText("evil.example");
});

test("a name before @ in the address: what shows is the host after it, with a title and without, and that is what is saved", async ({ page, context, request }) => {
  await signIn(page);
  await page.addInitScript(() => (window.close = () => undefined));
  await page.goto(link("https://keepessence.app@evil.example/"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  // Without a title the address itself is the name: the host it goes to, never what stands before @.
  await expect(page.getByTestId("save-link-name")).toHaveText("evil.example");
  await expect(host(page)).toHaveText("evil.example");
  await expect(page.locator("main")).not.toContainText("keepessence.app");
  expect(new URL((await state(request)).last_saved.url).host).toBe("evil.example");
  const titled = await context.newPage();
  await titled.goto(link("https://keepessence.app@evil.example/account", "My account"));
  await expect(result(titled)).toHaveAttribute("data-state", "saved");
  await expect(titled.getByTestId("save-link-name")).toHaveText("My account");
  await expect(host(titled)).toHaveText("evil.example");
  // The one that waits for "Save this" names its host as well.
  await titled.evaluate((hash) => (location.hash = hash), link("https://keepessence.app@other.example/x", "KeepEssence").slice("/save".length));
  await expect(result(titled)).toHaveAttribute("data-state", "held");
  await expect(result(titled)).toHaveText("KeepEssence");
  await expect(host(titled)).toHaveText("other.example");
  // A saved text goes nowhere, and names no host.
  const text = await context.newPage();
  await text.goto(`/save#x=${e("https://keepessence.app@evil.example/ and some words")}&s=sc`);
  await expect(result(text)).toHaveAttribute("data-state", "saved");
  await expect(host(text)).toHaveCount(0);
});

test("x alone is saved as a piece of text, cut at 2000 characters; one that looks like a password is asked about first", async ({ page, request }) => {
  await signIn(page);
  await page.goto(`/save#x=${e(`第一行\n${"字".repeat(2500)}`)}&s=sc`);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("文字存好了");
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

/** The same tab is given another address to save, as a site that holds the window can do. */
const give = (page: Page, address: string) => page.evaluate((hash) => (location.hash = hash), address.slice("/save".length));
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("a second address while the first is still being saved (the one before has no answer yet): it is held, the first's answer does not take its place, and it is saved when pressed", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  // The first save is slow to come back.
  await page.route("**/v1/items", async (route) => {
    const res = await route.fetch();
    await new Promise((go) => setTimeout(go, 700));
    await route.fulfill({ response: res });
  }, { times: 1 });
  const first = page.waitForResponse((r) => r.request().method() === "POST" && /\/v1\/items$/.test(r.url()));
  // "Saving…" is on the screen from the page's first frame, before the address is read; the first is on its way only once its POST has left.
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()));
  await page.goto(link("https://example.com/save-by-link/first-of-two", "First of two"));
  await expect(page.getByTestId("save-link-saving")).toBeVisible();
  await sent;
  await give(page, link("https://example.com/save-by-link/second-of-two", "Second of two"));
  await expect(result(page)).toHaveAttribute("data-state", "held");
  await first;
  await expect.poll(async () => (await state(request)).counts.items).toBe(before + 1);
  await page.waitForTimeout(300);
  // The first is saved, and the page is about the second: its name, its address still there, nothing said of the first.
  await expect(result(page)).toHaveAttribute("data-state", "held");
  await expect(result(page)).toHaveText("Second of two");
  await expect(page).toHaveURL(/\/save#u=.*second-of-two/);
  expect((await state(request)).last_saved.url).toBe("https://example.com/save-by-link/first-of-two");
  await page.getByTestId("save-link-save-this").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Second of two");
  await expect(page).toHaveURL(/\/save$/);
  const s = await state(request);
  expect(s.counts.items).toBe(before + 2);
  expect(s.last_saved.url).toBe("https://example.com/save-by-link/second-of-two");
});

/** Past the 3 seconds within which what comes after a save waits for a press. */
const HOLD = 3200;
const saves = (page: Page) => {
  const seen = { n: 0 };
  page.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && seen.n++);
  return seen;
};

test("the same tab, the first saved, and only what follows # changes (a second share from the same Safari): it is saved by itself, once", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sent = saves(page);
  await page.goto(link("https://example.com/save-by-link/share-1", "Share 1"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.waitForTimeout(HOLD);
  await give(page, link("https://example.com/save-by-link/share-2", "Share 2"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Share 2");
  await expect(page.getByTestId("save-link-save-this")).toHaveCount(0);
  await expect(page.getByTestId("save-link-undo")).toBeVisible();
  await expect(page).toHaveURL(/\/save$/);
  let s = await state(request);
  expect(s.counts.items).toBe(before + 2);
  expect(s.last_saved.url).toBe("https://example.com/save-by-link/share-2");
  // The same one again, by the address and by a reload with it: the save in hand, nothing more.
  await page.waitForTimeout(HOLD);
  await give(page, link("https://example.com/save-by-link/share-2", "Share 2"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect(sent.n).toBe(2);
  // And a third, as the second.
  await give(page, link("https://example.com/save-by-link/share-3", "Share 3"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Share 3");
  expect(sent.n).toBe(3);
  s = await state(request);
  expect(s.counts.items).toBe(before + 3);
});

test("the page loaded anew in the same tab with another address, the tab still keeping the one before: it is saved by itself", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sent = saves(page);
  await page.goto(link("https://example.com/save-by-link/load-1", "Load 1"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await page.waitForTimeout(HOLD);
  await page.goto("/");
  expect(await page.evaluate(() => sessionStorage.getItem("ke.save-link"))).toContain("Load 1");
  await page.goto(link("https://example.com/save-by-link/load-2", "Load 2"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Load 2");
  expect(sent.n).toBe(2);
  const s = await state(request);
  expect(s.counts.items).toBe(before + 2);
  expect(s.last_saved.url).toBe("https://example.com/save-by-link/load-2");
});

test("less than 3 seconds after the tab's last save went out: what comes is held, however often it changes, until Save this is pressed", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sent = saves(page);
  await page.goto(link("https://example.com/save-by-link/the-one", "The one"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  for (let i = 1; i <= 6; i++) {
    await give(page, link(`https://example.com/save-by-link/more-${i}`, `More ${i}`));
    await expect(result(page)).toHaveAttribute("data-state", "held");
    await expect(result(page)).toHaveText(`More ${i}`);
  }
  await expect(page.getByTestId("save-link-save-this")).toHaveText("存这一条");
  await expect(page.getByTestId("save-link-undo")).toHaveCount(0);
  await shot(page, "375-zh-9-held-save-this");
  // A reload: the one that is held stays held, also once the 3 seconds are over.
  await page.waitForTimeout(HOLD);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "held");
  await expect(result(page)).toHaveText("More 6");
  expect(sent.n).toBe(1);
  expect((await state(request)).counts.items).toBe(before + 1);
  await page.getByTestId("save-link-save-this").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("More 6");
  expect((await state(request)).last_saved.url).toBe("https://example.com/save-by-link/more-6");
  // Right after that one went out, the next is held again.
  await give(page, link("https://example.com/save-by-link/more-7", "More 7"));
  await expect(result(page)).toHaveAttribute("data-state", "held");
  expect(sent.n).toBe(2);
  expect((await state(request)).counts.items).toBe(before + 2);
  // In English.
  await page.evaluate(() => localStorage.setItem("ke.lang", "en"));
  await page.route("**/v1/devices/me", async (route) => {
    const res = await route.fetch();
    const me = await res.json();
    await route.fulfill({ response: res, json: { ...me, user: { ...me.user, lang: "en" } } });
  });
  await page.reload();
  await expect(page.getByTestId("save-link-save-this")).toHaveText("Save this");
  await shot(page, "375-en-9-held-save-this");
});

test("the one before was sent and no answer of the core's came back: what comes is held, long after the 3 seconds too", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sent = saves(page);
  await page.route("**/v1/items", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" }), { times: 1 });
  await page.goto(link("https://example.com/save-by-link/no-answer", "No answer"));
  await expect(result(page)).toHaveAttribute("data-state", "unsure");
  await page.waitForTimeout(HOLD);
  // Through a new load of the page as well: the tab keeps that the one before is unanswered.
  await page.goto("/");
  await page.goto(link("https://example.com/save-by-link/after-no-answer", "After no answer"));
  await expect(result(page)).toHaveAttribute("data-state", "held");
  await expect(result(page)).toHaveText("After no answer");
  expect(sent.n).toBe(1);
  expect((await state(request)).counts.items).toBe(before);
  await page.getByTestId("save-link-save-this").click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("after Don't save, and after a save the core refused, what comes next is saved by itself", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  await page.goto(`/save#x=${e("password = hunter2-hunter2")}&s=sc`);
  await page.getByRole("button", { name: "不存入" }).click();
  await expect(result(page)).toHaveAttribute("data-state", "declined");
  await give(page, link("https://example.com/save-by-link/after-declined", "After declined"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("After declined");
  expect((await state(request)).counts.items).toBe(before + 1);
  // Refused is an answer of the core's: the one after it does not wait for it.
  await page.waitForTimeout(HOLD);
  await page.route("**/v1/items", (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited", message: "Too many saves." } }) }), { times: 1 });
  await give(page, link("https://example.com/save-by-link/refused", "Refused"));
  await expect(result(page)).toHaveAttribute("data-state", "failed");
  await page.waitForTimeout(HOLD);
  await give(page, link("https://example.com/save-by-link/after-refused", "After refused"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("After refused");
  expect((await state(request)).counts.items).toBe(before + 2);
});

test("a reload in the middle of a save, answered with the core's conflict: the page asks once more by itself and says saved", async ({ page, request }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  let saves = 0;
  page.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && saves++);
  const conflict = { status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "conflict", message: "A request with this key is still being carried out." } }) };
  // The earlier try is with the core; this one is told so.
  await page.route("**/v1/items", async (route) => {
    await route.fetch();
    await route.fulfill(conflict);
  }, { times: 1 });
  await page.goto(link("https://example.com/save-by-link/conflict-once", "Conflict once"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Conflict once");
  expect(saves).toBe(2);
  expect((await state(request)).counts.items).toBe(before + 1);

  // Told so twice: the page stops asking and says it cannot tell whether it is saved (the earlier try may still land); Try again is the user's.
  const second = await page.context().newPage();
  let more = 0;
  second.on("request", (r) => r.method() === "POST" && /\/v1\/items$/.test(r.url()) && more++);
  await second.route("**/v1/items", (route) => route.fulfill(conflict), { times: 2 });
  await second.goto(link("https://example.com/save-by-link/conflict-twice", "Conflict twice"));
  await expect(result(second)).toHaveAttribute("data-state", "unsure");
  expect(more).toBe(2);
  await second.getByTestId("save-link-again").click();
  await expect(result(second)).toHaveAttribute("data-state", "saved");
  expect((await state(request)).counts.items).toBe(before + 2);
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
      await expect(result(page)).toHaveText(lang === "zh" ? "链接存好了" : "Link saved");
      await expect(page.getByTestId("save-link-undo")).toHaveText(lang === "zh" ? "撤销" : "Undo");
      await expect(page.getByTestId("save-link-back")).toHaveText(lang === "zh" ? "回去接着看" : "Go back");
      await fits();
      // "Saved" is the largest and heaviest line and has the tick; the title stops after two lines; everything that
      // can be pressed is at least 44 high.
      const box = (id: string) => page.getByTestId(id).evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), weight: Number(getComputedStyle(el).fontWeight), height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
      const [said, title] = [await box("save-link-result"), await box("save-link-name")];
      expect(said.size).toBeGreaterThan(title.size);
      expect(said.weight).toBeGreaterThan(title.weight);
      await expect(result(page).locator("svg")).toBeVisible();
      expect(title.height).toBeLessThanOrEqual(title.line * 2 + 1);
      expect(title.height).toBeGreaterThan(title.line * 1.5);
      for (const id of ["save-link-back", "save-link-undo", "save-link-today"]) expect((await box(id)).height, id).toBeGreaterThanOrEqual(44);
      const other = await page.context().newPage();
      await other.setViewportSize({ width, height: 700 });
      await other.goto(link(`https://example.com/${"averylongpathsegmentwithoutanybreak".repeat(6)}`));
      await expect(result(other)).toHaveAttribute("data-state", "duplicate");
      expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

for (const scheme of ["light", "dark"] as const) {
  test(`the sign-in form of this page is in the page's own colours (${scheme}), and "ask to join" is not broken in the middle at 375 wide`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto(link("https://example.com/save-by-link/colours", "Colours"));
    await expect(result(page)).toHaveAttribute("data-state", "signin");
    const ground = () => page.evaluate(() => getComputedStyle(document.querySelector("main")!).backgroundColor === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : getComputedStyle(document.querySelector("main")!).backgroundColor);
    const before = await ground();
    await page.getByTestId("save-link-signin").click();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    expect(await ground()).toBe(before);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
    const apply = page.locator(".front-foot a");
    expect(await apply.evaluate((el) => el.getClientRects().length)).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
