import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, saidSentence, signIn, state } from "./helpers";

// internal-qa#105 / web#36. The "+" of the row at the foot waits for the browser to hand over the clipboard. In Zen (Gecko)
// that wait is for the user's answer to a native Paste menu and can last for ever. A read that has not answered is waiting,
// not saving: the box the user opens meanwhile works, says "Saving…" only for a save that was really sent, and the abandoned
// read, whenever and however it ends, writes nothing and touches nothing.
//
// These were the cases of the big "Save from clipboard" button, which only the save-only page has now (web#285): at every
// width the "+" reads the clipboard, and pressed again while a read waits it lets that read go and opens the box.
//
// The browser's own clipboard is replaced by a stub whose read() the test answers (or refuses) when it chooses. This is the
// page's state while read() is unresolved; it is NOT the native Paste menu of any browser, which a headless run has not seen.

// From 1024 px a press on the "+" opens the box and reads nothing (the box's "Save from clipboard" reads, held in
// e2e/inbox.spec.ts), so on the desktop project these run at 1000 px, where the "+" still reads on a press and the box
// is the popover beside it.
test.beforeEach(async ({ request, page, isMobile }) => {
  await reset(request);
  if (!isMobile) await page.setViewportSize({ width: 1000, height: 860 });
});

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

const plus = (page: Page) => page.getByTestId("dock-plus");
const sheet = (page: Page) => page.getByTestId("inbox-sheet");
const result = (page: Page) => page.locator(".inbox-result");
/** What the notice says of one text saved: what it was and how long, none of its words (web#283). */
const savedText = (text: string) => `已存入：一段文字（${[...text].length} 字）`;

/** The first press of the "+": a read is asked for, and it waits. */
async function startRead(page: Page) {
  await plus(page).click();
  await expect(plus(page)).toHaveAttribute("aria-busy", "true");
}
/**
 * The "+" pressed again while the read waits: the read is let go and the box opens. It has taken the keyboard: the same
 * effect that takes it is the one that starts listening for Escape.
 */
async function turnToBox(page: Page) {
  await plus(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.locator(".inbox-box")).toBeFocused();
  await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
}

test("a read that has not answered is waiting, not saving: the box works, and Saving… shows for a save that was sent", async ({ page, request }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  const before = FAKE ? (await state(request)).counts.items : 0;

  // Waiting: the "+" says it is busy, it can still be pressed, and nothing says a save is going on.
  await startRead(page);
  await expect(plus(page)).toBeEnabled();
  expect(await page.evaluate(() => window.__held.reads)).toBe(1);

  // Pressed again it starts no second read: it opens the box.
  await turnToBox(page);
  expect(await page.evaluate(() => window.__held.reads)).toBe(1);
  await expect(result(page)).toHaveText("");
  const save = page.getByTestId("inbox-save");
  await expect(save).toBeDisabled(); // nothing to save yet, and only for that reason
  const typed = "typed by hand while the read waits";
  await page.locator(".inbox-box").fill(typed);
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
  await expect(saidSentence(page)).toHaveText(savedText(typed));
  await expect(sheet(page)).toHaveCount(0);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text: typed, status: 201 });

  // The abandoned read comes back with a text. Nothing is written, nothing opens, the sentence stays.
  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(1);
  await expect(saidSentence(page)).toHaveText(savedText(typed));
  await expect(sheet(page)).toHaveCount(0);
  if (FAKE) expect((await state(request)).counts.items).toBe(before + 1);
  await expect(plus(page)).toBeEnabled();
  await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
});

test("opening the box lets the read go: late success writes nothing and leaves what is in the box alone", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  await startRead(page);
  await turnToBox(page);
  await page.locator(".inbox-box").fill("typed, not yet saved");

  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(0);
  await expect(sheet(page)).toBeVisible();
  await expect(page.locator(".inbox-box")).toHaveValue("typed, not yet saved");
  await expect(result(page)).toHaveText("");
  expect(await page.locator(".said").count()).toBe(0);
});

