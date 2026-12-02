// QA #139 (web#68): what the calendar page shows, and what can be pressed on it, after Previous / Next month has changed
// the address and before the month in the address has answered.
//   1. Both directions, with the target month's answer held about 1,500 ms and with an ordinary answer: once the
//      address has changed, every frame and every state of the page is either the month in the address or a page that
//      says it is waiting for it. The month that was left is in none of them.
//   2. While it waits, nothing of the month that was left can be pressed: no paging link, no day, no day panel.
//   3. A read that fails says so for the month in the address; the month that was left does not come back.
//   4. The same month asked again (a refresh) keeps the month on the page: no loading sentence in between.
//   5. The two actions of the tester's receipt: a second press on the paging control and a press on a day while the month
//      loads. Both are blocked, plainly; once the month has loaded the same press takes effect and everything names one day.
//   6. Back to the address with no month, an answer that comes late for a month already left (also in the moment before
//      the page has asked again for the month it is back at), and paging with the keyboard.
// Synthetic data only (the fake core's seed). The answers are the fake's own: a test holds one back (`route.fetch()` when the
// page asks, `route.fulfill()` later), so the page gets what was true when it asked. Both languages, the wide screen and the
// phone. The months are this month and the one before it, whatever the date: no case needs a seeded day.
import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE, reset, signIn } from "./helpers";

test.skip(!FAKE, "relies on the fake's seed");

type Lang = "zh" | "en";

const WORDS = {
  zh: { loading: "正在读取…", failed: "出错了，请稍后再试。", noLater: "没有更晚的月份" },
  en: { loading: "Loading…", failed: "Something went wrong. Try again later.", noLater: "No later month" },
} as const;

