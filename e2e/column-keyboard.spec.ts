// The keyboard in the column beside a list, when the item the column holds cannot be read again (web#774, web#788).
//
// Not every press in the column turns it. A mark beside the queue, the way out of the queue and the undoing of a
// mark beside any list leave the column on the item, which is read again where it stands. When that read fails the
// column holds one sentence, and the control that had the keyboard is gone with the item, or lost the keyboard at
// the press, when the buttons were put in another order. The keyboard is then to be on the block of that sentence
// (no stop of Tab, no ring), not on `<body>`; on the item's title when the item is read after all and the person
// has not moved; and where the person put it when they did.
//
// These cases run in Chromium and in WebKit (the project `webkit-desktop`, 1280 wide, of playwright.config.ts): a
// control that is taken off the page or moved while it has the keyboard says so in Chromium (`focusout`) and says
// nothing in WebKit, and what was built on its saying so held in the one and not in the other. Playwright's WebKit
// on Linux is not Safari on a Mac: there a button that is pressed with the pointer does not take the keyboard at
// all, and none of this was seen there.
//
// The read fails in the stand-in of the core itself (`/__test/fail-next`, every such read until it is ended): a
// read that goes through the app's service worker is not one that `page.route` answers in WebKit.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and hooks");

const here = (page: Page) => page.evaluate(() => location.pathname + location.search);
const panel = (page: Page) => page.getByTestId("panel");
const failedBox = (page: Page) => panel(page).locator("[data-read-failed]");
const keyboard = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return { on: "body" };
    const style = getComputedStyle(a);
    return { on: a.tagName.toLowerCase(), column: !!a.closest('[data-testid="panel"]'), tab: a.tabIndex, ring: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" };
  });
const readAgain = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));
const hook = async (request: APIRequestContext, path: string, data: Record<string, unknown>) => expect((await request.post(path, { data })).ok()).toBe(true);

type Place = { where: string; was: string; url: string; id: string; prep: "" | "queue" | "seen"; line: string };
const QUEUE: Place = { where: "the queue", was: "in the queue", url: "/notes/queue?item=it_queued&from=read", id: "it_queued", prep: "", line: "li.queue-item a.tcard" };
const TODAY: Place = { where: "Today's list", was: "in the queue", url: "/?item=it_queued", id: "it_queued", prep: "", line: '[data-testid="split-list"] a.tcard' };
const TODAY_SEEN: Place = { where: "Today's list", was: "marked seen", url: "/?item=it_worth", id: "it_worth", prep: "seen", line: '[data-testid="split-list"] a.tcard' };
const DIGEST: Place = { where: "a daily digest's rows", was: "in the queue", url: "/digest?item=d1_w1", id: "d1_w1", prep: "queue", line: "a.drow[data-item]" };
const DIGEST_SEEN: Place = { where: "a daily digest's rows", was: "marked seen", url: "/digest?item=d1_w2", id: "d1_w2", prep: "seen", line: "a.drow[data-item]" };

test.beforeEach(async ({ page, request }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "the column beside a list is there on a wide screen");
  await reset(request);
});

/** The item is open in the column, as it `was`. */
const open = async (page: Page, { url, id, prep }: Place) => {
  await signIn(page, url);
  if (prep) {
    const status = await page.evaluate(async ([prep, id]) => {
      const headers = { authorization: `Bearer ${localStorage.getItem("ke.credential")}`, "content-type": "application/json" };
      return prep === "queue" ? (await fetch(`/v1/deep-read-queue/${id}`, { method: "PUT", headers })).status : (await fetch(`/v1/items/${id}/signal`, { method: "PUT", headers, body: JSON.stringify({ signal: "seen" }) })).status;
    }, [prep, id] as const);
    expect(status).toBeLessThan(300);
    await page.goto(url);
  }
  await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toHaveCount(1);
  await page.waitForLoadState("networkidle");
};
/** From here on the item cannot be read; `late`: and every answer of the core comes that much later. */
const fails = async (request: APIRequestContext, id: string, late = 0) => {
  await hook(request, "/__test/fail-next", { method: "GET", path: `^/v1/items/${id}$`, always: true });
  if (late) await hook(request, "/__test/delay", { ms: late });
};
/** And from here on it can be read again. */
const mends = async (request: APIRequestContext) => {
  await hook(request, "/__test/fail-next", { method: "none", path: "^$" });
  await hook(request, "/__test/delay", { ms: 0 });
};
/** The one control of the line that says how the item stands: out of the queue, or the mark undone. It does not turn the column. */
const stateControl = (page: Page) => panel(page).getByTestId("item-state").locator("button");
const mark = (page: Page, act: string) => panel(page).locator(`[data-act="${act}"]`);
/** The keyboard is on the block that holds the column's one sentence: in the column, no stop of Tab, no ring; and the column was not turned. */
const onTheSentence = async (page: Page, url: string) => {
  await expect(failedBox(page)).toBeFocused();
  expect(((await failedBox(page).textContent()) ?? "").trim()).not.toBe("");
  expect(await keyboard(page)).toEqual({ on: "div", column: true, tab: -1, ring: false });
  await expect(panel(page).locator("h1")).toHaveCount(0);
  expect(await here(page)).toBe(url);
};

