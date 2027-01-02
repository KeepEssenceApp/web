// web#999 (user experience, web#997 c8304651010): the part "worth a deep dive" of a daily digest with nothing in it.
//
// The part then said "值得深挖的都处理过了。…" (`digest.worth_none`). That is true when the user dealt with its lines:
// marked them, or added them to the deep-dive queue. It is not when the lines left because their items were
// deleted or ran out of their term (the core after core ticket 148 puts every such line among the rest), or when
// the day never had one.
//
// So: the sentence stays when a line of the rest carries what the user did with it (a mark, or "in the deep-dive
// queue"). With no such line, the part is not drawn at all, its heading neither, and the rest follows what was
// above. A line whose item is gone carries nothing, whatever mark the item had: it says "这一条已删除" and no more.
// The header's number is the core's, 0 as 0 was written before. No new words.
//
// The fake's `gone_in_rest` is the core after core ticket 148.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, credentialOf, dayAgo, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

const DAY = dayAgo(1);
/** The sentence and the heading of the part: the words there were. */
const NONE = "值得深挖的都处理过了。加入了深挖队列的，读好没有，去笔记页的深挖队列看。";
const HEADING = "值得深挖的";
/** The fake's seed of that day: two worth a deep dive, two of the rest nobody marked, one marked "not interested", one marked "seen". */
const WORTH = ["d1_w1", "d1_w2"], NOT_INTERESTED = "d1_r3", SEEN = "d1_r4";

/**
 * The day with both of its lines worth a deep dive gone, and the line marked "not interested" gone too (its line
 * still says the mark at the core, and is "这一条已删除" on the page). `marked`: the line marked "seen" keeps its
 * mark; or the mark is taken back, and no line of the day says the user did anything.
 */
async function start(page: Page, request: APIRequestContext, marked: boolean, size: [number, number], path: string) {
  await resetAtNoon(request, page, { gone_in_rest: true });
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, "/assistants");
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  for (const id of [...WORTH, NOT_INTERESTED]) expect((await request.delete(`/v1/items/${id}`, { headers })).ok(), id).toBe(true);
  if (!marked) expect((await request.delete(`/v1/items/${SEEN}/signal`, { headers })).ok()).toBe(true);
  // What the core says of the day: nothing worth a deep dive, the three gone lines among the rest, one of them with its mark.
  const d = await (await request.get(`/v1/digests/${DAY}`, { headers })).json();
  expect(d.worth).toEqual([]);
  expect(d.counts.worth).toBe(0);
  expect(d.rest.filter((r: { available: boolean }) => !r.available).map((r: { item_id: string }) => r.item_id).sort()).toEqual([...WORTH, NOT_INTERESTED].sort());
  expect(d.rest.find((r: { item_id: string }) => r.item_id === NOT_INTERESTED).signal).toBe("not_interested");
  expect(d.rest.find((r: { item_id: string }) => r.item_id === SEEN).signal).toBe(marked ? "seen" : null);
  await page.goto(path);
}

const PLACES = [
  {
    name: "390 wide, the day on a phone",
    project: "phone",
    size: [390, 844] as [number, number],
    path: `/digest/${DAY}`,
    box: (page: Page) => page.locator(".digest-of-day > article"),
    ready: async (page: Page) => {
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
      await expect(page.locator(`[data-part="rest"] [data-item="${WORTH[0]}"]`)).toHaveText("这一条已删除");
    },
  },
  {
    name: "1280 wide, the rows of the day",
    project: "desktop",
    size: [1280, 860] as [number, number],
    path: `/digest/${DAY}`,
    box: (page: Page) => page.getByTestId("digest-rows"),
    ready: async (page: Page) => {
      await expect(page.getByTestId("digest-rows")).toHaveAttribute("data-day", DAY);
      await expect(page.getByTestId("digest-rows").locator(`[data-part="rest"] [data-line="${WORTH[0]}"]`)).toHaveText("这一条已删除");
    },
  },
  {
    name: "1280 wide, the day's digest beside the calendar",
    project: "desktop",
    size: [1280, 860] as [number, number],
    path: `/calendar?day=${DAY}`,
    box: (page: Page) => page.getByTestId("panel").locator(".digest-embedded > article"),
    ready: async (page: Page) => {
      await expect(page.getByTestId("panel").locator(".digest-embedded > article")).toHaveAttribute("data-day", DAY);
      await expect(page.getByTestId("panel").locator('.digest-embedded [data-part="rest"]')).toBeVisible();
    },
  },
];

for (const place of PLACES) {
  test.describe(`web#999: nothing worth a deep dive is left in a day, ${place.name}`, () => {
    test("every such line went with its item and no line says the user did anything: the part is not there, its heading neither, and the rest follows what was above", async ({ page, request }, info) => {
      test.skip(info.project.name !== place.project, "the other screen's layout");
      await start(page, request, false, place.size, place.path);
      await place.ready(page);
      const box = place.box(page);
      expect(await box.locator('[data-part="worth"]').count()).toBe(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      expect(await box.getByText(HEADING, { exact: true }).count()).toBe(0);
      // No room is kept for it: the rest is the next thing after what stood above the part.
      const before = await box.locator('[data-part="rest"]').evaluate((el) => {
        const prev = el.previousElementSibling as HTMLElement | null;
        return prev ? (prev.dataset.part ?? prev.querySelector("[data-row]")?.getAttribute("data-row") ?? prev.tagName) : null;
      });
      expect(before).toBe("summary");
      // The number is the core's, written as 0 was.
      if (place.project === "phone") await expect(page.getByTestId("digest-header")).toContainText("0 条值得深挖的还没处理。");
    });

    test("the same day with one line the user marked: the part is there and says \"值得深挖的都处理过了。…\"", async ({ page, request }, info) => {
      test.skip(info.project.name !== place.project, "the other screen's layout");
      await start(page, request, true, place.size, place.path);
      await place.ready(page);
      const part = place.box(page).locator('[data-part="worth"]');
      await expect(part).toHaveCount(1);
      await expect(part.locator("> p")).toHaveText(NONE);
      await expect(part.locator("> p")).toBeVisible();
      await expect(part.getByText(HEADING, { exact: true })).toBeVisible();
    });
  });
}