/** The seeded user lives in Asia/Shanghai. */
const thisMonth = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
const shift = (month: string, k: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
};
const daysIn = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
/** The heading of a month, as the app writes it: "November 2026" / "2026年11月". */
const nameOf = (month: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-GB", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

const HELD_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cal = (page: Page) => page.locator(".calendar-page");
const shownMonth = (page: Page) => cal(page).locator("[data-month]");
const step = (page: Page, rel: "prev" | "next") => cal(page).locator(`.month-nav a[rel="${rel}"]`);
const waitingSign = (page: Page) => cal(page).locator('[aria-busy="true"]');

/** What the page shows at one moment: the address, and everything on it that belongs to a month. */
interface Snap {
  path: string;
  /** `data-month`: the month whose answer is on the page. */
  month: string | null;
  h1: string | null;
  /** The months of the dots in the grid, and how many dots. */
  days: number;
  dayMonths: string[];
  /** The loading sentence, when it can be seen. */
  busy: string | null;
  alert: string | null;
  /** Where the paging controls and the days lead, when they can be pressed. */
  steps: string[];
  dayLinks: string[];
  /** The panel beside the month (wide screens): the day or the month it is about. */
  panel: string | null;
}
type Frame = Snap & { t: number };
interface Recording {
  click: number | null;
  pushed: number | null;
  frames: Frame[];
  states: Snap[];
}

/**
 * From now on: every frame the page was drawn in (`requestAnimationFrame`), and every state its content went through (a
 * state that lasts less than a frame is in the list too), with the time of the click and of the change of address.
 */
async function watch(page: Page) {
  await page.evaluate(() => {
    const seen = (el: Element | null | undefined) => (el && el.getBoundingClientRect().height > 0 ? (el.textContent ?? "").trim() || null : null);
    const snap = () => {
      const scope = document.querySelector(".calendar-page");
      const days = [...(scope?.querySelectorAll(".cal-large [data-day]") ?? [])].map((e) => e.getAttribute("data-day") ?? "");
      const panel = document.querySelector('[data-testid="panel"]');
      const day = panel?.querySelector('[data-testid="day-panel"]')?.getAttribute("data-day");
      const rest = panel?.querySelector('[data-testid="month-rest"]')?.getAttribute("data-rest-month");
      return {
        path: location.pathname + location.search,
        month: scope?.querySelector("[data-month]")?.getAttribute("data-month") ?? null,
        h1: scope?.querySelector(".month-nav h1")?.textContent ?? null,
        days: days.length,
        dayMonths: [...new Set(days.map((d) => d.slice(0, 7)))],
        busy: seen(scope?.querySelector('[aria-busy="true"]')),
        alert: seen(scope?.querySelector('[role="alert"]')),
        steps: [...(scope?.querySelectorAll(".month-nav a[href]") ?? [])].map((a) => a.getAttribute("href") ?? ""),
        dayLinks: [...(scope?.querySelectorAll(".cal-large a[href]") ?? [])].map((a) => a.getAttribute("href") ?? ""),
        panel: day ? `day:${day}` : rest ? `rest:${rest}` : null,
      };
    };
    const rec = { click: null as number | null, pushed: null as number | null, frames: [] as unknown[], states: [] as unknown[], last: "", on: true };
    const note = () => {
      const s = snap();
      const text = JSON.stringify(s);
      if (rec.last !== text) rec.states.push(s);
      rec.last = text;
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    note();
    document.addEventListener("click", () => void (rec.click ??= performance.now()), true);
    const push = history.pushState;
    history.pushState = function (this: History, ...args: Parameters<History["pushState"]>) {
      push.apply(this, args);
      rec.pushed ??= performance.now();
    };
    const frame = () => {
      if (!rec.on) return;
      rec.frames.push({ t: performance.now(), ...snap() });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    (window as unknown as { __cal: unknown }).__cal = { rec, note };
  });
}
/** What was recorded since `watch`. The state of this moment is noted first, and the recording stops. */
const taken = (page: Page) =>
  page.evaluate(() => {
    const w = (window as unknown as { __cal: { rec: Recording & { on: boolean }; note: () => void } }).__cal;
    w.note();
    w.rec.on = false;
    return { click: w.rec.click, pushed: w.rec.pushed, frames: w.rec.frames, states: w.rec.states } as Recording;
  });

/**
 * What a state of the page is, for the month its address names (`target`; `null`: the address names none):
 * - `month`: that month, whole: its heading, every one of its days and no other, links that lead from it.
 * - `waiting`: the loading sentence, the month's name when the address names one, and nothing that can be pressed.
 * - `failed`: the same with the reason in the place of the loading sentence.
 * Anything else comes back as a sentence that says what is wrong with it.
 */
function kindOf(s: Snap, target: string | null, lang: Lang, answer?: string): string {
  const w = WORDS[lang];
  const name = target ? nameOf(target, lang) : null;
  const of = answer ?? target;
  if (s.month !== null) {
    // A month is on the page: it has to be the one this address is answered with, whole.
    if (!of) return `a month (${s.month}) under an address that had not been answered`;
    const bad: string[] = [];
    if (s.month !== of) bad.push(`data-month ${s.month}`);
    if (s.h1 !== nameOf(of, lang)) bad.push(`heading "${s.h1}"`);
    if (s.days !== daysIn(of) || s.dayMonths.join() !== of) bad.push(`${s.days} days of ${s.dayMonths.join("+") || "no month"}`);
    if (s.busy || s.alert) bad.push(`"${s.busy ?? s.alert}" beside the month`);
    for (const href of s.steps) if (href !== `/calendar/${shift(of, -1)}` && href !== `/calendar/${shift(of, 1)}`) bad.push(`a paging link to ${href}`);
    for (const href of s.dayLinks) if (!href.startsWith(`/calendar/${target ?? ""}?day=${of}-`) && !href.startsWith(`/calendar?day=${of}-`) && !href.startsWith(`/digest/${of}-`)) bad.push(`a day link to ${href}`);
    if (s.panel && !s.panel.startsWith(`day:${of}-`) && s.panel !== `rest:${of}`) bad.push(`the panel shows ${s.panel}`);
    return bad.length ? `${of} expected, but: ${[...new Set(bad)].join("; ")}` : "month";
  }
  const bad: string[] = [];
  if (s.h1 !== name) bad.push(`heading "${s.h1}"`);
  if (s.days) bad.push(`${s.days} days of ${s.dayMonths.join("+")}`);
  if (s.steps.length) bad.push(`paging links to ${s.steps.join(", ")}`);
  if (s.dayLinks.length) bad.push(`${s.dayLinks.length} day links`);
  if (s.panel) bad.push(`the panel shows ${s.panel}`);
  if (s.busy && s.alert) bad.push("both the loading sentence and a failure");
  if (!s.busy && !s.alert) bad.push("neither a month nor a loading sentence");
  if (s.busy && s.busy !== w.loading) bad.push(`loading sentence "${s.busy}"`);
  if (bad.length) return `waiting for ${target ?? "the current month"} expected, but: ${bad.join("; ")}`;
  return s.alert ? `failed:${s.alert}` : "waiting";
}

/**
 * Holds the answers to the reads of one month (`null`: the read with no month, which the address `/calendar` makes) back
 * from the page: for `ms` when given, until `release()` otherwise. The core has answered each one when the page asked.
 * With `fail` the page gets a gateway's 503 page in the place of the answer.
 */
async function hold(page: Page, month: string | null, opts: { ms?: number; fail?: boolean } = {}) {
  let holding = true;
  let asked = 0;
  const kept: (() => Promise<void>)[] = [];
  const mine = (url: URL) => url.pathname === "/v1/calendar" && url.searchParams.get("month") === month;
  const handler = async (route: Route) => {
    if (route.request().method() !== "GET") return route.continue();
    asked++;
    if (!holding) return route.continue();
    const response = opts.fail ? null : await route.fetch();
    const give = () =>
      (response ? route.fulfill({ response }) : route.fulfill({ status: 503, contentType: "text/html", body: "<html><body><h1>503 Service Unavailable</h1></body></html>" })).catch(() => undefined);
    if (opts.ms !== undefined) {
      await sleep(opts.ms);
      return give();
    }
    kept.push(give);
  };
  await page.route(mine, handler);
  return {
    asked: () => asked,
    release: async () => {
      holding = false;
      for (const give of kept.splice(0)) await give();
    },
    stop: async () => {
      holding = false;
      for (const give of kept.splice(0)) await give();
      await page.unroute(mine, handler);
    },
  };
}

/** What `holdInPage` keeps in the page: how often each month was asked for, and the way to let the held answer go. */
interface Late {
  asked: Record<string, number>;
  give: (() => void) | null;
}

/**
 * Holds the answer to the reads of one month back inside the page, so that it can be let go at an exact moment of the
 * page's own work (`give()`), which a test cannot time from outside the browser. The core has answered when the page asked.
 */
async function holdInPage(page: Page, month: string) {
  await page.evaluate((held) => {
    const real = window.fetch.bind(window);
    const kept: Late = { asked: {}, give: null };
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.origin);
      if (url.pathname !== "/v1/calendar") return real(input, init);
      const of = url.searchParams.get("month") ?? "";
      kept.asked[of] = (kept.asked[of] ?? 0) + 1;
      if (of !== held) return real(input, init);
      return real(input, init).then(async (res) => {
        const body = await res.text();
        return new Promise<Response>((resolve) => {
          kept.give = () => resolve(new Response(body, { status: res.status, headers: res.headers }));
        });
      });
    };
    (window as unknown as { __late: Late }).__late = kept;
  }, month);
}

/** The months the page asked the core for, in order (`null`: the read with no month). */
function reads(page: Page) {
  const months: (string | null)[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/v1/calendar" && r.method() === "GET") months.push(url.searchParams.get("month"));
  });
  return months;
}

