// web#824 (user experience, web#816 c8184817356). A mark that is pressed is there no more, and what is left of the
// row closes up or the place turns to the next item: a hand that pressed twice (a double click, a finger that tapped
// twice) pressed, the second time, a control that was not there when it aimed. "Seen" twice marked the item "Not
// interested"; beside a list the same mark went to the next item too. For half a second after a mark is pressed with
// the pointer or a finger, another mark at that place is not pressed. The keyboard, the sentence's "Undo" and a
// press after that while are as they were.
//
// The cases of web#824 are a file of their own, and a step of their own in the first leg of `e2e-today`: in
// e2e/web-286.spec.ts they took the second leg past its fifteen minutes (ci run 52545518794).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, NOON, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");

// Every case here stands at noon where the seeded user lives (`now` of the fake's reset, web#887): the fake's clock,
// not the page's, on which the half second is counted. Today's line above the cards and the digest's page read
// the hour the digest is due at, and where a second press lands goes by what is laid out there.

const here = (page: Page) => page.evaluate(() => location.pathname + location.search);

test.describe("web#824: a mark pressed twice with the pointer or a finger marks one item once, as the first press said", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the widths are set here"));
  const QUEUE = "/notes/queue?item=it_queued&from=read";
  const SEEN = "标了看过了。撤销";
  const NOT = "标了不感兴趣。撤销";
  /** Opens `start` at `width`, and tells what the page sends from then on: "PUT items/it_queued/signal seen". */
  const open = async (page: Page, request: APIRequestContext, width: number, start: string) => {
    await reset(request, { now: NOON });
    await page.setViewportSize({ width, height: 860 });
    await signIn(page, start);
    await page.waitForLoadState("networkidle");
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET") return;
      const signal = (r.postDataJSON() as { signal?: string } | null)?.signal;
      sent.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/v1\//, "")}${signal ? ` ${signal}` : ""}`);
    });
    return sent;
  };
  /** The middle of the first button of this mark that shows, once the page is still. */
  const middleOf = async (page: Page, act: string) => {
    const button = page.locator(`button[data-act="${act}"]`).filter({ visible: true }).first();
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = (await button.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** What a press at that point would press now: the mark it is, or the words on it. */
  const under = (page: Page, at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const control = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-act], button, a");
      return control ? (control.dataset.act ?? (control.textContent ?? "").trim()) : null;
    }, at);
  const said = (page: Page) => page.locator(".said").filter({ visible: true }).first();
  const onTitle = (page: Page) => page.evaluate(() => document.activeElement?.tagName === "H1" && !!document.activeElement.closest("[data-open-item]"));

  for (const how of ["the pointer", "a finger"]) {
    test.describe(`with ${how}`, () => {
      test.use({ hasTouch: how === "a finger" });
      const press = (page: Page, at: { x: number; y: number }) => (how === "a finger" ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      for (const width of [390, 800]) {
        for (const gap of [100, 300]) {
          test(`${width} wide, on the item's page of the queue, "Seen" pressed twice ${gap} ms apart: the item is marked seen, once, and nothing else is pressed`, async ({ page, request }) => {
            const sent = await open(page, request, width, QUEUE);
            const at = await middleOf(page, "seen");
            await press(page, at);
            await page.waitForTimeout(gap);
            // The case holds only while another mark has come to where the hand is.
            expect(await under(page, at)).toBe("not_interested");
            await press(page, at);
            await page.waitForTimeout(1200);
            expect(sent).toEqual(["PUT items/it_queued/signal seen"]);
            await expect(said(page)).toHaveText(SEEN);
            // Where the keyboard is after the mark is as it was (web#816): on the item's title.
            expect(await onTitle(page)).toBe(true);
            expect(await here(page)).toBe(QUEUE);
          });

          test(`${width} wide, on the item's page of the queue, "Not interested" pressed twice ${gap} ms apart: the item is marked not interested, once`, async ({ page, request }) => {
            const sent = await open(page, request, width, QUEUE);
            const at = await middleOf(page, "not_interested");
            await press(page, at);
            await page.waitForTimeout(gap);
            await press(page, at);
            await page.waitForTimeout(1200);
            expect(sent).toEqual(["PUT items/it_queued/signal not_interested"]);
            await expect(said(page)).toHaveText(NOT);
            // The second press is on bare ground here, where nothing came: the keyboard goes where a press on bare
            // ground sends it, as before.
          });
        }

        test(`${width} wide, on the item's page of the queue, "Seen" pressed and the same place pressed again after more than a second: the second press counts`, async ({ page, request }) => {
          const sent = await open(page, request, width, QUEUE);
          const at = await middleOf(page, "seen");
          await press(page, at);
          await page.waitForTimeout(1100);
          expect(await under(page, at)).toBe("not_interested");
          await press(page, at);
          await expect.poll(() => sent).toEqual(["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"]);
          await expect(said(page)).toHaveText(NOT);
        });

        test(`${width} wide, on the item's page of the queue, "Seen" pressed and the sentence's "Undo" pressed at once: the mark is taken back`, async ({ page, request }) => {
          const sent = await open(page, request, width, QUEUE);
          await press(page, await middleOf(page, "seen"));
          const undo = said(page).getByRole("button", { name: "撤销" });
          await expect(undo).toBeVisible();
          // The sentence comes down from above the page when motion is on: measured on its way, its "Undo" was above
          // the top edge or short of its place, and the press 40 ms after the mark hit nothing (web#389, the night
          // of 31 December). It is measured once the sentence is at rest, which is within the half second.
          await undo.evaluate((el) => Promise.all(el.closest(".said")!.getAnimations().map((a) => a.finished.catch(() => {}))));
          const box = (await undo.boundingBox())!;
          await press(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
          await expect(page.locator('button[data-act="seen"]').filter({ visible: true })).toHaveCount(1);
          expect(sent.filter((s) => s.startsWith("PUT"))).toEqual(["PUT items/it_queued/signal seen"]);
          expect(sent.length).toBeGreaterThan(1);
        });
      }

      test(`on a phone, on the daily digest's page, "Not interested" pressed twice 100 ms apart on the first card: the card that came to that place is not marked`, async ({ page, request }) => {
        const sent = await open(page, request, 390, "/digest");
        const at = await middleOf(page, "not_interested");
        await press(page, at);
        await page.waitForTimeout(100);
        await press(page, at);
        await page.waitForTimeout(1200);
        expect(sent).toEqual(["PUT items/d1_w1/signal not_interested"]);
      });
    });
  }

  test(`390 wide, on the item's page of the queue, "Seen" pressed with the pointer and "Not interested" pressed with the Enter key at once: the key counts`, async ({ page, request }) => {
    const sent = await open(page, request, 390, QUEUE);
    const at = await middleOf(page, "seen");
    await page.mouse.click(at.x, at.y);
    await page.locator('button[data-act="not_interested"]').filter({ visible: true }).first().focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => sent).toEqual(["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"]);
    await expect(said(page)).toHaveText(NOT);
  });

  // Ticket 834 (the review of ticket 824): the three things the cases above did not hold. The half second at both
  // its ends; the place, which is the box the pressed mark had and nothing wider; and the same mark of the same item,
  // which is pressed as before.
  /** When the page saw each press, on the presses' own clock: a held press is seen here too, before it is held. */
  const watchPresses = (page: Page) => page.evaluate(() => void window.addEventListener("click", (ev) => void ((window as unknown as { presses: number[] }).presses ??= []).push(ev.timeStamp), true));
  const presses = (page: Page) => page.evaluate(() => (window as unknown as { presses?: number[] }).presses ?? []);
  /** Waits until `ms` have gone since the page saw the last press, less what a press takes to arrive. */
  const until = async (page: Page, ms: number) => {
    const left = await page.evaluate((ms) => ms - (performance.now() - ((window as unknown as { presses: number[] }).presses.at(-1) ?? 0)), ms);
    if (left > 0) await page.waitForTimeout(left);
  };
  for (const end of [
    { name: "between 400 and 500 ms after it: the second press does nothing", aim: 430, from: 400, to: 500, sent: ["PUT items/it_queued/signal seen"] },
    { name: "between 500 and 600 ms after it: the second press counts", aim: 530, from: 500, to: 600, sent: ["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"] },
  ]) {
    test(`390 wide, on the item's page of the queue, "Seen" pressed and the same place pressed again ${end.name}`, async ({ page, request }) => {
      // The time between the two presses is read from the page, and the case is one where it fell where it was
      // aimed: a machine that was slow for a moment gives another try, and three of them are a failure.
      for (let tries = 0; ; tries++) {
        const sent = await open(page, request, 390, QUEUE);
        await watchPresses(page);
        const at = await middleOf(page, "seen");
        await page.mouse.click(at.x, at.y);
        await until(page, end.aim);
        await page.mouse.click(at.x, at.y);
        const seen = await presses(page);
        expect(seen).toHaveLength(2);
        const apart = seen[1] - seen[0];
        if (apart <= end.from || apart >= end.to) {
          expect(tries, `the presses were ${Math.round(apart)} ms apart three times over, not between ${end.from} and ${end.to}`).toBeLessThan(2);
          continue;
        }
        await page.waitForTimeout(1200);
        expect(sent).toEqual(end.sent);
        return;
      }
    });
  }

  test(`390 wide, on the item's page of the queue, "Seen" pressed and at once "Not interested" pressed at its end that is outside the box "Seen" had: the second press counts`, async ({ page, request }) => {
    const sent = await open(page, request, 390, QUEUE);
    const at = await middleOf(page, "seen");
    const had = (await page.locator('button[data-act="seen"]').filter({ visible: true }).first().boundingBox())!;
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(100);
    // "Not interested" is over the place of "Seen" now, and wider than it: one of its ends is not that place.
    const other = (await page.locator('button[data-act="not_interested"]').filter({ visible: true }).first().boundingBox())!;
    const inHad = (x: number, y: number) => x >= had.x && x <= had.x + had.width && y >= had.y && y <= had.y + had.height;
    const there = [other.x + 12, other.x + other.width - 12].map((x) => ({ x, y: other.y + other.height / 2 })).find((p) => !inHad(p.x, p.y))!;
    expect(there, `"Not interested" at ${JSON.stringify(other)} has an end outside the box "Seen" had, ${JSON.stringify(had)}`).toBeTruthy();
    expect(await under(page, at)).toBe("not_interested");
    expect(await under(page, there)).toBe("not_interested");
    await page.mouse.click(there.x, there.y);
    await expect.poll(() => sent).toEqual(["PUT items/it_queued/signal seen", "PUT items/it_queued/signal not_interested"]);
    await expect(said(page)).toHaveText(NOT);
  });

  test(`390 wide, on the page of the item itself, "Deep dive" pressed twice 100 ms apart: the second press is on the same mark of the same item, which says "In the deep-dive queue" now, and opens the item's entry of the queue`, async ({ page, request }) => {
    const sent = await open(page, request, 390, "/item/it_worth");
    const at = await middleOf(page, "deep_dive");
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(100);
    // The button has become the link to the entry, in the same place: the same mark of the same item.
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("a[data-act='deep_dive'][data-queued]")?.getAttribute("href") ?? null, at)).toBe("/notes/queue?read=it_worth");
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => here(page)).toBe("/notes/queue?read=it_worth");
    expect(sent.filter((s) => s.includes("signal"))).toEqual([]);
  });

  // Beside a list the column turns to the next item, and the same mark of that item is where the hand is.
  const BESIDE = [
    { name: "beside the queue, \"Seen\"", start: QUEUE, act: "seen", sent: ["PUT items/it_queued/signal seen"] },
    { name: "beside Today's list, \"Seen\"", start: "/?item=it_worth", act: "seen", sent: ["PUT items/it_worth/signal seen"] },
    { name: "beside Today's list, \"Not interested\"", start: "/?item=it_worth", act: "not_interested", sent: ["PUT items/it_worth/signal not_interested"] },
    { name: "beside the daily digest's rows, \"Seen\"", start: "/digest?item=d1_w2", act: "seen", sent: ["PUT items/d1_w2/signal seen"] },
    { name: "on the item's own page, \"Seen\"", start: "/item/it_worth", act: "seen", sent: ["PUT items/it_worth/signal seen"] },
  ];
  for (const cell of BESIDE) {
    test(`1280 wide, ${cell.name} pressed twice with the pointer 100 ms apart: that item is marked, once, and no other`, async ({ page, request }) => {
      const sent = await open(page, request, 1280, cell.start);
      const at = await middleOf(page, cell.act);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(100);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(1200);
      expect(sent).toEqual(cell.sent);
    });
  }
});

