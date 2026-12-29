// web#827 (user experience, web#820 c8186370984; measured by the review, web#820 c8186299998). The question's Delete
// was pressed and the core has not answered: the person may go elsewhere meanwhile (another item of the list, the
// layer closed and another opened, the browser's Back), and nothing keeps them. When the core then answered that the
// item is deleted, the page took them away from where they had gone: beside Today's list the column turned from the
// item they had opened to another, the layer of the item they had opened closed. Now they stay: no other item, no
// layer closed, no other address; the deleted item is gone from the list, and "Deleted." is said where they are.
// Whoever is still on the item goes back to the list as before.
//
// And Escape held down across the core's answer that the item is not deleted: the keys the holding repeats close
// neither the item nor the question. Let go and pressed again, Escape is what it was.
//
// With them, three squares the review left without a case of their own (web#820): while the item is being deleted
// Escape closes nothing beside a digest's rows, in the layer over a digest, and where a press of the pointer does
// not give a button the keyboard.
//
// A file of its own with a step in the first leg of `e2e-today`. Chromium; WebKit is read by hand.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

const MIN = 60_000;
const an = (n: number) => ({ verdict: "good_to_know", summary: `第 ${n} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] });
const THREE = [
  { id: "v_one", title: "第一条：最新存入的", url: "https://one.example/1", age_ms: 2 * MIN, analysis: an(1) },
  { id: "v_two", title: "第二条：中间的", url: "https://two.example/2", age_ms: 60 * MIN, analysis: an(2) },
  { id: "v_three", title: "第三条：最早的", url: "https://three.example/3", age_ms: 120 * MIN, analysis: an(3) },
];
const DELETED = "已删除。";
const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const said = (page: Page) => page.locator(".said").filter({ visible: true });
/** Where the keyboard is, as far as a case needs to tell two places apart. */
const keyboard = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return "body";
    return `${a.tagName.toLowerCase()}${a.dataset.testid ? `[${a.dataset.testid}]` : ""}${a.getAttribute("data-open") ? ` ${a.getAttribute("data-open")}` : ""} in ${a.closest("[data-open-item]")?.getAttribute("data-open-item") ?? "no item"}`;
  });
const isDelete = (id: string) => (r: { method(): string; url(): string }) => r.method() === "DELETE" && new URL(r.url()).pathname === `/v1/items/${id}`;

type Place = {
  name: string;
  width: number;
  seed: boolean;
  start: string;
  /** What opens the item that is deleted, where it is not open at the start. */
  open: string | null;
  id: string;
  within: string;
  /** How the person goes elsewhere while the item is being deleted. */
  leave: (page: Page) => Promise<void>;
  /** Where they are then: the address, and the item in front (null: none). */
  at: string;
  front: string | null;
  /** Whether the list they are at had a row for the deleted item. */
  row: string | null;
};
const slide = '[data-testid="slide"]';
const panel = '[data-testid="panel"]';
const outside = (page: Page) => page.getByTestId("slide-scrim").click({ position: { x: 8, y: 300 } });
const PLACES: Place[] = [
  {
    name: "beside Today's list, 1280 wide, the third item pressed in the list",
    width: 1280, seed: true, start: "/", open: null, id: "v_one", within: panel,
    leave: (page) => page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click(),
    at: "/item/v_three", front: "v_three", row: '[data-open="/item/v_one"]',
  },
  {
    name: "in the layer over Today, 900 wide, the layer closed by a press beside it and the third item's layer opened",
    width: 900, seed: true, start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide,
    leave: async (page) => {
      await outside(page);
      await expect(page.locator(slide)).toHaveCount(0);
      await page.locator('[data-open="/item/v_three"]').filter({ visible: true }).first().click();
    },
    at: "/item/v_three", front: "v_three", row: '[data-open="/item/v_one"]',
  },
  {
    name: "beside the queue, 1280 wide, another entry pressed in the list",
    width: 1280, seed: false, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: panel,
    leave: (page) => page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click(),
    at: "/notes/queue?read=d3_q1", front: null, row: '[data-open="/notes/queue?read=it_queued"]',
  },
  {
    name: "beside the daily digest's rows, 1280 wide, another row pressed",
    width: 1280, seed: false, start: "/digest?item=d1_w2", open: null, id: "d1_w2", within: panel,
    leave: (page) => page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click(),
    at: "/digest?item=d1_w1", front: "d1_w1", row: 'a.drow[data-item="d1_w2"]',
  },
  {
    name: "in the layer over the daily digest, 900 wide, the layer closed by a press beside it and another row's layer opened",
    width: 900, seed: false, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide,
    leave: async (page) => {
      await outside(page);
      await expect(page.locator(slide)).toHaveCount(0);
      await page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click();
    },
    at: "/digest?item=d1_w1", front: "d1_w1", row: 'a.drow[data-item="d1_w2"]',
  },
];

/** The item is open at this place, the core is slow to delete it (and refuses, when asked), and the question's Delete has just been pressed. */
const deleting = async (page: Page, request: APIRequestContext, place: Pick<Place, "width" | "seed" | "start" | "open" | "id" | "within">, refused = false) => {
  await reset(request);
  if (place.seed) expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
  await page.setViewportSize({ width: place.width, height: 860 });
  await signIn(page, place.start);
  await page.waitForLoadState("networkidle");
  if (place.open) await page.locator(place.open).filter({ visible: true }).first().click();
  const within = page.locator(place.within);
  const title = within.locator(`[data-open-item="${place.id}"] h1`);
  const question = within.getByRole("alertdialog");
  await expect(title).toHaveCount(1);
  const sends: string[] = [];
  page.on("request", (r) => void (isDelete(place.id)(r) && sends.push(r.url())));
  await within.locator("button.btn.quiet.danger").click();
  await expect(question).toHaveCount(1);
  expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: `^/v1/items/${place.id}$` } })).ok()).toBe(true);
  if (refused) expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${place.id}$` } })).ok()).toBe(true);
  const sent = page.waitForRequest(isDelete(place.id));
  const answered = page.waitForResponse((r) => isDelete(place.id)(r.request()));
  await question.locator("button").first().click();
  await sent;
  await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
  return { within, title, question, answered, sends, at: await here(page) };
};

