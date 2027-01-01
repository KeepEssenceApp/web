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
// That a sentence is not said is looked at once, at that moment, everywhere in this file: a look that waits would
// see a sentence go by itself after its five seconds, or a page's sentence go when the page turns, and pass.
/** Where the keyboard is when the item beside the queue is deleted and the queue is in front with nothing beside it. */
const KEYBOARD_AT_THE_QUEUE = "body";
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
  /** Where the keyboard has come to rest there, once what was opened has taken it (`keyboard`, above). */
  keyboard: string;
};
const slide = '[data-testid="slide"]';
const panel = '[data-testid="panel"]';
const outside = (page: Page) => page.getByTestId("slide-scrim").click({ position: { x: 8, y: 300 } });
const PLACES: Place[] = [
  {
    name: "beside Today's list, 1280 wide, the third item pressed in the list",
    width: 1280, seed: true, start: "/", open: null, id: "v_one", within: panel,
    leave: (page) => page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click(),
    at: "/item/v_three", front: "v_three", row: '[data-open="/item/v_one"]', keyboard: "a /item/v_three in no item",
  },
  {
    name: "in the layer over Today, 900 wide, the layer closed by a press beside it and the third item's layer opened",
    width: 900, seed: true, start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide,
    leave: async (page) => {
      await outside(page);
      await expect(page.locator(slide)).toHaveCount(0);
      await page.locator('[data-open="/item/v_three"]').filter({ visible: true }).first().click();
    },
    at: "/item/v_three", front: "v_three", row: '[data-open="/item/v_one"]', keyboard: "aside[slide] in no item",
  },
  {
    name: "beside the queue, 1280 wide, another entry pressed in the list",
    width: 1280, seed: false, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: panel,
    leave: (page) => page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click(),
    at: "/notes/queue?read=d3_q1", front: null, row: '[data-open="/notes/queue?read=it_queued"]', keyboard: "div[queue-entry] in no item",
  },
  {
    name: "beside the daily digest's rows, 1280 wide, another row pressed",
    width: 1280, seed: false, start: "/digest?item=d1_w2", open: null, id: "d1_w2", within: panel,
    leave: (page) => page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click(),
    at: "/digest?item=d1_w1", front: "d1_w1", row: 'a.drow[data-item="d1_w2"]', keyboard: "a /digest?item=d1_w1 in no item",
  },
  {
    name: "in the layer over the daily digest, 900 wide, the layer closed by a press beside it and another row's layer opened",
    width: 900, seed: false, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide,
    leave: async (page) => {
      await outside(page);
      await expect(page.locator(slide)).toHaveCount(0);
      await page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click();
    },
    at: "/digest?item=d1_w1", front: "d1_w1", row: 'a.drow[data-item="d1_w2"]', keyboard: "aside[slide] in no item",
  },
];

/** The item is open at this place, the core is slow to delete it (and refuses, when asked), and the question's Delete has just been pressed. */
const deleting = async (page: Page, request: APIRequestContext, place: Pick<Place, "width" | "seed" | "start" | "open" | "id" | "within">, refused: boolean | "refused" | "no answer" = false, fresh = true) => {
  // `fresh` false: the case has put its own data in the fake already.
  if (fresh) await reset(request);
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
  // Refused: with a 500; as the core refuses in its own words (a 403); or with no answer at all, the connection
  // closed (`always`, for the request a browser may send again by itself on another connection).
  if (refused) expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: `^/v1/items/${place.id}$`, refused: refused === "refused", dropped: refused === "no answer", always: refused === "no answer" } })).ok()).toBe(true);
  const sent = page.waitForRequest(isDelete(place.id));
  const answered: Promise<{ status(): number }> = refused === "no answer" ? page.waitForEvent("requestfailed", (r) => isDelete(place.id)(r)).then(() => ({ status: () => 0 })) : page.waitForResponse((r) => isDelete(place.id)(r.request()));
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
      let done = false;
      void answered.then(() => (done = true));
      await place.leave(page);
      await expect.poll(() => here(page)).toBe(place.at);
      const front = place.front ? page.locator(`[data-open-item="${place.front}"] h1`).filter({ visible: true }) : page.locator(place.within);
      await expect(front).toHaveCount(1);
      // Still being deleted: the answer comes after the person has arrived.
      expect(sends).toHaveLength(1);
      // What was opened takes the keyboard when it has come (the entry of the queue does, once it is read): where
      // the keyboard is then is where it is to stay. It is waited for, not a stretch of time (web#841), and it has
      // come before the core's answer has.
      await expect.poll(() => keyboard(page)).toBe(place.keyboard);
      const before = await keyboard(page);
      expect(done).toBe(false);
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
      // As in a browser whose buttons take no keyboard from the pointer: the press is not let through to that, and
      // the keyboard leaves what had it, so that it is on the page itself and on nothing in it (web#841).
      if (place.noKeyboard)
        await page.addInitScript(() =>
          document.addEventListener(
            "mousedown",
            (ev) => {
              if (!(ev.target as Element | null)?.closest?.("button")) return;
              ev.preventDefault();
              (document.activeElement as HTMLElement | null)?.blur();
            },
            true,
          ),
        );
      const { title, question, answered, at, sends } = await deleting(page, request, place);
      if (place.noKeyboard) expect(await keyboard(page)).toBe("body");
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