test.describe("beside the queue, an item that cannot be read again after a press that leaves the column on it", () => {
  for (const act of ["seen", "not_interested"]) {
    test(`${act} pressed with the pointer beside the queue and the item cannot be read again: the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await open(page, QUEUE);
      await fails(request, QUEUE.id);
      await mark(page, act).click();
      await onTheSentence(page, QUEUE.url);
    });
  }

  for (const [act, key] of [["seen", "Enter"], ["not_interested", "Space"]]) {
    test(`${act} pressed with the ${key} key beside the queue and the item cannot be read again: the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await open(page, QUEUE);
      await mark(page, act).focus();
      await fails(request, QUEUE.id);
      await page.keyboard.press(key);
      await onTheSentence(page, QUEUE.url);
    });
  }

  test("the way out of the queue pressed on the item's state line beside the queue and the item cannot be read again: the keyboard is on the sentence that says so", async ({ page, request }) => {
    await open(page, QUEUE);
    await fails(request, QUEUE.id);
    await stateControl(page).click();
    await onTheSentence(page, QUEUE.url);
  });

  for (const act of ["seen", "not_interested"]) {
    test(`${act} pressed beside the queue, the failure comes late and the person has pressed on words that take no keyboard meanwhile: the keyboard is on nothing still, as they left it`, async ({ page, request }) => {
      await open(page, QUEUE);
      await fails(request, QUEUE.id, 800);
      await mark(page, act).click();
      // The heading over the queue is words only: a press there gives the keyboard to nothing.
      await page.getByTestId("queue-page").getByRole("heading").first().click();
      expect(await keyboard(page)).toEqual({ on: "body" });
      await expect(failedBox(page)).toHaveCount(1);
      await expect(panel(page).locator("h1")).toHaveCount(0);
      expect(await keyboard(page)).toEqual({ on: "body" });
    });
  }

  test("not_interested pressed beside the queue, the failure comes late and the person has put the keyboard on a card of the queue meanwhile: it is on that card still", async ({ page, request }) => {
    await open(page, QUEUE);
    await fails(request, QUEUE.id, 800);
    await mark(page, "not_interested").click();
    const card = page.locator(QUEUE.line).first();
    await card.focus();
    await expect(failedBox(page)).toHaveCount(1);
    await expect(card).toBeFocused();
  });
});

test.describe("beside Today's list and beside a daily digest's rows, an item that cannot be read again after the control of its state line", () => {
  for (const place of [TODAY, TODAY_SEEN, DIGEST, DIGEST_SEEN]) {
    test(`beside ${place.where} an item ${place.was}, the control of its state line pressed and the item cannot be read again: the keyboard is on the sentence that says so, and the column is not turned`, async ({ page, request }) => {
      await open(page, place);
      await fails(request, place.id);
      await stateControl(page).click();
      await onTheSentence(page, place.url);
    });
  }
});

