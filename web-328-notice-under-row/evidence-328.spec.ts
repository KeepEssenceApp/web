// Not committed (scratch-283/ is ignored). Pictures and readings for web#328 on the head under test: a notice at the
// top stands under the page's first row. Chromium's phone, the fake core and its seed, a stand-in for the clipboard
// in every page (this machine's clipboard is neither read nor written); no real account and no real data.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { reset, signIn } from "../e2e/helpers";

const OUT = process.env.KE_328_OUT!;
const MIN = 60_000, HOUR = 60 * MIN;
const an = (verdict: string, n: number) => ({ verdict, summary: `第 ${n} 条的概述：一句话说它讲了什么。`, key_fact: "文本，共47词。", points: ["要点一：先说结论。", "要点二：再说依据。"] });
const items = () => [
  { id: "s_new", title: "最新存入的这一条", url: "https://xhslink.com/a/1", age_ms: 2 * MIN, analysis: an("good_to_know", 1) },
  { id: "s_two", title: "第二条：值得深挖的", url: "https://devnotes.example/2", age_ms: 3 * HOUR, analysis: an("worth_deep_dive", 2) },
  ...Array.from({ length: 12 }, (_, n) => ({ id: `s_more${n}`, title: `再往下的第 ${n + 1} 条`, url: `https://more${n}.example/p`, age_ms: (7 + n) * HOUR, analysis: an("skippable", 4 + n) })),
];
const LINK = "https://reading.example/a/long/path?with=a-query";
const board = (page: Page, text: string) =>
  page.addInitScript((t: string) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { standIn: true, read: () => Promise.resolve([{ types: ["text/plain"], getType: async (type: string) => new Blob([t], { type }) }]), readText: () => Promise.resolve(t) },
    });
  }, text);
