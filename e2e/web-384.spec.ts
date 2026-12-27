// web#384: what moves, and how (docs/motion.md; Cheney's twelve principles, through KE v2 用户体验, 2026-12-16).
// Every other file asks the browser for less motion (playwright.config.ts); this one asks for motion, and for less
// of it where it says so. What is held here: the times and curves come from the tokens; what leaves is drawn going
// by a copy that nothing can press or find, while the thing itself is off the page at once; a list's rows come in
// one after another once, on entering the page; a press gives, and counts where it always did; a card that leaves a
// list costs the list one layout; a notice that says something went wrong shakes; the mark of a wait comes late.
// How it looks is not held here: that is looked at (dev/motion-record.mjs).
// Synthetic data only: the fake core's `/__test/today-items` makes the list.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn, wide } from "./helpers";

test.skip(!FAKE, "relies on the fake's today-items hook");
test.use({ contextOptions: { reducedMotion: "no-preference" } });

const H = 3600e3;
const A = (verdict: string) => ({ verdict, summary: "编的一句概述。" });
const ITEMS = [..."abcdefghij"].map((c, n) => ({ id: `m_${c}`, title: `第 ${n + 1} 条`, url: `https://site${n}.example/x`, age_ms: (n + 0.5) * H, analysis: A(n % 3 ? "good_to_know" : "worth_deep_dive") }));

async function open(page: Page, request: APIRequestContext, path = "/") {
  await reset(request, { no_digest_reason: "not_yet_time" });
  expect((await request.post("/__test/today-items", { data: { items: ITEMS } })).ok()).toBe(true);
  await signIn(page, path);
}
const rows = (page: Page) => page.locator("ul.today-list > li.today-row");
/** The copies drawn going that are on the page now, by which way each goes. */
const going = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".leaving")].map((el) => el.dataset.leaving));
const cameIn = (page: Page, selector: string, pseudo?: string) =>
  page.locator(selector).first().evaluate((el, p) => {
    const s = getComputedStyle(el, p);
    return `${s.animationName} ${s.animationDuration} ${s.animationTimingFunction}`;
  }, pseudo);
/** A curve of the tokens, written the way the browser writes the one an element has. */
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.transitionTimingFunction = `var(${n})`;
    const curve = getComputedStyle(probe).transitionTimingFunction;
    probe.remove();
    return curve;
  }, name);

/**
 * From here on every row that is marked to come in is counted, on whatever page of the app it stands (`marked` reads
 * the count). A mark is on a row for 600ms and is then taken off: looked for once, it can be missed.
 */
const watchMarks = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { marks384: number; marksSeen384?: MutationObserver };
    w.marks384 = 0;
    if (w.marksSeen384) return;
    w.marksSeen384 = new MutationObserver((all) => {
      for (const m of all) if (m.target instanceof Element && m.target.classList.contains("enters") && !(m.oldValue ?? "").split(" ").includes("enters")) w.marks384++;
    });
    w.marksSeen384.observe(document.body, { attributes: true, attributeFilter: ["class"], attributeOldValue: true, subtree: true });
  });
const marked = (page: Page) => page.evaluate(() => (window as unknown as { marks384: number }).marks384);
const allCame = (page: Page) => expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
/**
 * From here on every copy that is drawn going is kept as it is put on the page (`copies` reads them): which way it
 * goes, and what moves in it (the animation of the copy and of what stands in it, and of the dark behind a layer).
 * The copy stands in a closed tree, which the page cannot look into: the case keeps each tree as it is made.
 */
const watchCopies = (page: Page) =>
  page.evaluate(() => {
    const kept: { how: string | undefined; moves: string[] }[] = [];
    (window as unknown as { copies384: typeof kept }).copies384 = kept;
    const trees = new WeakMap<Element, ShadowRoot>();
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
      const tree = attach.call(this, init);
      trees.set(this, tree);
      return tree;
    };
    new MutationObserver((all) => {
      for (const m of all)
        for (const host of Array.from(m.addedNodes)) {
          if (!(host instanceof HTMLElement) || !host.classList.contains("leaving")) continue;
          const copy = trees.get(host)?.querySelector<HTMLElement>("[data-leaving]");
          const moves = (copy ? [copy, ...Array.from(copy.children)] : []).flatMap((el) => [getComputedStyle(el), getComputedStyle(el, "::before")]).filter((st) => st.animationName !== "none").map((st) => `${st.animationName} ${st.animationDuration} ${st.animationTimingFunction}`);
          kept.push({ how: host.dataset.leaving, moves: [...new Set(moves)].sort() });
        }
    }).observe(document.body, { childList: true, subtree: true });
  });
const copies = (page: Page) => page.evaluate(() => (window as unknown as { copies384: { how: string | undefined; moves: string[] }[] }).copies384);

test("entering Today, its cards come in from the top down, 40ms apart and all within 500ms; once, and not for a card that comes later", async ({ page, request }) => {
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  const first = await rows(page).evaluateAll((all) => all.map((r) => ({ enters: r.classList.contains("enters"), name: getComputedStyle(r).animationName, delay: getComputedStyle(r).animationDelay, time: getComputedStyle(r).animationDuration })));
  expect(first.every((r) => r.enters && r.name === "ke-enter" && r.time === "0.26s")).toBe(true);
  // 0, 40, 80 ... and from the seventh on, all with the seventh: 240 + 260 is the 500.
  expect(first.map((r) => Math.round(parseFloat(r.delay) * 1000))).toEqual([0, 40, 80, 120, 160, 200, 240, 240, 240, 240]);
  // A card can be pressed while it comes in: nothing waits for the motion.
  await expect(rows(page).first().locator("a")).toBeEnabled();
  await expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
  // The list is read again with one more item: no card comes in a second time.
  expect((await request.post("/__test/today-items", { data: { items: [{ id: "m_new", title: "后来的一条", url: "https://new.example/x", age_ms: 1000, analysis: A("good_to_know") }, ...ITEMS] } })).ok()).toBe(true);
  // The page comes back to the front and reads its list again, where it stands: the card that is new is simply
  // there, and none of the others is marked a second time.
  await watchMarks(page);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(rows(page)).toHaveCount(11);
  await expect(rows(page).first()).toHaveAttribute("data-item", "m_new");
  expect(await marked(page)).toBe(0);
  expect(await rows(page).evaluateAll((all) => all.filter((r) => getComputedStyle(r).animationName !== "none").length)).toBe(0);
  // And drawn again for another reason (the search is opened and words are typed): the same.
  await page.getByTestId("today-search-open").click();
  await page.getByTestId("today-search").fill("第");
  await expect(rows(page)).toHaveCount(11);
  await page.getByTestId("today-search").fill("");
  expect(await marked(page)).toBe(0);
});

