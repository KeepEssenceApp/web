// web#396: three things seen on the live pages after the motion went out. A wait says so only after 400ms with less
// motion asked for too; opening the app on a slow network is one wait said in one place; the dark behind the item
// that slides in (761 to 1023 px) fades in 120ms with less motion asked for.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "needs the fake's seed and its delay");

const ITEMS = [..."abcdefg"].map((c, n) => ({ id: `w_${c}`, title: `第 ${n + 1} 条`, url: `https://site${n}.example/x`, age_ms: (n + 0.5) * 3600e3, analysis: { verdict: "good_to_know", summary: "编的一句概述。" } }));
const rows = (page: Page) => page.locator("ul.today-list > li.today-row");

async function open(page: Page, request: APIRequestContext) {
  await reset(request, { no_digest_reason: "not_yet_time" });
  expect((await request.post("/__test/today-items", { data: { items: ITEMS } })).ok()).toBe(true);
  await signIn(page);
  await expect(rows(page)).toHaveCount(ITEMS.length);
}

interface Frame { t: number; rows: number; marks: { o: number; x: number; y: number; held: boolean; round: number; waited: number }[] }
/**
 * Every frame from now on, as it was drawn (read from a message posted in the frame's callback, so after its layout):
 * each "Loading…" on the page, how solid it is, where its mark stands, how far its lines are in their round, and how
 * long it has waited to be drawn by the clock that draws it: its fade's own time, which counts from the frame it was
 * first styled on and has the 400ms in it as the fade's delay. (A fade that has ended is no longer among the element's
 * animations and its time stands at its end: it is kept from the frame it was first seen on.)
 */
const FILM = () => {
  const frames: Frame[] = ((window as unknown as { frames: Frame[] }).frames = []);
  const fades = new WeakMap<Element, Animation>();
  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    const marks = [...document.querySelectorAll<HTMLElement>("p.loading")].map((p) => {
      const b = p.querySelector("svg")!.getBoundingClientRect();
      // A line that starts part of the way into its round has that part as a delay below zero.
      const line = p.querySelector("path")!.getAnimations()[0];
      const fade = fades.get(p) ?? p.getAnimations().find((a) => (a as CSSAnimation).animationName === "ke-fade");
      if (fade) fades.set(p, fade);
      return { o: Number(getComputedStyle(p).opacity), x: b.x, y: b.y, held: p.classList.contains("wait-held"), round: line ? Number(line.currentTime) - (line.effect?.getComputedTiming().delay ?? 0) : 0, waited: fade ? Number(fade.currentTime) : NaN };
    });
    frames.push({ t: performance.now(), rows: document.querySelectorAll("li.today-row").length, marks });
  };
  const tick = () => {
    ch.port2.postMessage(0);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const film = (page: Page) => page.evaluate(() => (window as unknown as { frames: Frame[] }).frames);

for (const motion of ["no-preference", "reduce"] as const) {
  test(`opening the app on a slow network (${motion}): “Loading…” comes once, after 400ms, and from then to the cards it is on every frame, in one place`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, request);
    await page.addInitScript(FILM);
    // NOT FOR MERGE (web#450). KE_450_BUSY=1: the page is busy for 40ms right after "Loading…" is first put on it.
    if (process.env.KE_450_BUSY === "1")
      await page.addInitScript(() => {
        let spun = false;
        new MutationObserver(() => {
          if (spun || !document.querySelector("p.loading")) return;
          spun = true;
          const until = performance.now() + 40;
          while (performance.now() < until);
        }).observe(document, { childList: true, subtree: true });
      });
    await request.post("/__test/delay", { data: { ms: 1500 } });
    await page.goto("/");
    await expect(rows(page)).toHaveCount(ITEMS.length, { timeout: 20000 });
    await request.post("/__test/delay", { data: { ms: 0 } });
    const frames = await film(page);
    const first = frames.findIndex((f) => f.marks.some((m) => m.o > 0));
    const cards = frames.findIndex((f) => f.rows > 0);
    expect(first).toBeGreaterThan(0);
    expect(cards).toBeGreaterThan(first);
    // Nothing is drawn of it before 400ms have passed since it was put on the page: on the first frame that has
    // any of it, the one that is drawn has waited that long by its own fade's clock. Not by the frames' times
    // (web#450): the first frame it is seen on is read some time after it was put there, later on a busy machine,
    // and that much was missing from the 400 (377.1 once).
    const put = frames.find((f) => f.marks.length)!.t;
    console.log(`web#450 ${motion}: by the fade's clock ${frames[first]!.marks.find((m) => m.o > 0)!.waited.toFixed(1)}, between the two frames ${(frames[first]!.t - put).toFixed(1)}`);
    // NOT FOR MERGE (web#450). KE_450_OLD=1: asked the way it was on main at 45735e3.
    if (process.env.KE_450_OLD === "1") expect(frames[first]!.t - put).toBeGreaterThanOrEqual(380);
    else expect(frames[first]!.marks.find((m) => m.o > 0)!.waited).toBeGreaterThanOrEqual(380);
    const waiting = frames.slice(first, cards);
    // The page's own takes over from the first screen's somewhere in between: the wait is longer than one answer.
    expect(waiting.some((f) => f.marks[0]?.held)).toBe(true);
    expect(waiting.some((f) => f.marks.length === 1 && !f.marks[0]!.held)).toBe(true);
    const at = waiting[0]!.marks[0]!;
    let solid = 0;
    for (const f of waiting) {
      // One, where the first was, and never fainter than the frame before.
      expect(f.marks.length, `at ${f.t}`).toBe(1);
      expect([f.marks[0]!.x, f.marks[0]!.y], `at ${f.t}`).toEqual([at.x, at.y]);
      expect(f.marks[0]!.o, `at ${f.t}`).toBeGreaterThanOrEqual(solid);
      solid = f.marks[0]!.o;
    }
    expect(solid).toBe(1);
    // The two lines go on with their round: the one that took over is as far in it as the wait is old.
    if (motion === "no-preference") {
      const took = waiting.find((f) => f.marks[0]!.held)!;
      expect(took.marks[0]!.round).toBeGreaterThanOrEqual(took.t - put - 50);
    }
  });
}

