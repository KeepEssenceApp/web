// web#139 (f): the words of the group at the top of Today and of the item page's line about where the item is. The
// group and that line do not say "dispatch" or "triage" in either language, and the sentence that did is gone from the
// table. What the page draws with them is in `e2e/web-139.spec.ts`.
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { zh } from "../src/i18n/zh";
import { read } from "./helpers";

const KEYS = ["today.waiting", "today.more_waiting", "today.received_working", "today.received_reading"] as const;

describe("Today's group of what was just saved: its words", () => {
  it("the four sentences are the settled ones in Chinese, and each has an English one", () => {
    const z = zh as Record<string, string>, e = en as Record<string, string>;
    expect(KEYS.map((k) => z[k])).toEqual(["刚存入的", "还有 {n} 条在处理", "已收到，正在处理", "已收到，正在解读"]);
    expect(KEYS.map((k) => e[k])).toEqual(["Just saved", "{n} more being worked on", "Received, working on it", "Received, reading it"]);
  });

  it("“刚存入，等分派” and “waiting for triage” are in neither table, and the key that held them is gone", () => {
    expect(Object.keys(zh)).not.toContain("today.just_saved");
    expect(Object.keys(en)).not.toContain("today.just_saved");
    expect(Object.values(zh).join("\n")).not.toMatch(/等分派/);
    expect(Object.values(en).join("\n")).not.toMatch(/waiting for triage/i);
    for (const file of ["src/components/Cards.tsx", "src/pages/ItemPage.tsx", "src/pages/Today.tsx"]) expect(read(file), file).not.toContain("today.just_saved");
  });

  it("none of the group's sentences says 分派, 初筛, triage or dispatch", () => {
    const z = zh as Record<string, string>, e = en as Record<string, string>;
    for (const k of KEYS) {
      expect(z[k], k).not.toMatch(/分派|初筛/);
      expect(e[k], k).not.toMatch(/triage|dispatch/i);
    }
  });

  it("the row names no assistant: it does not use the sentence that does", () => {
    const source = read("src/components/Cards.tsx");
    const rowCode = source.slice(source.indexOf("export function WaitingRow"));
    expect(rowCode).not.toContain("today.given_to");
    expect(rowCode).not.toContain("dispatch_to");
  });
});