/** The month is on the page, whole, under its own address. */
async function expectMonth(page: Page, month: string, lang: Lang, path = `/calendar/${month}`) {
  await expect(shownMonth(page)).toHaveAttribute("data-month", month);
  await expect(cal(page).locator(".month-nav h1")).toHaveText(nameOf(month, lang));
  await expect(cal(page).locator(".cal-large [data-day]")).toHaveCount(daysIn(month));
  expect(new URL(page.url()).pathname).toBe(path);
  const rec = await page.evaluate(() => (window as unknown as { __cal?: { note: () => void; rec: { states: Snap[] } } }).__cal?.rec.states.slice(-1)[0] ?? null);
  if (rec) expect(kindOf(rec, path === "/calendar" ? null : month, lang, month)).toBe("month");
}

/** The page says it is waiting for the month in its address, and nothing of another month is on it. */
async function expectWaiting(page: Page, month: string | null, lang: Lang) {
  await expect(waitingSign(page)).toHaveText(WORDS[lang].loading);
  await expect(shownMonth(page)).toHaveCount(0);
  await expect(cal(page).locator(".cal-large")).toHaveCount(0);
  await expect(cal(page).locator(".month-nav a")).toHaveCount(0);
  if (month) {
    await expect(cal(page).locator(".month-nav h1")).toHaveText(nameOf(month, lang));
    // Both paging controls are in their places and cannot be pressed; neither gives a reason that is not true yet.
    await expect(cal(page).locator('.month-nav [aria-disabled="true"]')).toHaveCount(2);
    // (A reason that goes away leaves an empty `title` behind, which says nothing: what is read is the text.)
    expect(await cal(page).locator(".month-nav .btn").evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""))).toEqual(["", ""]);
  } else {
    await expect(cal(page).locator(".month-nav")).toHaveCount(0);
  }
  await expect(page.locator('[data-testid="day-panel"], [data-testid="month-rest"]')).toHaveCount(0);
  // They do not look pressable either: dimmed, no link, the pointer passes through them.
  const look = await cal(page).locator(".month-nav .btn").evaluateAll((els) =>
    els.map((e) => {
      const s = getComputedStyle(e);
      return { tag: e.tagName, href: e.getAttribute("href"), disabled: e.getAttribute("aria-disabled"), pointer: s.pointerEvents, dimmed: Number(s.opacity) < 1, cursor: s.cursor };
    }),
  );
  for (const control of look) expect(control).toEqual({ tag: "SPAN", href: null, disabled: "true", pointer: "none", dimmed: true, cursor: "default" });
}

/** One press, as the page got it: what was under the pointer, and what the page showed and where it was at that moment. */
interface Press {
  t: number;
  trusted: boolean;
  path: string;
  /** The paging control or the day that was pressed, if the press landed on one. */
  on: "step" | "day" | null;
  /** Where it leads, when it is a link. */
  href: string | null;
  disabled: boolean;
  day: string | null;
  heading: string | null;
  /** The page was waiting for the month in its address: no month was on it. */
  waiting: boolean;
}
interface Actions {
  presses: Press[];
  /** Every address written to History, in order. */
  writes: { t: number; url: string }[];
}

/** From now on: every press the page gets and every address it writes to History. */
async function actions(page: Page) {
  await page.evaluate(() => {
    const log: Actions = { presses: [], writes: [] };
    document.addEventListener(
      "click",
      (ev) => {
        const el = ev.target instanceof Element ? ev.target : null;
        const control = el?.closest(".calendar-page .month-nav .btn, .calendar-page .cal-large .cal-day") ?? null;
        log.presses.push({
          t: performance.now(),
          trusted: ev.isTrusted,
          path: location.pathname + location.search,
          on: control ? (control.matches(".month-nav .btn") ? "step" : "day") : null,
          href: control?.getAttribute("href") ?? null,
          disabled: control?.getAttribute("aria-disabled") === "true",
          day: control?.getAttribute("data-day") ?? null,
          heading: document.querySelector(".calendar-page .month-nav h1")?.textContent ?? null,
          waiting: !document.querySelector(".calendar-page [data-month]"),
        });
      },
      true,
    );
    for (const how of ["pushState", "replaceState"] as const) {
      const write = history[how];
      history[how] = function (this: History, ...args: Parameters<History["pushState"]>) {
        write.apply(this, args);
        log.writes.push({ t: performance.now(), url: String(args[2]) });
      };
    }
    (window as unknown as { __actions: Actions }).__actions = log;
  });
  return () => page.evaluate(() => (window as unknown as { __actions: Actions }).__actions);
}

