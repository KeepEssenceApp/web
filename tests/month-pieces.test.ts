// web#72 (QA #141): the calendar's month heading in Chinese went to a second line between the month's number and 月
// ("2026年11 / 月"). The heading is written in pieces that each stay on one line.
import { describe, expect, it } from "vitest";
import { monthPieces } from "../src/i18n/month";
import { read } from "./helpers";

const months = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
/** The name as `monthName` writes it. */
const nameOf = (month: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

describe("the pieces of a month's name", () => {
  it("are the year with 年 and the month with 月, in Chinese, for every month", () => {
    for (const year of [2025, 2026, 2027]) {
      for (const [i, month] of months(year).entries()) {
        expect(monthPieces(month, "zh-CN"), month).toEqual([`${year}年`, `${i + 1}月`]);
      }
    }
  });

  it("put together are the name letter for letter, in both languages", () => {
    for (const locale of ["zh-CN", "en-GB"]) {
      for (const month of [...months(2026), "2025-12", "2027-01"]) {
        expect(monthPieces(month, locale).join(""), `${locale} ${month}`).toBe(nameOf(month, locale));
      }
    }
  });

  it("are one piece in English: a name written with spaces breaks at its spaces already", () => {
    for (const month of months(2026)) expect(monthPieces(month, "en-GB"), month).toEqual([nameOf(month, "en-GB")]);
    expect(monthPieces("2026-11", "en-GB")).toEqual(["November 2026"]);
  });

  it("never end a piece on a number: a number is not parted from what is written after it", () => {
    for (const month of months(2026)) {
      const pieces = monthPieces(month, "zh-CN");
      for (const piece of pieces) expect(piece, month).toMatch(/^\d+\D+$/);
    }
  });
});

// The browser tests are not run by CI: this much of the heading is checked here.
describe("the calendar's month heading", () => {
  const page = read("src/pages/CalendarPage.tsx");
  const css = read("src/styles/app.css");

  it("marks each piece, and the style sheet keeps a marked piece on one line", () => {
    expect(page).toContain('<span class="month-piece">');
    expect(css).toMatch(/^\.month-nav \.month-piece \{ white-space: nowrap; \}$/m);
  });

  it("has the whole name said when a piece changes, and leaves the one-piece heading as it was", () => {
    // In pieces, going to another month changes only the month's piece; without this only "12月" would be said.
    expect(page).toContain('<h1 aria-live="polite" aria-atomic="true">');
    expect(page).toContain('<h1 aria-live="polite">{monthName(month)}</h1>');
  });

  it("is the only place that marks pieces: the other month names are plain text", () => {
    const marked = [...page.matchAll(/month-piece/g)].length;
    expect(marked).toBe(1);
    expect([...css.matchAll(/month-piece/g)].length).toBe(1);
  });

  it("lets the row wrap rather than reach past the edge when a piece does not fit, in Chinese", () => {
    expect(css).toMatch(/^\.month-nav:lang\(zh\) \{ flex-wrap: wrap; \}$/m);
    expect(css).toMatch(/^\.month-nav:lang\(zh\) h1 \{ flex-basis: 0; \}$/m);
  });

  it("leaves the English rules as they were", () => {
    expect(css).toContain(".month-nav:lang(en) { container-type: inline-size; flex-wrap: wrap; }\n.month-nav:lang(en) h1 { overflow-wrap: normal; flex-basis: 0; }\n@container (width < 460px) {\n  .month-nav:lang(en) h1 { order: -1; flex-basis: 100%; }\n}\n");
  });
});