test("late refusal of the read changes nothing, asks for no second read, and neither opens the box again nor says anything", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);

  // Refused while the box is open: no message in it, no clipboard fallback.
  await startRead(page);
  await turnToBox(page);
  await page.locator(".inbox-box").fill("typed, not yet saved");
  await page.evaluate(() => window.__held.refuse(0));
  await settle(page);
  await expect(result(page)).toHaveText("");
  await expect(page.locator(".inbox-box")).toHaveValue("typed, not yet saved");
  expect(await page.evaluate(() => window.__held.readTexts)).toBe(0);

  // Refused after the box was shut: it stays shut, and the sentence for a clipboard with nothing to save is not said.
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await startRead(page);
  await turnToBox(page);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await page.evaluate(() => window.__held.refuse(1));
  await settle(page);
  await expect(sheet(page)).toHaveCount(0);
  expect(await page.locator(".said").count()).toBe(0);
  expect(await page.evaluate(() => window.__held.readTexts)).toBe(0);
  expect(saves).toHaveLength(0);
});

test("after the read was let go the + reads again, and only the newest read counts", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  await startRead(page);
  await turnToBox(page);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);

  await expect(plus(page)).toBeEnabled();
  await startRead(page);
  expect(await page.evaluate(() => window.__held.reads)).toBe(2);

  // The old read answers first and is dropped; the new one is the press the user is waiting on.
  await page.evaluate(() => window.__held.release(0, "the old read"));
  await settle(page);
  expect(saves).toHaveLength(0);
  await expect(plus(page)).toHaveAttribute("aria-busy", "true");
  expect(await page.locator(".said").count()).toBe(0);
  await page.evaluate(() => window.__held.release(1, "the new read"));
  await expect(saidSentence(page)).toHaveText(savedText("the new read"));
  await expect(sheet(page)).toHaveCount(0);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text: "the new read", status: 201 });
  await settle(page);
  expect(saves).toHaveLength(1);
});

test("a read started with the box already open is let go too when the user saves by hand", async ({ page }) => {
  await holdClipboard(page);
  await signIn(page);
  const saves = watchSaves(page);
  // The box opened without a read: what the system makes of a long press on the "+" (web#335).
  await expect(plus(page)).toBeVisible();
  await plus(page).evaluate((el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  await expect(sheet(page)).toBeVisible();
  expect(await page.evaluate(() => window.__held.reads)).toBe(0);
  // The scrim is in front of the "+" for a pointer; a keyboard can still get there.
  await plus(page).dispatchEvent("click");
  expect(await page.evaluate(() => window.__held.reads)).toBe(1);
  await expect(result(page)).toHaveText("");

  await page.locator(".inbox-box").fill("typed by hand");
  await page.getByTestId("inbox-save").click();
  await expect(saidSentence(page)).toHaveText(savedText("typed by hand"));
  expect(saves).toHaveLength(1);

  await page.evaluate(() => window.__held.release(0, "the old read, late"));
  await settle(page);
  expect(saves).toHaveLength(1);
  await expect(sheet(page)).toHaveCount(0);
  await expect(plus(page)).toBeEnabled();
  await expect(plus(page)).not.toHaveAttribute("aria-busy", "true");
});

test("a read that answers at once (the page's own origin) saves directly, once", async ({ page, context, request }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  const saves = watchSaves(page);
  const before = FAKE ? (await state(request)).counts.items : 0;
  const text = `copied on the same origin ${Date.now()}`;
  await page.evaluate((v) => navigator.clipboard.writeText(v), text);
  await plus(page).click();
  await expect(saidSentence(page)).toHaveText(savedText(text));
  await expect(sheet(page)).toHaveCount(0);
  await settle(page);
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({ kind: "text", text, status: 201 });
  if (FAKE) expect((await state(request)).counts.items).toBe(before + 1);
});
