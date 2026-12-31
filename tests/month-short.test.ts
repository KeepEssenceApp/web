// Ticket 908: the month as the phone's digest page writes it on the button that opens the whole month (ticket 904,
// the second part): "12月" in Chinese, "Dec" in English. The year is not in it.
import { beforeAll, describe, expect, it, vi } from "vitest";

let i18n: typeof import("../src/i18n");

beforeAll(async () => {
  // The language module expects a page around it: storage for the language, and the document's language.
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  i18n = await import("../src/i18n");
});

const months = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

describe("a month's short name", () => {
  it("in Chinese is the month's number and 月, for every month, without the year", () => {
    i18n.setLang("zh");
    for (const year of [2026, 2027]) for (const [i, month] of months(year).entries()) expect(i18n.monthShort(month), month).toBe(`${i + 1}月`);
  });

  it("in English is the month's first three letters (four where the language's own rules write Sept), for every month, without the year", () => {
    i18n.setLang("en");
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (const year of [2026, 2027]) for (const [i, month] of months(year).entries()) expect(i18n.monthShort(month), month).toMatch(new RegExp(`^${names[i]}t?$`));
  });

  it("is the month that was asked for whatever the clock's zone: the first and the last month of a year", () => {
    i18n.setLang("zh");
    expect([i18n.monthShort("2026-01"), i18n.monthShort("2026-12")]).toEqual(["1月", "12月"]);
    i18n.setLang("en");
    expect([i18n.monthShort("2026-01"), i18n.monthShort("2026-12")]).toEqual(["Jan", "Dec"]);
  });
});
