// web#137: each time Today comes back to the front it asks for its list once, quietly. Here: when a report from the
// browser counts as a coming back (`src/front.ts`), which refresh comes with the list that was read (the same file), and
// how Today and the column beside it are wired to them. `e2e/web-137.spec.ts` has the page.
import { describe, expect, it } from "vitest";
import { FRONT_ONCE_MS, listOf, listReadFor, sameComingBack, type FrontReport } from "../src/front";
import type { Item } from "../src/types";
import { read } from "./helpers";

describe("web#137: which reports that the page is at the front are one coming back", () => {
  const at = Date.parse("2026-12-05T12:00:00Z");
  const shown = (ms: number): FrontReport => ({ at: at + ms, by: "shown" });
  const visible = (ms: number): FrontReport => ({ at: at + ms, by: "visible" });

  it("only the two a browser gives when it brings a kept page back: the other kind of report, within the second, nothing in between", () => {
    expect(FRONT_ONCE_MS).toBe(1000);
    // Shown again, then visible again; and the other way round.
    expect(sameComingBack(visible(0), shown(0), false)).toBe(true);
    expect(sameComingBack(visible(40), shown(0), false)).toBe(true);
    expect(sameComingBack(shown(40), visible(0), false)).toBe(true);
    expect(sameComingBack(visible(FRONT_ONCE_MS - 1), shown(0), false)).toBe(true);
    // A second later they are not one coming back.
    expect(sameComingBack(visible(FRONT_ONCE_MS), shown(0), false)).toBe(false);
    expect(sameComingBack(visible(5 * 60000), shown(0), false)).toBe(false);
  });

  it("the first report of a page, and the one after a pair was found, have nothing to be the second of", () => {
    expect(sameComingBack(visible(0), null, false)).toBe(false);
    expect(sameComingBack(shown(0), null, false)).toBe(false);
  });

  it("a report after the page was behind something, or left, is a coming back of its own however soon (QA on web#140)", () => {
    // QA's case: back, away, and back again 650 ms after the first time.
    expect(sameComingBack(visible(650), visible(0), true)).toBe(false);
    // Also when it is the other kind of report: the page was away between the two.
    expect(sameComingBack(visible(650), shown(0), true)).toBe(false);
    expect(sameComingBack(shown(1), visible(0), true)).toBe(false);
  });

  it("two reports of the same kind are two, with or without a going away between them: nothing is merged that is not that pair", () => {
    expect(sameComingBack(visible(0), visible(0), false)).toBe(false);
    expect(sameComingBack(visible(650), visible(0), false)).toBe(false);
    expect(sameComingBack(shown(650), shown(0), false)).toBe(false);
  });

  it("a clock that was set back takes nothing for one", () => {
    expect(sameComingBack(visible(-1), shown(0), false)).toBe(false);
    expect(sameComingBack(visible(-24 * 3600000), shown(0), false)).toBe(false);
  });
});

describe("web#413: a window that has the keyboard again is a coming back too, and one with the tab that is visible again", () => {
  const at = Date.parse("2026-12-17T05:06:00+11:00");
  const visible = (ms: number): FrontReport => ({ at: at + ms, by: "visible" });
  const focused = (ms: number): FrontReport => ({ at: at + ms, by: "focused" });
  const lib = read("src/lib.ts");
  const hook = lib.slice(lib.indexOf("export function useFront("), lib.indexOf("// One unbroken word"));

  it("a tab that comes back is visible again and has the keyboard again within the second: one coming back, in either order", () => {
    expect(sameComingBack(focused(5), visible(0), false)).toBe(true);
    expect(sameComingBack(visible(5), focused(0), false)).toBe(true);
    // Not when the window was behind another one in between, nor a second later.
    expect(sameComingBack(focused(5), visible(0), true)).toBe(false);
    expect(sameComingBack(focused(FRONT_ONCE_MS), visible(0), false)).toBe(false);
    // The window alone, after another window had the keyboard: nothing to be the second of.
    expect(sameComingBack(focused(0), null, true)).toBe(false);
  });

  it("the keyboard given back counts only after it was given away, and giving it away is going behind something", () => {
    expect(hook).toContain('window.addEventListener("blur", blurred)');
    expect(hook).toContain('window.addEventListener("focus", focused)');
    expect(hook).toContain('window.removeEventListener("blur", blurred)');
    expect(hook).toContain('window.removeEventListener("focus", focused)');
    const blurred = hook.slice(hook.indexOf("const blurred = () => {"), hook.indexOf("const focused = () => {"));
    expect(blurred).toContain("unfocused = true;");
    expect(blurred).toContain("away = true;");
    const again = hook.slice(hook.indexOf("const focused = () => {"), hook.indexOf('document.addEventListener("visibilitychange", visible)'));
    expect(again).toContain("if (!unfocused) return;");
    expect(again).toContain('front("focused");');
    // Still no timer: a page nobody comes back to asks for nothing.
    expect(hook).not.toMatch(/setInterval|setTimeout/);
  });

  it("pressing the entry of the page that is open tells the page, and Today asks for its list once, quietly, as at a coming back", () => {
    const shell = read("src/components/Shell.tsx");
    expect(shell).toContain("onClick={e.id === current ? () => pressedHere.set((n) => n + 1) : undefined}");
    const today = read("src/pages/Today.tsx");
    const press = today.slice(today.indexOf("const pressed = useStore(pressedHere);"), today.indexOf("// A phone takes Today off the page for an item"));
    expect(press).toContain("if (pressed === pressedWas.current) return;");
    expect(press).toContain("if (items.data && waiting.length === 0) items.poll(told);");
    expect(press).not.toContain("showFailure");
    expect(press).not.toContain("refresh.set");
  });
});

