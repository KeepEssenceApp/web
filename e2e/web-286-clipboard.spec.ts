// web#714 (cto, c8137387751). The one case of web#651 that reads the clipboard: "Copy" puts the opening line there.
// It has a file of its own, whose text names the clipboard, so that a run on a Mac leaves out this file alone
// (web#197) and takes e2e/web-286.spec.ts, where the other cases of web#651 are, as it always did.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");

test.describe("web#651: the core is told that the user went when the line is copied or the assistant opened", () => {
  type Told = { item_id: string; assistant_id?: string };
  /** The entry of `it_queued` beside the queue with the dialog open and its line shown. `told`: every telling. As in e2e/web-286.spec.ts. */
  const opened = async (page: Page, request: APIRequestContext) => {
    await reset(request);
    const told: Told[] = [];
    page.on("request", (r) => {
      if (/\/v1\/deep-dive-requests$/.test(r.url())) told.push(r.postDataJSON());
    });
    await page.context().route("https://chat.example.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
    await signIn(page, "/notes/queue?read=it_queued");
    await expect(page.getByTestId("entry-paste")).toHaveCount(0);
    await page.getByTestId("entry-elsewhere").click();
    const sheet = page.getByTestId("dive-elsewhere");
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
    return { sheet, told };
  };
  /** Whether the core holds that the user went with the entry of `it_queued`. */
  const went = async (page: Page) =>
    page.evaluate(async () => {
      const got = await (await fetch("/v1/deep-read-queue", { headers: { authorization: `Bearer ${localStorage.getItem("ke.credential")}` } })).json();
      return got.entries.find((e: { item_id: string }) => e.item_id === "it_queued").went_at !== null;
    });

  test("Copy pressed: the core is told one time, and no second time by a second press", async ({ page, request }) => {
    // web#714: the line is on the clipboard too, read back there.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const { sheet, told } = await opened(page, request);
    await sheet.getByTestId("opening-copy").click();
    const line = await sheet.getByTestId("opening-line").innerText();
    expect(line).not.toBe("");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(line);
    await expect.poll(() => told).toEqual([{ item_id: "it_queued", assistant_id: "as_ashen" }]);
    await expect.poll(() => went(page)).toBe(true);
    await sheet.getByTestId("opening-copy").click();
    await page.waitForLoadState("networkidle");
    expect(told).toHaveLength(1);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("entry-paste")).toHaveText("把结果贴回来");
  });
});

// web#724. When the clipboard cannot be written the asked way, "Copy" takes the other way: a text box made for the
// moment, selected, copied from and taken away. The keyboard goes back to where it was, the button that was pressed,
// and is not left on the page. Two ways to get there in a real browser (c8135350927): the permission to write the
// clipboard is refused, or the page is not a secure context and has no `navigator.clipboard`. Chromium only (the
// permission is set over CDP); not verified: real Safari, a screen reader.
test.describe("web#724: after Copy takes the other way the keyboard is on the button that was pressed", () => {
  /** The dialog of `it_queued` beside the queue with its line shown; `copies`: what each `copy` event of the page copied from. */
  const opened = async (page: Page, request: APIRequestContext) => {
    await reset(request);
    await page.addInitScript(() => {
      const w = window as unknown as { copies: string[] };
      w.copies = [];
      document.addEventListener("copy", (ev) => w.copies.push((ev.target as HTMLTextAreaElement).value ?? ""), true);
    });
    await signIn(page, "/notes/queue?read=it_queued");
    await page.getByTestId("entry-elsewhere").click();
    const sheet = page.getByTestId("dive-elsewhere");
    await expect(sheet.getByTestId("opening-line")).not.toHaveText("");
    return sheet;
  };
  /** "Copy" pressed from the keyboard: the other way was taken with the line, and the keyboard is on the button. */
  const pressed = async (page: Page, sheet: Awaited<ReturnType<typeof opened>>) => {
    const button = sheet.getByTestId("opening-copy");
    await button.focus();
    await page.keyboard.press("Enter");
    const line = await sheet.getByTestId("opening-line").innerText();
    await expect.poll(() => page.evaluate(() => (window as unknown as { copies: string[] }).copies)).toEqual([line]);
    await expect(button).toBeFocused();
    // And it stays there: a second press from the keyboard copies again.
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => (window as unknown as { copies: string[] }).copies)).toEqual([line, line]);
    await expect(button).toBeFocused();
  };

  test("the permission to write the clipboard is refused", async ({ page, request, baseURL }) => {
    // Refused for this context alone, which is not the browser's default one.
    const { targetInfo } = await (await page.context().newCDPSession(page)).send("Target.getTargetInfo");
    const cdp = await page.context().browser()!.newBrowserCDPSession();
    await cdp.send("Browser.setPermission", { permission: { name: "clipboard-write" }, setting: "denied", origin: new URL(baseURL!).origin, browserContextId: targetInfo.browserContextId });
    const sheet = await opened(page, request);
    expect(await page.evaluate(() => navigator.permissions.query({ name: "clipboard-write" as PermissionName }).then((p) => p.state))).toBe("denied");
    await pressed(page, sheet);
  });

  test("the page has no navigator.clipboard, as one that is not a secure context", async ({ page, request }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => undefined }));
    const sheet = await opened(page, request);
    expect(await page.evaluate(() => navigator.clipboard)).toBeUndefined();
    await pressed(page, sheet);
  });
});