/** Every read the page makes of the core from now on, in order: the path with its query. */
function requests(page: Page) {
  const made: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/v1/") && r.method() === "GET") made.push(url.pathname + url.search);
  });
  return made;
}
const monthsAsked = (made: string[]) => made.filter((p) => p.startsWith("/v1/calendar")).map((p) => new URL(p, "http://x").searchParams.get("month"));
const digestsAsked = (made: string[]) => made.flatMap((p) => /^\/v1\/digests\/(\d{4}-\d{2}-\d{2})$/.exec(p)?.[1] ?? []);

/**
 * What holds of every press, whenever it landed: a paging control that could be pressed led from the month in the
 * address (the one the heading named) to the month next to it, and wrote that address; a day that could be pressed was
 * a day of the month in the address. Nothing that looked pressable did nothing, and nothing of another month was pressed.
 */
function expectPressesFit(log: Actions, lang: Lang) {
  for (const p of log.presses) {
    expect(p.trusted, "a real press").toBe(true);
    const at = /^\/calendar\/(\d{4}-\d{2})/.exec(p.path)?.[1];
    if (!at) continue;
    if (p.on === "step" && !p.disabled) {
      expect(p.waiting, `a paging control could be pressed while ${at} was awaited`).toBe(false);
      expect(p.heading).toBe(nameOf(at, lang));
      expect([`/calendar/${shift(at, -1)}`, `/calendar/${shift(at, 1)}`], `at ${p.path} a paging control led to ${p.href}`).toContain(p.href);
      const wrote = log.writes.find((x) => x.t >= p.t && x.url === p.href);
      expect(wrote, `the press on the control to ${p.href} changed the address`).toBeTruthy();
    }
    if (p.on === "day") {
      expect(p.waiting, `a day could be pressed while ${at} was awaited`).toBe(false);
      expect(p.day?.slice(0, 7), `at ${p.path} the day ${p.day} was pressed`).toBe(at);
      if (p.href?.startsWith("/calendar")) expect(p.href).toBe(`/calendar/${at}?day=${p.day}`);
    }
  }
}

const centre = async (page: Page, selector: string, nth = 0) => {
  const box = (await cal(page).locator(selector).nth(nth).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const settle = (page: Page) => page.waitForTimeout(400);
/** What the service worker sends when a notification arrives while the page is open: the app's ordinary refresh. */
const refreshApp = (page: Page) => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "refresh" } })));

