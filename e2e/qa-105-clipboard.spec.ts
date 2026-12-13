import { expect, test, type Page } from "@playwright/test";
import { FAKE, openInbox, reset, signIn, state } from "./helpers";

// internal-qa#105 / web#36. The big button waits for the browser to hand over the clipboard. In Zen (Gecko) that wait is for the
// user's answer to a native Paste menu and can last for ever. A read that has not answered is waiting, not saving: the box
// the user opens meanwhile works, says "Saving…" only for a save that was really sent, and the abandoned read, whenever and
// however it ends, writes nothing and touches nothing.
//
// The browser's own clipboard is replaced by a stub whose read() the test answers (or refuses) when it chooses. This is the
// page's state while read() is unresolved; it is NOT the native Paste menu of any browser, which a headless run has not seen.

test.beforeEach(async ({ request }) => reset(request));
// Every case here presses the big button, which a phone no longer has (web#283): its bottom row's "+" reads the
// clipboard there, and what that does while a read waits is for the cases of web-283.spec.ts.
test.skip(({ isMobile }) => isMobile, "a phone has no big button (web#283)");

interface Held {
  reads: number;
  readTexts: number;
  release(n: number, text: string): void;
  refuse(n: number): void;
}
declare global {
  interface Window {
    __held: Held;
  }
}

/** navigator.clipboard.read() never answers by itself: held.release(n, text) or held.refuse(n) settles the nth call (from 0). */
async function holdClipboard(page: Page) {
  await page.addInitScript(() => {
    const pending: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
    const held: Held = {
      reads: 0,
      readTexts: 0,
      release: (n, text) => pending[n].resolve([{ types: ["text/plain"], getType: async () => new Blob([text], { type: "text/plain" }) }]),
      refuse: (n) => pending[n].reject(new DOMException("Read permission denied.", "NotAllowedError")),
    };
    window.__held = held;
    const clipboard = {
      read: () => {
        held.reads++;
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      },
      // What the page falls back on when read() is refused. A late refusal of an abandoned read must not get here.
      readText: () => {
        held.readTexts++;
        return new Promise<string>(() => {});
      },
    };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  });
}

/** Every save the page sends, with the status it got. */
function watchSaves(page: Page) {
  const saves: { text?: string; url?: string; status?: number }[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/v1/items") saves.push(r.postDataJSON());
  });
  page.on("response", (res) => {
    const r = res.request();
    if (r.method() === "POST" && new URL(res.url()).pathname === "/v1/items") saves[saves.length - 1].status = res.status();
  });
  return saves;
}

/** Nothing the page does after a promise settles takes longer than this; a write that would come has come. */
const settle = (page: Page) => page.waitForTimeout(500);

const big = (page: Page) => page.getByTestId("inbox-paste");
const result = (page: Page) => page.locator(".inbox-result");

/** The box is open and has taken the keyboard: the same effect that takes it is the one that starts listening for Escape. */
async function boxReady(page: Page) {
  await openInbox(page);
  await expect(page.locator(".inbox-box")).toBeFocused();
}

test("a read that has not answered is waiting, not saving: the box works, and Saving… shows for a save that was sent", async ({ page, request }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  const before = FAKE ? (await state(request)).counts.items : 0;

  await big(page).click();
  // Waiting: the big button is busy and cannot start a second read, and nothing says a save is going on.
  await expect(big(page)).toBeDisabled();
  await expect(big(page)).toHaveAttribute("aria-busy", "true");
  expect(await page.evaluate(() => window.__held.reads)).toBe(1);

  await openInbox(page);
  await expect(result(page)).toHaveText("");
  const save = page.getByTestId("inbox-save");
  await expect(save).toBeDisabled(); // nothing to save yet, and only for that reason
  await page.locator(".inbox-box").fill("typed by hand while the read waits");
  await expect(save).toBeEnabled();
  await expect(result(page)).toHaveText("");

  // A save that is really sent is when Saving… shows and Save is disabled.
  if (FAKE) await request.post("/__test/delay", { data: { ms: 900 } });
  await save.click();
  if (FAKE) {
    await expect(result(page)).toHaveText("正在存入…");
    await expect(save).toBeDisabled();
    await request.post("/__test/delay", { data: { ms: 0 } });
  }
  await expect(page.locator(".said")).toHaveText("已存入。");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text: "typed by hand while the read waits", status: 201 });

  // The abandoned read comes back with a text. Nothing is written, nothing opens, the sentence stays.
  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(1);
  await expect(page.locator(".said")).toHaveText("已存入。");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  if (FAKE) expect((await state(request)).counts.items).toBe(before + 1);
  await expect(big(page)).toBeEnabled();
  await expect(big(page)).not.toHaveAttribute("aria-busy", "true");
});