test("come back to from an item's page, Today's cards are simply there; come to from another entry of the row at the foot, they come in again", async ({ page, request }) => {
  test.skip(wide(page), "a phone: an item has a page of its own and Today is drawn again on the way back");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  const entering = () => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters") || getComputedStyle(r).animationName !== "none").length);
  expect(await entering()).toBe(10);
  // Into a card, on to the item's own page, and back: by the browser's way back, then by the page's own.
  await rows(page).nth(1).locator("a").click();
  await page.locator(".sheet-more").click();
  await expect(page).toHaveURL(/\/item\/m_b$/);
  await page.goBack();
  await expect(rows(page)).toHaveCount(10);
  expect(await entering()).toBe(0);
  await rows(page).nth(2).locator("a").click();
  await page.locator(".sheet-more").click();
  await expect(page).toHaveURL(/\/item\/m_c$/);
  await page.locator("a.back, [data-testid='item-back']").first().click();
  await expect(rows(page)).toHaveCount(10);
  expect(await entering()).toBe(0);
  // Another entry of the row at the foot, and Today again: entered, so they come in.
  await page.locator('nav a[href="/notes"]').first().click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator('nav a[href="/"]').first().click();
  await expect(rows(page)).toHaveCount(10);
  expect(await entering()).toBe(10);
});

// The way back above goes over a row that was pressed, and a Today that is put back by such a row lets no card come in
// whatever else is so (`backToRow`). These ways back go over no pressed row: what holds the cards still is that the
// entry is the same one (src/router.ts) and that the page asks (src/enter.ts).
test("come back to from the calendar, by the browser's way back and by the calendar's own, and from an item that no row was pressed for, Today's cards are simply there", async ({ page, request }) => {
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await allCame(page);
  await watchMarks(page);
  for (const back of [() => page.goBack(), () => page.getByTestId("calendar-back").click()]) {
    await page.locator("a.today-cal").click();
    await expect(page).toHaveURL(/\/calendar\?from=today$/);
    await expect(page.locator(".calendar-page [data-month]")).toHaveCount(1);
    await expect(rows(page)).toHaveCount(0);
    await back();
    await expect(page).toHaveURL(/\/$/);
    await expect(rows(page)).toHaveCount(10);
    expect(await marked(page)).toBe(0);
    expect(await rows(page).evaluateAll((all) => all.filter((r) => getComputedStyle(r).animationName !== "none").length)).toBe(0);
  }
  if (wide(page)) return;
  // A phone: the card's address opened by itself puts the card up over Today with no row pressed. On to the item's
  // own page, and its way back: Today is drawn again, and is the entry it was.
  await page.goto("/?item=m_b");
  await expect(page.locator(".sheet")).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  await allCame(page);
  await watchMarks(page);
  await page.locator(".sheet-more").click();
  await expect(page).toHaveURL(/\/item\/m_b$/);
  await expect(rows(page)).toHaveCount(0);
  await page.locator("a.back, [data-testid='item-back']").first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(rows(page)).toHaveCount(10);
  expect(await marked(page)).toBe(0);
  expect(await rows(page).evaluateAll((all) => all.filter((r) => getComputedStyle(r).animationName !== "none").length)).toBe(0);
});

test("with less motion asked for, no card comes in, nothing gives under a press, and a layer only fades, in 120ms", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  expect(await rows(page).evaluateAll((all) => all.map((r) => getComputedStyle(r).animationName))).toEqual(Array(10).fill("none"));
  const card = rows(page).first().locator("a");
  const b = (await card.boundingBox())!;
  await page.evaluate(() => addEventListener("click", (ev) => ev.preventDefault(), { capture: true, once: true }));
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  expect(await card.evaluate((el) => getComputedStyle(el).scale)).toBe("none");
  await page.mouse.up();
});

test("a card gives to 0.97 under a press and the “+” to 0.95, and each springs back in 160ms; the press counts as before", async ({ page, request }) => {
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  for (const [selector, to] of [["ul.today-list > li.today-row a.tcard", "0.97"], ['[data-testid="dock-plus"]', "0.95"]] as const) {
    const el = page.locator(selector).first();
    // The "+" also comes back from under a phone's bottom card, evenly, in 180ms (internal-qa#209, below): its give is the first of the two.
    const plus = to === "0.95";
    expect(await el.evaluate((e) => `${getComputedStyle(e).transitionProperty} ${getComputedStyle(e).transitionDuration}`)).toBe(plus ? "scale, opacity 0.16s, 0.18s" : "scale 0.16s");
    expect(await el.evaluate((e) => getComputedStyle(e).transitionTimingFunction)).toBe(`${await token(page, "--ke-ease-spring")}${plus ? ", linear" : ""}`);
    const b = (await el.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect.poll(() => el.evaluate((e) => getComputedStyle(e).scale)).toBe(to);
    await page.mouse.move(0, 0);
    await page.mouse.up();
  }
  // The press itself is not held up: a card pressed opens its item at once.
  await rows(page).first().locator("a").click();
  await expect(page.locator(wide(page) ? '[data-testid="split-panel"] .item-title, .split-panel .item-title' : ".sheet")).toBeVisible();
});

test("a phone's bottom card comes up in 260ms, 8px past its place at most, and nothing shows under it; while what is behind darkens; closed, it is off the page at once and a copy sinks in 180ms", async ({ page, request }) => {
  test.skip(wide(page), "a phone");
  await open(page, request);
  // Where it stands in each frame of its coming, against where it ends.
  const seen = page.evaluate(() => new Promise<{ tops: number[]; under: number[] }>((done) => {
    const tops: number[] = [];
    const under: number[] = [];
    const look = () => {
      const sheet = document.querySelector<HTMLElement>(".sheet");
      if (sheet) {
        const b = sheet.getBoundingClientRect();
        tops.push(b.top);
        // How far the card's colour goes on under its foot, less what of the screen is left under the foot.
        under.push(parseFloat(getComputedStyle(sheet).boxShadow.match(/\) 0px ([\d.]+)px 0px 0px/)?.[1] ?? "0") - (innerHeight - b.bottom));
        if (!sheet.getAnimations().some((a) => a.playState === "running") && tops.length > 2) return done({ tops, under });
      }
      requestAnimationFrame(look);
    };
    look();
  }));
  await rows(page).nth(1).locator("a").click();
  await expect(page.locator(".sheet")).toBeVisible();
  const { tops, under } = await seen;
  const rest = tops[tops.length - 1]!;
  expect(Math.min(...tops)).toBeGreaterThanOrEqual(rest - 8.01);
  // In every frame the colour reaches the screen's edge or goes past it: at rest by 8, and by 0 at the highest.
  expect(Math.min(...under)).toBeGreaterThanOrEqual(-0.01);
  expect(under[under.length - 1]).toBeCloseTo(8, 1);
  expect(await cameIn(page, ".sheet")).toBe(`ke-rise 0.26s ${await token(page, "--ke-ease-out")}`);
  // 8 px past its place at 65 % of the way, whatever the card's height; nothing of it but its place moves.
  expect(await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets))
      for (const rule of Array.from(sheet.cssRules))
        if (rule instanceof CSSKeyframesRule && rule.name === "ke-rise") return Array.from(rule.cssRules).map((k) => `${(k as CSSKeyframeRule).keyText} ${Array.from((k as CSSKeyframeRule).style).map((name) => `${name}: ${(k as CSSKeyframeRule).style.getPropertyValue(name)}`).join("; ")}`);
    return null;
  })).toEqual(["0% translate: 0px calc(100% + 16px)", "65% translate: 0px -8px; animation-timing-function: var(--ke-ease-in-out)"]);
  expect(await cameIn(page, ".scrim", "::before")).toBe("ke-fade 0.26s linear");
  await page.getByTestId("sheet-handle").click();
  // Gone in the same step: no dialog on the page, and the card under it is pressed straight away.
  expect(await page.locator(".scrim").count()).toBe(0);
  expect(await going(page)).toEqual(["layer"]);
  expect(await page.evaluate(() => { const g = document.querySelector<HTMLElement>(".leaving")!; return [g.inert, g.getAttribute("aria-hidden"), g.childElementCount, g.textContent]; })).toEqual([true, "true", 0, ""]);
  await rows(page).nth(2).locator("a").click();
  await expect(page.locator(".sheet h2")).toHaveText("第 3 条");
  await expect.poll(() => going(page)).toEqual([]);
});