for (const lang of ["zh", "en"] as const) {
  const w = WORDS[lang];

  test.describe(`QA #139 in ${lang === "zh" ? "Chinese" : "English"}`, () => {
    // The browser speaks the account's language: in another one the app mounts again when it signs in.
    test.use({ locale: lang === "zh" ? "zh-CN" : "en-US" });
    test.beforeEach(async ({ request }) => reset(request, lang === "en" ? { account_lang: "en" } : {}));

    for (const dir of ["this month → the month before", "the month before → this month"] as const) {
      for (const speed of ["held", "ordinary"] as const) {
        test(`${dir}, ${speed === "held" ? `the answer held ${HELD_MS} ms` : "an ordinary answer"}: every frame after the address changed is the target month or says it is waiting`, async ({ page }, info) => {
          const cur = thisMonth();
          const prev = shift(cur, -1);
          const [from, to, rel] = dir.startsWith("this") ? ([cur, prev, "prev"] as const) : ([prev, cur, "next"] as const);
          await signIn(page, `/calendar/${cur}`);
          await expectMonth(page, cur, lang);
          if (from === prev) {
            await step(page, "prev").click();
            await expectMonth(page, prev, lang);
          }
          if (speed === "held") await hold(page, to, { ms: HELD_MS });
          await watch(page);
          await step(page, rel).click();
          await expectMonth(page, to, lang);
          await settle(page);
          const rec = await taken(page);

          expect(rec.click, "the click was seen").not.toBeNull();
          expect(rec.pushed, "the address changed").not.toBeNull();
          const t0 = rec.click!;
          const path = `/calendar/${to}`;
          // Frames drawn after the address changed. (Before it, the page is still at the month that is being left.)
          const after = rec.frames.filter((f) => f.t >= rec.pushed!);
          const kinds = after.map((f) => (f.path === path ? kindOf(f, to, lang) : `the address is ${f.path}`));
          const at = (k: string, last = false) => {
            const i = last ? kinds.lastIndexOf(k) : kinds.indexOf(k);
            return i < 0 ? null : Math.round((after[i].t - t0) * 10) / 10;
          };
          const wrong = kinds.filter((k) => k !== "month" && k !== "waiting");
          const fromName = nameOf(from, lang);
          const old = after.filter((f) => f.h1 === fromName || f.dayMonths.includes(from) || f.month === from);
          console.log(
            `[qa-139] ${JSON.stringify({
              project: info.project.name, lang, from, to, speed,
              address_changed_ms: Math.round((rec.pushed! - t0) * 10) / 10,
              frames_after: after.length,
              frames_old_month: old.length,
              old_month_first_last_ms: old.length ? [Math.round((old[0].t - t0) * 10) / 10, Math.round((old[old.length - 1].t - t0) * 10) / 10] : null,
              frames_waiting: kinds.filter((k) => k === "waiting").length,
              waiting_first_last_ms: [at("waiting"), at("waiting", true)],
              target_first_frame_ms: at("month"),
              frames_wrong: wrong.length,
            })}`,
          );

          // 1. Every frame: the target month, or a page that says it is waiting for it.
          expect([...new Set(wrong)], "frames that were neither the target month nor waiting for it").toEqual([]);
          expect(old.length, "frames that still showed the month that was left").toBe(0);
          // 2. The same of every state the content went through, drawn or not.
          const states = rec.states.filter((s) => s.path === path).map((s) => kindOf(s, to, lang));
          expect([...new Set(states.filter((k) => k !== "month" && k !== "waiting"))], "states that were neither").toEqual([]);
          // 3. It waited, visibly, and then showed the month and kept it.
          expect(states[0], "the first state under the new address").toBe("waiting");
          expect(states[states.length - 1]).toBe("month");
          expect(states.indexOf("month"), "once the month is there it stays").toBe(states.lastIndexOf("waiting") + 1);
          expect(kinds[kinds.length - 1]).toBe("month");
          if (speed === "held") {
            // About a second and a half of frames, all of them waiting.
            expect(kinds.filter((k) => k === "waiting").length).toBeGreaterThan(30);
            expect(at("month")!).toBeGreaterThanOrEqual(HELD_MS);
          }
        });
      }
    }

    test("while the month in the address has not answered, nothing of the month that was left can be pressed, in either direction", async ({ page, isMobile }) => {
      const cur = thisMonth();
      const prev = shift(cur, -1);
      const asked = reads(page);
      await signIn(page, `/calendar/${cur}`);
      await expectMonth(page, cur, lang);

      for (const [to, rel] of [
        [prev, "prev"],
        [cur, "next"],
      ] as const) {
        // Where the controls and the first day of the month that is being left are.
        const spots = [await centre(page, ".month-nav .btn", 0), await centre(page, ".month-nav .btn", 1), await centre(page, ".cal-large .cal-day", 0), await centre(page, ".cal-large .cal-day", 14)];
        const held = await hold(page, to);
        const before = asked.length;
        await step(page, rel).click();
        await expect(page).toHaveURL(new RegExp(`/calendar/${to}$`));
        await expectWaiting(page, to, lang);

        // Pressing where they were, and Enter, does nothing: the address stays, and no other month is asked for.
        for (const at of spots) await page.mouse.click(at.x, at.y);
        await page.keyboard.press("Enter");
        await settle(page);
        expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(`/calendar/${to}`);
        expect(asked.slice(before), `the reads made while ${to} was awaited`).toEqual([to]);
        await expectWaiting(page, to, lang);

        await held.stop();
        await expectMonth(page, to, lang);
        // The links are the target month's own.
        await expect(step(page, "prev")).toHaveAttribute("href", `/calendar/${shift(to, -1)}`);
        if (to === cur) {
          await expect(step(page, "next")).toHaveCount(0);
          await expect(cal(page).locator('.month-nav [aria-disabled="true"]')).toHaveAttribute("title", w.noLater);
        } else {
          await expect(step(page, "next")).toHaveAttribute("href", `/calendar/${cur}`);
        }
        const dayLinks = await cal(page).locator(".cal-large a[href]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
        for (const href of dayLinks) expect(href.startsWith(isMobile ? `/digest/${to}-` : `/calendar/${to}?day=${to}-`), `a day of ${to} leads to ${href}`).toBe(true);
        if (!isMobile) expect(dayLinks.length).toBeGreaterThan(0);
        expect(asked.slice(before)).toEqual([to]);
      }
    });

    // The two actions of the tester's receipt 7337126381 (web#68 "Done when" 5 and 6): a second press on the paging control,
    // and a press on a day, while the month in the address is on its way. Real presses at fixed places on the screen, the
    // second one about 60 ms after the first when the answer is held, at once when it is not; every press, every address
    // written to History and every read of the core is recorded.
    for (const dir of ["this month → the month before", "the month before → this month"] as const) {
      for (const speed of ["held", "ordinary"] as const) {
        const how = speed === "held" ? `the answer held ${HELD_MS} ms` : "an ordinary answer";

        test(`a second press on the paging control, ${dir}, ${how}: it is plainly blocked while the month loads, and takes effect once it has`, async ({ page }) => {
          const cur = thisMonth();
          const prev = shift(cur, -1);
          const [from, to, rel] = dir.startsWith("this") ? ([cur, prev, "prev"] as const) : ([prev, cur, "next"] as const);
          await signIn(page, `/calendar/${cur}`);
          await expectMonth(page, cur, lang);
          if (from === prev) {
            await step(page, "prev").click();
            await expectMonth(page, prev, lang);
          }
          const spot = await centre(page, ".month-nav .btn", rel === "prev" ? 0 : 1);
          const other = await centre(page, ".month-nav .btn", rel === "prev" ? 1 : 0);
          if (speed === "held") await hold(page, to, { ms: HELD_MS });
          await settle(page);
          const made = requests(page);
          const pressed = await actions(page);

          await page.mouse.click(spot.x, spot.y);
          if (speed === "held") {
            await page.waitForTimeout(60);
            await expectWaiting(page, to, lang);
          }
          await page.mouse.click(spot.x, spot.y);
          if (speed === "held") await page.mouse.click(other.x, other.y);
          await expect(waitingSign(page)).toHaveCount(0);
          await settle(page);
          await expect(waitingSign(page)).toHaveCount(0);

          const log = await pressed();
          expectPressesFit(log, lang);
          // The first press was on the control, which could be pressed and led to the next month.
          expect(log.presses[0]).toMatchObject({ on: "step", disabled: false, href: `/calendar/${to}`, path: `/calendar/${from}`, waiting: false });
          // Where the page is now is where its presses led, one month for each press that took effect, and it asked for those months.
          const went = log.writes.map((x) => x.url);
          expect(went[0]).toBe(`/calendar/${to}`);
          const end = went[went.length - 1].replace("/calendar/", "");
          expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(`/calendar/${end}`);
          expect(monthsAsked(made)).toEqual(went.map((u) => u.replace("/calendar/", "")));
          await expectMonth(page, end, lang);
          if (speed === "held") {
            // Both later presses came while the month was loading, on controls that could not be pressed: nothing was under the pointer.
            expect(log.presses).toHaveLength(3);
            for (const p of log.presses.slice(1)) {
              expect(p).toMatchObject({ on: null, waiting: true, path: `/calendar/${to}`, heading: nameOf(to, lang) });
              expect(p.t - log.presses[0].t).toBeLessThan(HELD_MS);
            }
            expect(went).toEqual([`/calendar/${to}`]);
            // Now that it has loaded, the same press goes one month further, and that month is asked for.
            if (rel === "prev") {
              await page.mouse.click(spot.x, spot.y);
              await expectMonth(page, shift(to, -1), lang);
              expect(monthsAsked(made)).toEqual([to, shift(to, -1)]);
              expect((await pressed()).writes.map((x) => x.url)).toEqual([`/calendar/${to}`, `/calendar/${shift(to, -1)}`]);
            } else {
              // At this month there is no later one: the control says so, and the other one leads back.
              await expect(cal(page).locator('.month-nav [aria-disabled="true"]')).toHaveAttribute("title", w.noLater);
              await page.mouse.click(other.x, other.y);
              await expectMonth(page, prev, lang);
              expect(monthsAsked(made)).toEqual([to, prev]);
            }
            expectPressesFit(await pressed(), lang);
          }
        });

        test(`a press on a day, ${dir}, ${how}: it is plainly blocked while the month loads; a day that is chosen is the one in the address, in the panel and asked for`, async ({ page, isMobile }) => {
          const cur = thisMonth();
          const prev = shift(cur, -1);
          const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
          const [from, to, rel] = dir.startsWith("this") ? ([cur, prev, "prev"] as const) : ([prev, cur, "next"] as const);
          await signIn(page, `/calendar/${cur}`);
          await expectMonth(page, cur, lang);
          if (from === prev) {
            await step(page, "prev").click();
            await expectMonth(page, prev, lang);
          }
          const spot = await centre(page, ".month-nav .btn", rel === "prev" ? 0 : 1);
          // The first day of the month that is being left: the one the tester pressed.
          const day1 = await centre(page, ".cal-large .cal-day", 0);
          if (speed === "held") await hold(page, to, { ms: HELD_MS });
          await settle(page);
          const made = requests(page);
          const pressed = await actions(page);

          await page.mouse.click(spot.x, spot.y);
          if (speed === "held") {
            await page.waitForTimeout(60);
            await expectWaiting(page, to, lang);
          }
          await page.mouse.click(day1.x, day1.y);
          await expect(waitingSign(page)).toHaveCount(0);
          await settle(page);

          const log = await pressed();
          expectPressesFit(log, lang);
          expect(log.presses[0]).toMatchObject({ on: "step", disabled: false, href: `/calendar/${to}`, path: `/calendar/${from}` });
          // No day of the month that was left was asked for, whenever the second press landed.
          for (const day of digestsAsked(made)) expect(day.slice(0, 7), `the digest of ${day} was asked for`).toBe(to);
          const chosenBy = (await page.evaluate(() => location.pathname + location.search)).replace(`/calendar/${to}`, "");
          if (speed === "held") {
            // The press came while the month was loading: there was no day to press, and nothing was chosen.
            expect(log.presses).toHaveLength(2);
            expect(log.presses[1]).toMatchObject({ on: null, waiting: true, path: `/calendar/${to}`, day: null });
            expect(log.presses[1].t - log.presses[0].t).toBeLessThan(HELD_MS);
            expect(log.writes.map((x) => x.url)).toEqual([`/calendar/${to}`]);
            expect(chosenBy, "no day is left in the address").toBe("");
          }
          if (new URL(page.url()).pathname.startsWith("/digest/")) {
            // A narrow screen, and the press landed on a day with a digest once the month had loaded: that day's own page.
            expect(isMobile).toBe(true);
            expect(new URL(page.url()).pathname.slice(8, 15)).toBe(to);
            return;
          }
          await expectMonth(page, to, lang);
          const panel = page.getByTestId("panel");
          const marked = cal(page).locator(".cal-large [aria-current]");
          if (chosenBy === "") {
            // Nothing chosen: no day is marked, and the panel (wide screens) is the month's own with nothing chosen.
            await expect(marked).toHaveCount(0);
            if (!isMobile && to === cur) await expect(panel.getByTestId("day-panel")).toHaveAttribute("data-day", today);
            if (!isMobile && to !== cur) await expect(panel.getByTestId("month-rest")).toHaveAttribute("data-rest-month", to);
          } else {
            // The press landed once the month had loaded (an ordinary answer, a wide screen): the day of this month under the pointer.
            expect(chosenBy).toBe(`?day=${to}-01`);
            await expect(marked).toHaveAttribute("data-day", `${to}-01`);
            await expect(panel.getByTestId("day-panel")).toHaveAttribute("data-day", `${to}-01`);
          }
          if (isMobile) return;

          // Now that the month is there: the same press chooses its first day, and the address, the marked day, the panel
          // and what is asked for all name that day. A refresh keeps the choice.
          const before = made.length;
          if (chosenBy === "") await page.mouse.click(day1.x, day1.y);
          await expect(page).toHaveURL(new RegExp(`/calendar/${to}\\?day=${to}-01$`));
          await expect(marked).toHaveAttribute("data-day", `${to}-01`);
          await expect(panel.getByTestId("day-panel")).toHaveAttribute("data-day", `${to}-01`);
          await refreshApp(page);
          await settle(page);
          await expect(page).toHaveURL(new RegExp(`/calendar/${to}\\?day=${to}-01$`));
          await expect(marked).toHaveAttribute("data-day", `${to}-01`);
          await expect(panel.getByTestId("day-panel")).toHaveAttribute("data-day", `${to}-01`);
          for (const day of digestsAsked(made.slice(before))) expect(day).toBe(`${to}-01`);
          expectPressesFit(await pressed(), lang);
        });
      }
    }

    test("the read of the month in the address fails: the failure is said for that month, and the month that was left does not come back", async ({ page }) => {
      const cur = thisMonth();
      const prev = shift(cur, -1);
      await signIn(page, `/calendar/${cur}`);
      await expectMonth(page, cur, lang);

      for (const [from, to, rel] of [
        [cur, prev, "prev"],
        [prev, cur, "next"],
      ] as const) {
        const failing = await hold(page, to, { ms: 300, fail: true });
        await watch(page);
        await step(page, rel).click();
        await expect(cal(page).locator('[role="alert"]')).toHaveText(w.failed);
        await settle(page);
        // The month the failure is about is named; nothing of the other month is on the page, and nothing can be pressed.
        await expect(cal(page).locator(".month-nav h1")).toHaveText(nameOf(to, lang));
        await expect(shownMonth(page)).toHaveCount(0);
        await expect(cal(page).locator(".cal-large")).toHaveCount(0);
        await expect(cal(page).locator(".month-nav a")).toHaveCount(0);
        await expect(page.locator('[data-testid="day-panel"], [data-testid="month-rest"]')).toHaveCount(0);
        const rec = await taken(page);
        const states = rec.states.filter((s) => s.path === `/calendar/${to}`).map((s) => kindOf(s, to, lang));
        expect([...new Set(states)], `the states under /calendar/${to}`).toEqual(["waiting", `failed:${w.failed}`]);
        const frames = rec.frames.filter((f) => f.t >= rec.pushed!).map((f) => kindOf(f, to, lang));
        expect([...new Set(frames)].sort()).toEqual(["waiting", `failed:${w.failed}`].sort());
        expect(failing.asked()).toBe(1);

        // The way back still works, and the month that was left is read again there.
        await failing.stop();
        await page.goBack();
        await expectMonth(page, from, lang);
        // On to the other direction from the month before.
        if (from === cur) {
          await step(page, "prev").click();
          await expectMonth(page, prev, lang);
        }
      }
    });

    test("the same month asked again (a refresh) keeps the month on the page: no loading sentence, at a month's address and at the one with no month", async ({ page }) => {
      const cur = thisMonth();
      for (const [path, asks] of [
        [`/calendar/${cur}`, cur],
        ["/calendar", null],
      ] as const) {
        if (path.endsWith(cur)) await signIn(page, path);
        else await page.goto(path);
        await expectMonth(page, cur, lang, path);
        const held = await hold(page, asks);
        await watch(page);
        await refreshApp(page);
        await expect.poll(() => held.asked(), { message: "the refresh asked for the month again" }).toBe(1);
        await settle(page);
        // The answer is on its way: the month is still there, whole, and nothing says "loading".
        await expect(waitingSign(page)).toHaveCount(0);
        await expectMonth(page, cur, lang, path);
        await held.stop();
        await settle(page);
        await expectMonth(page, cur, lang, path);
        const rec = await taken(page);
        const target = asks;
        expect([...new Set(rec.states.map((s) => kindOf(s, target, lang, cur)))], "every state through the refresh").toEqual(["month"]);
        expect([...new Set(rec.frames.map((f) => kindOf(f, target, lang, cur)))], "every frame through the refresh").toEqual(["month"]);
        expect(held.asked()).toBe(1);
      }
    });

    test("back to the address with no month: the month that was left is not shown there, and the current month comes when it answers", async ({ page }) => {
      const cur = thisMonth();
      const prev = shift(cur, -1);
      await signIn(page, "/calendar");
      await expectMonth(page, cur, lang, "/calendar");
      // From the address with no month to a month: the current month is not shown under the month's address.
      const first = await hold(page, prev);
      await watch(page);
      await step(page, "prev").click();
      await expectWaiting(page, prev, lang);
      await first.stop();
      await expectMonth(page, prev, lang);
      const there = (await taken(page)).states.filter((s) => s.path === `/calendar/${prev}`).map((s) => kindOf(s, prev, lang));
      expect([...new Set(there)]).toEqual(["waiting", "month"]);

      // And back: the address names no month, so the page names none while it waits.
      const held = await hold(page, null);
      await watch(page);
      await page.goBack();
      await expect(page).toHaveURL(/\/calendar$/);
      await expectWaiting(page, null, lang);
      await settle(page);
      await expectWaiting(page, null, lang);
      await held.stop();
      await expectMonth(page, cur, lang, "/calendar");
      const back = (await taken(page)).states.filter((s) => s.path === "/calendar").map((s) => kindOf(s, null, lang, cur));
      expect([...new Set(back)]).toEqual(["waiting", "month"]);
    });

    test("an answer that comes late, for a month already left, changes nothing", async ({ page }) => {
      const cur = thisMonth();
      const prev = shift(cur, -1);
      await signIn(page, `/calendar/${cur}`);
      await expectMonth(page, cur, lang);
      const held = await hold(page, prev);
      await step(page, "prev").click();
      await expectWaiting(page, prev, lang);
      // Back before the month answered: this month is read again and shown.
      await page.goBack();
      await expectMonth(page, cur, lang);
      await watch(page);
      await held.stop();
      await settle(page);
      await expectMonth(page, cur, lang);
      const rec = await taken(page);
      expect([...new Set(rec.states.map((s) => kindOf(s, cur, lang)))]).toEqual(["month"]);
      expect(held.asked()).toBe(1);
    });

    test("an answer for the month just left that lands before the page has asked again for the month it is back at: the month stays, with no loading sentence", async ({ page }) => {
      // `useLoad` starts the read for a new address in an effect, after the page is drawn for it. Until that effect has run,
      // the read made for the address before is still its latest one, and its answer is taken. This case lets the answer for
      // the month that was left go in exactly that moment.
      const cur = thisMonth();
      const prev = shift(cur, -1);
      await signIn(page, `/calendar/${cur}`);
      await expectMonth(page, cur, lang);
      await holdInPage(page, prev);
      await step(page, "prev").click();
      await expectWaiting(page, prev, lang);
      // The core has answered for the month before; the page has not been given the answer.
      await expect.poll(() => page.evaluate(() => (window as unknown as { __late: Late }).__late.give !== null)).toBe(true);
      await watch(page);
      const at = await page.evaluate(async () => {
        const kept = (window as unknown as { __late: Late }).__late;
        // With no frame to wait for, the effect runs a little later (the fallback timer of the library), which leaves room.
        const frame = window.requestAnimationFrame;
        window.requestAnimationFrame = () => 0;
        const back = new Promise((done) => addEventListener("popstate", done, { once: true }));
        history.back();
        await back;
        await Promise.resolve();
        // The page is drawn for the month it is back at, from the answer it still has for it, and has not asked again.
        const shown = document.querySelector(".calendar-page [data-month]")?.getAttribute("data-month") ?? null;
        const before = { ...kept.asked };
        kept.give!();
        await new Promise((done) => setTimeout(done, 20));
        const after = { ...kept.asked };
        window.requestAnimationFrame = frame;
        return { path: location.pathname, shown, before, after };
      });
      expect(at.path).toBe(`/calendar/${cur}`);
      expect(at.shown).toBe(cur);
      // The late answer was given to the page before it asked for this month again (the count starts after its first read).
      // Taking that answer draws the page once more, which is also what makes it ask: by then the answer is already in.
      expect(at.before[cur] ?? 0).toBe(0);
      expect(at.after[cur] ?? 0).toBeLessThanOrEqual(1);
      await expect.poll(() => page.evaluate((m) => (window as unknown as { __late: Late }).__late.asked[m] ?? 0, cur), { message: "the page asked for this month again" }).toBe(1);
      await settle(page);
      await expectMonth(page, cur, lang);
      const rec = await taken(page);
      const states = rec.states.filter((s) => s.path === `/calendar/${cur}`).map((s) => kindOf(s, cur, lang));
      expect(states.length).toBeGreaterThan(0);
      expect([...new Set(states)], "every state from the moment the page was back at this month").toEqual(["month"]);
    });

    test("paging with the keyboard goes on: the control of the same direction has the keyboard when the month is there, and the heading is the same element", async ({ page }) => {
      const cur = thisMonth();
      const prev = shift(cur, -1);
      await signIn(page, `/calendar/${cur}`);
      await expectMonth(page, cur, lang);
      // The heading announces a change of its text (`aria-live`) only when it is the same element before and after.
      await cal(page).locator(".month-nav h1").evaluate((el) => void ((el as unknown as { __same?: boolean }).__same = true));
      const sameHeading = () => cal(page).locator(".month-nav h1").evaluate((el) => (el as unknown as { __same?: boolean }).__same === true);

      const held = await hold(page, prev);
      await step(page, "prev").focus();
      await page.keyboard.press("Enter");
      await expectWaiting(page, prev, lang);
      expect(await sameHeading(), "the heading while it waits").toBe(true);
      // The control that was pressed is gone with its month; nothing else has taken the keyboard.
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      await held.stop();
      await expectMonth(page, prev, lang);
      expect(await sameHeading(), "the heading when the month is there").toBe(true);
      await expect(step(page, "prev")).toBeFocused();

      // Enter again goes one month further back, from the month that is shown.
      await page.keyboard.press("Enter");
      await expectMonth(page, shift(prev, -1), lang);
      await expect(step(page, "prev")).toBeFocused();

      // Forward: the same for Next; at this month there is no later one, and the other control takes the keyboard.
      await step(page, "next").focus();
      await page.keyboard.press("Enter");
      await expectMonth(page, prev, lang);
      await expect(step(page, "next")).toBeFocused();
      await page.keyboard.press("Enter");
      await expectMonth(page, cur, lang);
      await expect(step(page, "next")).toHaveCount(0);
      await expect(step(page, "prev")).toBeFocused();
      expect(await sameHeading()).toBe(true);
    });
  });
}