test.describe("beside Today's list and beside a daily digest's rows, the control of the state line pressed with a key, and a failure that comes late", () => {
  for (const place of [TODAY, DIGEST]) {
    for (const key of ["Enter", "Space"]) {
      test(`beside ${place.where} the control of the state line pressed with the ${key} key and the item cannot be read again: the keyboard is on the sentence that says so, and the column is not turned`, async ({ page, request }) => {
        await open(page, place);
        await stateControl(page).focus();
        await fails(request, place.id);
        await page.keyboard.press(key);
        await onTheSentence(page, place.url);
      });
    }

    test(`beside ${place.where} the control of the state line pressed, the failure comes late and meanwhile the person has pressed on words that take no keyboard: the keyboard is on nothing still, as they left it`, async ({ page, request }) => {
      await open(page, place);
      await fails(request, place.id, 800);
      await stateControl(page).click();
      // A heading over the list is words only: a press there gives the keyboard to nothing.
      await page.locator('[data-testid="split-list"] h2').first().click();
      expect(await keyboard(page)).toEqual({ on: "body" });
      await expect(failedBox(page)).toHaveCount(1);
      await expect(panel(page).locator("h1")).toHaveCount(0);
      expect(await keyboard(page)).toEqual({ on: "body" });
      expect(await here(page)).toBe(place.url);
    });

    test(`beside ${place.where} the control of the state line pressed, the failure comes late and the person has put the keyboard on a line of the list meanwhile: it is on that line still`, async ({ page, request }) => {
      await open(page, place);
      await fails(request, place.id, 800);
      await stateControl(page).click();
      // The last line of the list: not the line of the item itself.
      const line = page.locator(place.line).last();
      await line.focus();
      await expect(failedBox(page)).toHaveCount(1);
      await expect(line).toBeFocused();
      expect(await here(page)).toBe(place.url);
    });
  }
});