test("with less motion asked for, a read that answers in 300ms shows no “Loading…” on any frame; one of 1.5s shows none before 400ms and then fades it in within 120ms", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, request);
  await page.evaluate(FILM);
  const dock = (name: string) => page.locator("nav").getByRole("link", { name }).first();
  await request.post("/__test/delay", { data: { ms: 300 } });
  await dock("笔记").click();
  await expect(page.locator("p.loading")).toHaveCount(1);
  await expect(page.locator("p.loading")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  let frames = await film(page);
  // It was on the page (read out as busy) and never drawn.
  expect(frames.some((f) => f.marks.length > 0)).toBe(true);
  expect(frames.flatMap((f) => f.marks.map((m) => m.o)).filter((o) => o > 0)).toEqual([]);

  await request.post("/__test/delay", { data: { ms: 1500 } });
  const from = frames.length;
  await dock("今天").click();
  const wait = page.locator("p.loading").first();
  await expect(wait).toBeVisible();
  expect(await wait.evaluate((el) => `${getComputedStyle(el).animationName} ${getComputedStyle(el).animationDuration} ${getComputedStyle(el).animationDelay} ${getComputedStyle(el).animationFillMode}`)).toBe("ke-fade 0.12s 0.4s backwards");
  await expect(wait).toHaveCSS("opacity", "1");
  await expect(page.locator("p.loading")).toHaveCount(0, { timeout: 20000 });
  await request.post("/__test/delay", { data: { ms: 0 } });
  // The list's own wait (on a wide screen the column beside it then waits for what it shows, a wait of its own).
  frames = (await film(page)).slice(from).filter((f) => f.marks.length && !f.rows);
  const put = frames[0]!.t;
  expect(frames.filter((f) => f.t - put < 380).map((f) => f.marks[0]!.o).filter((o) => o > 0)).toEqual([]);
  expect(frames.filter((f) => f.t - put > 400 + 120 + 100).map((f) => f.marks[0]!.o).filter((o) => o < 1)).toEqual([]);
  // Still: the lines do not move.
  expect(frames.map((f) => f.marks[0]!.round).filter(Boolean)).toEqual([]);
});

test("761 to 1023 px, with less motion asked for: the dark behind the item that comes fades in 120ms, as the item does", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "a window between a phone and two columns");
  await page.setViewportSize({ width: 900, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, request);
  await rows(page).nth(1).locator("a").click();
  await expect(page.getByTestId("slide")).toBeVisible();
  const how = (pseudo?: string) =>
    page.locator(pseudo ? ".slide-scrim" : ".slide").evaluate((el, p) => {
      const s = getComputedStyle(el, p);
      return `${s.animationName} ${s.animationDuration} ${s.animationTimingFunction}`;
    }, pseudo);
  expect(await how("::before")).toBe("ke-fade 0.12s linear");
  expect(await how()).toBe("ke-fade 0.12s linear");
});
