// The daily digest's list from 761 px (web#350): what is decided without a browser.
import { describe, expect, it } from "vitest";
import { afterChange, dayIn, digestBase, monthGrid, monthSpan, neighbours, pickedOf, rowAfter, rowHref, rowsOf, shiftMonth, weekdaysFrom, worthLine, daysBeside, shiftDay, weekOf } from "../src/digest-desk";

const days = (...all: string[]) => all.map((day) => ({ day, read: true }));
const digest = {
  worth: [{ item_id: "w1", title: "W1", line: "l1" }, { item_id: "w2", title: "W2", line: "l2" }],
  rest: [{ item_id: "r1", title: "R1" }, { item_id: "gone", title: "G", available: false }, { item_id: "r2", title: "R2", signal: "seen", can_restore: true }],
};

describe("the month's grid", () => {
  it("December 2026 starts on a Tuesday: one empty cell before the 1st with Monday first, and every row is whole", () => {
    const cells = monthGrid("2026-12", 1);
    expect(cells.length % 7).toBe(0);
    expect(cells.slice(0, 3)).toEqual([null, "2026-12-01", "2026-12-02"]);
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(cells.indexOf("2026-12-14") % 7).toBe(0);
  });
  it("with Sunday first the 1st of December 2026 is the third cell", () => {
    expect(monthGrid("2026-12", 7).indexOf("2026-12-01")).toBe(2);
  });
  it("February has 28 days, 29 in a leap year; a month that starts on the first weekday has no empty cell before it", () => {
    expect(monthGrid("2026-02").filter(Boolean)).toHaveLength(28);
    expect(monthGrid("2028-02").filter(Boolean)).toHaveLength(29);
    expect(monthGrid("2026-06")[0]).toBe("2026-06-01");
  });
  it("what is not a month has no grid", () => {
    expect(monthGrid("latest")).toEqual([]);
    expect(monthGrid("2026-13")).toEqual([]);
  });
  it("the heads of the columns are days that fall on those weekdays", () => {
    expect(weekdaysFrom(1).map((d) => new Date(`${d}T00:00:00Z`).getUTCDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(weekdaysFrom(7).map((d) => new Date(`${d}T00:00:00Z`).getUTCDay())).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("turning a month crosses the year both ways", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-05", 0)).toBe("2026-05");
  });
  it("the months that can be turned to run from the first digest's to this month, or to the last digest's when that is later", () => {
    expect(monthSpan(days("2026-10-30", "2026-12-01"), "2026-12-14")).toEqual({ first: "2026-10", last: "2026-12" });
    expect(monthSpan([], "2026-12-14")).toEqual({ first: "2026-12", last: "2026-12" });
    expect(monthSpan(days("2027-01-02"), "2026-12-31")).toEqual({ first: "2026-12", last: "2027-01" });
  });
});

describe("today, and the days beside a day", () => {
  it("the day is the one the time zone is in", () => {
    const at = new Date("2026-12-14T15:30:00Z");
    expect(dayIn("UTC", at)).toBe("2026-12-14");
    expect(dayIn("Asia/Shanghai", at)).toBe("2026-12-14");
    expect(dayIn("Australia/Sydney", at)).toBe("2026-12-15");
    expect(dayIn("America/Los_Angeles", new Date("2026-12-14T03:00:00Z"))).toBe("2026-12-13");
  });
  it("a zone the browser does not know falls back to the browser's own and still gives a day", () => {
    expect(dayIn("Nowhere/Nothing", new Date("2026-12-14T12:00:00Z"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("the neighbours are the nearest days with a digest, whatever the order of the list; the ends have none", () => {
    const all = days("2026-12-13", "2026-12-09", "2026-12-11");
    expect(neighbours(all, "2026-12-11")).toEqual({ previous: "2026-12-09", next: "2026-12-13" });
    expect(neighbours(all, "2026-12-13")).toEqual({ previous: "2026-12-11", next: null });
    expect(neighbours(all, "2026-12-09")).toEqual({ previous: null, next: "2026-12-11" });
  });
  it("a day with no digest of its own still has neighbours; no day has none", () => {
    expect(neighbours(days("2026-12-09", "2026-12-13"), "2026-12-10")).toEqual({ previous: "2026-12-09", next: "2026-12-13" });
    expect(neighbours(days("2026-12-09"), undefined)).toEqual({ previous: null, next: null });
  });
});

describe("the row the address names", () => {
  it("an item, the question, the summary, or nothing", () => {
    expect(pickedOf("?item=it_1")).toEqual({ part: "item", id: "it_1" });
    expect(pickedOf("?part=question")).toEqual({ part: "question" });
    expect(pickedOf("?part=summary")).toEqual({ part: "summary" });
    expect(pickedOf("")).toBeNull();
    expect(pickedOf("?part=unreadable")).toBeNull();
  });
  it("an item named wins over a part", () => {
    expect(pickedOf("?part=question&item=x")).toEqual({ part: "item", id: "x" });
  });
  it("a row's address is under its day's; the summary is the day's own address unless it has to name itself", () => {
    expect(digestBase("latest")).toBe("/digest");
    expect(digestBase("2026-12-13")).toBe("/digest/2026-12-13");
    expect(rowHref("/digest", { part: "item", id: "a b" })).toBe("/digest?item=a%20b");
    expect(rowHref("/digest/2026-12-13", { part: "question" })).toBe("/digest/2026-12-13?part=question");
    expect(rowHref("/digest", { part: "summary" })).toBe("/digest");
    expect(rowHref("/digest", { part: "summary" }, true)).toBe("/digest?part=summary");
  });
  it("every address a row has is read back as that row", () => {
    for (const row of rowsOf(digest)) expect(pickedOf(rowHref("/digest", row, true).slice("/digest".length))).toEqual(row);
  });
});

describe("the rows and the one to move on to", () => {
  it("the summary, what is worth a deep dive, the rest, the question; a deleted item is not a row", () => {
    expect(rowsOf(digest)).toEqual([{ part: "summary" }, { part: "item", id: "w1" }, { part: "item", id: "w2" }, { part: "item", id: "r1" }, { part: "item", id: "r2" }, { part: "question" }]);
    expect(rowsOf({ worth: [], rest: [] })).toEqual([{ part: "summary" }, { part: "question" }]);
  });
  it("after an item comes the row under it: the next item, across the two parts, and the question after the last", () => {
    const rows = rowsOf(digest);
    expect(rowAfter(rows, "w1")).toEqual({ part: "item", id: "w2" });
    expect(rowAfter(rows, "w2")).toEqual({ part: "item", id: "r1" });
    expect(rowAfter(rows, "r1")).toEqual({ part: "item", id: "r2" });
    expect(rowAfter(rows, "r2")).toEqual({ part: "question" });
    expect(rowAfter(rows, "nobody")).toBeNull();
    expect(rowAfter(rows, "gone")).toBeNull();
  });
});

describe("a mark made beside the rows", () => {
  it("an item worth a deep dive that is marked goes to the end of the rest, with its mark and the way back", () => {
    const next = afterChange(digest, "w1", { signal: "seen", in_queue: false })!;
    expect(next.worth.map((w) => w.item_id)).toEqual(["w2"]);
    expect(next.rest.at(-1)).toMatchObject({ item_id: "w1", title: "W1", signal: "seen", in_queue: false, can_restore: true });
  });
  it("added to the deep-dive queue it goes there too", () => {
    expect(afterChange(digest, "w2", { in_queue: true, signal: null })!.rest.at(-1)).toMatchObject({ item_id: "w2", in_queue: true, signal: null });
  });
  it("a mark taken back from an item worth a deep dive changes nothing", () => {
    expect(afterChange(digest, "w1", { signal: null, in_queue: false })).toBeNull();
  });
  it("a line of the rest says its new mark and stays where it is; with the mark taken back it has no way back", () => {
    const marked = afterChange(digest, "r1", { signal: "not_interested", in_queue: false })!;
    expect(marked.rest.map((r) => r.item_id)).toEqual(["r1", "gone", "r2"]);
    expect(marked.rest[0]).toMatchObject({ signal: "not_interested", can_restore: true });
    expect(afterChange(digest, "r2", { signal: null, in_queue: false })!.rest[2]).toMatchObject({ signal: null, in_queue: false, can_restore: false });
  });
  it("an item the digest does not have, or one that was deleted, changes nothing", () => {
    expect(afterChange(digest, "nobody", { signal: "seen" })).toBeNull();
    expect(afterChange(digest, "gone", { signal: "seen" })).toBeNull();
  });
});

describe("what the digest says of an item (web#352)", () => {
  it("an item worth a deep dive has its sentence, without the space around it", () => {
    expect(worthLine(digest, "w2")).toBe("l2");
    expect(worthLine({ worth: [{ item_id: "a", line: "  said  " }] }, "a")).toBe("said");
  });
  it("an item of the rest, an item the digest does not have, an empty sentence, a core that sends none, no digest: nothing", () => {
    expect(worthLine(digest, "r1")).toBeNull();
    expect(worthLine(digest, "nope")).toBeNull();
    expect(worthLine({ worth: [{ item_id: "a", line: "   " }] }, "a")).toBeNull();
    expect(worthLine({ worth: [{ item_id: "a" } as never] }, "a")).toBeNull();
    expect(worthLine(null, "a")).toBeNull();
  });
  it("marked, the item is one of the rest and has no sentence any more", () => {
    expect(worthLine(afterChange(digest, "w1", { signal: "seen" }), "w1")).toBeNull();
  });
});

// Ticket 904: the day before and the day after are one day away, whether they have a digest or not.
describe("the day before and the day after, one day at a time", () => {
  it("moves by calendar days across the ends of months and years, and across a leap day", () => {
    expect(shiftDay("2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-12-16", -7)).toBe("2026-12-09");
  });
  it("goes forward as far as today and back as far as the first digest, skipping no day between", () => {
    expect(daysBeside("2026-12-14", "2026-12-11", "2026-12-16")).toEqual({ previous: "2026-12-13", next: "2026-12-15" });
    expect(daysBeside("2026-12-16", "2026-12-11", "2026-12-16")).toEqual({ previous: "2026-12-15", next: null });
    expect(daysBeside("2026-12-11", "2026-12-11", "2026-12-16")).toEqual({ previous: null, next: "2026-12-12" });
    // A day before the first digest (entered by its address): no further back, forward a day at a time.
    expect(daysBeside("2026-12-01", "2026-12-11", "2026-12-16")).toEqual({ previous: null, next: "2026-12-02" });
  });
  it("goes nowhere when there is no digest at all, and is not stopped on the way back when the history is not known", () => {
    expect(daysBeside("2026-12-16", null, "2026-12-16")).toEqual({ previous: null, next: null });
    expect(daysBeside("2026-12-10", undefined, "2026-12-16")).toEqual({ previous: "2026-12-09", next: "2026-12-11" });
    expect(daysBeside(undefined, "2026-12-11", "2026-12-16")).toEqual({ previous: null, next: null });
  });
});

// Ticket 908: the week a phone shows under the page's name (ticket 904, the second part).
describe("the week a day is in", () => {
  it("is seven days, Monday first, with the day in it", () => {
    // 16 December 2026 is a Wednesday.
    expect(weekOf("2026-12-16")).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    for (const day of ["2026-12-14", "2026-12-17", "2026-12-20"]) expect(weekOf(day), day).toEqual(weekOf("2026-12-16"));
    // A Monday is the first of its own week and a Sunday the last of its own.
    expect(weekOf("2026-12-21")[0]).toBe("2026-12-21");
    expect(weekOf("2026-12-13")[6]).toBe("2026-12-13");
    expect(weekOf("2026-12-13")[0]).toBe("2026-12-07");
  });

  it("goes over the end of a month and of a year as the days go", () => {
    expect(weekOf("2026-12-01")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weekOf("2026-11-30")).toEqual(weekOf("2026-12-01"));
    expect(weekOf("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weekOf("2026-12-31")).toEqual(weekOf("2027-01-01"));
    // The end of February, in a year with 29 days and in one with 28.
    expect(weekOf("2028-03-01")).toEqual(["2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02", "2028-03-03", "2028-03-04", "2028-03-05"]);
    expect(weekOf("2027-03-01")[0]).toBe("2027-03-01");
    expect(weekOf("2027-02-28")).toEqual(["2027-02-22", "2027-02-23", "2027-02-24", "2027-02-25", "2027-02-26", "2027-02-27", "2027-02-28"]);
  });

  it("every day of a year is in exactly one week, at the place its weekday has", () => {
    for (let d = "2026-01-01"; d <= "2026-12-31"; d = shiftDay(d, 1)) {
      const week = weekOf(d);
      expect(week, d).toHaveLength(7);
      expect(week.indexOf(d), d).toBe((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7);
      for (let i = 1; i < 7; i++) expect(week[i], d).toBe(shiftDay(week[i - 1], 1));
    }
  });

  it("begins on the day it is told to: Sunday first", () => {
    expect(weekOf("2026-12-16", 0)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]);
    expect(weekOf("2026-12-13", 7)[0]).toBe("2026-12-13");
  });
});