test("opening the box lets the read go: late success writes nothing and leaves what is in the box alone", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  await big(page).click();
  await openInbox(page);
  await page.locator(".inbox-box").fill("typed, not yet saved");

  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(0);
  await expect(page.getByTestId("inbox-sheet")).toBeVisible();
  await expect(page.locator(".inbox-box")).toHaveValue("typed, not yet saved");
  await expect(result(page)).toHaveText("");
  await expect(page.locator(".said")).toHaveCount(0);
});

test("late refusal of the read changes nothing, asks for no second read, and does not open the box again", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);

  // Refused while the box is open: no message in it, no clipboard fallback.
  await big(page).click();
  await boxReady(page);
  await page.locator(".inbox-box").fill("typed, not yet saved");
  await page.evaluate(() => window.__held.refuse(0));
  await settle(page);
  await expect(result(page)).toHaveText("");
  await expect(page.locator(".inbox-box")).toHaveValue("typed, not yet saved");
  expect(await page.evaluate(() => window.__held.readTexts)).toBe(0);

  // Refused after the box was shut: it stays shut.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await big(page).click();
  await boxReady(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await page.evaluate(() => window.__held.refuse(1));
  await settle(page);
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  expect(await page.evaluate(() => window.__held.readTexts)).toBe(0);
  expect(saves).toHaveLength(0);
});

test("after the read was let go the big button works again, and only the newest read counts", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  await big(page).click();
  await boxReady(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);

  await expect(big(page)).toBeEnabled();
  await big(page).click();
  expect(await page.evaluate(() => window.__held.reads)).toBe(2);
  await expect(big(page)).toBeDisabled();

  // The old read answers first and is dropped; the new one is the press the user is waiting on.
  await page.evaluate(() => window.__held.release(0, "the old read"));
  await settle(page);
  expect(saves).toHaveLength(0);
  await expect(big(page)).toBeDisabled();
  await page.evaluate(() => window.__held.release(1, "the new read"));
  await expect(page.locator(".said")).toHaveText("已存入。");
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text: "the new read", status: 201 });
  await settle(page);
  expect(saves).toHaveLength(1);
});

test("a read started with the box already open is let go too when the user saves by hand", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  await openInbox(page);
  // The scrim is in front of the big button for a pointer; a keyboard can still get there.
  await big(page).dispatchEvent("click");
  expect(await page.evaluate(() => window.__held.reads)).toBe(1);
  await expect(result(page)).toHaveText("");

  await page.locator(".inbox-box").fill("typed by hand");
  await page.getByTestId("inbox-save").click();
  await expect(page.locator(".said")).toHaveText("已存入。");
  expect(saves).toHaveLength(1);

  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(1);
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await expect(big(page)).toBeEnabled();
});

test("a read that answers at once (the page's own origin) saves directly, once", async ({ page, context, request }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  const saves = watchSaves(page);
  const before = FAKE ? (await state(request)).counts.items : 0;
  const text = `copied on the same origin ${Date.now()}`;
  await page.evaluate((v) => navigator.clipboard.writeText(v), text);
  await big(page).click();
  await expect(page.locator(".said")).toHaveText("已存入。");
  await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
  await settle(page);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text, status: 201 });
  if (FAKE) expect((await state(request)).counts.items).toBe(before + 1);
});