test.describe("web#827: the item is deleted after the person went elsewhere, and they stay where they went", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the widths are set here");
  });

  for (const place of PLACES) {
    test(`${place.name} while the first is being deleted, and the core deletes it: what was opened stays in front at its address, the deleted item is gone from the list, and Deleted is said`, async ({ page, request }) => {
      const { answered, sends } = await deleting(page, request, place);
      await place.leave(page);
      await expect.poll(() => here(page)).toBe(place.at);
      const front = place.front ? page.locator(`[data-open-item="${place.front}"] h1`).filter({ visible: true }) : page.locator(place.within);
      await expect(front).toHaveCount(1);
      // Still being deleted: the answer comes after the person has arrived.
      expect(sends).toHaveLength(1);
      // What was opened takes the keyboard when it has come (the entry of the queue does, once it is read): where
      // the keyboard is then is where it is to stay.
      await page.waitForTimeout(800);
      const before = await keyboard(page);
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      // Nothing more happens after the sentence: the place, the address and the keyboard are as they were.
      await page.waitForTimeout(700);
      expect(await here(page)).toBe(place.at);
      await expect(front).toHaveCount(1);
      if (place.within === slide) await expect(page.locator(slide)).toHaveCount(1);
      expect(await keyboard(page)).toBe(before);
      if (place.row) await expect(page.locator(place.row)).toHaveCount(0);
      await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
      expect(sends).toHaveLength(1);
    });
  }

  test("on a phone, on the item's own page, the browser's Back while the item is being deleted, and the core deletes it: Today is in front, without the item, and Deleted is said", async ({ page, request }) => {
    await reset(request);
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "/");
    await page.waitForLoadState("networkidle");
    // To the item's page inside the app, so that Back has Today to go to.
    await page.evaluate(() => {
      history.pushState(null, "", "/item/v_one");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    const title = page.locator('[data-open-item="v_one"] h1');
    await expect(title).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await page.locator("button.btn.quiet.danger").click();
    const question = page.getByRole("alertdialog");
    await expect(question).toHaveCount(1);
    expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
    await question.locator("button").first().click();
    await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
    await page.goBack();
    await expect.poll(() => here(page)).toBe("/");
    await expect(title).toHaveCount(0);
    expect((await answered).status()).toBeLessThan(300);
    await expect(said(page)).toHaveText(DELETED);
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/");
    await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(0);
    await expect(page.locator('li.today-row[data-item="v_three"]')).toHaveCount(1);
  });

  // Whoever is still on the item goes back to the list as before: web#814 and web#820 hold that, in e2e/web-286.spec.ts.

  const QUEUE = { width: 1280, seed: false, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: panel };
  for (const where of ["on the question's Delete", "outside the question, after a press on the item's title"]) {
    test(`beside the queue, Escape held down with the keyboard ${where} from while the item is being deleted until after the core has answered that it is not deleted: the item and the question stay; let go and pressed again, Escape is what it was`, async ({ page, request }) => {
      const { title, question, answered, at } = await deleting(page, request, QUEUE, true);
      const outsideIt = where.startsWith("outside");
      if (outsideIt) await title.click();
      await page.keyboard.down("Escape");
      await page.keyboard.down("Escape");
      await expect(question).toHaveCount(1);
      expect((await answered).status()).toBe(500);
      await expect(question.locator("button").last()).not.toHaveAttribute("aria-disabled", "true");
      // The key is held still, and repeats.
      for (let n = 0; n < 4; n++) {
        await page.keyboard.down("Escape");
        await page.waitForTimeout(40);
      }
      await expect(question).toHaveCount(1);
      await expect(title).toHaveCount(1);
      expect(await here(page)).toBe(at);
      await page.keyboard.up("Escape");
      await page.keyboard.press("Escape");
      if (outsideIt) {
        // Outside the question the key closes the item, as before.
        await expect(title).toHaveCount(0);
        await expect.poll(() => here(page)).toBe("/notes/queue?read=it_queued");
      } else {
        // In the question it takes the question away, and the item stays.
        await expect(question).toHaveCount(0);
        await expect(title).toHaveCount(1);
        expect(await here(page)).toBe(at);
      }
    });
  }

  test("beside the queue, Escape held down when nothing is being deleted, with the question up: it takes the question away at once, as before", async ({ page, request }) => {
    await reset(request);
    await page.setViewportSize({ width: 1280, height: 860 });
    await signIn(page, QUEUE.start);
    await page.waitForLoadState("networkidle");
    const within = page.locator(panel);
    await within.locator("button.btn.quiet.danger").click();
    await expect(within.getByRole("alertdialog")).toHaveCount(1);
    await page.keyboard.down("Escape");
    await expect(within.getByRole("alertdialog")).toHaveCount(0);
    await page.keyboard.up("Escape");
    await expect(within.locator('[data-open-item="it_queued"] h1')).toHaveCount(1);
  });
});