/** The next thing that comes onto the page as `selector` is held where its coming starts, to be set at any moment of it (`at`). */
const hold = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    // The first one only: what comes after it comes as it does.
    const seen = new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return;
      seen.disconnect();
      el.dataset.held = String(el.getAnimations().length);
      for (const a of el.getAnimations()) a.pause();
    });
    seen.observe(document.body, { childList: true, subtree: true });
  }, selector);
/** Sets what is held at `part` of its coming (1: it has come). */
const at = (page: Page, selector: string, part: number) =>
  page.locator(selector).evaluate((el, p) => {
    for (const a of el.getAnimations()) {
      if (p >= 1) a.finish();
      else a.currentTime = p * Number(a.effect!.getComputedTiming().duration);
    }
  }, part);
/** What a press at a point lands on: the class of the thing there. */
const under = (page: Page, x: number, y: number) => page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest(".sheet, .sheet-below, .scrim, .compose, .compose-scrim")?.className.split(" ")[0] ?? null, [x, y]);

test("a phone's bottom card: a press wherever its colour is, its foot's last pixel, the colour under its foot, the screen's last pixel, the corners, at rest and at its highest, is a press on the card and closes nothing; the dark and the handle close it as before; the same with less motion", async ({ page, request }) => {
  test.skip(wide(page), "a phone");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  const sheet = page.locator(".sheet");
  const screen = page.viewportSize()!;
  // Where the card's colour is and nothing of the card's own box: in the middle and at both lower corners, which
  // are round (a press outside the curve is not on the card's box).
  const places = async () => {
    const b = (await sheet.boundingBox())!;
    const foot = b.y + b.height;
    const mid = b.x + b.width / 2;
    expect(foot).toBeLessThan(screen.height);
    return {
      b,
      on: [
        ["the foot's last pixel", mid, foot - 0.5],
        ["the middle of the colour under the foot", mid, (foot + screen.height) / 2],
        // The top of that pixel: the screen is a part of a pixel short of its whole height at this density, and half
        // a pixel lower is outside it.
        ["the screen's last pixel", mid, screen.height - 1],
        // 4 px in and 4 px up from each lower corner: outside the card's curve (28 px), inside the colour's.
        ["outside the curve of the left corner", b.x + 4, foot - 4],
        ["outside the curve of the right corner", b.x + b.width - 4, foot - 4],
        ["under the left corner", b.x + 12, (foot + screen.height) / 2],
        ["under the right corner", b.x + b.width - 12, (foot + screen.height) / 2],
      ] as [string, number, number][],
    };
  };
  const pressed = async (how: "mouse" | "finger") => {
    for (const [name, x, y] of (await places()).on) {
      expect(await under(page, x, y), name).not.toMatch(/scrim/);
      expect(await under(page, x, y), name).toBe(/pixel/.test(name) && !/screen/.test(name) ? "sheet" : "sheet-below");
      if (how === "mouse") await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
      expect(await page.locator(".scrim").count(), name).toBe(1);
      await expect(sheet, name).toBeVisible();
    }
  };
  const closes = async () => {
    // The dark above the card, and the dark beside its foot (the card stands 8 px clear of the screen's sides).
    const { b } = await places();
    const foot = b.y + b.height;
    const dark: [string, number, number][] = [
      ["above the card", b.x + b.width / 2, b.y / 2],
      ["beside the foot, above what stands under it", 3, foot - 40],
      // The card stands 8 px clear of the screen's sides, and so does what stands under its foot: beside both, down
      // to the screen's last pixel, it is dark.
      ["left of the foot's last pixel", 3, foot - 4],
      ["right of the foot's last pixel", screen.width - 3, foot - 4],
      ["left of the colour under the foot", 3, (foot + screen.height) / 2],
      ["right of the colour under the foot", screen.width - 3, (foot + screen.height) / 2],
      // The colour under the foot is round below (28 px, and it ends 8 px past the screen's edge): on the screen's
      // last pixel its first 7 px from either side are outside the curve, and dark.
      ["outside the curve under the left corner", b.x + 3, screen.height - 1],
      ["outside the curve under the right corner", b.x + b.width - 3, screen.height - 1],
    ];
    for (const [name, x, y] of dark) {
      expect(await under(page, x, y), name).toBe("scrim");
      await page.mouse.click(x, y);
      expect(await page.locator(".scrim").count(), name).toBe(0);
      await rows(page).nth(1).locator("a").click();
      await expect(sheet).toBeVisible();
      // The card has come: on its way up it passes over the places beside and under its corners.
      await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
    }
    await page.getByTestId("sheet-handle").click();
    expect(await page.locator(".scrim").count()).toBe(0);
  };

  // With motion: held at its highest (65 % of its coming, 8 px above its place), then at rest.
  await hold(page, ".sheet");
  await rows(page).nth(1).locator("a").click();
  await expect(sheet).toBeVisible();
  expect(await sheet.getAttribute("data-held")).toBe("1");
  await at(page, ".sheet", 0.65);
  const high = (await sheet.boundingBox())!;
  await pressed("mouse");
  await at(page, ".sheet", 1);
  expect((await sheet.boundingBox())!.y - high.y).toBeCloseTo(8, 1);
  await pressed("mouse");
  await pressed("finger");
  await closes();

  // With less motion: it fades in where it stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await rows(page).nth(1).locator("a").click();
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
  await pressed("mouse");
  await pressed("finger");
  await closes();
});

test("the box of the “+” on a wide screen: a press on the last pixel of any of its sides, while it grows past its size and at rest, is a press on the box and closes nothing; a press beside it closes it; the same with less motion", async ({ page, request }) => {
  test.skip(!wide(page), "a wide screen: on a phone the box is a layer at the top");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  const box = page.getByTestId("inbox-sheet");
  const pressed = async (when: string) => {
    const b = (await box.boundingBox())!;
    const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
    for (const [name, x, y] of [["foot", cx, b.y + b.height - 0.5], ["head", cx, b.y + 0.5], ["left", b.x + 0.5, cy], ["right", b.x + b.width - 0.5, cy]] as const) {
      expect(await under(page, x, y), `${when}, ${name}`).toBe("compose");
      await page.mouse.click(x, y);
      await expect(box, `${when}, ${name}`).toBeVisible();
      expect(await page.locator(".compose-scrim").count(), `${when}, ${name}`).toBe(1);
    }
    return b;
  };
  const closes = async () => {
    const b = (await box.boundingBox())!;
    expect(await under(page, b.x + b.width / 2, b.y - 6)).toBe("compose-scrim");
    await page.mouse.click(b.x + b.width / 2, b.y - 6);
    expect(await page.locator(".compose-scrim").count()).toBe(0);
  };

  await hold(page, ".compose");
  await page.getByTestId("dock-plus").click();
  await expect(box).toBeVisible();
  expect(await box.getAttribute("data-held")).toBe("1");
  // The spring takes it past its size on the way: the largest it is drawn in twenty steps of its coming.
  let largest = 0;
  let when = 0;
  for (let step = 1; step < 20; step++) {
    await at(page, ".compose", step / 20);
    const w = (await box.boundingBox())!.width;
    if (w > largest) [largest, when] = [w, step / 20];
  }
  await at(page, ".compose", when);
  const big = await pressed("at its largest");
  await at(page, ".compose", 0.1);
  await pressed("small, at the start");
  await at(page, ".compose", 1);
  const rest = await pressed("at rest");
  expect(big.width).toBeGreaterThan(rest.width);
  await closes();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("dock-plus").click();
  await expect(box).toBeVisible();
  await expect.poll(() => box.evaluate((el) => el.getAnimations().length)).toBe(0);
  await pressed("with less motion");
  await closes();
});

