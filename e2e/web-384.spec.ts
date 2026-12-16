// web#384: what moves, and how (docs/motion.md; Cheney's twelve principles, through KE v2 用户体验, 2026-12-16).
// Every other file asks the browser for less motion (playwright.config.ts); this one asks for motion, and for less
// of it where it says so. What is held here: the times and curves come from the tokens; what leaves is drawn going
// by a copy that nothing can press or find, while the thing itself is off the page at once; a list's rows come in
// one after another once, on entering the page; a press gives; a notice that says something went wrong shakes; the
// mark of a wait comes late. How it looks is not held here: that is looked at (dev/motion-record.mjs).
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
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.reload();
  await expect(rows(page)).toHaveCount(11);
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
    expect(await el.evaluate((e) => `${getComputedStyle(e).transitionProperty} ${getComputedStyle(e).transitionDuration}`)).toBe("scale 0.16s");
    expect(await el.evaluate((e) => getComputedStyle(e).transitionTimingFunction)).toBe(await token(page, "--ke-ease-spring"));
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

test("a phone's bottom card comes up in 260ms a little past its place while what is behind darkens; closed, it is off the page at once and a copy sinks in 180ms", async ({ page, request }) => {
  test.skip(wide(page), "a phone");
  await open(page, request);
  await rows(page).nth(1).locator("a").click();
  await expect(page.locator(".sheet")).toBeVisible();
  expect(await cameIn(page, ".sheet")).toBe(`ke-rise 0.26s ${await token(page, "--ke-ease-spring")}`);
  expect(await cameIn(page, ".scrim", "::before")).toBe("ke-fade 0.26s linear");
  // Nothing of it but transform and opacity moves.
  expect(await page.locator(".sheet").evaluate((el) => el.getAnimations().flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k))).filter((k) => !["offset", "easing", "composite", "computedOffset", "translate", "opacity"].includes(k)))).toEqual([]);
  await page.getByTestId("sheet-handle").click();
  // Gone in the same step: no dialog on the page, and the card under it is pressed straight away.
  expect(await page.locator(".scrim").count()).toBe(0);
  expect(await going(page)).toEqual(["layer"]);
  expect(await page.evaluate(() => { const g = document.querySelector<HTMLElement>(".leaving")!; return [g.inert, g.getAttribute("aria-hidden"), g.childElementCount, g.textContent]; })).toEqual([true, "true", 0, ""]);
  await rows(page).nth(2).locator("a").click();
  await expect(page.locator(".sheet h2")).toHaveText("第 3 条");
  await expect.poll(() => going(page)).toEqual([]);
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
  expect(await mark.evaluateAll((lines) => lines.map((l) => `${getComputedStyle(l).animationName} ${getComputedStyle(l).animationDuration} ${getComputedStyle(l).animationIterationCount}`))).toEqual(["ke-wait-line 1.2s infinite", "ke-wait-line-back 1.2s infinite"]);
  await request.post("/__test/delay", { data: { ms: 0 } });
});

test("a card that was dealt with leaves the list by its room closing in 260ms, and the number in “已处理” hops once", async ({ page, request }) => {
  test.skip(wide(page), "a phone: the sentence is taken away by a tap");
  await open(page, request);
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await expect(page.locator('[data-testid="said"]:visible')).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  // The card is off the list at once; what closes is a copy's room.
  await expect(rows(page)).toHaveCount(9);
  const closing = await page.evaluate(() => {
    const g = document.querySelector<HTMLElement>('.leaving[data-leaving="row"]');
    return g && { time: getComputedStyle(g).transitionDuration, what: getComputedStyle(g).transitionProperty, to: g.style.height, inert: g.inert };
  });
  expect(closing).toEqual({ time: "0.26s", what: "height", to: "0px", inert: true });
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 1 条›");
  await expect.poll(() => going(page)).toEqual([]);
  // A second one: the number changes, and hops.
  await rows(page).nth(1).locator("a").click();
  await page.locator('[data-act="seen"]:visible').click();
  await page.locator('[data-testid="said"]:visible').tap({ position: { x: 20, y: 10 } });
  await expect(page.getByTestId("today-handled").locator("button")).toHaveText("已处理 · 2 条›");
  expect(await page.locator(".tfold-n").evaluate((el) => `${el.textContent} ${el.hasAttribute("data-hop")} ${getComputedStyle(el).animationName}`)).toBe("2 true ke-hop");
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
});