// The three squares of web#820 that had no case of their own. They were green before this ticket and are green with it.
test.describe("web#827: while the item is being deleted Escape closes neither the item nor the layer, in three more places", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the widths are set here");
  });
  const MORE = [
    { name: "beside the daily digest's rows, 1280 wide", width: 1280, seed: false, start: "/digest?item=d1_w2", open: null, id: "d1_w2", within: panel, noKeyboard: false },
    { name: "in the layer over the daily digest, 900 wide", width: 900, seed: false, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide, noKeyboard: false },
    { name: "beside the queue, where a press of the pointer gives a button no keyboard", width: 1280, seed: false, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: panel, noKeyboard: true },
  ];
  for (const place of MORE) {
    test(`${place.name}, the question's Delete pressed with the pointer and then Escape while the item is being deleted: the item and the question stay, at the same address, until the core has deleted it`, async ({ page, request }) => {
      // As in a browser whose buttons take no keyboard from the pointer: the press is not let through to that.
      if (place.noKeyboard) await page.addInitScript(() => document.addEventListener("mousedown", (ev) => void ((ev.target as Element | null)?.closest?.("button") && ev.preventDefault()), true));
      const { title, question, answered, at, sends } = await deleting(page, request, place);
      if (place.noKeyboard) expect(await page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"] button:first-of-type'))).toBe(false);
      else await title.click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await expect(question).toHaveCount(1);
      await expect(title).toHaveCount(1);
      expect(await here(page)).toBe(at);
      expect((await answered).status()).toBeLessThan(300);
      await expect(title).toHaveCount(0);
      await expect(said(page)).toHaveText(DELETED);
      expect(sends).toHaveLength(1);
    });
  }
});