test("a notice comes down in 260ms; one that says something went wrong then shakes once, three times within 300ms; one that went well does not", async ({ page, request }) => {
  await open(page, request, "/assistants/rules");
  await page.locator("textarea").fill("先改一处。");
  await request.post("/__test/fail-next", { data: { method: "PATCH", path: "^/v1/settings$" } });
  await page.getByRole("button", { name: "保存" }).click();
  const bad = page.locator(".said.bad:visible");
  await expect(bad).toBeVisible();
  const moves = await bad.evaluate((el) => {
    const s = getComputedStyle(el);
    const shake = el.getAnimations().find((a) => (a as CSSAnimation).animationName === "ke-shake");
    return { names: s.animationName, times: s.animationDuration, delays: s.animationDelay, count: s.animationIterationCount, turns: (shake?.effect as KeyframeEffect).getKeyframes().filter((k) => k.transform && k.transform !== "none").length };
  });
  // At the top of the screen it comes down first; standing in the page (beside a desktop's list) it fades in first.
  const top = (await bad.getAttribute("data-at")) === "top";
  expect(moves).toEqual(top ? { names: "ke-drop-under, ke-shake", times: "0.26s, 0.26s", delays: "0s, 0.26s", count: "1, 1", turns: 3 } : { names: "ke-fade, ke-shake", times: "0.16s, 0.26s", delays: "0s, 0.16s", count: "1, 1", turns: 3 });
  // One that went well does not shake.
  await page.getByRole("button", { name: "保存" }).click();
  const fine = page.locator(".said:not(.bad):visible");
  await expect(fine).toBeVisible();
  expect(await fine.evaluate((el) => getComputedStyle(el).animationName)).toBe(top ? "ke-drop-under" : "ke-fade");
});

test("the mark of a wait is the two lines of Today's icon, a round in 1.2s, and is put up only after 400ms", async ({ page, request }) => {
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await request.post("/__test/delay", { data: { ms: 1200 } });
  await page.goto("/notes");
  const wait = page.locator("p.wait-late").first();
  await expect(wait).toBeVisible();
  expect(await wait.evaluate((el) => `${getComputedStyle(el).animationName} ${getComputedStyle(el).animationDelay} ${getComputedStyle(el).animationFillMode}`)).toBe("ke-fade 0.4s backwards");
  // Within those 400ms it is on the page (and read out as busy) but not drawn.
  expect(Number(await wait.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.05);
  const mark = wait.locator("svg.wait-mark > path");
  await expect(mark).toHaveCount(2);
  // 20 px square, over the middle of the words and clear of them.
  const [m, words] = await wait.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.lastChild!);
    return [el.querySelector("svg")!.getBoundingClientRect(), range.getBoundingClientRect()].map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height }));
  });
  expect([m!.w, m!.h]).toEqual([20, 20]);
  expect(Math.abs(m!.x + m!.w / 2 - (words!.x + words!.w / 2))).toBeLessThanOrEqual(0.5);
  expect(m!.y + m!.h).toBeLessThanOrEqual(words!.y);
  expect(await mark.evaluateAll((lines) => lines.map((l) => `${getComputedStyle(l).animationName} ${getComputedStyle(l).animationDuration} ${getComputedStyle(l).animationIterationCount}`))).toEqual(["ke-wait-line 1.2s infinite", "ke-wait-line-back 1.2s infinite"]);
  await request.post("/__test/delay", { data: { ms: 0 } });
});

test("a card that was dealt with is off the list at once and the list is laid out once: its copy fades over its place and takes no room, what is under it moves up in 260ms by translate alone; the number in “已处理” hops once", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  const under = page.locator('li.today-row[data-item="m_c"]');
  const before = await under.evaluate((r) => ({ top: r.getBoundingClientRect().top, room: r.getBoundingClientRect().top - r.previousElementSibling!.getBoundingClientRect().top }));
  // Every frame from here on: where the card under it is laid out and where it is drawn, and how high the list is.
  await page.evaluate(() => {
    const seen: { laid: number; drawn: number; list: number; copies: number }[] = [];
    (window as unknown as { seen384: typeof seen }).seen384 = seen;
    const from = performance.now();
    // Looked at once each frame is drawn (a message sent from the frame is taken after it), so that what is seen is
    // what was drawn: what is told to move is told between the frame's layout and its drawing.
    const drawn = new MessageChannel();
    drawn.port1.onmessage = () => {
      const row = document.querySelector<HTMLElement>('li.today-row[data-item="m_c"]')!;
      seen.push({ laid: row.offsetTop, drawn: row.getBoundingClientRect().top, list: document.querySelector<HTMLElement>("ul.today-list")!.offsetHeight, copies: document.querySelectorAll('.leaving[data-leaving="row"]').length });
      if (performance.now() - from < 1500) requestAnimationFrame(() => drawn.port2.postMessage(0));
    };
    requestAnimationFrame(() => drawn.port2.postMessage(0));
  });
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  // The card is off the list at once. Its copy lies over the place it had and is no part of the list's layout.
  await expect(rows(page)).toHaveCount(9);
  const copy = await page.evaluate(() => {
    const g = document.querySelector<HTMLElement>('.leaving[data-leaving="row"]');
    const s = g && getComputedStyle(g);
    return g && s && { position: s.position, height: Math.round(g.getBoundingClientRect().height), changes: `${s.transitionProperty} ${s.transitionDuration}`, inert: g.inert };
  });
  expect(copy).toEqual({ position: "absolute", height: 126, changes: "all 0s", inert: true });
  const curve = await token(page, "--ke-ease-in-out");
  await expect.poll(() => under.evaluate((r) => `${getComputedStyle(r).animationName} ${getComputedStyle(r).animationDuration} ${getComputedStyle(r).animationTimingFunction} ${r.style.getPropertyValue("--gone")}`)).toBe(`ke-move-up 0.26s ${curve} ${before.room}px`);
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 1 条");
  // The line is new on the page with its first number: that one does not hop.
  expect(await page.locator(".tfold-n").evaluate((el) => `${el.textContent} ${el.hasAttribute("data-hop")} ${getComputedStyle(el).animationName}`)).toBe("1 false none");
  await expect.poll(() => going(page)).toEqual([]);
  // Nothing is left on what moved.
  expect(await page.evaluate(() => document.querySelectorAll('.moves-up, [style*="--gone"]').length)).toBe(0);
  const frames = (await page.evaluate(() => (window as unknown as { seen384: { laid: number; drawn: number; list: number; copies: number }[] }).seen384)).filter((f) => f.copies > 0);
  expect(frames.length).toBeGreaterThan(5);
  // While the copy goes the list is not laid out again: the card under it is laid out in one place, the list has one height.
  expect([...new Set(frames.map((f) => f.laid))]).toHaveLength(1);
  expect([...new Set(frames.map((f) => f.list))]).toHaveLength(1);
  // It is drawn from where it stood, up to where it is laid out, and never back down.
  expect(Math.abs(frames[0]!.drawn - before.top)).toBeLessThanOrEqual(2);
  expect(frames.every((f, n) => n === 0 || f.drawn <= frames[n - 1]!.drawn + 0.01)).toBe(true);
  expect(await under.evaluate((r) => r.getBoundingClientRect().top)).toBeCloseTo(before.top - before.room, 1);
  // A second one: the number changes, and hops.
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 2 条");
  expect(await page.locator(".tfold-n").evaluate((el) => `${el.textContent} ${el.hasAttribute("data-hop")} ${getComputedStyle(el).animationName}`)).toBe("2 true ke-hop");
});

