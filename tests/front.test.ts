// web#137: each time Today comes back to the front it asks for its list once, quietly. Here: when a report from the
// browser counts as a coming back (`src/front.ts`), which refresh comes with the list that was read (the same file), and
// how Today and the column beside it are wired to them. `e2e/web-137.spec.ts` has the page.
import { describe, expect, it } from "vitest";
import { FRONT_ONCE_MS, comesBack, listOf, listReadFor } from "../src/front";
import type { Item } from "../src/types";
import { read } from "./helpers";

describe("web#137: a coming back to the front", () => {
  it("with nothing that said the page had gone anywhere, counts when no other one counted in the second before it", () => {
    const at = Date.parse("2026-12-05T12:00:00Z");
    expect(FRONT_ONCE_MS).toBe(1000);
    // The first one of a page: nothing counted before it.
    expect(comesBack(at, -FRONT_ONCE_MS, false)).toBe(true);
    // The same coming back, reported again in the same moment and a little later: one.
    expect(comesBack(at, at, false)).toBe(false);
    expect(comesBack(at + 40, at, false)).toBe(false);
    expect(comesBack(at + FRONT_ONCE_MS - 1, at, false)).toBe(false);
    // A second later it is another coming back.
    expect(comesBack(at + FRONT_ONCE_MS, at, false)).toBe(true);
    expect(comesBack(at + 5 * 60000, at, false)).toBe(true);
  });

  it("counts however soon after the last one when the page was behind something, or left, in between (QA on web#140)", () => {
    const at = Date.parse("2026-12-05T12:00:00Z");
    // QA's case: back, away, and back again 650 ms after the first time.
    expect(comesBack(at + 650, at, true)).toBe(true);
    expect(comesBack(at, at, true)).toBe(true);
    expect(comesBack(at + 1, at, true)).toBe(true);
    expect(comesBack(at + FRONT_ONCE_MS, at, true)).toBe(true);
  });

  it("is not held up by a clock that was set back", () => {
    const at = Date.parse("2026-12-05T12:00:00Z");
    expect(comesBack(at - 1, at, false)).toBe(true);
    expect(comesBack(at - 24 * 3600000, at, false)).toBe(true);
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
    expect(hook).toContain('document.addEventListener("visibilitychange", seen)');
    expect(hook).toContain('window.addEventListener("pageshow", kept)');
    // Only a page that was kept and is shown again: the showing of a page that was loaded is not a coming back.
    expect(hook).toContain("if (ev.persisted) seen();");
    expect(hook).not.toMatch(/setInterval|setTimeout/);
    // What it added is taken away again.
    expect(hook).toContain('document.removeEventListener("visibilitychange", seen)');
    expect(hook).toContain('window.removeEventListener("pageshow", kept)');
  });

  it("hears the page go behind something else and be left, whether it would ask or not (QA on web#140)", () => {
    // A page that is not visible has gone away: the report after it counts, however soon.
    expect(hook).toContain('if (document.visibilityState !== "visible") return void (away = true);');
    expect(hook).toContain('window.addEventListener("pagehide", left)');
    expect(hook).toContain('window.removeEventListener("pagehide", left)');
    expect(hook).toContain("if (!comesBack(now, last, away)) return;");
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

  it("the list is not read a second time for the refresh that ask raises, by Today or by the column beside it (QA on web#140)", () => {
    // Today: the refreshes it raised itself for a list it had just read are taken off what makes the list be read.
    expect(today).toContain("const items = useLoad(api.today, [tick - own.current]);");
    const told = today.slice(today.indexOf("const told = (next: Item[]) => {"), today.indexOf("useFront("));
    expect(told).toContain("own.current++;");
    expect(told).toContain("listReadFor(at, next);");
    expect(told).toContain("refresh.set(at);");
    // The asks of QA #116 raise the refresh as they did: the list is read again for theirs.
    expect(today).toContain("if (prev === undefined || next.some((i) => i.analysis && was.has(i.id))) refresh.set((n) => n + 1);");
    // The calendar and the day's count are asked for at every refresh, that one too.
    expect(today).toContain("const calLoad = useLoad(async () => ({ tick, calendar: await api.calendar() }), [tick]);");
    expect(today).toContain("const savedLoad = useLoad(async () => ({ tick, status: await api.status() }), [tick]);");
    // The column: handed that list for that refresh, and never for the read it starts with.
    expect(panels).toContain("const items = useLoad(async () => (tick === opened.current ? undefined : listOf(tick)) ?? api.today(), [tick]);");
    expect(panels).toContain("const opened = useRef(tick);");
  });
});
