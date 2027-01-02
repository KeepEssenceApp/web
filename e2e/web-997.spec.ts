// web#997 (user experience, c8303559524): a line of a daily digest whose item is gone.
//
// The item was deleted, or its term ran out: the core says `available: false` for its line. The page then has one
// sentence for that line, the one there was ("这一条已删除", `digest.item_deleted`), where the title stood, and nothing
// else: not the title the line had, not the digest's sentence about the item, not the verdict, not the site, no
// button. It is in the secondary colour, is not struck through, has no drawing, cannot be pressed and does not take
// the keyboard. It is the same among those worth a deep dive as among the rest, in each of the three places a
// digest is drawn: the day on a phone, the rows on a desk, and the day's digest beside the calendar.
//
// Two cores: the one of today, which still sends the title and the sentence the line had, and the one after core
// ticket 149, which sends empty strings and no verdict (`gone_cleared` of the fake's reset). The page is the same
// for both.
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { FAKE, credentialOf, dayAgo, resetAtNoon, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed and hooks");

const DAY = dayAgo(1);
/** Of that day: one worth a deep dive and one of the rest, both gone; and their neighbours, which are not. */
const WORTH = "d1_w1", REST = "d1_r1", WORTH_THERE = "d1_w2", REST_THERE = "d1_r2";
/** What the two lines had, and must not be on the page any more. All of it made up, the fake's seed. */
const HAD = ["把评审意见写成可以执行的句子", "评审意见要写成对方能直接照做的一句话", "某数据库发布了新的小版本"];
const SAID = { zh: "这一条已删除", en: "This item was deleted" };
const CORES = [
  ["the core still sends the title the line had", false],
  ["the core sends an empty title, as after core ticket 149", true],
] as const;

/** The fake at the fixed minute, signed in at `path` with the two items deleted at the core. */
async function start(page: Page, request: APIRequestContext, cleared: boolean, size: [number, number], path: string, lang: "zh" | "en" = "zh") {
  await resetAtNoon(request, page, { gone_cleared: cleared, ...(lang === "en" ? { account_lang: "en" } : {}) });
  await page.setViewportSize({ width: size[0], height: size[1] });
  await signIn(page, "/assistants");
  const headers = { Authorization: `Bearer ${await credentialOf(page)}` };
  for (const id of [WORTH, REST]) expect((await request.delete(`/v1/items/${id}`, { headers })).ok(), id).toBe(true);
  await page.goto(path);
}

/** What a gone line is made of and how it looks. */
const drawn = (line: Locator) =>
  line.evaluate((el) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--ke-text-3)";
    document.body.append(probe);
    const third = getComputedStyle(probe).color;
    probe.remove();
    const words = [...el.querySelectorAll("*")].filter((x) => x.children.length === 0 && (x.textContent ?? "").trim() !== "");
    const said = words[0] ? getComputedStyle(words[0]) : null;
    return {
      text: (el.textContent ?? "").trim(),
      pieces: words.length,
      pressable: el.querySelectorAll("a, button, input, select, summary, [tabindex], [role=button], [role=link]").length + (el.matches("a, button, [tabindex]") ? 1 : 0),
      drawings: el.querySelectorAll("svg, img").length,
      colour: said?.color,
      third,
      struck: said?.textDecorationLine,
      cursor: getComputedStyle(el).cursor,
      size: said?.fontSize,
      height: Math.round(el.getBoundingClientRect().height),
      lineHeight: said ? parseFloat(said.lineHeight) : 0,
      left: words[0] ? Math.round(words[0].getBoundingClientRect().left) : -1,
    };
  });

/** One gone line: the sentence alone, as the user experience has it. */
async function onlyTheSentence(line: Locator, said: string) {
  await expect(line).toHaveCount(1);
  await expect(line).toHaveText(said);
  const d = await drawn(line);
  expect(d.pieces, "one piece of words").toBe(1);
  expect(d.pressable, "nothing to press or to stop at").toBe(0);
  expect(d.drawings, "no drawing").toBe(0);
  expect(d.colour, "the secondary colour").toBe(d.third);
  expect(d.struck).toBe("none");
  expect(d.cursor).not.toBe("pointer");
  return d;
}
/** Nothing of what the lines had is on the page. */
async function nothingOfBefore(page: Page) {
  for (const had of HAD) expect(await page.getByText(had).count(), had).toBe(0);
}