test("at the foot of the page, where the page gets shorter under a card that leaves, nothing on the screen jumps: what is above it and what is under it are drawn where they stood and move from there", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await rows(page).nth(8).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  const tops = () => page.evaluate(() => ["m_h", "m_j"].map((id) => document.querySelector(`li.today-row[data-item="${id}"]`)!.getBoundingClientRect().top));
  const before = await tops();
  const y = await page.evaluate(() => scrollY);
  await page.evaluate(() => {
    const seen: number[][] = [];
    (window as unknown as { foot384: number[][] }).foot384 = seen;
    const from = performance.now();
    // Looked at once each frame is drawn, as above.
    const drawn = new MessageChannel();
    drawn.port1.onmessage = () => {
      if (document.querySelector('.leaving[data-leaving="row"]')) seen.push(["m_h", "m_j"].map((id) => document.querySelector(`li.today-row[data-item="${id}"]`)!.getBoundingClientRect().top));
      if (performance.now() - from < 1500) requestAnimationFrame(() => drawn.port2.postMessage(0));
    };
    requestAnimationFrame(() => drawn.port2.postMessage(0));
  });
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(rows(page)).toHaveCount(9);
  await expect.poll(() => going(page)).toEqual([]);
  // The page did get shorter under the screen: the browser brought it down.
  expect(await page.evaluate(() => scrollY)).toBeLessThan(y);
  const frames = await page.evaluate(() => (window as unknown as { foot384: number[][] }).foot384);
  expect(frames.length).toBeGreaterThan(5);
  // The first frame without the card: the one above it and the one under it are drawn where they stood.
  expect(Math.abs(frames[0]![0]! - before[0]!)).toBeLessThanOrEqual(2);
  expect(Math.abs(frames[0]![1]! - before[1]!)).toBeLessThanOrEqual(2);
  // From there the one above comes down and the one under goes up, neither ever back.
  expect(frames.every((f, n) => n === 0 || (f[0]! >= frames[n - 1]![0]! - 0.01 && f[1]! <= frames[n - 1]![1]! + 0.01))).toBe(true);
  const after = await tops();
  expect(after[0]!).toBeGreaterThan(before[0]! + 1);
  expect(after[1]!).toBeLessThan(before[1]! - 1);
});

test("a press held at the very edge of a card, of a filled button, of the “+” still presses it: what is drawn gives, where the press counts does not", async ({ page, request }) => {
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
  /** The mouse goes down at each edge of it, is held while it gives, and is let go there: what the click lands on. */
  const edges = async (selector: string, to: string) => {
    const el = page.locator(selector).first();
    const b = (await el.boundingBox())!;
    await page.evaluate((sel) => {
      const w = window as unknown as { hit384: string | null; stop384?: (ev: Event) => void };
      if (w.stop384) removeEventListener("click", w.stop384, true);
      w.stop384 = (ev) => {
        w.hit384 = ev.target instanceof Element && ev.target.closest(sel) === document.querySelector(sel) ? "pressed" : `missed: ${(ev.target as Element).tagName}.${(ev.target as Element).className}`;
        ev.preventDefault();
        ev.stopPropagation();
      };
      addEventListener("click", w.stop384, true);
    }, selector);
    const spots: [string, number, number][] = [["left", b.x + 2, b.y + b.height / 2], ["right", b.x + b.width - 2, b.y + b.height / 2], ["top", b.x + b.width / 2, b.y + 1], ["bottom", b.x + b.width / 2, b.y + b.height - 1]];
    for (const [name, x, y] of spots) {
      await page.evaluate(() => ((window as unknown as { hit384: string | null }).hit384 = "no click"));
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect.poll(() => el.evaluate((e) => getComputedStyle(e).scale), { message: `${selector} gives, pressed at its ${name}` }).toBe(to);
      await page.waitForTimeout(120);
      await page.mouse.up();
      expect(await page.evaluate(() => (window as unknown as { hit384: string | null }).hit384), `${selector}, pressed at its ${name}`).toBe("pressed");
      await page.mouse.move(0, 0);
      await expect.poll(() => el.evaluate((e) => getComputedStyle(e).scale)).toBe("none");
    }
  };
  await edges("ul.today-list > li.today-row a.tcard", "0.97");
  await edges('[data-testid="dock-plus"]', "0.95");
  await page.goto("/assistants/rules");
  await page.locator("textarea").fill("先改一处。");
  await edges('button.btn[type="submit"]:not(.quiet)', "0.95");
});

test("when the copy of what leaves cannot be made, none is left on the page: the layer is simply gone", async ({ page, request }) => {
  test.skip(wide(page), "a phone: a card comes up for an item");
  await open(page, request);
  await rows(page).nth(1).locator("a").click();
  await expect(page.locator(".sheet")).toBeVisible();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluate(() => {
    Element.prototype.attachShadow = () => {
      throw new Error("no shadow tree here");
    };
  });
  await page.getByTestId("sheet-handle").click();
  expect(await page.locator(".scrim").count()).toBe(0);
  expect(await page.evaluate(() => document.querySelectorAll(".leaving").length)).toBe(0);
  // And the same with a copy that breaks after it is on the page: the time it is given was set first.
  await rows(page).nth(2).locator("a").click();
  await expect(page.locator(".sheet")).toBeVisible();
  await page.evaluate(() => {
    delete (Element.prototype as { attachShadow?: unknown }).attachShadow;
    Node.prototype.cloneNode = () => {
      throw new Error("no copy here");
    };
  });
  await page.getByTestId("sheet-handle").click();
  expect(await page.locator(".scrim").count()).toBe(0);
  expect(await page.evaluate(() => document.querySelectorAll(".leaving").length)).toBe(0);
  expect(errors).toEqual([]);
});

