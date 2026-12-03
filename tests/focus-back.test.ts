// Where the keyboard goes when the core refuses an action (internal-qa#145, Project's ruling 7377338501 §2): the table of
// that ruling, row by row. What is on the page is found by `focusBack`; this is the choice it makes.
import { describe, expect, it } from "vitest";
import { backTo } from "../src/focus-back";

describe("the keyboard after a refusal", () => {
  it("a button of the item was pressed and is back: that button", () => {
    expect(backTo({ free: true, named: false, button: true, row: true })).toBe("button");
    expect(backTo({ free: true, named: false, button: true, row: false })).toBe("button");
  });

  it("the group's name was pressed since: the item's row, back where it was, not the button", () => {
    expect(backTo({ free: true, named: true, button: true, row: true })).toBe("row");
    expect(backTo({ free: true, named: true, button: false, row: true })).toBe("row");
  });

  it("a swipe, or the button is not on the page any more: the item's row", () => {
    expect(backTo({ free: true, named: false, button: false, row: true })).toBe("row");
  });

  it("the user has the keyboard somewhere else: it stays there, whatever is on the page", () => {
    for (const named of [true, false]) for (const button of [true, false]) for (const row of [true, false]) expect(backTo({ free: false, named, button, row })).toBeNull();
  });

  it("neither the button nor the row is on the page (the user has left the list): nothing", () => {
    expect(backTo({ free: true, named: false, button: false, row: false })).toBeNull();
    expect(backTo({ free: true, named: true, button: false, row: false })).toBeNull();
    // The name was pressed and only the button is there: the keyboard is not put on a button the user did not go back to.
    expect(backTo({ free: true, named: true, button: true, row: false })).toBeNull();
  });
});