// web#832 (user experience, on ticket 824 after it went live; measured by the review there). The half second holds
// more than another mark. A mark pressed in the layer that slid in, or in the card that came up on a phone, closes
// the layer or the card, and the second press of a hand that pressed twice fell on what lay under it: a card of the
// list, which opened another item; the "+" of the bar at the foot; bare ground, which took the keyboard from the
// title it had just been given. So within the half second a press where the pressed mark was does nothing, whatever
// is there now, and moves the keyboard nowhere: all but the same mark of the same item and the sentence's "Undo".
// After the half second the press counts; the keyboard is not held.
test.describe("web#832: within the half second a second press where the mark was presses nothing that came there, and the keyboard stays", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop" && info.project.name !== "webkit-desktop", "the widths are set here"));
  const MIN = 60_000;
  const EIGHT = Array.from({ length: 8 }, (_, i) => ({ id: `v_${i + 1}`, title: `第 ${i + 1} 条`, url: `https://n${i + 1}.example/${i + 1}`, age_ms: (i + 2) * MIN, analysis: { verdict: "good_to_know", summary: `第 ${i + 1} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] } }));
  type Cell = { name: string; width: number; start: string; open: string; act: string; item: string; front: string; seed: boolean };
  const CELLS: Cell[] = [
    { name: "800 wide, in the layer that slid in over Today, \"Seen\"", width: 800, start: "/", open: '[data-open="/item/v_1"]', act: "seen", item: "v_1", front: "今天", seed: true },
    { name: "800 wide, in the layer that slid in over Today, \"Not interested\"", width: 800, start: "/", open: '[data-open="/item/v_1"]', act: "not_interested", item: "v_1", front: "今天", seed: true },
    { name: "900 wide, in the layer that slid in over Today, \"Seen\"", width: 900, start: "/", open: '[data-open="/item/v_1"]', act: "seen", item: "v_1", front: "今天", seed: true },
    { name: "on a phone, in the card that came up from a card of Today, \"Seen\"", width: 390, start: "/", open: '[data-open="/item/v_1"]', act: "seen", item: "v_1", front: "今天", seed: true },
    { name: "900 wide, in the layer that slid in over the daily digest, \"Not interested\", where the second press is on bare ground", width: 900, start: "/digest", open: "a.drow[data-item]", act: "not_interested", item: "", front: "每日摘要", seed: false },
  ];
  /** The item is open in its layer or card; what the page sends from then on, and the middle of the mark. */
  const there = async (page: Page, request: APIRequestContext, cell: Cell) => {
    // The fake's clock at noon where the seeded user lives (web#887). What lies under the hand once the layer has
    // closed depends on Today's line above the cards, and the fake answers another reason for "no digest yet" from
    // 21:00 there: on the real clock the case that presses the card under the hand was red from 21:00 to 24:00 in
    // Shanghai, every day. The page's own clock is left alone: the half second is counted on it.
    await reset(request, { now: NOON });
    if (cell.seed) expect((await request.post("/__test/today-items", { data: { items: EIGHT } })).ok()).toBe(true);
    await page.setViewportSize({ width: cell.width, height: 860 });
    await signIn(page, cell.start);
    await page.waitForLoadState("networkidle");
    await page.locator(cell.open).filter({ visible: true }).first().click();
    const button = page.locator(`button[data-act="${cell.act}"]`).filter({ visible: true }).first();
    await expect(button).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET") return;
      const signal = (r.postDataJSON() as { signal?: string } | null)?.signal;
      sent.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/v1\//, "")}${signal ? ` ${signal}` : ""}`);
    });
    const box = (await button.boundingBox())!;
    return { sent, at: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, opened: await here(page) };
  };
  /** What has the keyboard, and what is in front: the address, and whether an item is open in a layer or a card. */
  const now = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return {
        keyboard: !a || a === document.body ? "body" : `${a.tagName.toLowerCase()} ${(a.textContent ?? "").trim().slice(0, 12)}`,
        at: location.pathname + location.search,
        open: document.querySelectorAll('[data-testid="slide"] [data-open-item], .sheet [data-open-item], [data-open-item]').length,
        says: [...document.querySelectorAll<HTMLElement>(".said")].filter((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed").map((el) => (el.textContent ?? "").trim()).join(" | "),
      };
    });
  /** What lies where the mark was, now that the layer or the card has closed. */
  const lies = (page: Page, at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const control = el?.closest<HTMLElement>("[data-open], [data-act], button, a");
      return control ? (control.dataset.open ?? control.dataset.act ?? (control.getAttribute("aria-label") || (control.textContent ?? "").trim().slice(0, 12))) : "bare ground";
    }, at);

  for (const how of ["the pointer", "a finger"]) {
    test.describe(`with ${how}`, () => {
      test.use({ hasTouch: how === "a finger" });
      const press = (page: Page, at: { x: number; y: number }) => (how === "a finger" ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      for (const cell of CELLS) {
        test(`${cell.name} pressed twice 100 ms apart: the item is marked once, nothing that came under the hand is pressed, and the keyboard is where the first press left it`, async ({ page, request }) => {
          const { sent, at } = await there(page, request, cell);
          await press(page, at);
          await page.waitForTimeout(100);
          const under = await lies(page, at);
          await press(page, at);
          await page.waitForTimeout(1200);
          const after = await now(page);
          test.info().annotations.push({ type: "the second press", description: `${cell.name}, ${how}: on ${under}; after it ${JSON.stringify(after)}; sent ${JSON.stringify(sent)}` });
          // One mark, of the item that was open, and nothing else asked of the core.
          expect(sent).toHaveLength(1);
          expect(sent[0]).toMatch(new RegExp(`^PUT items/${cell.item || "[^/]+"}/signal ${cell.act}$`));
          // The layer or the card has closed and no other item has opened: the list's page is in front at its address.
          expect(after.at).toBe(cell.start);
          expect(after.open).toBe(0);
          // The keyboard is on the title of the page in front, where the first press left it (web#808), not on <body>.
          expect(after.keyboard).toBe(`h1 ${cell.front}`);
          // The sentence is the first press's.
          expect(after.says).toContain(cell.act === "seen" ? "标了看过了" : "标了不感兴趣");
        });
      }

      test(`${CELLS[2].name} pressed, and the same place pressed again after more than half a second: the card that lies there opens`, async ({ page, request }) => {
        const { sent, at } = await there(page, request, CELLS[2]);
        await press(page, at);
        await page.waitForTimeout(700);
        const under = await lies(page, at);
        expect(under).toMatch(/^\/item\/v_\d$/);
        await press(page, at);
        await expect.poll(() => here(page)).toBe(under);
        expect(sent).toEqual(["PUT items/v_1/signal seen"]);
      });
    });
  }
  test.describe("with something in the clipboard", () => {
    // WebKit does not know these two permissions, and a context asked for them is not made at all.
    test.use({ permissions: async ({ browserName }, use) => use(browserName === "chromium" ? ["clipboard-read", "clipboard-write"] : []) });
    test(`${CELLS[1].name} pressed twice with the pointer 100 ms apart, where the "+" of the bar lies under the hand and a link is in the clipboard: nothing is saved`, async ({ page, request, browserName }) => {
      test.skip(browserName !== "chromium", "only Chromium lets a case put something in the clipboard and read it");
      const { sent, at } = await there(page, request, CELLS[1]);
      await page.evaluate(() => navigator.clipboard.writeText("https://clip.example/from-the-clipboard"));
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(100);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(2000);
      expect(sent).toEqual(["PUT items/v_1/signal not_interested"]);
      const after = await now(page);
      expect(after.says).toContain("标了不感兴趣");
      expect(after.keyboard).toBe("h1 今天");
    });
  });
});

