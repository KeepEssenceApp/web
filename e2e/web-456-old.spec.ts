// NOT FOR MERGE (web#456): the case as it is on main at 2f9db9b, word for word, with nothing added but the fake's clock.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "these rely on the fake's seed and hooks");

const post = (id: string, more: Record<string, unknown> = {}, said = true) => ({
  id, title: "编的一条帖子", url: "https://posts.example/p/MadeUp0415", age_ms: 3 * 3600e3, content_unavailable: true, analysis: said ? { unavailable: true } : null, ...more,
});
const seed = async (request: APIRequestContext, items: Record<string, unknown>[]) => expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
const hint = (page: Page) => page.getByTestId("unavailable-hint");
const read = (page: Page) => page.locator("section.read");

for (const lang of ["zh", "en"] as const) {
  for (const at of [{ name: "old-2030", now: "2026-12-01T12:30:00.000Z" }, { name: "old-2130", now: "2026-12-01T13:30:00.000Z" }]) {
    test(`${at.name} (${lang}): an item whose content was had says no reason and no such sentence, whatever the key holds`, async ({ page, request }) => {
      await reset(request, { now: at.now, ...(lang === "en" ? { account_lang: "en" } : {}) });
      await seed(request, [post("h_item", { content_unavailable: false, unavailable_reason: "video_only", analysis: { summary: "编的一句概述。" } })]);
      await signIn(page, "/item/h_item");
      await expect(read(page).locator(".summary")).toHaveText("编的一句概述。");
      await expect(hint(page)).toHaveCount(0);
      await expect(page.locator("[data-reason]")).toHaveCount(0);
    });
  }
}
