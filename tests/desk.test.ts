// web#285: which item the right column of the desktop opens by itself, and which it moves on to after a mark.
import { describe, expect, it } from "vitest";
import { nextOf, restOf, type DeskRow } from "../src/desk";

const rows = (spec: string): DeskRow[] => spec.split(" ").map((s) => ({ id: s.replace("*", ""), handled: s.endsWith("*") }));

describe("the item after a mark", () => {
  it("is the first one below that was not dealt with", () => {
    expect(nextOf(rows("a b c d"), "b")).toBe("c");
    expect(nextOf(rows("a b c* d"), "b")).toBe("d");
  });
  it("with none below, is the first one from the top", () => {
    expect(nextOf(rows("a* b c d"), "d")).toBe("b");
    expect(nextOf(rows("a b* c d*"), "c")).toBe("a");
  });
  it("is never the item itself, marked or not", () => {
    expect(nextOf(rows("a* b c*"), "b")).toBeNull();
    expect(nextOf(rows("a"), "a")).toBeNull();
  });
  it("is nothing when every other one was dealt with", () => {
    expect(nextOf(rows("a* b* c"), "c")).toBeNull();
  });
  it("starts from the top for an item the list does not show", () => {
    expect(nextOf(rows("a* b c"), "x")).toBe("b");
  });
});

describe("with no item named in the address", () => {
  it("a card the search has left out is never the next one", () => {
    const out = new Set(["b"]);
    expect(nextOf(rows("a b c"), "a", out)).toBe("c");
    expect(nextOf(rows("a b c"), "c", out)).toBe("a");
    expect(nextOf(rows("a b"), "a", out)).toBeNull();
  });
  it("waits for the list", () => expect(restOf(null)).toEqual({ none: "wait" }));
  it("an empty list opens nothing", () => expect(restOf([])).toEqual({ none: "empty" }));
  it("the newest item is opened, dealt with or not, while any is left", () => {
    expect(restOf(rows("a b c"))).toEqual({ open: "a" });
    expect(restOf(rows("a* b c"))).toEqual({ open: "a" });
  });
  it("with every item dealt with nothing is opened", () => expect(restOf(rows("a* b*"))).toEqual({ none: "done" }));
});
