// The page at `/save`: the iPhone shortcut's fallback opens `/save#u=…&t=…&x=…&s=sc`, and the page saves what the
// address carries with the session this browser is signed in with. Synthetic data only: the fake core's seed and its
// `/__test/state`, `/__test/fail-next` and `/__test/set-tier` hooks.
import { expect, test, type Page } from "@playwright/test";
import { EMAIL, FAKE, credentialOf, loginCode, reset, signIn, state } from "./helpers";

test.skip(!FAKE, "needs the fake core's hooks");

const e = encodeURIComponent;
const link = (u: string, t?: string, x?: string) => `/save#u=${e(u)}${t ? `&t=${e(t)}` : ""}${x ? `&x=${e(x)}` : ""}&s=sc`;
const result = (page: Page) => page.getByTestId("save-link-result");
/** The sentence that stands where "Go back" is not offered. */
const stay = (page: Page) => page.getByTestId("save-link-stay");
const STAY = "这一页可以关掉了。";

/** What a click says when its page is gone before the browser has answered it. */
const GONE = "Target page, context or browser has been closed";
/**
 * Presses "Go back" in a tab that was opened for this page, and holds that the tab closes.
 *
 * The press closes the tab on the spot (`window.close()` inside the click), so the tab can be gone before the browser
 * has answered the click, and the click then says that its page was closed. Which of the two comes first is not the
 * page's to decide, and a closed tab is what the press is for: that one saying is not a failure (web#192). Anything
 * else the click says is thrown as it is. That the tab did close is held by `waitForEvent("close")` alone, and that
 * the button can be pressed is tried first, without pressing it (`trial`): a click left waiting for a button that never
 * comes, is disabled, cannot be seen or does not take the click would say the same thing once the tab leaves by itself
 * (web#196). The trial sends none of the events the page counts as a touch (`TOUCHES`, `src/save-link/link.ts`), so
 * the tab still leaves by itself when nothing else touches it.
 */
async function backCloses(opened: Page) {
  const back = opened.getByTestId("save-link-back");
  await back.click({ trial: true });
  const closed = opened.waitForEvent("close");
  const pressed = back.click().catch((said: unknown) => {
    if (!(said instanceof Error && said.message.includes(GONE))) throw said;
  });
  await Promise.all([closed, pressed]);
}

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
  // It came with a title, and still has it after "Save it back": the way back is offered again.
  await expect(page.getByTestId("save-link-back")).toBeVisible();
  await expect(stay(page)).toHaveCount(0);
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
  await backCloses(opened);
  await page.goto(`/save#x=${e("only a line of text")}&s=sc`);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-undo")).toBeVisible();
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(page)).toHaveText(STAY);
});