type Point = { x: number; y: number };
const r1 = (n: number) => Math.round(n * 10) / 10;
const box = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: r1(b.x), y: r1(b.y), right: r1(b.x + b.width), bottom: r1(b.y + b.height) };
};
const span = (b: { x: number; y: number; right: number; bottom: number }) => `x ${b.x}–${b.right}, y ${b.y}–${b.bottom}`;
const middle = async (l: Locator): Promise<Point> => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const said = (page: Page) => page.getByTestId("said");
const settled = (page: Page) => expect.poll(() => said(page).evaluate((el) => el.getAnimations().length)).toBe(0);
const keep = (page: Page) => said(page).dispatchEvent("pointerdown");
const say = (line: string) => console.log(line);
async function start(page: Page, request: Parameters<typeof reset>[0], lang: "zh" | "en") {
  await reset(request, lang === "en" ? { account_lang: "en" } : {});
  expect((await request.post("/__test/today-items", { data: { items: items() } })).ok()).toBe(true);
  await board(page, LINK);
  await signIn(page);
  await expect(page.locator(".page.today li.today-row").first()).toBeVisible();
}
/** From now on, every frame: the notice's box and the line above which it is not drawn; what is at each watched point; is the search open. And every touch and click. */
async function watch(page: Page, points: Record<string, Point>) {
  await page.evaluate((pts) => {
    const w = window as unknown as { __log: string[]; __stop?: boolean; __t0: number };
    w.__log = [];
    w.__stop = false;
    w.__t0 = performance.now();
    const ms = () => (performance.now() - w.__t0).toFixed(0).padStart(5);
    const name = (el: Element | null) =>
      !el ? "nothing" : el.closest('[data-testid="said"]') ? `the notice${el.closest("button") ? " (" + el.closest("button")!.textContent + ")" : ""}` : el.closest('[data-testid="today-search-open"]') ? "the search" : el.closest(".today-cal-icon") ? "the calendar" : el.closest(".page-head-today h1") ? "the title" : el.tagName.toLowerCase();
    let last = "";
    let n = 0;
    const frame = () => {
      n++;
      const el = document.querySelector<HTMLElement>('[data-testid="said"]');
      let notice = "no notice";
      if (el) {
        const r = el.getBoundingClientRect();
        // What of the box is drawn: below the cut the style sheet makes while it comes down.
        const clip = getComputedStyle(el).clipPath;
        const m = /inset\(calc\(([-\d.]+)% \+ ([-\d.]+)px\)|inset\(calc\(([-\d.]+)% - ([-\d.]+)px\)|inset\(([-\d.]+)px/.exec(clip);
        const cut = !m ? 0 : m[1] !== undefined ? (Number(m[1]) / 100) * r.height + Number(m[2]) : m[3] !== undefined ? (Number(m[3]) / 100) * r.height - Number(m[4]) : Number(m[5]);
        const drawnFrom = Math.max(r.top, r.top + cut);
        notice = `notice box y ${r.top.toFixed(1)}–${r.bottom.toFixed(1)}, drawn from y ${clip === "none" ? r.top.toFixed(1) : drawnFrom.toFixed(1)}`;
      }
      const at = Object.entries(pts).map(([k, p]) => `at ${k}'s middle: ${name(document.elementFromPoint(p.x, p.y))}`).join("; ");
      const line = `${notice}; ${at}; search ${document.querySelector('[data-testid="today-search-open"]')?.getAttribute("aria-expanded") === "true" ? "open" : "shut"}`;
      if (line !== last) w.__log.push(`${ms()} ms  frame ${String(n).padStart(3)}  ${line}`);
      last = line;
      if (!w.__stop) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    for (const type of ["touchstart", "touchend", "click"])
      document.addEventListener(
        type,
        (ev) => {
          const p = "touches" in ev ? ((ev as TouchEvent).changedTouches[0] ?? null) : (ev as MouseEvent);
          w.__log.push(`${ms()} ms  ${type.padEnd(10)} on ${name(ev.target as Element)}${p ? ` at (${Math.round(p.clientX)}, ${Math.round(p.clientY)})` : ""}`);
        },
        true,
      );
  }, points);
}
const readings = async (page: Page, title: string) => {
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => {
    const w = window as unknown as { __log: string[]; __stop?: boolean };
    w.__stop = true;
    return w.__log;
  });
  say(`READINGS ${title}\n${log.map((l) => "  " + l).join("\n")}`);
};

for (const lang of ["zh", "en"] as const)
  for (const size of [{ width: 360, height: 780 }, { width: 390, height: 844 }])
    test.describe(`${lang} ${size.width}`, () => {
      test.use({ viewport: size, locale: lang === "zh" ? "zh-CN" : "en-US" });
      test.skip(({ isMobile }) => !isMobile);
      const name = `${size.width}x${size.height}`;

      test("Today: where it stands, and the search pressed with the notice up, frame by frame", async ({ page, request }) => {
        await start(page, request, lang);
        const search = page.getByTestId("today-search-open");
        const pts = { "the title": await middle(page.locator(".page-head-today h1")), "the search": await middle(search), "the calendar": await middle(page.locator(".today-cal-icon")) };
        await watch(page, pts);
        await page.waitForTimeout(200);
        await page.getByTestId("dock-plus").tap();
        await expect(page.getByTestId("said-undo")).toBeVisible();
        await settled(page);
        say(`BOXES ${lang} ${name}, Today, the notice of a save up`);
        say(`  the first row: ${span(await box(page.locator(".page-head-today .page-title")))}`);
        say(`  the title: ${span(await box(page.locator(".page-head-today h1")))}`);
        say(`  the search: ${span(await box(search))}`);
        say(`  the calendar: ${span(await box(page.locator(".today-cal-icon")))}`);
        say(`  the notice: ${span(await box(said(page)))}`);
        say(`  its sentence: ${span(await box(said(page).locator("> span").first()))}`);
        for (const b of await said(page).locator(".said-act").all()) say(`  button ${await b.innerText()}: ${span(await box(b))}`);
        say(`  the bottom row: ${span(await box(page.locator("nav.nav")))}`);
        say(`  the +: ${span(await box(page.getByTestId("dock-plus")))}`);
        await page.screenshot({ path: `${OUT}/${lang}/1-today-${name}-notice-up-under-the-row.png` });
        await page.waitForTimeout(300);
        await page.touchscreen.tap(pts["the search"].x, pts["the search"].y);
        await expect(search).toHaveAttribute("aria-expanded", "true");
        await expect(said(page)).toBeVisible();
        await expect(page.getByTestId("inbox-sheet")).toHaveCount(0);
        await readings(page, `${lang} ${name}: the + pressed, the notice comes down; then a tap at the search's middle (${pts["the search"].x}, ${pts["the search"].y}) with the notice up`);
        await page.screenshot({ path: `${OUT}/${lang}/2-today-${name}-search-pressed-notice-still-up.png` });
      });

      test("the other pages of a phone", async ({ page, request }) => {
        await start(page, request, lang);
        for (const [where, path, head, what] of [
          ["item", "/item/s_two", ".item-top", "the way back"],
          ["digest", "/digest", ".page-title", "the page's name"],
          ["notes", "/notes", ".page-title", "the page's name"],
          ["queue", "/notes/queue", ".page-title", "the page's name (under the way back)"],
          ["settings", "/assistants", ".page-title", "the page's name"],
          ["calendar", "/calendar", ".page > .back", "the way back"],
        ] as const) {
          await page.goto(path);
          await expect(page.locator(head).first()).toBeVisible();
          await page.waitForTimeout(500);
          await page.getByTestId("dock-plus").click();
          await expect(said(page)).toBeVisible();
          await settled(page);
          await keep(page);
          await page.waitForTimeout(300);
          say(`BOXES ${lang} ${name}, ${where}: ${what} ${span(await box(page.locator(head).first()))}; the notice ${span(await box(said(page)))}`);
          await page.screenshot({ path: `${OUT}/${lang}/3-${where}-${name}-notice-under-its-first-row.png` });
        }
      });
    });

for (const lang of ["zh", "en"] as const)
  for (const size of [{ width: 768, height: 1024 }, { width: 1023, height: 768 }])
    test(`${lang} ${size.width}: an item slid in with the notice of a save up`, async ({ page, request, isMobile }) => {
      test.skip(!isMobile);
      await page.setViewportSize({ width: 760, height: size.height });
      await page.context().setExtraHTTPHeaders({});
      await start(page, request, lang);
      await page.getByTestId("dock-plus").click();
      await expect(page.getByTestId("said-undo")).toBeVisible();
      await settled(page);
      await keep(page);
      await page.setViewportSize(size);
      const slide = page.getByTestId("slide");
      const close = slide.getByTestId("panel-close");
      const words = () =>
        close.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = range.getBoundingClientRect();
          return { x: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, y: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, text: el.textContent };
        });
      const look = async (title: string, file: string) => {
        await expect(slide).toBeVisible();
        await expect.poll(() => slide.evaluate((el) => el.getAnimations().length)).toBe(0);
        await page.waitForTimeout(200);
        const w = await words();
        const top = await page.evaluate(([x, y]) => {
          const el = document.elementFromPoint(x, y) as HTMLElement | null;
          return !el ? "nothing" : el.closest('[data-testid="said"]') ? "the notice" : el.closest('[data-testid="panel-close"]') ? '"Close" itself' : el.tagName.toLowerCase();
        }, [(w.x + w.right) / 2, (w.y + w.bottom) / 2]);
        say(`BOXES ${lang} ${size.width}x${size.height}, ${title}: the notice ${span(await box(said(page)))}; the item slid in from x ${(await box(slide)).x}; the words "${w.text}" x ${w.x}–${w.right}, y ${w.y}–${w.bottom}; at the middle of those words: ${top}; Today's first row ${span(await box(page.locator(".page-head-today .page-title")))}`);
        await page.screenshot({ path: `${OUT}/${lang}/${file}` });
      };
      await page.locator('li.today-row[data-item="s_two"] a.tcard').click();
      await look("Today at its top", `4-slid-in-${size.width}x${size.height}-today-at-its-top.png`);
      const w = await words();
      await page.mouse.click((w.x + w.right) / 2, (w.y + w.bottom) / 2);
      await expect(slide).toHaveCount(0);
      await page.evaluate(() => scrollTo(0, 240));
      await page.waitForTimeout(200);
      await page.locator('li.today-row[data-item="s_more3"] a.tcard').click();
      await look("Today moved up by 240", `4-slid-in-${size.width}x${size.height}-today-moved-up.png`);
      const again = await words();
      await page.mouse.click((again.x + again.right) / 2, (again.y + again.bottom) / 2);
      await expect(slide).toHaveCount(0);
      say(`  "Close" pressed at the middle of its words with the notice up, both times: the item is shut; the notice is still up: ${await said(page).count() === 1}`);
    });
