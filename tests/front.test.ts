// web#137: each time Today comes back to the front it asks for its list once, quietly. Here: when a report from the
// browser counts as a coming back (`src/front.ts`), and how Today is wired to it. `e2e/web-137.spec.ts` has the page.
import { describe, expect, it } from "vitest";
import { FRONT_ONCE_MS, comesBack } from "../src/front";
import { read } from "./helpers";

describe("web#137: a coming back to the front", () => {
  it("counts when no other one counted in the second before it", () => {
    const at = Date.parse("2026-12-05T12:00:00Z");
    expect(FRONT_ONCE_MS).toBe(1000);
    // The first one of a page: nothing counted before it.
    expect(comesBack(at, -FRONT_ONCE_MS)).toBe(true);
    // The same coming back, reported again in the same moment and a little later: one.
    expect(comesBack(at, at)).toBe(false);
    expect(comesBack(at + 40, at)).toBe(false);
    expect(comesBack(at + FRONT_ONCE_MS - 1, at)).toBe(false);
    // A second later it is another coming back.
    expect(comesBack(at + FRONT_ONCE_MS, at)).toBe(true);
    expect(comesBack(at + 5 * 60000, at)).toBe(true);
  });

  it("is not held up by a clock that was set back", () => {
    const at = Date.parse("2026-12-05T12:00:00Z");
    expect(comesBack(at - 1, at)).toBe(true);
    expect(comesBack(at - 24 * 3600000, at)).toBe(true);
  });
});

describe("web#137: how the page hears of it, and what Today asks", () => {
  const lib = read("src/lib.ts");
  const hook = lib.slice(lib.indexOf("export function useFront("), lib.indexOf("// One unbroken word"));
  const today = read("src/pages/Today.tsx");

  it("hears the page become visible again and a kept page shown again, and has no timer", () => {
    expect(hook).toContain('document.addEventListener("visibilitychange", front)');
    expect(hook).toContain('window.addEventListener("pageshow", kept)');
    // Only a page that was kept and is shown again: the showing of a page that was loaded is not a coming back.
    expect(hook).toContain("if (ev.persisted) front();");
    expect(hook).toContain('if (document.visibilityState !== "visible") return;');
    expect(hook).not.toMatch(/setInterval|setTimeout/);
    // What it added is taken away again.
    expect(hook).toContain('document.removeEventListener("visibilitychange", front)');
    expect(hook).toContain('window.removeEventListener("pageshow", kept)');
  });

  it("Today asks only with a list on the page and nothing in it waiting, quietly, and tells the page when the list differs", () => {
    const calls = today.split("\n").filter((line) => line.includes("useFront("));
    expect(calls.map((line) => line.trim())).toEqual(["useFront(!!items.data && waiting.length === 0, () => items.poll(() => refresh.set((n) => n + 1)));"]);
    // The ask at a coming back is the silent one: a failure of it changes nothing on the page.
    expect(calls[0]).not.toContain("showFailure");
    // The two asks that were there are as they were, and show a failure (QA #116).
    expect(today).toContain("const askAgain = () => items.poll(landed, { showFailure: true });");
    expect(today).toContain("useWatch(waiting.length > 0, askAgain);");
    expect(today).toContain("useWatch(!!items.error, askAgain);");
  });
});