test("with words in the search, a card that was dealt with leaves and the cards the words keep are the ones shown, while its copy goes and after", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await reset(request, { no_digest_reason: "not_yet_time" });
  const KEPT = [1, 3, 5, 7];
  const items = Array.from({ length: 12 }, (_, n) => ({ id: `u_${n}`, title: KEPT.includes(n) ? `苹果的第 ${n} 条` : `别的第 ${n} 条`, url: `https://site${n}.example/x`, age_ms: (n + 0.5) * H, analysis: A("good_to_know") }));
  expect((await request.post("/__test/today-items", { data: { items } })).ok()).toBe(true);
  await signIn(page, "/");
  await expect(rows(page)).toHaveCount(12);
  await page.getByTestId("today-search-open").click();
  await page.getByTestId("today-search").fill("苹果");
  /** The cards on the list that the words do not leave out. */
  const shown = () => rows(page).evaluateAll((all) => all.filter((r) => !r.hasAttribute("data-out")).map((r) => r.getAttribute("data-item")));
  await expect.poll(shown).toEqual(["u_1", "u_3", "u_5", "u_7"]);
  await page.locator('li.today-row[data-item="u_1"] a').click();
  await page.locator('[data-act="seen"]:visible').click();
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(rows(page)).toHaveCount(11);
  // The copy is among the list's children now, where the card stood: the rows are still told apart rightly.
  expect(await page.evaluate(() => [...document.querySelector("ul.today-list")!.children].findIndex((el) => el.classList.contains("leaving")))).toBe(1);
  expect(await shown()).toEqual(["u_3", "u_5", "u_7"]);
  // What is on the screen is those three, each with room, and no other card.
  const seen = () => rows(page).evaluateAll((all) => all.filter((r) => r.getBoundingClientRect().height > 0).map((r) => r.getAttribute("data-item")));
  expect(await seen()).toEqual(["u_3", "u_5", "u_7"]);
  await expect.poll(() => going(page)).toEqual([]);
  expect(await seen()).toEqual(["u_3", "u_5", "u_7"]);
  await expect(page.locator('li.today-row[data-item="u_3"] a')).toBeVisible();
  await expect(page.locator('li.today-row[data-item="u_2"] a')).toBeHidden();
});

test("gone back to from farther than an item, Today is put back by the row that was pressed, to the pixel, and its cards do not come in", async ({ page, request }) => {
  test.skip(wide(page), "a phone: Today is taken off the page for an item");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await expect.poll(() => rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters")).length)).toBe(0);
  await page.evaluate(() => scrollTo(0, 200));
  const row = rows(page).nth(3);
  const top = () => row.evaluate((r) => r.querySelector("[data-open]")?.getBoundingClientRect().top ?? r.getBoundingClientRect().top);
  const before = await top();
  await row.locator("a").click();
  await page.locator(".sheet-more").click();
  await expect(page).toHaveURL(/\/item\/m_d$/);
  await page.locator('nav a[href="/notes"]').first().click();
  await expect(page).toHaveURL(/\/notes$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/item\/m_d$/);
  await page.goBack();
  await expect(rows(page)).toHaveCount(10);
  expect(await rows(page).evaluateAll((all) => all.filter((r) => r.classList.contains("enters") || getComputedStyle(r).animationName !== "none").length)).toBe(0);
  await expect.poll(top).toBeCloseTo(before, 0);
  await page.waitForTimeout(700);
  expect(await top()).toBeCloseTo(before, 0);
});

test("a row pressed while it gives under the finger, and one pressed while it is still coming in 8px under its place: Today is put back by where the row rests, to the pixel", async ({ page, request }) => {
  test.skip(wide(page), "a phone: Today is taken off the page for an item");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await allCame(page);
  await page.evaluate(() => scrollTo(0, 200));
  for (const how of ["gives", "comes in"] as const) {
    const row = rows(page).nth(how === "gives" ? 3 : 4);
    const card = row.locator("a.tcard");
    const top = () => card.evaluate((a) => a.getBoundingClientRect().top);
    const before = await top();
    if (how === "gives") {
      // Held until it has given all it gives, and let go there: it is drawn 3 % smaller about its middle, so its
      // top is drawn lower than it rests (a card is 126 px high: 1.9 px).
      const b = (await card.boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await expect.poll(() => card.evaluate((a) => getComputedStyle(a).scale)).toBe("0.97");
      expect(await top()).toBeGreaterThan(before + 1);
      await page.mouse.up();
    } else {
      // The row as it is at the start of its coming (the style sheet's own `.enters`, stood still there).
      await row.evaluate((r) => {
        r.style.setProperty("--i", "0");
        r.classList.add("enters");
        for (const a of r.getAnimations()) {
          a.pause();
          a.currentTime = 0;
        }
      });
      expect(await row.evaluate((r) => getComputedStyle(r).translate)).toBe("0px 8px");
      expect(await top()).toBeCloseTo(before + 8, 1);
      await card.click();
    }
    await expect(page.locator(".sheet")).toBeVisible();
    await page.locator(".sheet-more").click();
    await expect(page).toHaveURL(/\/item\/m_[de]$/);
    await page.goBack();
    await expect(rows(page)).toHaveCount(10);
    await expect.poll(top, { message: `the row that was pressed while it ${how}` }).toBeCloseTo(before, 0);
    await page.waitForTimeout(700);
    expect(await top(), `the row that was pressed while it ${how}`).toBeCloseTo(before, 0);
  }
});

test("with less motion asked for: a card that was dealt with is simply gone and nothing moves up; the copy of a bottom card and of a notice only fade out, in 120ms; a notice that says something went wrong does not shake", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // A notice that says something went wrong: it fades in, once, and that is all.
  await open(page, request, "/assistants/rules");
  await page.locator("textarea").fill("先改一处。");
  await request.post("/__test/fail-next", { data: { method: "PATCH", path: "^/v1/settings$" } });
  await page.getByRole("button", { name: "保存" }).click();
  const bad = page.locator(".said.bad:visible");
  await expect(bad).toBeVisible();
  expect(await bad.evaluate((el) => `${getComputedStyle(el).animationName} ${getComputedStyle(el).animationDuration} ${getComputedStyle(el).animationTimingFunction}`)).toBe("ke-fade 0.12s linear");
  if (wide(page)) return;
  // A phone. The bottom card closed: its copy and the dark behind it fade out; nothing sinks.
  await page.goto("/");
  await expect(rows(page)).toHaveCount(10);
  await watchCopies(page);
  await rows(page).nth(1).locator("a").click();
  await expect(page.locator(".sheet")).toBeVisible();
  await page.getByTestId("sheet-handle").click();
  expect(await page.locator(".scrim").count()).toBe(0);
  await expect.poll(() => copies(page)).toEqual([{ how: "layer", moves: ["ke-fade-out 0.12s linear"] }]);
  // A card marked seen, and the sentence about it taken away by a tap: the sentence's copy fades out where it is,
  // the card is off the list with no copy, and nothing under it is told to move.
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { copies384: unknown[]; moved384: number };
    w.copies384.length = 0;
    w.moved384 = 0;
    new MutationObserver((all) => {
      for (const m of all) if (m.target instanceof Element && m.target.classList.contains("moves-up")) w.moved384++;
    }).observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
  });
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(rows(page)).toHaveCount(9);
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 1 条");
  await expect.poll(() => going(page)).toEqual([]);
  expect(await copies(page)).toEqual([{ how: "layer", moves: ["ke-fade-out 0.12s linear"] }]);
  expect(await page.evaluate(() => (window as unknown as { moved384: number }).moved384)).toBe(0);
});

