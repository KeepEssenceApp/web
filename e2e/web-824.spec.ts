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
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");

const here = (page: Page) => page.evaluate(() => location.pathname + location.search);

test.describe("web#824: a mark pressed twice with the pointer or a finger marks one item once, as the first press said", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "the widths are set here"));
  const QUEUE = "/notes/queue?item=it_queued&from=read";
  const SEEN = "标了看过了。撤销";
  const NOT = "标了不感兴趣。撤销";
  /** Opens `start` at `width`, and tells what the page sends from then on: "PUT items/it_queued/signal seen". */
  const open = async (page: Page, request: APIRequestContext, width: number, start: string) => {
    await reset(request);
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