// web#840 (the review of ticket 827; the user experience's note 1 there). The person goes elsewhere while the item
// is being deleted and comes back to the same item before the core answers. They are on that item then, and go
// back to the list as whoever never left does. Beside Today's list the first item is put in the column by the page
// itself, at the list's address, and the way back to it is its row, at the item's address: the address was what
// was compared, so they were left on a column that said the item does not exist.
test.describe("web#840: back on the same item when the core has deleted it, the person goes back to the list as if they had not left", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "the widths are set here");
  });
  type Back = Pick<Place, "name" | "width" | "seed" | "start" | "open" | "id" | "within"> & {
    away: (page: Page) => Promise<void>;
    /** Where they are while away, and the address the way back gives the item. */
    awayAt: string;
    back: (page: Page) => Promise<void>;
    backAt: string;
    /** After the core's answer: the address, the item in front (null: none), and the row that is gone. */
    at: string;
    front: string | null;
    row: string;
  };
  const BACKS: Back[] = [
    {
      name: "beside Today's list, 1280 wide, the first item, which the page put in the column at the list's address",
      width: 1280, seed: true, start: "/", open: null, id: "v_one", within: panel,
      away: (page) => page.locator('[data-testid="split-list"] [data-open="/item/v_three"]').click(), awayAt: "/item/v_three",
      back: (page) => page.locator('[data-testid="split-list"] [data-open="/item/v_one"]').click(), backAt: "/item/v_one",
      at: "/", front: "v_two", row: '[data-open="/item/v_one"]',
    },
    {
      name: "in the layer over Today, 900 wide, the layer closed and the same item's layer opened again",
      width: 900, seed: true, start: "/", open: '[data-open="/item/v_one"]', id: "v_one", within: slide,
      away: async (page) => {
        await outside(page);
        await expect(page.locator(slide)).toHaveCount(0);
      },
      awayAt: "/",
      back: (page) => page.locator('[data-open="/item/v_one"]').filter({ visible: true }).first().click(), backAt: "/item/v_one",
      at: "/", front: null, row: '[data-open="/item/v_one"]',
    },
    {
      name: "beside the daily digest's rows, 1280 wide, another row pressed and then the item's own row",
      width: 1280, seed: false, start: "/digest?item=d1_w2", open: null, id: "d1_w2", within: panel,
      away: (page) => page.locator('a.drow[data-item="d1_w1"]').filter({ visible: true }).first().click(), awayAt: "/digest?item=d1_w1",
      back: (page) => page.locator('a.drow[data-item="d1_w2"]').filter({ visible: true }).first().click(), backAt: "/digest?item=d1_w2",
      at: "/digest", front: null, row: 'a.drow[data-item="d1_w2"]',
    },
  ];
  // web#894 (kept from the user experience's readings of tickets 856 and 854). Two more places for the same way.
  const toItsEntry = async (page: Page) => {
    await page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=it_queued"]').click();
    await expect.poll(() => here(page)).toBe("/notes/queue?read=it_queued");
    await expect(page.locator(panel).locator("a").filter({ hasText: "打开这一条" })).toHaveCount(1);
  };
  const openThisOne = (page: Page) => page.locator(panel).locator("a").filter({ hasText: "打开这一条" }).click();
  const QUEUE: Back = {
    name: "beside the queue, 1280 wide, another entry pressed, then the item's own entry and Open this one",
    width: 1280, seed: false, start: "/notes/queue?item=it_queued&from=read", open: null, id: "it_queued", within: panel,
    away: (page) => page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click(), awayAt: "/notes/queue?read=d3_q1",
    back: async (page) => {
      await toItsEntry(page);
      await openThisOne(page);
    },
    backAt: "/notes/queue?item=it_queued&from=read",
    at: "/notes/queue", front: null, row: '[data-open="/notes/queue?read=it_queued"]',
  };
  const DIGEST_LAYER: Back = {
    name: "in the layer over the daily digest, 900 wide, the layer closed and the same row's layer opened again",
    width: 900, seed: false, start: "/digest", open: 'a.drow[data-item="d1_w2"]', id: "d1_w2", within: slide,
    away: async (page) => {
      await outside(page);
      await expect(page.locator(slide)).toHaveCount(0);
    },
    awayAt: "/digest",
    back: (page) => page.locator('a.drow[data-item="d1_w2"]').filter({ visible: true }).first().click(), backAt: "/digest?item=d1_w2",
    at: "/digest", front: null, row: 'a.drow[data-item="d1_w2"]',
  };
  for (const place of BACKS) {
    test(`${place.name}; away and back to it while it is being deleted, and the core deletes it: the list is in front as for whoever stayed, nothing says the item does not exist, and Deleted is said`, async ({ page, request }) => {
      const { answered, sends } = await deleting(page, request, place);
      await place.away(page);
      await expect.poll(() => here(page)).toBe(place.awayAt);
      await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
      await place.back(page);
      await expect.poll(() => here(page)).toBe(place.backAt);
      await expect(page.locator(`${place.within} [data-open-item="${place.id}"] h1`)).toHaveCount(1);
      // Still being deleted: the answer comes after the person is back.
      let done = false;
      void answered.then(() => (done = true));
      expect(done).toBe(false);
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe(place.at);
      await page.waitForTimeout(700);
      expect(await here(page)).toBe(place.at);
      await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
      if (place.front) await expect(page.locator(`${place.within} [data-open-item="${place.front}"] h1`)).toHaveCount(1);
      else await expect(page.locator("[data-open-item]")).toHaveCount(0);
      if (place.within === slide) await expect(page.locator(slide)).toHaveCount(0);
      expect(await page.getByText("没有这个东西。").count()).toBe(0);
      await expect(page.locator(place.row)).toHaveCount(0);
      expect(sends).toHaveLength(1);
      // web#898: where the keyboard is once the list is in front, as for whoever never left.
      test.info().annotations.push({ type: "the keyboard after the answer", description: await keyboard(page) });
      expect(await keyboard(page)).toBe("body");
    });
  }

  // web#856 (the review of ticket 840). Back on the item, and the core's answer comes while the item is still being
  // read there, before the column or the layer has it to show: they are on that item all the same, and go back to
  // the list. Whether they were on it was read from what the page shows, and an item being read shows nothing
  // yet; beside Today's list they were left at the item's address, on a column that said it does not exist.
  /** The reads of this item from here on get no answer until `let_` is called. */
  const held = async (page: Page, id: string) => {
    let go = () => {};
    const gate = new Promise<void>((open) => (go = open));
    let came = () => {};
    const asked = new Promise<void>((open) => (came = open));
    let waiting = 0;
    await page.route(new RegExp(`/v1/items/${id}$`), async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      waiting++;
      came();
      await gate;
      waiting--;
      await route.fallback().catch(() => {});
    });
    /** `asked`: a read has come and is held. `pending`: one is held now. */
    return { let_: go, asked, pending: () => waiting > 0 };
  };
  /** Back to the item with its reads held. Beside the queue the entry reads the item too, and is let read it first. */
  const backHeld = async (page: Page, place: Back) => {
    if (place === QUEUE) await toItsEntry(page);
    const hold = await held(page, place.id);
    await (place === QUEUE ? openThisOne(page) : place.back(page));
    return hold;
  };
  // Without the app's service worker: a page it serves sends its requests past `page.route` in WebKit, and the
  // read would not be held there (web#866, the review).
  test.describe(() => {
    test.use({ serviceWorkers: "block" });
    for (const place of [...BACKS, QUEUE]) {
      test(`${place.name.split(",")[0]}, ${place.width} wide; away and back to the item while it is being deleted, and the core deletes it while the item is still being read there: the list is in front as for whoever stayed, and Deleted is said`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place);
        await place.away(page);
        await expect.poll(() => here(page)).toBe(place.awayAt);
        await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
        const { let_, asked, pending } = await backHeld(page, place);
        await expect.poll(() => here(page)).toBe(place.backAt);
        // The case holds only while the item has not been read when the answer comes: looked at before the answer,
        // while there is still an item to read (after it, nothing of the item shows either way).
        await asked;
        await page.waitForTimeout(300);
        await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
        expect(pending()).toBe(true);
        expect((await answered).status()).toBeLessThan(300);
        expect(pending()).toBe(true);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe(place.at);
        let_();
        await page.waitForTimeout(700);
        expect(await here(page)).toBe(place.at);
        if (place.front) await expect(page.locator(`${place.within} [data-open-item="${place.front}"] h1`)).toHaveCount(1);
        else await expect(page.locator("[data-open-item]")).toHaveCount(0);
        if (place.within === slide) await expect(page.locator(slide)).toHaveCount(0);
        expect(await page.getByText("没有这个东西。").count()).toBe(0);
        await expect(page.locator(place.row)).toHaveCount(0);
        expect(sends).toHaveLength(1);
      });
    }

    test("beside Today's list, 1280 wide, the third item pressed while the first is being deleted, and the core deletes it while the third is still being read: they are not on the first, and stay at the third, which comes when it is read", async ({ page, request }) => {
      const place = BACKS[0];
      const { answered, sends } = await deleting(page, request, place);
      const { let_, asked, pending } = await held(page, "v_three");
      await place.away(page);
      await expect.poll(() => here(page)).toBe("/item/v_three");
      await asked;
      await expect(page.locator('[data-open-item="v_three"]')).toHaveCount(0);
      expect((await answered).status()).toBeLessThan(300);
      expect(pending()).toBe(true);
      await expect(page.locator('[data-open-item="v_three"]')).toHaveCount(0);
      await expect(said(page)).toHaveText(DELETED);
      await page.waitForTimeout(300);
      expect(await here(page)).toBe("/item/v_three");
      let_();
      await expect(page.locator(`${panel} [data-open-item="v_three"] h1`)).toHaveCount(1);
      expect(await here(page)).toBe("/item/v_three");
      await expect(page.locator(place.row)).toHaveCount(0);
      expect(sends).toHaveLength(1);
    });
  });

  // web#866 (the user experience, on the review of ticket 856). Back on the item while it is being deleted, the
  // core has deleted it and its answer has not come yet: the item's read comes first and says there is no such
  // item. The person does not see "no such thing": the item is going, and the page waits for the answer. Deleted:
  // the list, and "Deleted." once. Before, the column, the layer or the page said there is no such thing until the
  // answer came.
  test.describe("web#866: back on the item being deleted, which the core has deleted and not yet answered for, nothing says there is no such thing", () => {
    test.use({ serviceWorkers: "block" });
    const NONE = "没有这个东西。";
    /** The core's answer to the deletion is kept from the page until `let_` is called. `atCore`: the core has answered, the item is deleted there. */
    const answerHeld = async (page: Page, id: string) => {
      let go = () => {};
      const gate = new Promise<void>((open) => (go = open));
      let done = () => {};
      const atCore = new Promise<void>((open) => (done = open));
      await page.route(new RegExp(`/v1/items/${id}$`), async (route) => {
        if (route.request().method() !== "DELETE") return route.fallback();
        const answer = await route.fetch();
        done();
        await gate;
        await route.fulfill({ response: answer }).catch(() => {});
      });
      return { let_: go, atCore };
    };
    const readOf = (page: Page, id: string) => page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${id}`);
    /** The item's read has said there is no such item, the answer to the deletion has not come: nothing says so, for as long as this looks. */
    const nothingSaysNone = async (page: Page, read: Promise<{ status(): number }>, at: string) => {
      expect((await read).status()).toBe(404);
      for (const wait of [0, 150, 450]) {
        await page.waitForTimeout(wait);
        expect(await page.getByText(NONE).count()).toBe(0);
      }
      expect(await here(page)).toBe(at);
      expect(await page.getByText(DELETED).count()).toBe(0);
    };

    // web#872 (the review of ticket 866's change). Only the core's own answer that there is no such item is waited
    // through. A read that fails any other way while the item is being deleted is said as it always was: a 500,
    // no connection, and a 404 that is not the core's own (a gateway's page), which had come to look like an item
    // still being read.
    const WRONG = "出错了，请稍后再试。";
    const FAILS = [
      { place: BACKS[0], how: "the core answers its read with 500", by: "500", says: WRONG },
      { place: BACKS[1], how: "its read gets no answer, the connection gone", by: "no answer", says: "连不上，请稍后再试。" },
      { place: BACKS[0], how: "something that is not the core answers its read with 404", by: "not the core's 404", says: WRONG },
      { place: BACKS[1], how: "something that is not the core answers its read with 404", by: "not the core's 404", says: WRONG },
      { place: BACKS[2], how: "something that is not the core answers its read with 404", by: "not the core's 404", says: WRONG },
    ];
    for (const { place, how, by, says } of FAILS) {
      test(`${place.name.split(",")[0]}, ${place.width} wide; away and back to the item while it is being deleted, and ${how}: that is said there as for any item, before the core has answered the deletion`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place);
        let over = false;
        void answered.then(() => (over = true));
        await place.away(page);
        await expect.poll(() => here(page)).toBe(place.awayAt);
        const path = `^/v1/items/${place.id}$`;
        if (by === "not the core's 404")
          await page.route(new RegExp(`/v1/items/${place.id}$`), (route) => (route.request().method() === "GET" ? route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Not Found</body></html>" }) : route.fallback()));
        else expect((await request.post("/__test/fail-next", { data: { method: "GET", path, dropped: by === "no answer", always: true } })).ok()).toBe(true);
        await place.back(page);
        await expect.poll(() => here(page)).toBe(place.backAt);
        await expect(page.locator(place.within).getByText(says)).toHaveCount(1);
        // The case holds only while the deletion has not been answered.
        expect(over).toBe(false);
        expect(await page.getByText(NONE).count()).toBe(0);
        expect((await answered).status()).toBeLessThan(300);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe(place.at);
        expect(sends).toHaveLength(1);
      });
    }

    for (const place of [...BACKS, QUEUE]) {
      test(`${place.name.split(",")[0]}, ${place.width} wide; away, and back to the item once the core has deleted it and before its answer has come: nothing says there is no such thing; the answer comes, the list is in front and Deleted is said once`, async ({ page, request }) => {
        const { let_, atCore } = await answerHeld(page, place.id);
        const { answered, sends } = await deleting(page, request, place);
        await place.away(page);
        await expect.poll(() => here(page)).toBe(place.awayAt);
        // Beside the queue the way back is by the item's entry, which is come to while the core still has the item.
        if (place === QUEUE) await toItsEntry(page);
        await atCore;
        const read = readOf(page, place.id);
        await (place === QUEUE ? openThisOne(page) : place.back(page));
        await expect.poll(() => here(page)).toBe(place.backAt);
        await nothingSaysNone(page, read, place.backAt);
        let_();
        expect((await answered).status()).toBeLessThan(300);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe(place.at);
        await page.waitForTimeout(700);
        expect(await here(page)).toBe(place.at);
        if (place.front) await expect(page.locator(`${place.within} [data-open-item="${place.front}"] h1`)).toHaveCount(1);
        else await expect(page.locator("[data-open-item]")).toHaveCount(0);
        if (place.within === slide) await expect(page.locator(slide)).toHaveCount(0);
        expect(await page.getByText(NONE).count()).toBe(0);
        await expect(page.getByText(DELETED)).toHaveCount(1);
        expect(sends).toHaveLength(1);
      });
    }

    test("390 wide, on the item's own page; the browser's Back, and Forward to the item once the core has deleted it and before its answer has come: nothing says there is no such thing; the answer comes, Today is in front and Deleted is said once", async ({ page, request }) => {
      await reset(request);
      expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
      await signIn(page, "/");
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => {
        history.pushState(null, "", "/item/v_one");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      const { let_, atCore } = await answerHeld(page, "v_one");
      const sends: string[] = [];
      page.on("request", (r) => void (isDelete("v_one")(r) && sends.push(r.url())));
      await page.locator("button.btn.quiet.danger").click();
      const question = page.getByRole("alertdialog");
      await expect(question).toHaveCount(1);
      const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
      await question.locator("button").first().click();
      await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await atCore;
      const read = readOf(page, "v_one");
      await page.goForward();
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await nothingSaysNone(page, read, "/item/v_one");
      let_();
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      expect(await page.getByText(NONE).count()).toBe(0);
      await expect(page.getByText(DELETED)).toHaveCount(1);
      await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(0);
      expect(sends).toHaveLength(1);
    });
    // web#885 (kept from the review of ticket 872's change). The fourth place: the item's own page on a phone, come
    // back to with the browser's Forward. The same as the three beside a list above.
    test("390 wide, on the item's own page; the browser's Back, and Forward to the item while it is being deleted, and something that is not the core answers its read with 404: that is said there as for any item, before the core has answered the deletion", async ({ page, request }) => {
      await reset(request);
      expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
      await signIn(page, "/");
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => {
        history.pushState(null, "", "/item/v_one");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
      const sends: string[] = [];
      page.on("request", (r) => void (isDelete("v_one")(r) && sends.push(r.url())));
      await page.locator("button.btn.quiet.danger").click();
      const question = page.getByRole("alertdialog");
      await expect(question).toHaveCount(1);
      const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
      let over = false;
      void answered.then(() => (over = true));
      await question.locator("button").first().click();
      await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await page.route(/\/v1\/items\/v_one$/, (route) => (route.request().method() === "GET" ? route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Not Found</body></html>" }) : route.fallback()));
      await page.goForward();
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await expect(page.getByText(WRONG)).toHaveCount(1);
      // The case holds only while the deletion has not been answered.
      expect(over).toBe(false);
      expect(await page.getByText(NONE).count()).toBe(0);
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.getByText(DELETED)).toHaveCount(1);
      await expect(page.locator('li.today-row[data-item="v_one"]')).toHaveCount(0);
      expect(sends).toHaveLength(1);
    });
  });

  test("beside the queue, 1280 wide, another entry pressed and then the item's own entry while the item is being deleted, and the core deletes it: they stay on the entry, which says the item is in the queue no more, as before", async ({ page, request }) => {
    const { answered, sends } = await deleting(page, request, PLACES[2]);
    await page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=d3_q1"]').click();
    await expect.poll(() => here(page)).toBe("/notes/queue?read=d3_q1");
    await page.locator('[data-testid="split-list"] [data-open="/notes/queue?read=it_queued"]').click();
    await expect.poll(() => here(page)).toBe("/notes/queue?read=it_queued");
    expect((await answered).status()).toBeLessThan(300);
    await expect(said(page)).toHaveText(DELETED);
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/notes/queue?read=it_queued");
    await expect(page.locator(panel)).toContainText("这一条已经不在深挖队列里了。");
    expect(sends).toHaveLength(1);
  });

  // web#849 (the user experience, on what was measured for ticket 840). "Being deleted" goes with the item and not
  // with the page that asked: back on the item before the core has answered, by whatever way, its Delete is busy
  // and not to be pressed, the question is not asked again, and one request is all the core gets. Before, the
  // button could be pressed and the question answered a second time; the core answered the second request that
  // there is no such item, and the page said the item was not deleted, which it was.
  // And an answer to a deletion that the item is not there is a deletion: the item was deleted in another window
  // or on another device first. It goes from the list and "Deleted." is said.
  test.describe("web#849: being deleted goes with the item, and an answer that the item is not there is a deletion", () => {
    const short = (place: Back) => `${place.name.split(",")[0]}, ${place.width} wide`;
    const asks = "button.btn.quiet.danger";
    const NOT = "没删成";
    /** Away and back to the item while it is being deleted: its Delete, which is busy and is not pressed. */
    const awayAndBack = async (page: Page, place: Back) => {
      await place.away(page);
      await expect.poll(() => here(page)).toBe(place.awayAt);
      await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
      await place.back(page);
      await expect.poll(() => here(page)).toBe(place.backAt);
      const within = page.locator(place.within);
      await expect(within.locator(`[data-open-item="${place.id}"] h1`)).toHaveCount(1);
      const button = within.locator(asks);
      await expect(button).toHaveCount(1);
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute("aria-busy", "true");
      await expect(within.getByRole("alertdialog")).toHaveCount(0);
      // Pressed all the same: nothing is asked.
      await button.click({ force: true });
      await expect(within.getByRole("alertdialog")).toHaveCount(0);
      return { within, button };
    };

    for (const place of BACKS) {
      test(`${short(place)}; away and back while the item is being deleted: its Delete is busy and not to be pressed, nothing is asked again, the core gets one request, and Deleted is said`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place);
        await awayAndBack(page, place);
        let done = false;
        void answered.then(() => (done = true));
        expect(done).toBe(false);
        expect((await answered).status()).toBeLessThan(300);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe(place.at);
        await page.waitForTimeout(700);
        expect(await page.getByText(NOT).count()).toBe(0);
        await expect(page.locator(`[data-open-item="${place.id}"]`)).toHaveCount(0);
        await expect(page.locator(place.row)).toHaveCount(0);
        expect(sends).toHaveLength(1);
      });
    }

    // Not deleted, and the question was not in front of the person when the core answered: they had left, and
    // whether they are back on the item, and by which address, is the same (web#854). The sentence names the item,
    // in ticket 828's three kinds. Before, back at the address the question was answered at, as in the layer that
    // was closed and opened again, it was "Something went wrong", of nothing the person could see.
    const T = { v_one: "第一条：最新存入的", d1_w2: "为什么小团队不该先上微服务" } as Record<string, string>;
    const MAY_NOT = "这台设备没有做这件事的权限。在一台有「管理」权限的设备上再试。";
    const NOT_DELETED = [
      { place: BACKS[0], how: true, status: 500, says: (t: string) => `「${t}」没删成，请稍后再试。`, why: "the core does not delete it" },
      { place: BACKS[1], how: true, status: 500, says: (t: string) => `「${t}」没删成，请稍后再试。`, why: "the core does not delete it" },
      { place: BACKS[2], how: true, status: 500, says: (t: string) => `「${t}」没删成，请稍后再试。`, why: "the core does not delete it" },
      { place: BACKS[1], how: "no answer", status: 0, says: (t: string) => `「${t}」没删成：连不上，请稍后再试。`, why: "there is no connection" },
      { place: BACKS[1], how: "refused", status: 403, says: (t: string) => `「${t}」没删成。${MAY_NOT}`, why: "the core refuses in its own words" },
    ] as const;
    for (const { place, how, status, says, why } of NOT_DELETED) {
      test(`${short(place)}; away and back while the item is being deleted, and ${why}: its Delete can be pressed again and asks, and the sentence names the item`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place, how);
        const { within, button } = await awayAndBack(page, place);
        expect((await answered).status()).toBe(status);
        await expect(said(page)).toHaveText(says(T[place.id]));
        await expect(button).toBeEnabled();
        await expect(button).not.toHaveAttribute("aria-busy", "true");
        expect(await here(page)).toBe(place.backAt);
        await expect(within.locator(`[data-open-item="${place.id}"] h1`)).toHaveCount(1);
        await button.click();
        await expect(within.getByRole("alertdialog")).toHaveCount(1);
        // Nothing is tried again by the page.
        expect(sends.length).toBeLessThanOrEqual(how === "no answer" ? 2 : 1);
      });
    }

    for (const place of [BACKS[0], BACKS[1]]) {
      test(`${short(place)}; the person stays on the item with the question in front of them, and the core does not delete it: it is said as before, without the item's name, and the question stays`, async ({ page, request }) => {
        const { answered, question, title, sends } = await deleting(page, request, place, true);
        expect((await answered).status()).toBe(500);
        await expect(said(page)).toHaveText("出错了，请稍后再试。");
        await expect(question).toHaveCount(1);
        await expect(title).toHaveCount(1);
        expect(sends).toHaveLength(1);
      });
    }

    // web#894. Not deleted, in the two places that were only measured for ticket 854 and beside the queue.
    for (const place of [DIGEST_LAYER, QUEUE]) {
      test(`${short(place)}; away and back while the item is being deleted, and the core does not delete it: they stay on the item, its Delete can be pressed again and asks, and the sentence names the item`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place, true);
        const { within, button } = await awayAndBack(page, place);
        expect((await answered).status()).toBe(500);
        await expect(said(page)).toHaveText(/^「.+」没删成，请稍后再试。$/);
        await expect(button).toBeEnabled();
        await expect(button).not.toHaveAttribute("aria-busy", "true");
        await page.waitForTimeout(700);
        expect(await here(page)).toBe(place.backAt);
        await expect(within.locator(`[data-open-item="${place.id}"] h1`)).toHaveCount(1);
        await button.click();
        await expect(within.getByRole("alertdialog")).toHaveCount(1);
        expect(sends).toHaveLength(1);
      });
    }

    test("390 wide, on the item's own page; the browser's Back and Forward to the item while it is being deleted, and the core does not delete it: they stay on the item's page, its Delete can be pressed again and asks, and the sentence names the item", async ({ page, request }) => {
      await reset(request);
      expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
      await signIn(page, "/");
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => {
        history.pushState(null, "", "/item/v_one");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
      expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
      const sends: string[] = [];
      page.on("request", (r) => void (isDelete("v_one")(r) && sends.push(r.url())));
      await page.locator(asks).click();
      const question = page.getByRole("alertdialog");
      await expect(question).toHaveCount(1);
      const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
      await question.locator("button").first().click();
      await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await page.goForward();
      await expect.poll(() => here(page)).toBe("/item/v_one");
      const button = page.locator(asks);
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute("aria-busy", "true");
      expect((await answered).status()).toBe(500);
      await expect(said(page)).toHaveText(`「${T.v_one}」没删成，请稍后再试。`);
      await expect(button).toBeEnabled();
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/item/v_one");
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await button.click();
      await expect(page.getByRole("alertdialog")).toHaveCount(1);
      expect(sends).toHaveLength(1);
    });

    // web#894. Back on the item, which is still being read there when the core answers that it is not deleted: the
    // person is on the item, and the sentence names it; the item comes when it is read, with a Delete to press.
    test.describe(() => {
      test.use({ serviceWorkers: "block" });
      for (const place of [BACKS[0], QUEUE]) {
        test(`${short(place)}; away and back while the item is being deleted, and the core does not delete it while the item is still being read there: they stay at the item, the sentence names it, and when it is read its Delete can be pressed again and asks`, async ({ page, request }) => {
          const { answered, sends } = await deleting(page, request, place, true);
          await place.away(page);
          await expect.poll(() => here(page)).toBe(place.awayAt);
          const { let_, asked, pending } = await backHeld(page, place);
          await expect.poll(() => here(page)).toBe(place.backAt);
          await asked;
          expect((await answered).status()).toBe(500);
          expect(pending()).toBe(true);
          await expect(said(page)).toHaveText(/^「.+」没删成，请稍后再试。$/);
          await page.waitForTimeout(700);
          expect(await here(page)).toBe(place.backAt);
          expect(await page.locator(`[data-open-item="${place.id}"]`).count()).toBe(0);
          expect(await page.getByText("没有这个东西。").count()).toBe(0);
          expect(await page.getByText(DELETED).count()).toBe(0);
          let_();
          const within = page.locator(place.within);
          await expect(within.locator(`[data-open-item="${place.id}"] h1`)).toHaveCount(1);
          const button = within.locator(asks);
          await expect(button).toBeEnabled();
          await expect(button).not.toHaveAttribute("aria-busy", "true");
          await button.click();
          await expect(within.getByRole("alertdialog")).toHaveCount(1);
          expect(sends).toHaveLength(1);
        });
      }
    });

    // web#898 (kept from the review of ticket 849's change). Back on the item while it is being deleted, Escape
    // closes neither the column's item nor the layer, as for whoever stayed (ticket 820).
    for (const place of [BACKS[0], BACKS[1]]) {
      test(`${short(place)}; away and back while the item is being deleted, and Escape pressed there: the item stays in front at its address until the core has deleted it`, async ({ page, request }) => {
        const { answered, sends } = await deleting(page, request, place);
        const { within } = await awayAndBack(page, place);
        const title = within.locator(`[data-open-item="${place.id}"] h1`);
        await title.click();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        expect(await title.count()).toBe(1);
        expect(await here(page)).toBe(place.backAt);
        if (place.within === slide) expect(await page.locator(slide).count()).toBe(1);
        expect((await answered).status()).toBeLessThan(300);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe(place.at);
        expect(sends).toHaveLength(1);
      });
    }

    // web#898 (the same review). Only the core's own answer that there is no such item is a deletion: a 404 that
    // is not the core's (a gateway's page) is said as any failure, and the item stays in the list.
    // Without the app's service worker: a page it serves sends its requests past `page.route` in WebKit (web#586),
    // and the deletion went to the core, which deleted the item (web#946).
    test.describe(() => {
      test.use({ serviceWorkers: "block" });
      test("beside Today's list, 1280 wide; the person stays on the item, and something that is not the core answers the deletion with 404: it is said as not done, the question stays, the row stays, and Deleted is not said", async ({ page, request }) => {
        // A gateway's page, a moment after the request: the question's Delete is seen busy first.
        await page.route(/\/v1\/items\/v_one$/, async (route) => {
          if (route.request().method() !== "DELETE") return route.fallback();
          await new Promise((later) => setTimeout(later, 800));
          await route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Not Found</body></html>" }).catch(() => {});
        });
        const { answered, question, title, sends } = await deleting(page, request, BACKS[0]);
        expect((await answered).status()).toBe(404);
        await expect(said(page)).toHaveText("出错了，请稍后再试。");
        await page.waitForTimeout(400);
        expect(await page.getByText(DELETED).count()).toBe(0);
        expect(await question.count()).toBe(1);
        expect(await title.count()).toBe(1);
        expect(await page.locator(BACKS[0].row).count()).toBe(1);
        expect(sends).toHaveLength(1);
      });
    });

    // web#898 (kept from the review of ticket 840's change). Delete pressed beside the queue, and the person back
    // on the item by its row in Today's list: Today is the list they are at, and the one they go back to.
    test("1280 wide, the item beside the queue is being deleted, Today gone to and the item's row pressed there, and the core deletes it: Today is in front without the row, not the queue, and Deleted is said once", async ({ page, request }) => {
      const queued = [THREE[0], { ...THREE[1], queued: true }, THREE[2]];
      await reset(request);
      expect((await request.post("/__test/today-items", { data: { items: queued } })).ok()).toBe(true);
      const { answered, sends } = await deleting(page, request, { width: 1280, seed: false, start: "/notes/queue?item=v_two&from=read", open: null, id: "v_two", within: panel }, false, false);
      await page.locator('nav a[href="/"]').filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/");
      // An item in the queue is among those Today has done with, which are folded away until asked for.
      await page.locator('[data-testid="split-list"]').getByText(/^已处理/).click();
      await page.locator('[data-testid="split-list"] [data-open="/item/v_two"]').click();
      await expect.poll(() => here(page)).toBe("/item/v_two");
      const button = page.locator(`${panel} ${asks}`);
      await expect(page.locator(`${panel} [data-open-item="v_two"] h1`)).toHaveCount(1);
      await expect(button).toHaveAttribute("aria-busy", "true");
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      expect(await page.locator('[data-open="/item/v_two"]').count()).toBe(0);
      expect(await page.locator('[data-open-item="v_two"]').count()).toBe(0);
      expect(await page.getByText("没有这个东西。").count()).toBe(0);
      await expect(page.getByText(DELETED)).toHaveCount(1);
      test.info().annotations.push({ type: "beside Today after the answer", description: `${await page.locator(`${panel} [data-open-item]`).first().getAttribute("data-open-item").catch(() => "none")}; keyboard ${await keyboard(page)}` });
      expect(sends).toHaveLength(1);
    });

    // web#864 (the review, on ticket 854's change). The question that counts is this item's own: one that is up on
    // another item is not in front of the person for this one.
    test("beside Today's list, 1280 wide; the third item pressed and its question opened while the first is being deleted, and the core does not delete the first: the sentence names the first item, and the third's question stays as it is", async ({ page, request }) => {
      const { answered, sends } = await deleting(page, request, BACKS[0], true);
      await BACKS[0].away(page);
      await expect.poll(() => here(page)).toBe("/item/v_three");
      const third = page.locator(`${panel} [data-open-item="v_three"]`);
      await expect(third.locator("h1")).toHaveCount(1);
      await third.locator(asks).click();
      const question = third.getByRole("alertdialog");
      await expect(question).toHaveCount(1);
      expect((await answered).status()).toBe(500);
      await expect(said(page)).toHaveText(`「${T.v_one}」没删成，请稍后再试。`);
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/item/v_three");
      await expect(question).toHaveCount(1);
      await expect(question.locator("button").first()).toBeEnabled();
      await expect(question.locator("button").first()).not.toHaveAttribute("aria-busy", "true");
      await expect(page.getByRole("alertdialog")).toHaveCount(1);
      await expect(page.locator('[data-open="/item/v_one"]')).toHaveCount(1);
      expect(sends).toHaveLength(1);
    });

    for (const width of [1280, 390]) {
      test(`${width} wide, the item was deleted in another window first and the core answers the deletion that there is no such item: the item goes from the list, Deleted is said, and nothing says it was not deleted`, async ({ page, request }) => {
        await reset(request);
        expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
        await page.setViewportSize({ width, height: 860 });
        // 1280: beside Today's list, where the page puts the first item in the column. 390: the item's own page.
        await signIn(page, width === 390 ? "/item/v_one" : "/");
        await page.waitForLoadState("networkidle");
        await expect(page.locator('[data-open-item="v_one"]')).toHaveCount(1);
        // The other window: the same account, the same item, deleted there.
        const other = await page.context().newPage();
        await other.setViewportSize({ width: 390, height: 860 });
        await other.goto("/item/v_one");
        await other.locator(asks).click();
        await other.getByRole("alertdialog").locator("button").first().click();
        await expect(said(other)).toHaveText(DELETED);
        await other.close();
        await expect(page.locator('[data-open-item="v_one"]')).toHaveCount(1);
        const sends: string[] = [];
        page.on("request", (r) => void (isDelete("v_one")(r) && sends.push(r.url())));
        const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
        await page.locator(asks).click();
        await page.getByRole("alertdialog").locator("button").first().click();
        expect((await answered).status()).toBe(404);
        await expect(said(page)).toHaveText(DELETED);
        await expect.poll(() => here(page)).toBe("/");
        await page.waitForTimeout(700);
        expect(await page.getByText(NOT).count()).toBe(0);
        expect(await page.getByText("没有这个东西。").count()).toBe(0);
        await expect(page.locator('[data-open-item="v_one"]')).toHaveCount(0);
        await expect(page.locator('[data-open="/item/v_one"]')).toHaveCount(0);
        if (width === 1280) await expect(page.locator(`${panel} [data-open-item="v_two"] h1`)).toHaveCount(1);
        expect(sends).toHaveLength(1);
      });
    }
  });
});