test("a phone's layer that is typed into has nothing standing under it: at the screen's foot there is the dark and nothing else", async ({ page, request }) => {
  test.skip(wide(page), "a phone");
  // The fake's own seed: an item of the deep-dive queue whose result can be pasted back.
  await reset(request);
  // The form is opened from the entry's own page since web#286 (a card of the queue has nothing to press).
  await signIn(page, "/notes/queue?read=d2_q1");
  await page.getByRole("button", { name: "把结果贴回来" }).first().click();
  const layer = page.locator(".sheet.toplayer");
  await expect(layer).toBeVisible();
  await expect.poll(() => layer.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(await page.locator(".sheet-below").count()).toBe(0);
  const screen = page.viewportSize()!;
  for (const [x, y] of [[screen.width / 2, screen.height - 1], [screen.width / 2, screen.height - 30], [12, screen.height - 1]] as const) expect(await under(page, x, y)).toBe("scrim");
});

test("a desktop's “+” box grows 8px past its size at most", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "a desktop: the “+” opens a box");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: async () => [], readText: async () => "" } }));
  const seen = page.evaluate(() => new Promise<{ w: number; h: number }[]>((done) => {
    const sizes: { w: number; h: number }[] = [];
    const look = () => {
      const box = document.querySelector<HTMLElement>(".compose");
      if (box) {
        const b = box.getBoundingClientRect();
        sizes.push({ w: b.width, h: b.height });
        if (!box.getAnimations().some((a) => a.playState === "running") && sizes.length > 2) return done(sizes);
      }
      requestAnimationFrame(look);
    };
    look();
  }));
  await page.getByTestId("dock-plus").click();
  await expect(page.locator(".compose")).toBeVisible();
  const sizes = await seen;
  const rest = sizes[sizes.length - 1]!;
  expect(Math.max(...sizes.map((s) => s.w)) - rest.w).toBeLessThanOrEqual(8);
  expect(Math.max(...sizes.map((s) => s.h)) - rest.h).toBeLessThanOrEqual(8);
});

test("761 to 1023 px: an item slides in from the right in 260ms and a copy slides out in 180ms; Escape is taken at once", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "a window between a phone and two columns");
  await page.setViewportSize({ width: 900, height: 780 });
  await open(page, request);
  await rows(page).nth(1).locator("a").click();
  await expect(page.getByTestId("slide")).toBeVisible();
  expect(await cameIn(page, ".slide")).toBe(`ke-slide 0.26s ${await token(page, "--ke-ease-out")}`);
  await page.keyboard.press("Escape");
  expect(await page.locator(".slide-scrim").count()).toBe(0);
  expect(await going(page)).toEqual(["layer"]);
  // While the copy goes, the next item opens: nothing waits for it.
  await rows(page).nth(2).locator("a").click();
  await expect(page.getByTestId("slide")).toBeVisible();
  await expect.poll(() => going(page)).toEqual([]);
  // With less motion asked for it does not slide: it fades in where it stands, in 120ms, and its copy fades out.
  await page.keyboard.press("Escape");
  await expect.poll(() => going(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watchCopies(page);
  await rows(page).nth(1).locator("a").click();
  await expect(page.getByTestId("slide")).toBeVisible();
  expect(await cameIn(page, ".slide")).toBe("ke-fade 0.12s linear");
  await page.keyboard.press("Escape");
  expect(await page.locator(".slide-scrim").count()).toBe(0);
  await expect.poll(() => copies(page)).toEqual([{ how: "layer", moves: ["ke-fade-out 0.12s linear"] }]);
});

// internal-qa#210, internal-qa#209: two things seen on a Galaxy S23 on the live v1.60.0.

type Look = { t: number; begun: number; drawn: number };
/**
 * From here on, where the row of `id` is, twice each frame: as the frame begins (before the page is laid out for it:
 * what a look from the page finds) and once it is drawn. `stopLooks` reads them.
 */
const watchRow = (page: Page, id: string) =>
  page.evaluate((item) => {
    const w = window as unknown as { looks210: Look[]; looking210: boolean };
    const seen: Look[] = (w.looks210 = []);
    w.looking210 = true;
    const top = () => document.querySelector(`li.today-row[data-item="${item}"]`)!.getBoundingClientRect().top;
    let one: Look;
    const drawn = new MessageChannel();
    drawn.port1.onmessage = () => {
      one.drawn = top();
      seen.push(one);
      if (w.looking210) requestAnimationFrame(look);
    };
    const look = () => {
      one = { t: performance.now(), begun: top(), drawn: 0 };
      drawn.port2.postMessage(0);
    };
    requestAnimationFrame(look);
  }, id);
const stopLooks = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { looks210: Look[]; looking210: boolean };
    w.looking210 = false;
    return w.looks210;
  });
/** Nothing of a move is left on anything, and no copy is on the page. */
const settled = (page: Page) => expect.poll(() => page.evaluate(() => document.querySelectorAll('.leaving, .moves-up, .again, [style*="--gone"]').length)).toBe(0);
/**
 * The row only ever went up, and never by a jump: from one look to the next it is no lower, and no higher than a
 * move of two rows' height in 260ms can take it in that time (its fastest is 3.0 px a ms; a row is 138 px).
 * "No lower" to a twentieth of a pixel, which no screen shows: a move that goes on from where the row is drawn
 * starts from that place as the browser writes it out, and that is rounded (0.012 px was measured).
 */
function onlyUp(looks: Look[], which: "begun" | "drawn") {
  const bad: string[] = [];
  looks.forEach((f, n) => {
    if (!n) return;
    const was = looks[n - 1]!;
    if (f[which] > was[which] + 0.05) bad.push(`${which} back down at ${n}: ${was[which]} -> ${f[which]}`);
    if (was[which] - f[which] > 3.2 * (f.t - was.t) + 2) bad.push(`${which} jumped at ${n}: ${was[which]} -> ${f[which]} in ${(f.t - was.t).toFixed(1)}ms`);
  });
  return bad;
}

test("a card that was dealt with leaves: the card under it is in no frame, as the frame begins or as it is drawn, anywhere but on its way up from where it stood (internal-qa#210)", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await allCame(page);
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  await expect.poll(() => going(page)).toEqual([]);
  const under = page.locator('li.today-row[data-item="m_c"]');
  const before = await under.evaluate((r) => ({ top: r.getBoundingClientRect().top, room: r.getBoundingClientRect().top - r.previousElementSibling!.getBoundingClientRect().top }));
  await watchRow(page, "m_c");
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(rows(page)).toHaveCount(9);
  await settled(page);
  const looks = await stopLooks(page);
  expect(looks.length).toBeGreaterThan(10);
  expect(looks[0]!.begun).toBeCloseTo(before.top, 1);
  expect([...onlyUp(looks, "begun"), ...onlyUp(looks, "drawn")]).toEqual([]);
  // It was seen on its way, and it ends one row up.
  expect(looks.some((f) => f.drawn < before.top - 2 && f.drawn > before.top - before.room + 2)).toBe(true);
  expect(looks[looks.length - 1]!.drawn).toBeCloseTo(before.top - before.room, 1);
});

