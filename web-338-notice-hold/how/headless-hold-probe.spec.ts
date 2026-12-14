// Throwaway: what the browser's own touch input makes of a finger held on the notice.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "fake only");
test.skip(({ isMobile }) => !isMobile, "phone");
test.use({ viewport: { width: 360, height: 780 } });

const board = (page: Page, text: string) =>
  page.addInitScript((t: string) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { standIn: true, read: () => Promise.resolve([{ types: ["text/plain"], getType: async (type: string) => new Blob([t], { type }) }]), readText: () => Promise.resolve(t) },
    });
  }, text);

for (const text of ["https://mp.example.org/s/MMAOkaBWHBrWBwxGsF4GXQ?from=share#top", "Some words to keep for later, more than one of them."])
  test(`hold probe: ${text.slice(0, 12)}`, async ({ page, request }) => {
    await reset(request);
    await board(page, text);
    await signIn(page);
    await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
    await page.getByTestId("dock-plus").click();
    const said = page.getByTestId("said");
    await expect(said).toBeVisible();
    await expect.poll(() => said.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.evaluate(() => {
      const w = window as unknown as { __ev: string[] };
      w.__ev = [];
      const el = document.querySelector('[data-testid="said"]')!;
      const t0 = performance.now();
      for (const name of ["pointerdown", "pointerup", "pointercancel", "pointerleave", "touchstart", "touchend", "touchcancel", "contextmenu", "click"])
        el.addEventListener(name, (ev) => w.__ev.push(`${Math.round(performance.now() - t0)} ${name} ${(ev.target as Element).tagName} prevented=${ev.defaultPrevented} sel=${getSelection()!.type}`), true);
      document.addEventListener("selectionchange", () => w.__ev.push(`${Math.round(performance.now() - t0)} selectionchange sel=${getSelection()!.type} "${String(getSelection())}"`));
    });
    const span = said.locator("> span").first();
    const b = (await span.boundingBox())!;
    console.log("span", JSON.stringify(b), await span.textContent(), "user-select:", await said.evaluate((el) => getComputedStyle(el).userSelect));
    const cdp = await page.context().newCDPSession(page);
    const at = [{ x: b.x + 40, y: b.y + b.height / 2, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at });
    await page.waitForTimeout(3000);
    console.log("during:", await said.count(), await page.evaluate(() => getSelection()!.type));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(500);
    console.log((await page.evaluate(() => (window as unknown as { __ev: string[] }).__ev)).join("\n"));
    console.log("after:", await said.count());
  });