// web#857 (the user experience, ticket 840's ruling). On a phone the item's card over Today is the item too. Its
// own page's Delete was pressed and confirmed, the browser's Back gave Today, the item's card was pressed and is
// open, and the core then deletes the item: the card closes, the address is Today's, the row is gone and "Deleted."
// is said on Today. Before, the list read again found the card's item missing and sent the person to the item's own
// page, which said there is no such thing. Deleted on another device while the card is open, the same. An address
// that names an item the list never held, with no card opened, goes to that item's own page as before; so does a
// card whose item left the list and is still there.
test.describe("web#857: the item's card is open over Today on a phone when the item is deleted, and the card closes on Today", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "the widths are set here");
  });
  const asks = "button.btn.quiet.danger";
  const sheet = '[data-testid="item-sheet"]';
  const NONE = "没有这个东西。";
  const row = (id: string) => `li.today-row[data-item="${id}"]`;
  /** Today with three items, at this width. */
  const today = async (page: Page, request: APIRequestContext, width: number, at = "/") => {
    await reset(request);
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await page.setViewportSize({ width, height: 860 });
    await signIn(page, at);
    await page.waitForLoadState("networkidle");
  };
  /** The item's own page entered from Today, Delete pressed and confirmed, the browser's Back, and the item's row pressed again. */
  const backOnIt = async (page: Page, request: APIRequestContext, width: number, refused = false) => {
    await today(page, request, width);
    await page.evaluate(() => {
      history.pushState(null, "", "/item/v_one");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await page.locator(asks).click();
    const question = page.getByRole("alertdialog");
    await expect(question).toHaveCount(1);
    expect((await request.post("/__test/delay", { data: { ms: 2500, method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    if (refused) expect((await request.post("/__test/fail-next", { data: { method: "DELETE", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
    const sends: string[] = [];
    page.on("request", (r) => void (isDelete("v_one")(r) && sends.push(r.url())));
    const answered = page.waitForResponse((r) => isDelete("v_one")(r.request()));
    await question.locator("button").first().click();
    await expect(question.locator("button").first()).toHaveAttribute("aria-busy", "true");
    await page.goBack();
    await expect.poll(() => here(page)).toBe("/");
    await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
    return { answered, sends };
  };

  test("390 wide, the item's page's Delete confirmed, Back, the item's card pressed and open, and the core deletes it: the card closes, Today is in front at its address without the row, Deleted is said, and nothing says there is no such thing", async ({ page, request }) => {
    const { answered, sends } = await backOnIt(page, request, 390);
    await expect.poll(() => here(page)).toBe("/?item=v_one");
    await expect(page.locator(sheet)).toHaveCount(1);
    expect((await answered).status()).toBeLessThan(300);
    await expect(said(page)).toHaveText(DELETED);
    await expect.poll(() => here(page)).toBe("/");
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/");
    await expect(page.locator(sheet)).toHaveCount(0);
    expect(await page.getByText(NONE).count()).toBe(0);
    await expect(page.locator("[data-open-item]")).toHaveCount(0);
    await expect(page.locator(row("v_one"))).toHaveCount(0);
    await expect(page.locator(row("v_two"))).toHaveCount(1);
    await expect(said(page)).toHaveText(DELETED);
    // Where the keyboard is after a deletion on the item's own page that nobody left: nowhere on a phone's Today.
    expect(await keyboard(page)).toBe("body");
    expect(sends).toHaveLength(1);
  });

  test("390 wide, the same way, and the core does not delete it: the card stays open at its address, the row stays, and the sentence names the item", async ({ page, request }) => {
    const { answered, sends } = await backOnIt(page, request, 390, true);
    await expect.poll(() => here(page)).toBe("/?item=v_one");
    expect((await answered).status()).toBe(500);
    await expect(said(page)).toHaveText("「第一条：最新存入的」没删成，请稍后再试。");
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/?item=v_one");
    await expect(page.locator(sheet)).toHaveCount(1);
    await expect(page.locator(row("v_one"))).toHaveCount(1);
    expect(await page.getByText(NONE).count()).toBe(0);
    expect(sends).toHaveLength(1);
  });

  for (const width of [800, 900]) {
    test(`${width} wide, the same way with the layer that slides in over Today, and the core deletes it: the layer closes, Today is in front at its address without the row, and Deleted is said`, async ({ page, request }) => {
      const { answered, sends } = await backOnIt(page, request, width);
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await expect(page.locator(slide)).toHaveCount(1);
      expect((await answered).status()).toBeLessThan(300);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      await expect(page.locator(slide)).toHaveCount(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      await expect(page.locator('[data-open="/item/v_one"]')).toHaveCount(0);
      expect(sends).toHaveLength(1);
    });
  }

  /** Another window of the same account deletes the item. */
  const elsewhere = async (page: Page) => {
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 390, height: 860 });
    await other.goto("/item/v_one");
    await other.locator(asks).click();
    await other.getByRole("alertdialog").locator("button").first().click();
    await expect(said(other)).toHaveText(DELETED);
    await other.close();
  };
  /** The person comes back to this window: the list is read again. */
  const comeBack = (page: Page) =>
    page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });

  test("390 wide, the item's card open, the item deleted in another window, and this window come back to: the card closes, Today is in front at its address without the row, Deleted is said, and nothing says there is no such thing", async ({ page, request }) => {
    await today(page, request, 390);
    await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
    await expect.poll(() => here(page)).toBe("/?item=v_one");
    await expect(page.locator(sheet)).toHaveCount(1);
    await elsewhere(page);
    await comeBack(page);
    await expect(page.locator(row("v_one"))).toHaveCount(0);
    await expect(said(page)).toHaveText(DELETED);
    await expect.poll(() => here(page)).toBe("/");
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/");
    await expect(page.locator(sheet)).toHaveCount(0);
    expect(await page.getByText(NONE).count()).toBe(0);
    await expect(page.locator("[data-open-item]")).toHaveCount(0);
    await expect(page.locator(row("v_two"))).toHaveCount(1);
  });

  // Without the app's service worker, so that the list's answer is changed in WebKit too (as in ticket 866's cases).
  test.describe(() => {
    test.use({ serviceWorkers: "block" });
    test("390 wide, the item's card open, the item taken off Today's list and still there, and this window come back to: the item's own page is in front, as before", async ({ page, request }) => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      // The list is answered without the item; the item itself is still the core's.
      await page.route(/\/v1\/items\?/, async (route) => {
        const answer = await route.fetch();
        const body = (await answer.json()) as { items: { id: string }[] };
        await route.fulfill({ response: answer, json: { ...body, items: body.items.filter((i) => i.id !== "v_one") } });
      });
      await comeBack(page);
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await expect(page.locator(sheet)).toHaveCount(0);
      expect(await page.getByText(NONE).count()).toBe(0);
      expect(await page.getByText(DELETED).count()).toBe(0);
    });
  });

  test("390 wide, entered at the address of a card for an item that is no more, no card opened: the item's own page says there is no such thing, as before, and nothing says Deleted", async ({ page, request }) => {
    await today(page, request, 390, "/?item=v_gone_long_ago");
    await expect.poll(() => here(page)).toBe("/item/v_gone_long_ago");
    await expect(page.getByText(NONE)).toHaveCount(1);
    await expect(page.locator(sheet)).toHaveCount(0);
    expect(await page.getByText(DELETED).count()).toBe(0);
  });

  // web#868 (the review of ticket 857's change). The card's item is gone from the list and Today asks the core
  // whether it is still there; the answer is slow, and the person presses another card or goes to another page
  // meanwhile. They stay where they went, whatever the answer: before, an answer that the item is there took them
  // to its page from wherever they were. And an answer of 404 that is not the core's own is not a deletion.
  test.describe("web#868: Today asks whether the card's item is still there, and the person has gone on before the answer", () => {
    // Without the app's service worker, so that the list's answer is changed in WebKit as in Chromium.
    test.use({ serviceWorkers: "block" });
    const isRead = (r: { method(): string; url(): string }) => r.method() === "GET" && new URL(r.url()).pathname === "/v1/items/v_one";
    /** The card of the first item is open; from here on the reads of that item take the core a second and a half. */
    const cardOpen = async (page: Page, request: APIRequestContext, gone: "off the list" | "deleted elsewhere") => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      if (gone === "deleted elsewhere") await elsewhere(page);
      else
        await page.route(/\/v1\/items\?/, async (route) => {
          const answer = await route.fetch();
          const body = (await answer.json()) as { items: { id: string }[] };
          await route.fulfill({ response: answer, json: { ...body, items: body.items.filter((i) => i.id !== "v_one") } });
        });
      expect((await request.post("/__test/delay", { data: { ms: 1500, method: "GET", path: "^/v1/items/v_one$" } })).ok()).toBe(true);
      const asked = page.waitForRequest(isRead);
      const answered = page.waitForResponse((r) => isRead(r.request()));
      await comeBack(page);
      await asked;
      // In an object: a promise given back by itself would be waited for here.
      return { answered };
    };
    const secondCard = async (page: Page) => {
      await page.locator(`${row("v_two")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_two");
      await expect(page.locator(sheet)).toHaveCount(1);
    };

    test("390 wide, the card's item off Today's list and still there, another card pressed before the core has answered that it is: they stay on that card, and are not taken to the first item's page", async ({ page, request }) => {
      const { answered } = await cardOpen(page, request, "off the list");
      await secondCard(page);
      expect((await answered).status()).toBe(200);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/?item=v_two");
      await expect(page.locator(sheet)).toHaveCount(1);
      await expect(page.locator("[data-open-item]")).toHaveCount(0);
    });

    test("390 wide, the card's item off Today's list and still there, the daily digest gone to before the core has answered that it is: they stay at the daily digest, and are not taken to the first item's page", async ({ page, request }) => {
      const { answered } = await cardOpen(page, request, "off the list");
      await page.locator('a[href="/digest"]').filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/digest");
      expect((await answered).status()).toBe(200);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/digest");
      await expect(page.locator("[data-open-item]")).toHaveCount(0);
    });

    test("390 wide, the card's item deleted in another window, another card pressed before the core has answered that there is no such item: they stay on that card, which stays open, and nothing is said", async ({ page, request }) => {
      const { answered } = await cardOpen(page, request, "deleted elsewhere");
      await secondCard(page);
      expect((await answered).status()).toBe(404);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/?item=v_two");
      await expect(page.locator(sheet)).toHaveCount(1);
      expect(await page.getByText(DELETED).count()).toBe(0);
      await expect(page.locator("[data-open-item]")).toHaveCount(0);
    });

    // web#875 (the user experience, on the review of ticket 868's change). The first item's card is open and Today
    // is asking the core about it; the person presses another card and then goes back, to the first item's card.
    // What they come to is what whoever stayed comes to: the item deleted, the card closes on Today and "Deleted."
    // is said once; still there, its page; no answer to go by, Today and nothing said. Before, Today had forgotten
    // that the first item's card had been open, and sent them straight to the item's page: "no such thing".
    /** From here on: every address the page comes to, every sentence said at the top, and whether "no such thing" was ever on the page. */
    const watched = async (page: Page) => {
      const addresses: string[] = [];
      page.on("framenavigated", (frame) => void (frame === page.mainFrame() && addresses.push(new URL(frame.url()).pathname + new URL(frame.url()).search)));
      await page.evaluate((none) => {
        const w = window as unknown as { __said: string[]; __none: boolean };
        w.__said = [];
        w.__none = false;
        let last = "";
        const look = () => {
          if ((document.body.textContent ?? "").includes(none)) w.__none = true;
          const now = [...document.querySelectorAll<HTMLElement>(".said")].filter((e) => e.getClientRects().length > 0).map((e) => (e.textContent ?? "").trim()).join("|");
          if (now !== last && now) w.__said.push(now);
          last = now;
        };
        new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
      }, NONE);
      return { addresses, seen: () => page.evaluate(() => (({ __said, __none }) => ({ said: __said, none: __none }))(window as unknown as { __said: string[]; __none: boolean })) };
    };
    const backToTheFirstCard = async (page: Page) => {
      const asked = page.waitForRequest(isRead);
      await page.goBack();
      await expect.poll(() => here(page)).toMatch(/^\/(\?item=v_one|item\/v_one)$/);
      await asked;
    };

    test("390 wide, the card's item deleted in another window, another card pressed while Today asks, and Back to the first item's card: the card closes on Today, the row is gone, Deleted is said once, and the item's page with no such thing is never in front", async ({ page, request }) => {
      await cardOpen(page, request, "deleted elsewhere");
      const { addresses, seen } = await watched(page);
      await secondCard(page);
      await backToTheFirstCard(page);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      await expect(page.locator(row("v_one"))).toHaveCount(0);
      await expect(page.locator(row("v_two"))).toHaveCount(1);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([DELETED]);
    });

    test("390 wide, the card's item off Today's list and still there, another card pressed while Today asks, and Back to the first item's card: the item's own page is in front, and nothing is said", async ({ page, request }) => {
      await cardOpen(page, request, "off the list");
      const { seen } = await watched(page);
      await secondCard(page);
      await backToTheFirstCard(page);
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await expect(page.locator(sheet)).toHaveCount(0);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    test("390 wide, the card's item deleted in another window, another card pressed while Today asks, and Back to the first item's card, where the core answers the question 500: they stay on Today with the card closed, and nothing is said", async ({ page, request }) => {
      await cardOpen(page, request, "deleted elsewhere");
      const { addresses, seen } = await watched(page);
      // The question that is already with the core is not this one's: the next ones fail.
      expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items/v_one$", always: true } })).ok()).toBe(true);
      await secondCard(page);
      const failed = page.waitForResponse((r) => isRead(r.request()) && r.status() === 500);
      await backToTheFirstCard(page);
      await failed;
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      await expect(page.locator(row("v_one"))).toHaveCount(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
      expect(await page.locator(".sentence.bad").filter({ visible: true }).count()).toBe(0);
    });

    // web#885 (kept from the review of ticket 875's change). A card the person closed is still one whose card was
    // open on this Today: the browser's Forward to it asks the core, as Back to it does. Deleted meanwhile, the
    // card closes on Today and "Deleted." is said; still there, its page.
    const cardOpenedAndClosed = async (page: Page, request: APIRequestContext, gone: "off the list" | "deleted elsewhere") => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      if (gone === "deleted elsewhere") await elsewhere(page);
      else
        await page.route(/\/v1\/items\?/, async (route) => {
          const answer = await route.fetch();
          const body = (await answer.json()) as { items: { id: string }[] };
          await route.fulfill({ response: answer, json: { ...body, items: body.items.filter((i) => i.id !== "v_one") } });
        });
      await comeBack(page);
      await expect(page.locator(row("v_one"))).toHaveCount(0);
    };

    test("390 wide, the first item's card opened and closed, the item deleted in another window, and the browser's Forward to the card: the core is asked, the card closes on Today, Deleted is said once, and the item's page with no such thing is never in front", async ({ page, request }) => {
      await cardOpenedAndClosed(page, request, "deleted elsewhere");
      const { addresses, seen } = await watched(page);
      const answered = page.waitForResponse((r) => isRead(r.request()));
      await page.goForward();
      expect((await answered).status()).toBe(404);
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      await expect(page.locator(row("v_two"))).toHaveCount(1);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([DELETED]);
    });

    test("390 wide, the first item's card opened and closed, the item taken off Today's list and still there, and the browser's Forward to the card: the core is asked and the item's own page is in front, and nothing is said", async ({ page, request }) => {
      await cardOpenedAndClosed(page, request, "off the list");
      const { seen } = await watched(page);
      const answered = page.waitForResponse((r) => isRead(r.request()));
      await page.goForward();
      expect((await answered).status()).toBe(200);
      await expect.poll(() => here(page)).toBe("/item/v_one");
      await expect(page.locator('[data-open-item="v_one"] h1')).toHaveCount(1);
      await expect(page.locator(sheet)).toHaveCount(0);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    // web#885 (kept from the user experience's reading of ticket 868's change). The person is back on the first
    // item's card when the answer to the first question comes: that answer is not theirs any more and does
    // nothing by itself; the question asked on coming back is the one they go by, as for whoever stayed.
    test("390 wide, the card's item deleted in another window, another card pressed and Back to the first item's card before the core has answered that there is no such item: the late answer to the first question does nothing, and at the answer to the second the card closes on Today and Deleted is said once", async ({ page, request }) => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      await elsewhere(page);
      // The answer to each question is kept from the page until it is let through, in the order asked.
      const gates: (() => void)[] = [];
      const through: number[] = [];
      await page.route(/\/v1\/items\/v_one$/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const answer = await route.fetch();
        const mine = gates.length;
        await new Promise<void>((open) => gates.push(open));
        through.push(mine);
        await route.fulfill({ response: answer }).catch(() => {});
      });
      const asked = page.waitForRequest(isRead);
      await comeBack(page);
      await asked;
      const { addresses, seen } = await watched(page);
      await secondCard(page);
      await backToTheFirstCard(page);
      await expect.poll(() => gates.length).toBe(2);
      // The first answer, now that they are back on the first item's card.
      const first = page.waitForResponse((r) => isRead(r.request()));
      gates[0]();
      expect((await first).status()).toBe(404);
      await page.waitForTimeout(400);
      expect(await here(page)).toBe("/?item=v_one");
      expect(await said(page).count()).toBe(0);
      expect((await seen()).said).toEqual([]);
      // The second, asked when they came back.
      gates[1]();
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      await expect(page.locator(row("v_one"))).toHaveCount(0);
      expect(through).toEqual([0, 1]);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([DELETED]);
    });

    // web#889 (kept from the reviews of tickets 868, 869, 875 and 857). Four more places on the same way, as they
    // are now. The card closed with the browser's Back while Today asks: the answer is not theirs any more.
    test("390 wide, the card's item off Today's list and still there, the card closed with the browser's Back before the core has answered that it is: they stay on Today with the card closed, and are not taken to the item's page", async ({ page, request }) => {
      const { answered } = await cardOpen(page, request, "off the list");
      const { addresses, seen } = await watched(page);
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      expect((await answered).status()).toBe(200);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/");
      expect(await page.locator(sheet).count()).toBe(0);
      expect(await page.locator("[data-open-item]").count()).toBe(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    test("390 wide, the card's item deleted in another window, the card closed with the browser's Back before the core has answered that there is no such item: they stay on Today with the card closed, and Deleted is not said", async ({ page, request }) => {
      const { answered } = await cardOpen(page, request, "deleted elsewhere");
      const { addresses, seen } = await watched(page);
      await page.goBack();
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.locator(sheet)).toHaveCount(0);
      expect((await answered).status()).toBe(404);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/");
      expect(await page.locator(sheet).count()).toBe(0);
      expect(await page.locator(row("v_one")).count()).toBe(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    // The item is still the core's and only off the list; the question itself fails.
    test("390 wide, the card's item off Today's list and still there, and to the question whether it is there the core answers 500: they stay on Today with the card closed, and nothing is said", async ({ page, request }) => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      await page.route(/\/v1\/items\?/, async (route) => {
        const answer = await route.fetch();
        const body = (await answer.json()) as { items: { id: string }[] };
        await route.fulfill({ response: answer, json: { ...body, items: body.items.filter((i) => i.id !== "v_one") } });
      });
      expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items/v_one$", always: true } })).ok()).toBe(true);
      const { addresses, seen } = await watched(page);
      const answered = page.waitForResponse((r) => isRead(r.request()) && r.status() === 500);
      await comeBack(page);
      await answered;
      await expect.poll(() => here(page)).toBe("/");
      await expect(page.locator(row("v_one"))).toHaveCount(0);
      await page.waitForTimeout(600);
      expect(await here(page)).toBe("/");
      expect(await page.locator(sheet).count()).toBe(0);
      expect(await page.locator(row("v_two")).count()).toBe(1);
      expect(await page.locator(".sentence.bad").filter({ visible: true }).count()).toBe(0);
      expect(await page.locator("[data-open-item]").count()).toBe(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    // Back on the first item's card Today asks a second time; the person goes on again before that answer.
    test("390 wide, the card's item off Today's list and still there, another card pressed, Back to the first item's card and Forward to the other card before the core has answered that it is: they stay on that card, and are not taken to the first item's page", async ({ page, request }) => {
      await cardOpen(page, request, "off the list");
      const { addresses, seen } = await watched(page);
      await secondCard(page);
      const second = page.waitForResponse((r) => isRead(r.request()));
      await backToTheFirstCard(page);
      await page.goForward();
      await expect.poll(() => here(page)).toBe("/?item=v_two");
      expect((await second).status()).toBe(200);
      await page.waitForTimeout(1800);
      expect(await here(page)).toBe("/?item=v_two");
      expect(await page.locator(sheet).count()).toBe(1);
      expect(await page.locator("[data-open-item]").count()).toBe(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([]);
    });

    // The question is with the core for seconds. The card went off the screen with the item's row; the address is
    // still the card's until the answer. Nothing is said meanwhile, and no page of the item is ever in front.
    test("390 wide, the card's item deleted in another window, and the core takes four seconds over the question whether it is there: the address stays the card's meanwhile with the card off the screen and nothing said, then Today is at its own address and Deleted is said once, and nothing ever says there is no such thing", async ({ page, request }) => {
      await today(page, request, 390);
      await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
      await expect.poll(() => here(page)).toBe("/?item=v_one");
      await expect(page.locator(sheet)).toHaveCount(1);
      await elsewhere(page);
      let let_ = () => {};
      const held = new Promise<void>((open) => (let_ = open));
      await page.route(/\/v1\/items\/v_one$/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const answer = await route.fetch();
        await held;
        await route.fulfill({ response: answer }).catch(() => {});
      });
      const { addresses, seen } = await watched(page);
      const asked = page.waitForRequest(isRead);
      await comeBack(page);
      await asked;
      await expect(page.locator(row("v_one"))).toHaveCount(0);
      for (let second = 1; second <= 4; second++) {
        await page.waitForTimeout(1000);
        expect(await here(page), `after ${second} s`).toBe("/?item=v_one");
        expect(await page.locator(sheet).count(), `after ${second} s`).toBe(0);
        expect(await page.locator("[data-open-item]").count(), `after ${second} s`).toBe(0);
        expect(await said(page).count(), `after ${second} s`).toBe(0);
        expect(await page.locator(".sentence.bad").filter({ visible: true }).count(), `after ${second} s`).toBe(0);
        expect(await page.getByRole("alert").filter({ visible: true }).count(), `after ${second} s`).toBe(0);
      }
      let_();
      await expect(said(page)).toHaveText(DELETED);
      await expect.poll(() => here(page)).toBe("/");
      await page.waitForTimeout(700);
      expect(await here(page)).toBe("/");
      expect(await page.locator(sheet).count()).toBe(0);
      expect(addresses.filter((a) => a.startsWith("/item/"))).toEqual([]);
      const { said: sentences, none } = await seen();
      expect(none).toBe(false);
      expect(sentences).toEqual([DELETED]);
    });

    // web#869 (the user experience, on the review of ticket 857's change). Today asked the core behind the person's
    // back and got no answer it can go by: a 500, no connection, a 404 that is not the core's own. They stay on
    // Today with the card closed and nothing is said: not that something went wrong, which they did nothing for,
    // and not "Deleted.", which is not known. Before, they were taken to the item's page, which was all error.
    const NOT_KNOWN = [
      { how: "the core answers 500", status: 500 },
      { how: "there is no connection", status: 0 },
      { how: "something that is not the core answers 404", status: 404 },
    ];
    for (const { how, status } of NOT_KNOWN) {
      test(`390 wide, the card's item deleted in another window, and to the question whether it is there ${how}: they stay on Today with the card closed, the row is gone, and nothing is said`, async ({ page, request }) => {
        await today(page, request, 390);
        await page.locator(`${row("v_one")} a`).filter({ visible: true }).first().click();
        await expect.poll(() => here(page)).toBe("/?item=v_one");
        await expect(page.locator(sheet)).toHaveCount(1);
        await elsewhere(page);
        if (status === 404)
          // A gateway's page, not the core's JSON.
          await page.route(/\/v1\/items\/v_one$/, (route) => (route.request().method() === "GET" ? route.fulfill({ status: 404, contentType: "text/html", body: "<html><body>404 Not Found</body></html>" }) : route.fallback()));
        else expect((await request.post("/__test/fail-next", { data: { method: "GET", path: "^/v1/items/v_one$", dropped: status === 0, always: true } })).ok()).toBe(true);
        const answered: Promise<unknown> = status === 0 ? page.waitForEvent("requestfailed", isRead) : page.waitForResponse((r) => isRead(r.request()) && r.status() === status);
        await comeBack(page);
        await answered;
        await expect.poll(() => here(page)).toBe("/");
        await expect(page.locator(row("v_one"))).toHaveCount(0);
        await page.waitForTimeout(600);
        expect(await here(page)).toBe("/");
        await expect(page.locator(sheet)).toHaveCount(0);
        await expect(page.locator(row("v_two"))).toHaveCount(1);
        expect(await said(page).count()).toBe(0);
        expect(await page.locator(".sentence.bad").filter({ visible: true }).count()).toBe(0);
        expect(await page.getByText(DELETED).count()).toBe(0);
        expect(await page.getByText(NONE).count()).toBe(0);
        await expect(page.locator("[data-open-item]")).toHaveCount(0);
      });
    }
  });
});

// web#857 (the user experience, on what was measured for the ticket). The list a person goes back to when the core
// has deleted the item is the one they are at then, not the one Delete was pressed beside. Beside Today's list the
// item, which is in the queue too, is being deleted; its own link takes the person to its entry of the queue, and
// "Open this one" there to the item beside the queue. The core deletes it: the queue is in front with nothing
// beside it, as for whoever deleted it there and never left. Before, they were taken back to Today.
test.describe("web#857: asked beside Today's list and come to the item beside the queue, the person goes back to the queue when the core has deleted it", () => {
  test.beforeEach(async ({}, info) => {
    test.skip(!FAKE, "needs the fake's seed and hooks");
    test.skip(info.project.name !== "desktop", "the widths are set here");
  });
  const BESIDE_TODAY = { width: 1280, seed: false, start: "/?item=it_queued", open: null, id: "it_queued", within: panel };
  const AT = "/notes/queue?item=it_queued&from=read";
  const entry = '[data-testid="split-list"] [data-open="/notes/queue?read=it_queued"]';
  const EMPTY = "打开一篇笔记，或深挖队列里的一条，在这里看。";
  /** By the item's own link to its entry of the queue, and by "Open this one" there to the item beside the queue. */
  const toTheQueue = async (page: Page) => {
    await page.locator(`${panel} a[href="/notes/queue?read=it_queued"]`).click();
    await expect.poll(() => here(page)).toBe("/notes/queue?read=it_queued");
    await page.locator(panel).locator("a, button").filter({ hasText: "打开这一条" }).first().click();
    await expect.poll(() => here(page)).toBe(AT);
    const button = page.locator(`${panel} button.btn.quiet.danger`);
    await expect(page.locator(`${panel} [data-open-item="it_queued"] h1`)).toHaveCount(1);
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-busy", "true");
    return button;
  };
  /** The queue with nothing beside it, the entry gone, Deleted said once, and where the keyboard is. */
  const backAtTheQueue = async (page: Page) => {
    await expect(said(page)).toHaveText(DELETED);
    await expect.poll(() => here(page)).toBe("/notes/queue");
    await page.waitForTimeout(700);
    expect(await here(page)).toBe("/notes/queue");
    await expect(page.locator("[data-open-item]")).toHaveCount(0);
    await expect(page.locator(panel)).toContainText(EMPTY);
    await expect(page.locator(entry)).toHaveCount(0);
    await expect(page.getByText(DELETED)).toHaveCount(1);
    expect(await page.getByText("没有这个东西。").count()).toBe(0);
    expect(await page.getByText("这一条已经不在深挖队列里了。").count()).toBe(0);
    return keyboard(page);
  };

  test("1280 wide, the item beside Today's list is being deleted, come to beside the queue by the item's own link and Open this one, and the core deletes it: the queue is in front with nothing beside it, not Today, the entry is gone, and Deleted is said once", async ({ page, request }) => {
    const { answered, sends } = await deleting(page, request, BESIDE_TODAY);
    await toTheQueue(page);
    expect((await answered).status()).toBeLessThan(300);
    expect(await backAtTheQueue(page)).toBe(KEYBOARD_AT_THE_QUEUE);
    expect(sends).toHaveLength(1);
  });

  test("1280 wide, the item beside the queue, entered there, deleted and never left: the queue is in front with nothing beside it and the keyboard is where it is for whoever came there meanwhile", async ({ page, request }) => {
    const { answered, sends } = await deleting(page, request, { ...BESIDE_TODAY, start: AT });
    expect((await answered).status()).toBeLessThan(300);
    expect(await backAtTheQueue(page)).toBe(KEYBOARD_AT_THE_QUEUE);
    expect(sends).toHaveLength(1);
  });

  test("1280 wide, the same way to beside the queue, and the core does not delete it: they stay on the item beside the queue, its Delete can be pressed again and asks, and the sentence names the item", async ({ page, request }) => {
    const { answered, sends } = await deleting(page, request, BESIDE_TODAY, true);
    const button = await toTheQueue(page);
    expect((await answered).status()).toBe(500);
    await expect(said(page)).toHaveText(/^「.+」没删成，请稍后再试。$/);
    await expect(button).toBeEnabled();
    await expect(button).not.toHaveAttribute("aria-busy", "true");
    await page.waitForTimeout(700);
    expect(await here(page)).toBe(AT);
    await expect(page.locator(`${panel} [data-open-item="it_queued"] h1`)).toHaveCount(1);
    await button.click();
    await expect(page.locator(panel).getByRole("alertdialog")).toHaveCount(1);
    expect(sends).toHaveLength(1);
  });
});