for (const [core, cleared] of CORES) {
  test.describe(`web#997: a line whose item is gone, ${core}`, () => {
    test("390 wide: among those worth a deep dive and among the rest it is the one sentence, one row high, the same in both, and nothing of it can be pressed", async ({ page, request }, info) => {
      test.skip(info.project.name !== "phone", "a phone's layout");
      await start(page, request, cleared, [390, 844], `/digest/${DAY}`);
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
      const worth = await onlyTheSentence(page.locator(`[data-part="worth"] [data-item="${WORTH}"]`), SAID.zh);
      const rest = await onlyTheSentence(page.locator(`[data-part="rest"] [data-item="${REST}"]`), SAID.zh);
      // One row: as high as a row of the rest, not the two or three lines a card was.
      expect(worth.height).toBe(48);
      expect(rest.height).toBe(48);
      expect({ size: worth.size, colour: worth.colour, left: worth.left }).toEqual({ size: rest.size, colour: rest.colour, left: rest.left });
      await nothingOfBefore(page);
      // The lines beside them are as they were: a card with its title and its three buttons, a row that opens its item.
      await expect(page.locator(`[data-part="worth"] .card[data-item="${WORTH_THERE}"] a.title-clip`)).toHaveCount(1);
      await expect(page.locator(`[data-part="worth"] .card[data-item="${WORTH_THERE}"] button`)).toHaveCount(3);
      await expect(page.locator(`[data-part="rest"] .rest-line[data-item="${REST_THERE}"] a.rest-row`)).toHaveCount(1);
      // The keyboard goes past them: Tab from the top of the page never stops in one.
      const stops = await page.evaluate(() => [...document.querySelectorAll("a[href], button, input, select, summary, [tabindex]")].filter((el) => (el as HTMLElement).tabIndex >= 0 && el.closest("[data-item]")).map((el) => el.closest("[data-item]")!.getAttribute("data-item")));
      expect(stops).not.toContain(WORTH);
      expect(stops).not.toContain(REST);
    });

    test("1280 wide, the rows of the day with another item open beside them: the two rows are the one sentence, the same in both parts, and open nothing", async ({ page, request }, info) => {
      test.skip(info.project.name !== "desktop", "a desk's layout");
      await start(page, request, cleared, [1280, 860], `/digest/${DAY}?item=${WORTH_THERE}`);
      const rows = page.getByTestId("digest-rows");
      await expect(rows).toHaveAttribute("data-day", DAY);
      await expect(page.getByTestId("panel").locator(`[data-open-item="${WORTH_THERE}"]`)).toBeVisible();
      const worth = await onlyTheSentence(rows.locator(`[data-part="worth"] [data-line="${WORTH}"]`), SAID.zh);
      const rest = await onlyTheSentence(rows.locator(`[data-part="rest"] [data-line="${REST}"]`), SAID.zh);
      expect({ size: worth.size, colour: worth.colour, left: worth.left, height: worth.height }).toEqual({ size: rest.size, colour: rest.colour, left: rest.left, height: rest.height });
      // As high as a row that is there.
      expect(worth.height).toBe(Math.round((await rows.locator(`[data-line="${WORTH_THERE}"]`).boundingBox())!.height));
      expect(await rows.locator(`a[data-item="${WORTH}"], a[data-item="${REST}"]`).count()).toBe(0);
      expect(await rows.getByText(HAD[0]).count()).toBe(0);
      expect(await rows.getByText(HAD[2]).count()).toBe(0);
      // The month in the same column does not say it: its dots and numbers are the core's.
      expect(await page.getByTestId("digest-month").getByText(SAID.zh).count()).toBe(0);
    });

    test("1280 wide, the day's digest beside the calendar: the two lines are the one sentence, the same in both parts, and the calendar itself does not say it", async ({ page, request }, info) => {
      test.skip(info.project.name !== "desktop", "a desk's layout");
      await start(page, request, cleared, [1280, 860], `/calendar?day=${DAY}`);
      const beside = page.getByTestId("panel").locator(".digest-embedded");
      await expect(beside.locator('[data-part="worth"]')).toBeVisible();
      const worth = await onlyTheSentence(beside.locator(`[data-part="worth"] [data-item="${WORTH}"]`), SAID.zh);
      await beside.locator('[data-part="rest"] summary').click();
      const rest = await onlyTheSentence(beside.locator(`[data-part="rest"] [data-item="${REST}"]`), SAID.zh);
      expect({ size: worth.size, colour: worth.colour, left: worth.left, height: worth.height }).toEqual({ size: rest.size, colour: rest.colour, left: rest.left, height: rest.height });
      // One line of words high, with the room a line of the rest has around it.
      expect(worth.height).toBeLessThanOrEqual(Math.round(worth.lineHeight) + 18);
      expect(await beside.getByText(HAD[0]).count()).toBe(0);
      expect(await beside.getByText(HAD[1]).count()).toBe(0);
      expect(await beside.getByText(HAD[2]).count()).toBe(0);
      expect(await page.getByTestId("split-list").getByText(SAID.zh).count()).toBe(0);
    });

    test("390 wide in English: the sentence is \"This item was deleted\" in both parts", async ({ page, request }, info) => {
      test.skip(info.project.name !== "phone", "a phone's layout");
      await start(page, request, cleared, [390, 844], `/digest/${DAY}`, "en");
      await expect(page.locator(".digest-of-day > article")).toHaveAttribute("data-day", DAY);
      await onlyTheSentence(page.locator(`[data-part="worth"] [data-item="${WORTH}"]`), SAID.en);
      await onlyTheSentence(page.locator(`[data-part="rest"] [data-item="${REST}"]`), SAID.en);
      await nothingOfBefore(page);
      expect(await page.getByText(SAID.zh).count()).toBe(0);
    });
  });
}

// A line the core says is there, with no title (it should not be): as such a line was, not the sentence.
test("web#997: a line that is there and has no title is not said to be deleted", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "a desk's layout");
  await resetAtNoon(request, page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.route(/\/v1\/digests\/[^/?]+(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const answer = await route.fetch();
    const d = (await answer.json()) as { rest: { item_id: string; title: string }[] };
    await route.fulfill({ response: answer, json: { ...d, rest: d.rest.map((r) => (r.item_id === REST ? { ...r, title: "" } : r)) } });
  });
  await signIn(page, `/digest/${DAY}`);
  const row = page.getByTestId("digest-rows").locator(`[data-line="${REST}"]`);
  await expect(row.locator("a.drow")).toHaveCount(1);
  await expect(row.locator(".drow-title")).toHaveText("没有标题的条目");
  expect(await page.getByText(SAID.zh).count()).toBe(0);
});