test.describe("nobody presses anything: the item in the column is read again of itself", () => {
  for (const place of [QUEUE, TODAY]) {
    test(`beside ${place.where} the keyboard is on the item's title, the page reads again and the item cannot be read: the keyboard is on the sentence that says so`, async ({ page, request }) => {
      // The title has the keyboard as it gets it on the page: the item could not be read, and then was.
      await open(page, place);
      await fails(request, place.id);
      await stateControl(page).click();
      await onTheSentence(page, place.url);
      await mends(request);
      await readAgain(page);
      const title = panel(page).locator(`[data-open-item="${place.id}"] h1`);
      await expect(title).toBeFocused();
      // And now nobody presses anything: the page reads again, and the item cannot be read.
      await fails(request, place.id);
      await readAgain(page);
      await onTheSentence(page, place.url);
    });
  }

  test("beside the queue the keyboard is on a button of the item, the page reads again and the item is as it was: the keyboard is on that button still", async ({ page }) => {
    await open(page, QUEUE);
    const button = mark(page, "seen");
    await button.focus();
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${QUEUE.id}`);
    await readAgain(page);
    expect((await read).ok()).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect(button).toBeFocused();
    expect(await keyboard(page)).toMatchObject({ on: "button", column: true });
  });
});

// web#795. On a Mac a press of the pointer gives the keyboard to no button: it is on `<body>` before the press and
// after it, and the sentence did not take it. What counts is where the person's last press landed, of the pointer or
// of a key: in the column, and the keyboard on nothing when the sentence comes, the block of the sentence takes it.
// Playwright's WebKit on Linux does give the keyboard to a button that is pressed, so the Mac is stood in for here:
// a press of the pointer gives the keyboard to nothing, and what had it lets go.
test.describe("a press that lands in the column and leaves the keyboard on nothing", () => {
  const asOnAMac = (page: Page) =>
    page.evaluate(() =>
      document.addEventListener(
        "mousedown",
        (ev) => {
          ev.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        },
        true,
      ),
    );
  const scrolled = (page: Page) => page.evaluate(() => [Math.round(window.scrollY), Math.round(document.querySelector("aside.split-panel")?.scrollTop ?? 0)]);

  for (const [place, control, what] of [[QUEUE, (page: Page) => mark(page, "seen"), "seen"], [TODAY, stateControl, "the way out of the queue"]] as const) {
    test(`${what} pressed beside ${place.where} with a pointer that gives the keyboard to no button, and the item cannot be read again: the keyboard is on the sentence that says so`, async ({ page, request }) => {
      await open(page, place);
      await asOnAMac(page);
      expect(await keyboard(page)).toEqual({ on: "body" });
      await fails(request, place.id);
      const at = await scrolled(page);
      await control(page).click();
      await onTheSentence(page, place.url);
      expect(await scrolled(page)).toEqual(at);
    });
  }

  test("words of the item that take no keyboard pressed beside the queue, then the page reads again and the item cannot be read: the keyboard is on the sentence that says so", async ({ page, request }) => {
    await open(page, QUEUE);
    await asOnAMac(page);
    await panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`).click();
    expect(await keyboard(page)).toEqual({ on: "body" });
    await fails(request, QUEUE.id);
    await readAgain(page);
    await onTheSentence(page, QUEUE.url);
  });

  // And the keyboard that was put in the column with no press landing there (Tab from the list comes to it so):
  // the control that has it goes with the item, and the sentence takes it, as before.
  test("the keyboard put on a button of the item beside the queue with no press in the column, then the page reads again and the item cannot be read: the keyboard is on the sentence that says so", async ({ page, request }) => {
    await open(page, QUEUE);
    await mark(page, "seen").focus();
    await fails(request, QUEUE.id);
    await readAgain(page);
    await onTheSentence(page, QUEUE.url);
  });

  // What is not changed: nobody pressed in the column.
  for (const place of [QUEUE, TODAY]) {
    test(`nothing pressed beside ${place.where}, the keyboard on nothing, the page reads again and the item cannot be read: the keyboard is on nothing still`, async ({ page, request }) => {
      await open(page, place);
      expect(await keyboard(page)).toEqual({ on: "body" });
      await fails(request, place.id);
      await readAgain(page);
      await expect(failedBox(page)).toHaveCount(1);
      await expect(panel(page).locator("h1")).toHaveCount(0);
      expect(await keyboard(page)).toEqual({ on: "body" });
    });
  }

  // web#808 (user experience, web#795 c8171977252). The same pointer, and the item is read again as it should be:
  // the button that was pressed is there no more, and the keyboard, which the press gave to nothing, is not left on
  // `<body>`: the item's title takes it, as it does from a press that gave the keyboard to the button. One rule,
  // for a key and for a pointer: the person's last press landed in the column, the control it landed on is there
  // no more, and the keyboard is on nothing. No ring on the title, nothing turned, nothing scrolled.
  const onTheTitle = async (page: Page, { id, url }: Place, at: number[]) => {
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toBeFocused();
    expect(await keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    // And it is there still when the item has been read again.
    await page.waitForLoadState("networkidle");
    await expect(panel(page).locator(`[data-open-item="${id}"] h1`)).toBeFocused();
    expect(await here(page)).toBe(url);
    expect(await scrolled(page)).toEqual(at);
  };
  for (const act of ["not_interested", "seen"]) {
    test(`${act} pressed beside the queue with a pointer that leaves the keyboard on nothing, and the item is read again as it should be: the keyboard is on the item's title, not on <body>`, async ({ page }) => {
      await open(page, QUEUE);
      await asOnAMac(page);
      expect(await keyboard(page)).toEqual({ on: "body" });
      const at = await scrolled(page);
      await mark(page, act).click();
      await expect(mark(page, act)).toHaveCount(0);
      await onTheTitle(page, QUEUE, at);
    });
  }

  test("a mark undone beside the queue with a pointer that leaves the keyboard on nothing, and the item is read again as it should be: the keyboard is on the item's title, not on <body>", async ({ page }) => {
    await open(page, QUEUE);
    await asOnAMac(page);
    await mark(page, "not_interested").click();
    await expect(mark(page, "not_interested")).toHaveCount(0);
    // The first press ends with the keyboard on the title too, a moment after the drawing; it is taken off there, so
    // that it is on nothing before the second press, as it is for somebody who only uses the pointer.
    await expect(panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`)).toBeFocused();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await keyboard(page)).toEqual({ on: "body" });
    const at = await scrolled(page);
    await stateControl(page).click();
    await expect(mark(page, "not_interested")).toHaveCount(1);
    await onTheTitle(page, QUEUE, at);
  });

  // Beside Today's list and a digest's rows the control of the state line goes with its whole line (web#805).
  // These two and the case after them run in Chromium alone: the stand-in is the same in both browsers, and the
  // time the WebKit job may take is counted (web#795 c8171577470).
  for (const place of [TODAY_SEEN, DIGEST]) {
    test(`the control of the state line pressed beside ${place.where} on an item ${place.was}, with a pointer that leaves the keyboard on nothing, and the item is read again as it should be: the keyboard is on the item's title, not on <body>`, async ({ page, browserName }) => {
      test.skip(browserName === "webkit", "in Chromium alone: the time of the WebKit job is counted");
      await open(page, place);
      await asOnAMac(page);
      expect(await keyboard(page)).toEqual({ on: "body" });
      const at = await scrolled(page);
      await stateControl(page).click();
      await expect(panel(page).getByTestId("item-state")).toHaveCount(0);
      await onTheTitle(page, place, at);
    });
  }

  test("seen pressed beside the queue with a pointer that leaves the keyboard on nothing, the core answers late and the person presses on words outside the column meanwhile: the keyboard is on nothing when the item has been read again, as they left it", async ({ page, request, browserName }) => {
    test.skip(browserName === "webkit", "in Chromium alone: the time of the WebKit job is counted");
    await open(page, QUEUE);
    await asOnAMac(page);
    await hook(request, "/__test/delay", { ms: 800 });
    await mark(page, "seen").click();
    await expect(mark(page, "seen")).toHaveCount(0);
    // A heading over the queue is words only: the person's last press is outside the column now.
    await page.locator("h1").first().click();
    expect(await keyboard(page)).toEqual({ on: "body" });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await expect(panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`)).toHaveCount(1);
    expect(await keyboard(page)).toEqual({ on: "body" });
    expect(await here(page)).toBe(QUEUE.url);
  });
});

// web#797. The title takes the keyboard from a mark that is there no more, and from nothing else: a control that
// goes with the keyboard on it and does not change how the item stands leaves the keyboard where the browser leaves it.
test.describe("beside the queue, a control that goes with the keyboard on it and is no mark of the item", () => {
  const remove = (page: Page) => panel(page).locator("button.btn.quiet.danger");
  const question = (page: Page) => panel(page).getByRole("alertdialog");
  const title = (page: Page) => panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`);

  // web#799. The question takes the keyboard itself when it comes, on Cancel; it gives it back to the Delete that
  // asked when it goes with nothing deleted; and Tab goes round its two controls. However Delete was pressed.
  const [removes, cancels] = [(page: Page) => question(page).locator("button").first(), (page: Page) => question(page).locator("button").last()];
  for (const how of ["the Enter key", "the pointer"]) {
    const asks = async (page: Page) => {
      await open(page, QUEUE);
      if (how === "the pointer") await remove(page).click();
      else {
        await remove(page).focus();
        await page.keyboard.press("Enter");
      }
      await expect(question(page)).toHaveCount(1);
      await expect(remove(page)).toHaveCount(0);
    };
    /** The question went and nothing was deleted: the item is in the column still, and the keyboard is on the Delete that asked. */
    const backOnDelete = async (page: Page) => {
      await expect(question(page)).toHaveCount(0);
      await expect(remove(page)).toBeFocused();
      await expect(title(page)).toHaveCount(1);
      expect(await here(page)).toBe(QUEUE.url);
    };

    test(`Delete pressed with ${how} beside the queue: the title does not take the keyboard, the question that came does, on its Cancel; and one press of Tab is on its Delete`, async ({ page }) => {
      await asks(page);
      await expect(cancels(page)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(removes(page)).toBeFocused();
      await expect(title(page)).toHaveCount(1);
      expect(await here(page)).toBe(QUEUE.url);
    });

    test(`Cancel pressed in the question that Delete asks, asked with ${how} beside the queue: the title does not take the keyboard, the Delete that asked has it`, async ({ page }) => {
      await asks(page);
      if (how === "the pointer") await cancels(page).click();
      else await page.keyboard.press("Enter");
      await backOnDelete(page);
    });

    test(`Escape pressed in the question that Delete asks, asked with ${how} beside the queue: the question goes, the item stays in the column, and the Delete that asked has the keyboard`, async ({ page }) => {
      await asks(page);
      await page.keyboard.press("Escape");
      await backOnDelete(page);
    });

    test(`Tab and Shift+Tab in the question that Delete asks, asked with ${how} beside the queue: the keyboard goes round its Cancel and its Delete, and not into the page behind`, async ({ page }) => {
      await asks(page);
      for (const [key, stops] of [["Tab", [removes, cancels, removes, cancels]], ["Shift+Tab", [removes, cancels, removes, cancels]]] as const) {
        for (const stop of stops) {
          await page.keyboard.press(key);
          await expect(stop(page)).toBeFocused();
        }
      }
      await expect(question(page)).toHaveCount(1);
    });
  }

  // A choice cannot be made while the one before it is saved: it has the keyboard no more by then. Tab goes on
  // from where it was, and not from the top of the column.
  for (const [choice, next] of [["kept-for", "button.btn.quiet.danger"], ["analysed-by", '[data-testid="kept-for"]']]) {
    test(`another value chosen in ${choice} beside the queue while the core answers late: the title does not take the keyboard, and Tab goes on from there`, async ({ page, request }) => {
      await open(page, QUEUE);
      const select = panel(page).getByTestId(choice);
      const other = await select.evaluate((e: HTMLSelectElement) => [...e.options].find((o) => !o.disabled && o.value !== e.value)!.value);
      await select.focus();
      await hook(request, "/__test/delay", { ms: 800 });
      const saved = page.waitForResponse((r) => r.request().method() !== "GET" && new URL(r.url()).pathname.startsWith(`/v1/items/${QUEUE.id}`));
      await select.selectOption(other);
      await expect(select).toBeDisabled();
      expect((await saved).ok()).toBe(true);
      await expect(select).toBeEnabled();
      await expect(select).toHaveValue(other);
      expect(await keyboard(page)).toEqual({ on: "body" });
      await page.keyboard.press("Tab");
      await expect(panel(page).locator(next)).toBeFocused();
      await expect(title(page)).toHaveCount(1);
    });
  }
});

test.describe("the item is read after all", () => {
  for (const place of [QUEUE, TODAY, DIGEST]) {
    test(`beside ${place.where} the keyboard is on the sentence; the item is read after all and the person has not moved: the keyboard goes to the item's title`, async ({ page, request }) => {
      await open(page, place);
      await fails(request, place.id);
      await stateControl(page).click();
      await onTheSentence(page, place.url);
      await mends(request);
      await readAgain(page);
      await expect(panel(page).locator(`[data-open-item="${place.id}"]`)).toHaveCount(1);
      await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    });

    test(`beside ${place.where} the keyboard is on the sentence; the person puts it on a line of the list and the item is read after all: the keyboard is on that line still`, async ({ page, request }) => {
      await open(page, place);
      await fails(request, place.id);
      await stateControl(page).click();
      await onTheSentence(page, place.url);
      const line = page.locator(place.line).first();
      await line.focus();
      await expect(line).toBeFocused();
      await mends(request);
      await readAgain(page);
      await expect(panel(page).locator(`[data-open-item="${place.id}"] h1`)).toHaveCount(1);
      await expect(line).toBeFocused();
    });
  }
});

test.describe("beside the queue, a mark that is read again as it should be", () => {
  const SAID = { not_interested: "不感兴趣", seen: "看过了" } as const;
  /** The item says the mark, the button that was pressed is there no more, and the keyboard is on the item's title; the column is where it was, and as far down. */
  const onTheTitle = async (page: Page, act: keyof typeof SAID, down: number) => {
    await expect(panel(page).getByTestId("item-state")).toContainText(SAID[act]);
    await expect(mark(page, act)).toHaveCount(0);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    await expect(panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`)).toBeFocused();
    expect(await here(page)).toBe(QUEUE.url);
    expect(await scrolled(page)).toBe(down);
  };
  /** How far down the column is; and the column moved down as far as it goes, where it is longer than the screen. */
  const scrolled = (page: Page) => page.locator("aside.split-panel").evaluate((el) => Math.round(el.scrollTop));
  const down = async (page: Page) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    const at = await page.locator("aside.split-panel").evaluate((el) => ((el.scrollTop = el.scrollHeight), Math.round(el.scrollTop)));
    expect(at).toBeGreaterThan(100);
    return at;
  };

  for (const act of ["not_interested", "seen"] as const) {
    test(`${act} pressed with the pointer beside the queue and the item is read again as it should be: the keyboard is on the item's title, the button that was pressed being there no more`, async ({ page }) => {
      await open(page, QUEUE);
      const at = await down(page);
      await mark(page, act).click();
      await onTheTitle(page, act, at);
    });

    for (const key of ["Enter", "Space"]) {
      test(`${act} pressed with the ${key} key beside the queue and the item is read again as it should be: the keyboard is on the item's title, the button that was pressed being there no more`, async ({ page }) => {
        await open(page, QUEUE);
        const at = await down(page);
        await mark(page, act).focus();
        await page.keyboard.press(key);
        await onTheTitle(page, act, at);
      });
    }
  }
  // web#798. The one control of the state line undoes the mark, and is drawn anew, in the same place, as the way
  // out of the queue: a hand that goes on would press that next.
  /** The mark is undone: the item is in the queue again and has its three buttons, and the keyboard is on its title; the column is where it was, and as far down. */
  const undoneOnTheTitle = async (page: Page, down: number) => {
    await expect(mark(page, "not_interested")).toHaveCount(1);
    await expect(panel(page).getByTestId("item-state")).not.toContainText(SAID.not_interested);
    await expect(stateControl(page)).toHaveCount(1);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    await expect(panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`)).toBeFocused();
    expect(await here(page)).toBe(QUEUE.url);
    expect(await scrolled(page)).toBe(down);
  };
  for (const [how, key] of [["the pointer", ""], ["the Enter key", "Enter"], ["the Space key", "Space"]]) {
    test(`a mark undone with ${how} beside the queue and the item is read again as it should be: the keyboard is on the item's title, not on the control that is drawn where the pressed one was`, async ({ page }) => {
      await open(page, QUEUE);
      await page.setViewportSize({ width: 1280, height: 500 });
      await mark(page, "not_interested").click();
      await expect(mark(page, "not_interested")).toHaveCount(0);
      const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${QUEUE.id}`);
      if (key) await stateControl(page).focus();
      else await stateControl(page).scrollIntoViewIfNeeded();
      const at = await scrolled(page);
      if (key) await page.keyboard.press(key);
      else await stateControl(page).click();
      await undoneOnTheTitle(page, at);
      // And it is there still when the item has been read again.
      expect((await read).ok()).toBe(true);
      await page.waitForLoadState("networkidle");
      await undoneOnTheTitle(page, at);
    });
  }

  test("a mark undone beside the queue, and the person puts the keyboard on a card of the queue before the item is read again: it is on that card still", async ({ page, request }) => {
    await open(page, QUEUE);
    await mark(page, "not_interested").click();
    await expect(mark(page, "not_interested")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await hook(request, "/__test/delay", { ms: 800 });
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${QUEUE.id}`);
    await stateControl(page).click();
    const card = page.locator(QUEUE.line).last();
    await card.focus();
    expect((await read).ok()).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect(mark(page, "not_interested")).toHaveCount(1);
    await expect(card).toBeFocused();
  });
  // web#794: what was so and had nothing to hold it.
  test("the way out of the queue pressed on the item's state line beside the queue and the item is read again as it should be: the keyboard is on the item's title", async ({ page }) => {
    await open(page, QUEUE);
    const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${QUEUE.id}`);
    await stateControl(page).click();
    await expect(stateControl(page)).toHaveCount(0);
    await expect.poll(() => keyboard(page)).toEqual({ on: "h1", column: true, tab: -1, ring: false });
    expect((await read).ok()).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect(panel(page).locator(`[data-open-item="${QUEUE.id}"] h1`)).toBeFocused();
    expect(await here(page)).toBe(QUEUE.url);
  });

  for (const act of ["not_interested", "seen"] as const) {
    test(`${act} pressed beside the queue, and the person puts the keyboard on a card of the queue before the item is read again: it is on that card still`, async ({ page, request }) => {
      await open(page, QUEUE);
      await hook(request, "/__test/delay", { ms: 800 });
      const read = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/v1/items/${QUEUE.id}`);
      await mark(page, act).click();
      await expect(mark(page, act)).toHaveCount(0);
      // Not the card of the item itself: the last one of the queue.
      const card = page.locator(QUEUE.line).last();
      await card.focus();
      expect((await read).ok()).toBe(true);
      await page.waitForLoadState("networkidle");
      await expect(panel(page).getByTestId("item-state")).toContainText(SAID[act]);
      await expect(card).toBeFocused();
      expect(await here(page)).toBe(QUEUE.url);
    });
  }
});