describe("web#137: the list a coming back read comes with the refresh raised for it, and with no other", () => {
  const list = (id: string) => [{ id }] as unknown as Item[];

  it("is given for that refresh only", () => {
    const first = list("it_1");
    listReadFor(4, first);
    expect(listOf(4)).toBe(first);
    // Every other refresh (a save made on the page, an analysis that landed, a load) reads the list itself.
    expect(listOf(3)).toBeUndefined();
    expect(listOf(5)).toBeUndefined();
  });

  it("the next coming back's list takes its place", () => {
    const second = list("it_2");
    listReadFor(6, second);
    expect(listOf(6)).toBe(second);
    expect(listOf(4)).toBeUndefined();
  });

  it("an empty list is a list too", () => {
    const none: Item[] = [];
    listReadFor(7, none);
    expect(listOf(7)).toBe(none);
  });
});

describe("web#137: how the page hears of it, and what Today asks", () => {
  const lib = read("src/lib.ts");
  const hook = lib.slice(lib.indexOf("export function useFront("), lib.indexOf("// One unbroken word"));
  const today = read("src/pages/Today.tsx");
  const panels = read("src/components/Panels.tsx");

  it("hears the page become visible again and a kept page shown again, and has no timer", () => {
    expect(hook).toContain('document.addEventListener("visibilitychange", visible)');
    expect(hook).toContain('window.addEventListener("pageshow", kept)');
    // Only a page that was kept and is shown again: the showing of a page that was loaded is not a coming back.
    expect(hook).toContain('if (ev.persisted) front("shown");');
    expect(hook).not.toMatch(/setInterval|setTimeout/);
    // What it added is taken away again.
    expect(hook).toContain('document.removeEventListener("visibilitychange", visible)');
    expect(hook).toContain('window.removeEventListener("pageshow", kept)');
  });

  it("hears the page go behind something else and be left, whether it would ask or not (QA on web#140)", () => {
    // A page that is not visible has gone away: the report after it counts, however soon.
    expect(hook).toContain('if (document.visibilityState !== "visible") return void (away = true);');
    expect(hook).toContain('window.addEventListener("pagehide", left)');
    expect(hook).toContain('window.removeEventListener("pagehide", left)');
    // The second report of a pair is passed over, and nothing can be the second of that pair again.
    expect(hook).toContain("if (sameComingBack(report, last, away)) return void (last = null);");
    // It listens for as long as the page is there: a going away while something else was asking is still one.
    expect(hook).toContain("}, []);");
    expect(hook).not.toContain("if (!on) return;");
    // Whether it asks is decided at the coming back.
    expect(hook).toContain("if (wanted.current) latest.current();");
  });

  it("Today asks only with a list on the page and nothing in it waiting, quietly, and tells the page when the list differs", () => {
    const calls = today.split("\n").filter((line) => line.includes("useFront("));
    expect(calls.map((line) => line.trim())).toEqual(["useFront(!!items.data && waiting.length === 0, () => items.poll(told));"]);
    // The ask at a coming back is the silent one: a failure of it changes nothing on the page.
    expect(calls[0]).not.toContain("showFailure");
    // The two asks that were there are as they were, and show a failure (QA #116).
    expect(today).toContain("const askAgain = () => items.poll(landed, { showFailure: true });");
    expect(today).toContain("useWatch(waiting.length > 0, askAgain);");
    expect(today).toContain("useWatch(!!items.error, askAgain);");
  });

  it("the list is not read a second time for the refresh that ask raises, and the column beside Today does not read it at all (QA on web#140, web#285)", () => {
    // Today: the refreshes it raised itself for a list it had just read are taken off what makes the list be read.
    expect(today).toContain("const items = useLoad(readToday, [tick - own.current]);");
    const told = today.slice(today.indexOf("const told = (next: Item[]) => {"), today.indexOf("useFront("));
    expect(told).toContain("own.current++;");
    expect(told).toContain("listReadFor(at, next);");
    expect(told).toContain("refresh.set(at);");
    // The asks of QA #116 raise the refresh as they did: the list is read again for theirs.
    expect(today).toContain("if (prev === undefined || next.some((i) => i.analysis && was.has(i.id))) refresh.set((n) => n + 1);");
    // The calendar and the day's count are asked for at every refresh, that one too.
    expect(today).toContain("const calLoad = useLoad(async () => ({ tick, calendar: await api.calendar() }), [tick]);");
    expect(today).toContain("const savedLoad = useLoad(async () => ({ tick, status: await api.status() }), [tick]);");
    // The column beside the list does not read the list at all any more (web#285): it is told the list's rows by
    // Today (`todayRows`), so there is no second read to keep from happening.
    expect(panels).not.toContain("api.today()");
    expect(today).toContain("todayRows.set(");
  });
});