test("Go back is offered only for a link that came with a title; without one there is no such button, and one sentence under the name and the host says the page can be closed", async ({ page, context }) => {
  await signIn(page);
  await page.addInitScript(() => (window.close = () => undefined));
  const ids = (of: Page) => of.locator(".save-link-acts > *").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  // With `t=`: the button, and not the sentence. Saved now, after a reload, and saved before in another tab.
  await page.goto(link("https://example.com/save-by-link/titled", "With a title"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect(await ids(page)).toEqual(["save-link-back", "save-link-undo", "save-link-today"]);
  await expect(stay(page)).toHaveCount(0);
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-back")).toBeVisible();
  await expect(stay(page)).toHaveCount(0);
  const titledAgain = await context.newPage();
  await titledAgain.goto(link("https://example.com/save-by-link/titled", "With a title"));
  await expect(result(titledAgain)).toHaveAttribute("data-state", "duplicate");
  expect(await ids(titledAgain)).toEqual(["save-link-back", "save-link-today"]);
  await expect(stay(titledAgain)).toHaveCount(0);

  // Without `t=`, and with an empty one: no button, the sentence, under the name and the host and above what can be pressed.
  for (const to of [link("https://example.com/save-by-link/untitled"), `/save#u=${e("https://example.com/save-by-link/untitled-empty")}&t=&x=&s=sc`]) {
    const plain = await context.newPage();
    await plain.addInitScript(() => (window.close = () => undefined));
    await plain.goto(to);
    await expect(result(plain), to).toHaveAttribute("data-state", "saved");
    expect(await ids(plain), to).toEqual(["save-link-undo", "save-link-today"]);
    await expect(stay(plain), to).toHaveText(STAY);
    await expect(stay(plain)).toHaveClass(/small/);
    expect(await stay(plain).locator("*").count()).toBe(0);
    const order = await plain.evaluate(() => {
      const y = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top;
      return [y("save-link-name"), y("save-link-host"), y("save-link-stay"), y("save-link-undo")];
    });
    expect([...order].sort((a, b) => a - b), to).toEqual(order);
    expect(new Set(order).size).toBe(4);
    // It is there after a reload too, and the way to Today and "Undo" are as they were.
    await plain.reload();
    await expect(stay(plain), to).toHaveText(STAY);
    await expect(plain.getByTestId("save-link-back")).toHaveCount(0);
    await plain.close();
  }
  // Saved before, without a title: the same.
  const plainAgain = await context.newPage();
  await plainAgain.goto(link("https://example.com/save-by-link/untitled"));
  await expect(result(plainAgain)).toHaveAttribute("data-state", "duplicate");
  expect(await ids(plainAgain)).toEqual(["save-link-today"]);
  await expect(stay(plainAgain)).toHaveText(STAY);
  await expect(plainAgain.getByTestId("save-link-host")).toHaveText("example.com");

  // Taken back, the screen is about that: neither the button nor the sentence. Saved back, the sentence again.
  const undone = await context.newPage();
  await undone.addInitScript(() => (window.close = () => undefined));
  await undone.goto(link("https://example.com/save-by-link/untitled-undo"));
  await expect(stay(undone)).toHaveText(STAY);
  await undone.getByTestId("save-link-undo").click();
  await expect(result(undone)).toHaveAttribute("data-state", "undone");
  await expect(stay(undone)).toHaveCount(0);
  await undone.getByTestId("save-link-save-back").click();
  await expect(result(undone)).toHaveAttribute("data-state", "saved");
  await expect(stay(undone)).toHaveText(STAY);
  await expect(undone.getByTestId("save-link-back")).toHaveCount(0);
});

test("a tab that kept a saved link from before the page knew of titles: no Go back, and the sentence", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => (window.close = () => undefined));
  await page.goto(link("https://example.com/save-by-link/kept-before", "Kept before"));
  await expect(page.getByTestId("save-link-back")).toBeVisible();
  // The record as an older page wrote it: the same, without the field.
  await page.evaluate(() => {
    const r = JSON.parse(sessionStorage.getItem("ke.save-link")!);
    delete r.result.titled;
    sessionStorage.setItem("ke.save-link", JSON.stringify(r));
  });
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Kept before");
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(page)).toHaveText(STAY);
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
  await backCloses(opened);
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
  // The app's first page loads itself again the next time it asks the core for something once the credential under it
  // is not its own (`pageStands`, src/session.ts), and it goes on asking for its lists for a moment after signing in.
  // A `goto` that meets that reload ends as `net::ERR_ABORTED` (ticket 900; the same kind as `forgetHere` in
  // e2e/helpers.ts). So the credential is changed from a document of this origin that is not the app and asks nothing.
  await page.goto("/robots.txt");
  await page.evaluate(() => localStorage.setItem("ke.credential", "not-a-credential"));
  expect(await credentialOf(page)).toBe("not-a-credential");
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
    await expect(page.getByTestId("save-link-way")).toHaveText("去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。");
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
      // For every tab of this test: the ones opened further down are in the account's language too.
      await page.context().route("**/v1/devices/me", async (route) => {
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
      // It came without a title: no "Go back", and the sentence in its place, which fits too.
      await expect(other.getByTestId("save-link-back")).toHaveCount(0);
      await expect(stay(other)).toHaveText(lang === "zh" ? STAY : "You can close this page.");
      expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // Saved now without a title: the sentence with "Undo" and Today under it.
      const plain = await page.context().newPage();
      await plain.addInitScript(() => (window.close = () => undefined));
      await plain.setViewportSize({ width, height: 700 });
      await plain.goto(link(`https://example.com/untitled/${"averylongpathsegmentwithoutanybreak".repeat(6)}`));
      await expect(result(plain)).toHaveAttribute("data-state", "saved");
      await expect(plain.getByTestId("save-link-back")).toHaveCount(0);
      await expect(stay(plain)).toHaveText(lang === "zh" ? STAY : "You can close this page.");
      expect(await plain.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (process.env.SHOTS && test.info().project.name === "phone") await plain.screenshot({ path: `${process.env.SHOTS}/${width}-${lang}-18-saved-no-title.png` });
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

/** Every save the page sends. */
function savesOf(page: Page) {
  const sent: { kind?: string; url?: string; text?: string; entry?: string }[] = [];
  page.on("request", (r) => r.method() === "POST" && new URL(r.url()).pathname === "/v1/items" && sent.push(r.postDataJSON()));
  return sent;
}

test("a page of this site itself is not saved: its own /save address, /today, a port and capitals; one sentence, Paste and save, the other way, Today last, and nothing is sent", async ({ page, request, baseURL }) => {
  await signIn(page);
  const before = (await state(request)).counts.items;
  const sent = savesOf(page);
  const own = `${baseURL}/save#u=&t=&x=&s=sc`;
  for (const address of [
    link(own, "KeepEssence", own),
    link(`${baseURL}/today`, "今天"),
    link("https://KeepEssence.app:8443/Today"),
    link("HTTPS://WWW.KEEPESSENCE.APP/save#u=&t=&x=&s=sc"),
    // The shortcut puts all it was handed into `x`: a text that is nothing but the address is the page too.
    `/save#u=&t=&x=${e(own)}&s=sc`,
    // A few words and the address: the first address in the text is this site's, so it is the page too, not a text.
    `/save#u=&t=&x=${e(`KeepEssence ${own}`)}&s=sc`,
    `${link(own)}&c=1`,
  ]) {
    await page.goto("/");
    await page.goto(address);
    await expect(result(page), address).toHaveAttribute("data-state", "own");
    await expect(result(page)).toHaveText("这一页是 KeepEssence 自己的，这次没有存。");
    // The same main button as on the screen that says nothing came, the other way under it, Today last.
    expect(await page.locator(".save-link-acts > *").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")))).toEqual(["save-link-paste", "save-link-own-way", "save-link-today"]);
    await expect(pasteButton(page)).toHaveText("粘贴并存");
    await expect(pasteButton(page)).not.toHaveClass(/quiet/);
    await expect(page.getByTestId("save-link-own-way")).toHaveText("或者回到你要存的内容，再按一次。");
    await expect(page.locator(".standalone-box button")).toHaveCount(1);
    await expect(page.getByTestId("save-link-name")).toHaveCount(0);
    await expect(page).toHaveURL(/\/save$/);
  }
  expect(sent).toEqual([]);
  expect((await state(request)).counts.items).toBe(before);
});

test("nothing came, then the button is pressed again with this page in front (the same tab, only what follows # changes): it is not saved, signed in or not", async ({ page, request }) => {
  const before = (await state(request)).counts.items;
  const sent = savesOf(page);
  // Not signed in: the page does not ask to sign in for something it will not save.
  await page.goto("/save#u=&t=&x=&s=sc");
  await expect(result(page)).toHaveAttribute("data-state", "nothing");
  await give(page, link(page.url(), "KeepEssence", page.url()));
  await expect(result(page)).toHaveAttribute("data-state", "own");
  await expect(page.getByTestId("save-link-signin")).toHaveCount(0);
  await expect(page.getByTestId("save-link-today")).toBeVisible();

  await signIn(page);
  await page.goto("/save#u=&t=&x=&s=sc");
  await expect(result(page)).toHaveAttribute("data-state", "nothing");
  await give(page, link(page.url(), "KeepEssence", page.url()));
  await expect(result(page)).toHaveAttribute("data-state", "own");
  // A real page shared after it is saved as ever.
  await give(page, link("https://example.com/save-by-link/after-own", "After"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ kind: "link", url: "https://example.com/save-by-link/after-own" });
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("a tab that saved one, then the shortcut comes with empty hands: nothing came is said, with Paste and save, never the last one's saved; with no # the last one shows as before", async ({ page, request }) => {
  await signIn(page);
  await clipboard(page, "https://example.com/save-by-link/pasted-after-empty");
  await page.goto(link("https://example.com/save-by-link/earlier", "The one before"));
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("The one before");
  const after = (await state(request)).counts.items;
  const sent = savesOf(page);
  const nothing = async (how: string) => {
    await expect(result(page), how).toHaveAttribute("data-state", "nothing");
    await expect(result(page), how).toHaveText("没收到要存的东西。");
    await expect(pasteButton(page), how).toHaveText("粘贴并存");
    await expect(page.getByTestId("save-link-name"), how).toHaveCount(0);
    await expect(page.getByTestId("save-link-undo"), how).toHaveCount(0);
    expect(sent, how).toEqual([]);
  };
  const earlier = async (how: string) => {
    await expect(result(page), how).toHaveAttribute("data-state", "saved");
    await expect(result(page), how).toHaveText("链接存好了");
    await expect(page.getByTestId("save-link-name"), how).toHaveText("The one before");
    await expect(pasteButton(page), how).toHaveCount(0);
    expect(sent, how).toEqual([]);
  };

  // Safari goes back to the `/save` tab it has and only changes what follows `#`.
  await give(page, "/save#u=&t=&x=&s=sc");
  await nothing("only what follows # changes");
  // The whole page loaded anew, the address still saying it came with nothing.
  await page.reload();
  await nothing("reloaded with the empty address");
  await page.goto("/");
  await page.goto("/save#u=&t=&x=&s=sc");
  await nothing("opened anew with the empty address");
  // Other ways of saying nothing: only `s`, only a title, a `u` that is no web address.
  for (const hash of ["#s=sc", "#t=Only%20a%20title&s=sc", "#u=shortcuts%3A%2F%2Frun&s=sc"]) {
    await give(page, `/save${hash}`);
    await nothing(hash);
  }

  // No `#`: a reload or the way back to the address the save left behind shows the last one, as before.
  await page.goto("/");
  await page.goto("/save");
  await earlier("opened with no #");
  await page.reload();
  await earlier("reloaded with no #");
  // Something after `#` that is none of this page's names is not a coming either.
  await page.goto("/");
  await page.goto("/save#top");
  await earlier("#top");
  expect((await state(request)).counts.items).toBe(after);

  // And from the empty screen the button saves what is on the clipboard, once; that is then what the tab shows.
  await give(page, "/save#u=&t=&x=&s=sc");
  await nothing("empty again");
  await pasteButton(page).click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  expect(sent).toEqual([{ kind: "link", url: "https://example.com/save-by-link/pasted-after-empty", entry: "save-link-sc" }]);
  await page.reload();
  await expect(page.getByTestId("save-link-name")).toHaveText("example.com/save-by-link/pasted-after-empty");
  expect(sent).toHaveLength(1);
  expect((await state(request)).counts.items).toBe(after + 1);
});

test("empty hands while the one before is not answered yet (not signed in): that one is still owed, so it stays on the screen and is saved after signing in", async ({ page, request }) => {
  const before = (await state(request)).counts.items;
  await page.goto(link("https://example.com/save-by-link/owed", "Still owed"));
  await expect(page.getByTestId("save-link-signin")).toBeVisible();
  await give(page, "/save#u=&t=&x=&s=sc");
  await expect(page.getByTestId("save-link-signin")).toBeVisible();
  await expect(page.getByTestId("save-link-name")).toHaveText("Still owed");
  await expect(pasteButton(page)).toHaveCount(0);
  expect((await state(request)).counts.items).toBe(before);
  await signInHere(page);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(page.getByTestId("save-link-name")).toHaveText("Still owed");
  expect((await state(request)).counts.items).toBe(before + 1);
});

declare global {
  interface Window {
    /** What the stub clipboard answers with; null: it refuses. */
    __clip: string | null;
    __clipReads: number;
  }
}

/** The browser's clipboard is replaced by one that answers `readText()` with `text`, or refuses when it is null, and counts the reads. */
async function clipboard(page: Page, text: string | null) {
  await page.addInitScript((clip) => {
    window.__clip = clip;
    window.__clipReads = 0;
    const stub = {
      readText: () => {
        window.__clipReads++;
        return window.__clip === null ? Promise.reject(new DOMException("Read permission denied.", "NotAllowedError")) : Promise.resolve(window.__clip);
      },
    };
    Object.defineProperty(navigator, "clipboard", { value: stub, configurable: true });
  }, text);
}
const copy = (page: Page, text: string | null) => page.evaluate((clip) => void (window.__clip = clip), text);
const reads = (page: Page) => page.evaluate(() => window.__clipReads);
const pasteButton = (page: Page) => page.getByTestId("save-link-paste");
/** The sentences and controls of the card from top to bottom, each with whether it is said small. */
const laidOut = (page: Page) =>
  page.locator(".standalone-box [data-testid]").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-testid")}${el.classList.contains("small") ? " small" : ""}${el.classList.contains("sentence") ? " sentence" : ""}`));

test("nothing came: Paste and save is the main button; pressed, the address on the clipboard is saved as a link, once, and can be undone and saved back", async ({ page, request }) => {
  await signIn(page);
  await clipboard(page, " https://example.com/save-by-link/pasted?a=1#part\n");
  const before = (await state(request)).counts.items;
  const sent = savesOf(page);
  await page.goto("/save#u=&t=&x=&s=sc");
  await expect(result(page)).toHaveAttribute("data-state", "nothing");
  await expect(result(page)).toHaveText("没收到要存的东西。");
  // The main button first, Today after it; the clipboard is not read until the press.
  expect(await page.locator(".save-link-acts > *").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")))).toEqual(["save-link-paste", "save-link-today"]);
  await expect(pasteButton(page)).toHaveText("粘贴并存");
  await expect(pasteButton(page)).not.toHaveClass(/quiet/);
  expect(await reads(page)).toBe(0);
  expect(sent).toEqual([]);

  await pasteButton(page).click();
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await expect(page.getByTestId("save-link-name")).toHaveText("example.com/save-by-link/pasted?a=1#part");
  await expect(host(page)).toHaveText("example.com");
  // Pasted here: there is no page that was being read to go back to, so no "Go back", and the sentence instead.
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(page)).toHaveText(STAY);
  await expect(page).toHaveURL(/\/save$/);
  expect(await reads(page)).toBe(1);
  expect(sent).toEqual([{ kind: "link", url: "https://example.com/save-by-link/pasted?a=1#part", entry: "save-link-sc" }]);
  expect((await state(request)).counts.items).toBe(before + 1);

  // One save: a reload shows it and neither reads the clipboard nor sends anything.
  await page.reload();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(page)).toHaveText(STAY);
  expect(await reads(page)).toBe(0);
  expect(sent).toHaveLength(1);

  await page.getByTestId("save-link-undo").click();
  await expect(result(page)).toHaveAttribute("data-state", "undone");
  expect((await state(request)).counts.items).toBe(before);
  await page.getByTestId("save-link-save-back").click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await expect(page.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(page)).toHaveText(STAY);
  expect(sent).toHaveLength(2);
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("Paste and save: the first address in a piece of text is the link and the text goes with it; other text is saved as text, cut at 2000 characters", async ({ page, request }) => {
  await signIn(page);
  const words = "3.89 复制打开看看 https://v.example.com/aBc/，还有 https://second.example/ 这一条";
  await clipboard(page, words);
  const sent = savesOf(page);
  await page.goto("/save#u=&t=&x=&s=sc");
  await pasteButton(page).click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  expect(sent).toEqual([{ kind: "link", url: "https://v.example.com/aBc/", text: words, entry: "save-link-sc" }]);

  // No `s`: counted under the page's plain entry.
  const second = await page.context().newPage();
  await clipboard(second, `第一行\n${"字".repeat(2500)}`);
  await second.goto("/save");
  await pasteButton(second).click();
  await expect(result(second)).toHaveAttribute("data-state", "saved");
  await expect(result(second)).toHaveText("剪贴板里的文字已存入");
  await expect(second.getByTestId("save-link-name")).toHaveText("第一行");
  await expect(second.getByTestId("save-link-cut")).toHaveText("文字比较长，只存了前 2000 字。");
  await expect(second.getByTestId("save-link-back")).toHaveCount(0);
  await expect(stay(second)).toHaveText(STAY);
  const s = await state(request);
  expect(s.last_saved).toMatchObject({ kind: "text", url: null, entry: "save-link" });
  expect(s.last_saved.text).toHaveLength(2000);
});

test("Paste and save with nothing to take: an empty clipboard is one sentence, one that was not read (refused, or no clipboard to read) is another; the button stays, nothing is sent; then it saves", async ({ page, request }) => {
  await signIn(page);
  await clipboard(page, null);
  const before = (await state(request)).counts.items;
  const sent = savesOf(page);
  const empty = page.getByTestId("save-link-paste-empty");
  const unread = page.getByTestId("save-link-paste-unread");
  await page.goto("/save#u=&t=&x=&s=sc");
  await expect(empty).toHaveCount(0);
  await expect(unread).toHaveCount(0);
  // Before the press: how the page was opened is the first sentence, the way through the share menu under it.
  expect(await laidOut(page)).toEqual(["save-link-result sentence", "save-link-way", "save-link-paste", "save-link-today"]);
  for (const clip of [null, "", " \n ", null]) {
    await copy(page, clip);
    await pasteButton(page).click();
    // Read and empty, or not read: each has its own sentence, and only one of the two is up.
    const [said, other] = clip === null ? [unread, empty] : [empty, unread];
    await expect(said).toHaveText(clip === null ? "没读到剪贴板。再点一次「粘贴并存」，看到「粘贴」时点它一下。" : "剪贴板里是空的，这次没有存。先拷好链接或文字，再按一次。");
    await expect(other).toHaveCount(0);
    await expect(pasteButton(page)).toBeEnabled();
    // What this press came to is the first sentence, in the size of a first sentence. It says nothing was saved, so
    // "nothing came" is not said again under it: only the way through the share menu is under the button, small,
    // as one more thing to do ("也可以："), and Today is last.
    expect(await laidOut(page)).toEqual([`save-link-paste-${clip === null ? "unread" : "empty"} sentence`, "save-link-paste", "save-link-way small", "save-link-today"]);
    await expect(result(page)).toHaveCount(0);
    await expect(page.getByText("没收到要存的东西。")).toHaveCount(0);
    await expect(page.getByTestId("save-link-way")).toHaveText("也可以：去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。");
    expect(await said.evaluate((el) => getComputedStyle(el).fontSize)).not.toBe(await page.getByTestId("save-link-way").evaluate((el) => getComputedStyle(el).fontSize));
    // Said in the ordinary colour, as every sentence of this page is.
    await expect(said).not.toHaveClass(/bad/);
  }
  // A browser that gives pages no clipboard at all: not read.
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await pasteButton(page).click();
  await expect(unread).toBeVisible();
  await expect(empty).toHaveCount(0);
  expect(sent).toEqual([]);
  expect((await state(request)).counts.items).toBe(before);

  // This site's own page on the clipboard is not saved either.
  await page.reload();
  await copy(page, page.url());
  await pasteButton(page).click();
  await expect(result(page)).toHaveAttribute("data-state", "own");
  expect(sent).toEqual([]);

  // The screen about this site's own page has the same button, with the same two sentences, and it saves.
  await expect(empty).toHaveCount(0);
  await expect(unread).toHaveCount(0);
  // It is a screen of its own: its sentence is first again, as before any press.
  expect(await laidOut(page)).toEqual(["save-link-result sentence", "save-link-paste", "save-link-own-way small", "save-link-today"]);
  await copy(page, "");
  await pasteButton(page).click();
  await expect(empty).toHaveText("剪贴板里是空的，这次没有存。先拷好链接或文字，再按一次。");
  // After a press the screen's own sentence (it too says nothing was saved) is not said a second time: the other way stays, word for word.
  expect(await laidOut(page)).toEqual(["save-link-paste-empty sentence", "save-link-paste", "save-link-own-way small", "save-link-today"]);
  await copy(page, null);
  await pasteButton(page).click();
  await expect(unread).toHaveText("没读到剪贴板。再点一次「粘贴并存」，看到「粘贴」时点它一下。");
  await expect(empty).toHaveCount(0);
  expect(await laidOut(page)).toEqual(["save-link-paste-unread sentence", "save-link-paste", "save-link-own-way small", "save-link-today"]);
  await expect(result(page)).toHaveCount(0);
  await expect(page.getByText("这一页是 KeepEssence 自己的，这次没有存。")).toHaveCount(0);
  await expect(page.getByTestId("save-link-own-way")).toHaveText("或者回到你要存的内容，再按一次。");
  await expect(pasteButton(page)).toBeEnabled();
  expect(sent).toEqual([]);
  await copy(page, "https://example.com/save-by-link/pasted-from-own-page");
  await pasteButton(page).click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ kind: "link", url: "https://example.com/save-by-link/pasted-from-own-page", entry: "save-link" });

  // A tab that has saved nothing yet (this one keeps the save above, and would show it).
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/");
  await page.goto("/save#u=&t=&x=&s=sc");
  await copy(page, null);
  await pasteButton(page).click();
  await expect(unread).toBeVisible();
  await copy(page, "https://example.com/save-by-link/pasted-second-press");
  await pasteButton(page).click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await expect(unread).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect((await state(request)).counts.items).toBe(before + 2);
});

test("Paste and save, not signed in: what was pasted is named and waits through a reload; signing in saves it. A text that looks like a password is asked about first", async ({ page, request }) => {
  await clipboard(page, "https://example.com/save-by-link/pasted-signed-out");
  const before = (await state(request)).counts.items;
  await page.goto("/save#u=&t=&x=&s=sc");
  await pasteButton(page).click();
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  await expect(page.getByTestId("save-link-name")).toHaveText("example.com/save-by-link/pasted-signed-out");
  await page.reload();
  await expect(result(page)).toHaveAttribute("data-state", "signin");
  await expect(page.getByTestId("save-link-name")).toHaveText("example.com/save-by-link/pasted-signed-out");
  expect(await reads(page)).toBe(0);
  await signInHere(page);
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  expect((await state(request)).counts.items).toBe(before + 1);
  expect((await state(request)).last_saved).toMatchObject({ url: "https://example.com/save-by-link/pasted-signed-out", entry: "save-link-sc" });

  const second = await page.context().newPage();
  await clipboard(second, "password = hunter2-hunter2");
  await second.goto("/save#u=&t=&x=&s=sc");
  await pasteButton(second).click();
  await expect(second.getByRole("alertdialog")).toContainText("看起来像密码");
  expect((await state(request)).counts.items).toBe(before + 1);
  await second.getByRole("button", { name: "不存入" }).click();
  await expect(result(second)).toHaveAttribute("data-state", "declined");
  expect((await state(request)).counts.items).toBe(before + 1);
});

test("c=1 in the address: saved is said as copied, for a link and for a text; saved before, and without c, not a word changes", async ({ page, context, request }) => {
  await signIn(page);
  const sent = savesOf(page);
  await page.goto(`${link("https://example.com/save-by-link/copied", "Copied")}&c=1`);
  await expect(result(page)).toHaveAttribute("data-state", "saved");
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await expect(page.getByTestId("save-link-name")).toHaveText("Copied");
  // `c` is no part of what is saved.
  expect(sent).toEqual([{ kind: "link", url: "https://example.com/save-by-link/copied", title: "Copied", entry: "save-link-sc" }]);
  await page.reload();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");
  await page.getByTestId("save-link-undo").click();
  await page.getByTestId("save-link-save-back").click();
  await expect(result(page)).toHaveText("剪贴板里的链接已存入");

  const text = await context.newPage();
  await text.goto(`/save#u=&t=&x=${e("拷下来的一句话")}&s=sc&c=1`);
  await expect(result(text)).toHaveText("剪贴板里的文字已存入");
  expect((await state(request)).last_saved).toMatchObject({ kind: "text", text: "拷下来的一句话", entry: "save-link-sc" });

  const again = await context.newPage();
  await again.goto(`${link("https://example.com/save-by-link/copied", "Copied")}&c=1`);
  await expect(result(again)).toHaveAttribute("data-state", "duplicate");
  await expect(result(again)).toHaveText("这个之前已经存过了。");

  for (const [address, said] of [
    [link("https://example.com/save-by-link/not-copied"), "链接存好了"],
    [`${link("https://example.com/save-by-link/not-copied-0")}&c=0`, "链接存好了"],
    [`/save#x=${e("不是拷的一句话")}&s=sc`, "文字存好了"],
  ]) {
    const plain = await context.newPage();
    await plain.goto(address);
    await expect(result(plain), address).toHaveText(said);
  }
});

for (const lang of ["zh", "en"] as const) {
  test(`the screens about the clipboard and this site's own page fit a 375px screen in ${lang}, each button 44 high`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await signIn(page);
    await page.evaluate((l) => localStorage.setItem("ke.lang", l), lang);
    await page.route("**/v1/devices/me", async (route) => {
      const res = await route.fetch();
      const me = await res.json();
      await route.fulfill({ response: res, json: { ...me, user: { ...me.user, lang } } });
    });
    await clipboard(page, "");
    const zh = lang === "zh";
    const seen = async (name: string, ids: string[]) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
      for (const id of ids) expect((await page.getByTestId(id).boundingBox())!.height, `${name} ${id}`).toBeGreaterThanOrEqual(44);
      if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/375-${lang}-${name}.png` });
    };
    await page.goto(link(`${baseURL}/save#u=&t=&x=&s=sc`, "KeepEssence"));
    await expect(result(page)).toHaveText(zh ? "这一页是 KeepEssence 自己的，这次没有存。" : "This is a KeepEssence page. Nothing was saved this time.");
    await expect(pasteButton(page)).toHaveText(zh ? "粘贴并存" : "Paste and save");
    await expect(page.getByTestId("save-link-own-way")).toHaveText(zh ? "或者回到你要存的内容，再按一次。" : "Or go back to what you want to save and press again.");
    await expect(page.getByTestId("save-link-today")).toHaveText(zh ? "去今天" : /Today/);
    await seen("13-own-page", ["save-link-paste", "save-link-today"]);

    await page.goto("/");
    await page.goto("/save#u=&t=&x=&s=sc");
    await expect(pasteButton(page)).toHaveText(zh ? "粘贴并存" : "Paste and save");
    await seen("14-nothing-paste-and-save", ["save-link-paste", "save-link-today"]);
    await pasteButton(page).click();
    await expect(page.getByTestId("save-link-paste-empty")).toHaveText(zh ? "剪贴板里是空的，这次没有存。先拷好链接或文字，再按一次。" : "The clipboard is empty, so nothing was saved this time. Copy a link or some text first, then press again.");
    await expect(page.getByTestId("save-link-way")).toHaveText(zh ? "也可以：去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。" : "You can also: go to the page you want to save, or select some text, open the share menu, then scroll down to “存入 KeepEssence”.");
    await expect(result(page)).toHaveCount(0);
    await seen("15-clipboard-empty", ["save-link-paste", "save-link-today"]);
    // With the way through the share menu now under the button, it still fits the narrowest screen.
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "15 at 320").toBe(true);
    if (process.env.SHOTS && test.info().project.name === "phone") await page.screenshot({ path: `${process.env.SHOTS}/320-${lang}-15-clipboard-empty.png` });
    await page.setViewportSize({ width: 375, height: 700 });
    await copy(page, null);
    await pasteButton(page).click();
    await expect(page.getByTestId("save-link-paste-unread")).toHaveText(zh ? "没读到剪贴板。再点一次「粘贴并存」，看到「粘贴」时点它一下。" : "Couldn’t read the clipboard. Tap “Paste and save” again, and tap “Paste” when it shows up.");
    await expect(page.getByTestId("save-link-way")).toHaveText(zh ? "也可以：去你想存的网页，或选中一段文字，打开分享菜单，往下找「存入 KeepEssence」。" : "You can also: go to the page you want to save, or select some text, open the share menu, then scroll down to “存入 KeepEssence”.");
    await expect(result(page)).toHaveCount(0);
    await seen("16-clipboard-not-read", ["save-link-paste", "save-link-today"]);

    await page.goto("/");
    await page.goto(`${link("https://mp.weixin.qq.com/s/kE2sample", "一篇在微信里拷了链接的文章")}&c=1`);
    await expect(result(page)).toHaveText(zh ? "剪贴板里的链接已存入" : "Link from the clipboard saved");
    await seen("17-clipboard-link-saved", ["save-link-back", "save-link-undo", "save-link-today"]);
  });
}