// web#847 (the user experience, on ticket 832). On a phone the line that says the item's state comes where the
// marks were, and its "Undo" lies inside the box "Not interested" had: a finger that tapped that mark twice took
// it back with the second tap, and the person thought the item was marked. Within the half second a press in the
// box the mark had does nothing there either, and moves the keyboard nowhere. After it "Undo" is pressed as
// before; the sentence's "Undo" is pressed at once as before; a key is not held.
test.describe("web#847: within the half second a second press where the mark was does not press the state line's Undo that came there", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the widths are set here"));
  const MIN = 60_000;
  const THREE = Array.from({ length: 3 }, (_, i) => ({ id: `v_${i + 1}`, title: `第 ${i + 1} 条`, url: `https://n${i + 1}.example/${i + 1}`, age_ms: (i + 2) * MIN, analysis: { verdict: "good_to_know", summary: `第 ${i + 1} 条的概述。`, key_fact: "文本，共47词。", points: ["要点一。"] } }));
  type Act = "seen" | "not_interested";
  /** 390 wide, the item open on its own page or in the card that came up from Today's card; what is sent from then on, and the mark's box. */
  const there = async (page: Page, request: APIRequestContext, where: "page" | "card", act: Act) => {
    await reset(request, { now: NOON });
    expect((await request.post("/__test/today-items", { data: { items: THREE } })).ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 860 });
    await signIn(page, where === "page" ? "/item/v_1" : "/");
    await page.waitForLoadState("networkidle");
    if (where === "card") await page.locator('[data-open="/item/v_1"]').filter({ visible: true }).first().click();
    const button = page.locator(`button[data-act="${act}"]`).filter({ visible: true }).first();
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET") return;
      const signal = (r.postDataJSON() as { signal?: string } | null)?.signal;
      sent.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/v1\//, "")}${signal ? ` ${signal}` : ""}`);
    });
    return { sent, box: (await button.boundingBox())! };
  };
  /** What a press at that point would press now. */
  const lies = (page: Page, at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const control = el?.closest<HTMLElement>("[data-open], [data-act], button, a");
      if (!control) return "bare ground";
      return control.closest('[data-testid="item-state"]') ? `the state line's ${(control.textContent ?? "").trim()}` : (control.dataset.open ?? control.dataset.act ?? (control.textContent ?? "").trim().slice(0, 12));
    }, at);
  const keyboard = (page: Page) =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return !a || a === document.body ? "body" : `${a.tagName.toLowerCase()} ${(a.textContent ?? "").trim().slice(0, 12)}`;
    });
  const state = (page: Page) => page.getByTestId("item-state").filter({ visible: true });
  const WORD = { seen: "看过了", not_interested: "不感兴趣" };
  /**
   * Where the hand is, inside the mark's box. "Not interested": 10 px from its right end, where the state line's
   * "Undo" comes (the mark is 73 to 163 across, "Undo" 144 to 172). "Seen": its middle; the "Undo" of its line
   * does not reach into its box (130 to 158, the mark 171 to 247), and the other mark comes there.
   */
  const hand = (act: Act, box: { x: number; y: number; width: number; height: number }) => ({ x: act === "seen" ? box.x + box.width / 2 : box.x + box.width - 10, y: box.y + box.height / 2 });

  for (const how of ["the pointer", "a finger"]) {
    test.describe(`with ${how}`, () => {
      test.use({ hasTouch: how === "a finger" });
      const press = (page: Page, at: { x: number; y: number }) => (how === "a finger" ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      for (const act of ["seen", "not_interested"] as const) {
        for (const gap of [100, 300]) {
          test(`390 wide, on the page of the item itself, "${WORD[act]}" pressed twice ${gap} ms apart: the item stays marked, the core is told once, and the keyboard is where the first press left it`, async ({ page, request }) => {
            const { sent, box } = await there(page, request, "page", act);
            const at = hand(act, box);
            await press(page, at);
            await page.waitForTimeout(gap);
            const under = await lies(page, at);
            const before = await keyboard(page);
            // The case holds only while that has come to where the hand is.
            expect(under).toBe(act === "seen" ? "not_interested" : "the state line's 撤销");
            await press(page, at);
            await page.waitForTimeout(1200);
            test.info().annotations.push({ type: "the second press", description: `item's page, ${act}, ${gap} ms, ${how}: on ${under}; sent ${JSON.stringify(sent)}; keyboard ${before} then ${await keyboard(page)}` });
            expect(sent).toEqual([`PUT items/v_1/signal ${act}`]);
            await expect(state(page)).toContainText(WORD[act]);
            await expect(page.locator(`button[data-act="${act}"]`).filter({ visible: true })).toHaveCount(0);
            expect(await keyboard(page)).toBe(before);
            // On the item's title (web#816).
            expect(before).toMatch(/^h1 .*第 1 条$/);
          });

          test(`on a phone, in the card that came up from a card of Today, "${WORD[act]}" pressed twice ${gap} ms apart: the item stays marked, the core is told once, and no other item opens`, async ({ page, request }) => {
            const { sent, box } = await there(page, request, "card", act);
            const at = hand(act, box);
            await press(page, at);
            await page.waitForTimeout(gap);
            const under = await lies(page, at);
            await press(page, at);
            await page.waitForTimeout(1200);
            test.info().annotations.push({ type: "the second press", description: `phone's card, ${act}, ${gap} ms, ${how}: on ${under}; sent ${JSON.stringify(sent)}` });
            expect(sent).toEqual([`PUT items/v_1/signal ${act}`]);
            expect(await here(page)).toBe("/");
            await expect(page.locator("[data-open-item]")).toHaveCount(0);
          });
        }
      }

      test(`390 wide, on the page of the item itself, "不感兴趣" pressed and the state line's "Undo" that came there pressed after 700 ms: the mark is taken back`, async ({ page, request }) => {
        const { sent, box } = await there(page, request, "page", "not_interested");
        const at = hand("not_interested", box);
        await press(page, at);
        await page.waitForTimeout(700);
        expect(await lies(page, at)).toBe("the state line's 撤销");
        await press(page, at);
        await expect(page.locator('button[data-act="not_interested"]').filter({ visible: true })).toHaveCount(1);
        expect(sent.filter((s) => s.startsWith("PUT"))).toEqual(["PUT items/v_1/signal not_interested"]);
        expect(sent).toHaveLength(2);
      });
    });
  }

  test(`390 wide, on the page of the item itself, "不感兴趣" pressed with the pointer and the state line's "Undo" pressed with the Enter key at once: the key counts`, async ({ page, request }) => {
    const { sent, box } = await there(page, request, "page", "not_interested");
    await page.mouse.click(box.x + box.width - 10, box.y + box.height / 2);
    const undo = state(page).getByRole("button", { name: "撤销" });
    await expect(undo).toBeVisible();
    await undo.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('button[data-act="not_interested"]').filter({ visible: true })).toHaveCount(1);
    expect(sent).toHaveLength(2);
  });

  // web#858 (the review, on ticket 847's change). The state line's "Undo" comes into the mark's box in more places
  // than the one above, with an item that is in the deep-dive queue: beside the queue 800 wide the whole "Undo" is
  // inside "Not interested" (325 to 353, the mark 256 to 370), and 390 wide on the item's own page it lies over
  // the left 15 px of "Seen" (130 to 158, the mark 143 to 219). One case each, the fake's own item in the queue.
  const TWO_MORE = [
    { width: 800, where: "on the page of the item beside the queue", start: "/notes/queue?item=it_queued&from=read", act: "not_interested", from: (box: { x: number; width: number }) => box.x + 83 },
    { width: 390, where: "on the page of the item itself, in the queue", start: "/item/it_queued", act: "seen", from: (box: { x: number; width: number }) => box.x + 7 },
  ] as const;
  for (const { width, where, start, act, from } of TWO_MORE) {
    test(`${width} wide, ${where}, "${WORD[act]}" pressed twice 100 ms apart with the pointer: the item stays marked and the core is told once`, async ({ page, request }) => {
      await reset(request, { now: NOON });
      await page.setViewportSize({ width, height: 860 });
      await signIn(page, start);
      await page.waitForLoadState("networkidle");
      const button = page.locator(`button[data-act="${act}"]`).filter({ visible: true }).first();
      await expect(button).toBeVisible();
      await button.scrollIntoViewIfNeeded();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(400);
      const sent: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "GET") return;
        const signal = (r.postDataJSON() as { signal?: string } | null)?.signal;
        sent.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/v1\//, "")}${signal ? ` ${signal}` : ""}`);
      });
      const box = (await button.boundingBox())!;
      const at = { x: from(box), y: box.y + box.height / 2 };
      expect(await lies(page, at)).toBe(act);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(100);
      const under = await lies(page, at);
      // The case holds only while the state line's "Undo" has come to where the hand is.
      expect(under).toBe("the state line's 撤销");
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(1200);
      test.info().annotations.push({ type: "the second press", description: `${where}, ${width}, ${act}: on ${under}; sent ${JSON.stringify(sent)}` });
      expect(sent).toEqual([`PUT items/it_queued/signal ${act}`]);
      await expect(state(page)).toContainText(WORD[act]);
      await expect(page.locator(`button[data-act="${act}"]`).filter({ visible: true })).toHaveCount(0);
    });
  }
});