test("two cards dealt with one after the other, the second leaving while the room of the first is closing: the cards under them go on up from where they are, to two rows up, with no jump and nothing cut short (internal-qa#210)", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await open(page, request);
  await expect(rows(page)).toHaveCount(10);
  await allCame(page);
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  await expect.poll(() => going(page)).toEqual([]);
  // The second one's card is up. Its mark takes the first sentence's place, and with that the first card leaves;
  // 120ms into that, the second sentence is tapped away and the second card leaves.
  await rows(page).nth(2).locator("a").click();
  await expect(page.locator('[data-act="seen"]:visible')).toBeVisible();
  await expect.poll(() => page.locator(".sheet").evaluate((el) => el.getAnimations().length)).toBe(0);
  const under = page.locator('li.today-row[data-item="m_e"]');
  const before = await under.evaluate((r) => ({ top: r.getBoundingClientRect().top, room: r.getBoundingClientRect().top - r.previousElementSibling!.getBoundingClientRect().top }));
  await page.evaluate(() => {
    const left: number[] = ((window as unknown as { left210: number[] }).left210 = []);
    new MutationObserver((all) => {
      for (const m of all)
        for (const host of Array.from(m.addedNodes)) {
          if (!(host instanceof HTMLElement) || host.dataset.leaving !== "row") continue;
          left.push(performance.now());
          if (left.length === 1) setTimeout(() => [...document.querySelectorAll<HTMLElement>('[data-testid="said"]')].find((el) => el.getClientRects().length)!.click(), 120);
        }
    }).observe(document.querySelector("ul.today-list")!, { childList: true });
  });
  await watchRow(page, "m_e");
  await page.locator('[data-act="seen"]:visible').click();
  await expect(rows(page)).toHaveCount(8);
  await settled(page);
  const looks = await stopLooks(page);
  const left = await page.evaluate(() => (window as unknown as { left210: number[] }).left210);
  expect(left).toHaveLength(2);
  // The second left while what is under the first was still moving (260ms).
  expect(left[1]! - left[0]!).toBeGreaterThan(60);
  expect(left[1]! - left[0]!).toBeLessThan(240);
  expect(looks[0]!.begun).toBeCloseTo(before.top, 1);
  expect([...onlyUp(looks, "begun"), ...onlyUp(looks, "drawn")]).toEqual([]);
  // When the second left, the card was part of the way up the first row's room, and not at either end of it.
  const then = looks.filter((f) => f.t < left[1]!).pop()!;
  expect(then.drawn).toBeLessThan(before.top - 2);
  expect(then.drawn).toBeGreaterThan(before.top - before.room + 2);
  // It goes on for a whole move from there: 260ms after the first left it is still on its way.
  expect(looks.some((f) => f.t > left[0]! + 300 && f.drawn > before.top - 2 * before.room + 2)).toBe(true);
  expect(looks[looks.length - 1]!.drawn).toBeCloseTo(before.top - 2 * before.room, 1);
  expect(await under.evaluate((r) => r.getBoundingClientRect().top)).toBeCloseTo(before.top - 2 * before.room, 1);
});

test("a phone's bottom card closed by its handle, by a press beside it, by the way back, by a pull: the row at the foot and the “+” are not drawn under it, and come back as the dark clears, in 180ms, not ahead of the card that goes (internal-qa#209)", async ({ page, request }) => {
  test.skip(wide(page), "a phone");
  await open(page, request);
  await allCame(page);
  const strength = () => page.evaluate(() => [".nav", ".dock-plus"].map((sel) => Number(getComputedStyle(document.querySelector(sel)!).opacity)));
  const said = () => page.evaluate(() => document.documentElement.hasAttribute("data-under-card"));
  expect(await strength()).toEqual([1, 1]);
  const ways: Record<string, () => Promise<unknown>> = {
    handle: () => page.getByTestId("sheet-handle").click(),
    beside: () => page.touchscreen.tap(180, 30),
    back: () => page.goBack(),
    pull: async () => {
      const box = (await page.locator(".sheet h2").boundingBox())!;
      const x = box.x + box.width / 2, y0 = box.y + box.height / 2;
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0, id: 1 }] });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + (156 * i) / 8, id: 1 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
  };
  for (const [way, close] of Object.entries(ways)) {
    await rows(page).nth(1).locator("a").click();
    await expect(page.locator(".sheet")).toBeVisible();
    // Said before the card is first drawn; they go over the 260ms the dark takes to come.
    expect(await said(), way).toBe(true);
    expect(await page.evaluate(() => [".nav", ".dock-plus"].map((sel) => { const s = getComputedStyle(document.querySelector(sel)!); return `${s.transitionProperty} ${s.transitionDuration} ${s.transitionTimingFunction}`; })), way).toEqual(["opacity 0.26s linear", `scale, opacity 0.16s, 0.26s ${await token(page, "--ke-ease-spring")}, linear`]);
    await expect.poll(strength, way).toEqual([0, 0]);
    await expect.poll(() => page.locator(".sheet").evaluate((el) => el.getAnimations().length), way).toBe(0);
    // Every frame from here on: how strongly the two are drawn, and whether the card's copy is still going.
    await page.evaluate(() => {
      const w = window as unknown as { dock209: { nav: number; plus: number; copy: boolean; card: boolean }[]; docking209: boolean };
      const seen: (typeof w)["dock209"] = (w.dock209 = []);
      w.docking209 = true;
      const look = () => {
        seen.push({ nav: Number(getComputedStyle(document.querySelector(".nav")!).opacity), plus: Number(getComputedStyle(document.querySelector(".dock-plus")!).opacity), copy: !!document.querySelector(".leaving"), card: !!document.querySelector(".scrim") });
        if (w.docking209) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await close();
    await expect(page.locator(".scrim"), way).toHaveCount(0);
    await expect.poll(() => going(page), way).toEqual([]);
    await expect.poll(strength, way).toEqual([1, 1]);
    const frames = await page.evaluate(() => {
      const w = window as unknown as { dock209: { nav: number; plus: number; copy: boolean; card: boolean }[]; docking209: boolean };
      w.docking209 = false;
      return w.dock209;
    });
    expect(await said(), way).toBe(false);
    // For as long as the card itself is on the page there is nothing of them.
    expect(frames.filter((f) => f.card).every((f) => f.nav === 0 && f.plus === 0), way).toBe(true);
    // While its copy goes they come, evenly and both alike, from next to nothing, and never back.
    const going209 = frames.filter((f) => f.copy);
    expect(going209.length, way).toBeGreaterThan(4);
    expect(going209[0]!.nav, way).toBeLessThan(0.4);
    expect(going209.every((f, n) => f.nav === f.plus && (n === 0 || f.nav >= going209[n - 1]!.nav)), way).toBe(true);
    expect(going209.filter((f) => f.nav > 0.05 && f.nav < 0.95).length, way).toBeGreaterThan(2);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".nav")!).transitionDuration), way).toBe("0.18s");
  }
  // With less motion asked for they go and come as the dark does then: in 120ms.
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => [".nav", ".dock-plus"].map((sel) => { const s = getComputedStyle(document.querySelector(sel)!); return `${s.transitionProperty} ${s.transitionDuration} ${s.transitionTimingFunction}`; }))).toEqual(["opacity 0.12s linear", "opacity 0.12s linear"]);
  await rows(page).nth(1).locator("a").click();
  await expect.poll(strength).toEqual([0, 0]);
  await page.getByTestId("sheet-handle").click();
  await expect.poll(strength).toEqual([1, 1]);
});
