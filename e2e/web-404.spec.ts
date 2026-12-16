// web#404: on a slow network “Loading…” stays where it came. It is put up by the screen that holds nothing else, and
// the page's own goes on with it once the page's head and the row at the foot are there (web#396). On a Galaxy S23
// (Chrome, opened from the home screen, 360 px wide) it moved up 28 px at that moment: the first stood in the middle
// of its screen's 100dvh, the second in the middle of what is seen, and there 100dvh is 56 px more than what is seen.
// No browser here has that difference, so a case gives it to the page: the two screens that are "as tall as the
// screen" are made 56 px taller than the window, as that phone has them.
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

interface Wait { o: number; left: number; top: number; height: number; markTop: number; whole: boolean; held: boolean }
interface Frame { t: number; rows: number; head: boolean; foot: boolean; waits: Wait[] }
/**
 * Every frame from now on, as it was drawn (read from a message posted in the frame's callback, so after its layout):
 * each “Loading…” on the page, how solid it is and where it and its mark stand in the window; whether the page's head
 * and the row at the foot are there; how many cards.
 */
const FILM = () => {
  const frames: Frame[] = ((window as unknown as { frames: Frame[] }).frames = []);
  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    const waits = [...document.querySelectorAll<HTMLElement>("p.loading")].map((p) => {
      const b = p.getBoundingClientRect();
      return { o: Number(getComputedStyle(p).opacity), left: b.left, top: b.top, height: b.height, markTop: p.querySelector("svg")!.getBoundingClientRect().top, whole: p.classList.contains("wait-whole") || !!p.closest("main.standalone"), held: p.classList.contains("wait-held") };
    });
    frames.push({ t: performance.now(), rows: document.querySelectorAll("li.today-row").length, head: !!document.querySelector(".page-head h1"), foot: !!document.querySelector("nav.nav"), waits });
  };
  const tick = () => {
    ch.port2.postMessage(0);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
/** `more` px: what this page takes for the height of the screen is that much more than the window shows of it. */
const TALLER = (more: number) => {
  const style = document.createElement("style");
  style.textContent = `main.standalone { min-height: calc(100dvh + ${more}px); } div.page.today { min-height: calc(100dvh + ${more}px - var(--strip-h, 0px)); }`;
  const put = () => {
    if (!document.head) return false;
    document.head.append(style);
    return true;
  };
  if (put()) return;
  const seen = new MutationObserver(() => put() && seen.disconnect());
  seen.observe(document, { childList: true, subtree: true });
};

// The two phone sizes the cases here measure at; 360 x 780 is the phone it was seen on.
const SIZES = [{ width: 360, height: 780 }, { width: 390, height: 844 }];

for (const size of SIZES) {
  for (const motion of ["no-preference", "reduce"] as const) {
    for (const more of [0, 56]) {
      test(`${size.width} x ${size.height}, opening the app on a slow network (${motion}${more ? `, the screen's height taken for ${more} px more than is seen` : ""}): “Loading…” stands in one place on every frame from the one it shows on to the cards, through the head and the row at the foot coming`, async ({ page, request }, info) => {
        test.skip(info.project.name !== "phone", "a phone's width");
        await page.setViewportSize(size);
        await page.emulateMedia({ reducedMotion: motion });
        await open(page, request);
        await page.addInitScript(FILM);
        if (more) await page.addInitScript(TALLER, more);
        await request.post("/__test/delay", { data: { ms: 1500 } });
        await page.goto("/");
        await expect(rows(page)).toHaveCount(ITEMS.length, { timeout: 20000 });
        await request.post("/__test/delay", { data: { ms: 0 } });
        const frames = await page.evaluate(() => (window as unknown as { frames: Frame[] }).frames);
        const first = frames.findIndex((f) => f.waits.some((w) => w.o > 0));
        const cards = frames.findIndex((f) => f.rows > 0);
        expect(first).toBeGreaterThan(0);
        expect(cards).toBeGreaterThan(first);
        const waiting = frames.slice(first, cards);
        // It shows before the head and the row at the foot are there, and is still showing once they are: the case
        // looks at the moment it was seen to move, and at a good many frames either side of it.
        const before = waiting.filter((f) => !f.head && !f.foot);
        const after = waiting.filter((f) => f.head && f.foot);
        expect(before.length, "frames with “Loading…” alone").toBeGreaterThan(10);
        expect(after.length, "frames with “Loading…”, the head and the row at the foot").toBeGreaterThan(10);
        expect(before.every((f) => f.waits[0]?.whole)).toBe(true);
        expect(after.every((f) => f.waits[0]?.held)).toBe(true);
        expect(after.some((f) => f.waits[0]!.o === 1)).toBe(true);
        // One, and where the first frame had it: its own top and left, and its mark's top. Half a px is let through,
        // for a browser that would round the two differently; what was seen is 28.
        const at = waiting[0]!.waits[0]!;
        const moved = waiting.flatMap((f) => (f.waits.length === 1 ? [f.waits[0]!.top - at.top, f.waits[0]!.left - at.left, f.waits[0]!.markTop - at.markTop] : [Infinity]));
        const most = moved.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
        console.log(`[web#404] ${size.width} x ${size.height} ${motion} +${more}: ${waiting.length} frames (${before.length} alone, ${after.length} with head and foot), top ${at.top}, moved at most ${most} px`);
        expect(Math.abs(most), `“Loading…” moved by ${most} px between the frame it showed on (top ${at.top}) and the cards`).toBeLessThan(0.5);
        // In the middle of what is seen, whatever the page takes the screen's height for.
        expect(Math.abs(at.top + at.height / 2 - size.height / 2)).toBeLessThan(0.5);
      });
    }
  }
}
