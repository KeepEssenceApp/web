// web#684, the case that presses the "+": beside Today's list a mark is pressed, the next item comes late, and the
// person meanwhile opened the box that saves and types in it. The title of the item that comes up does not take the
// keyboard out of the box, and what is typed after is in it. The other cases of web#684 are in e2e/web-286.spec.ts.
//
// On a desk the "+" opens the box and reads nothing. On a phone the same button reads the clipboard, so a file that
// presses it names the clipboard and is left out on a Mac unless it is asked for (playwright.config.ts,
// tests/e2e-clipboard.test.ts): that is why this case has a file of its own.
import { expect, test, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");

test.describe("web#684: the title does not take the keyboard out of the box that saves", () => {
  const MIN = 60_000;
  const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
  const THREE = [
    { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
    { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
    { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
  ];
  const panel = (page: Page) => page.getByTestId("panel");

  test.beforeEach(async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop", "the column beside Today's list");
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  // The read that was held is over before the page is closed.
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: "wait" }));

  test("the next item comes late and the person is typing in the box that saves: the keyboard stays in the box, and what is typed after is in it", async ({ page, request }) => {
    await page.route("**/v1/items/v_two", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fallback();
    });
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await signIn(page, "/");
    await expect(panel(page).locator('[data-open-item="v_one"]')).toHaveCount(1);
    await panel(page).locator('[data-act="seen"]').click();
    const arrived = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/items/v_two" && r.request().method() === "GET");
    await page.getByTestId("dock-plus").click();
    const box = page.locator("[role=dialog] textarea").first();
    await expect(box).toBeFocused();
    await page.keyboard.type("ab");
    await arrived;
    await page.waitForTimeout(300);
    await page.keyboard.type("cd");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("abcd");
  });
});
