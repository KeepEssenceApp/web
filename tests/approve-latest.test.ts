// The same short code open in more than one tab (web#148): the browser keeps the address the approval page was last
// opened with, per code, and a tab opened before that takes it. These are the rules of what is kept and what is taken.
import { describe, expect, it } from "vitest";
import { LATEST_KEPT, LATEST_KEY, OPENED_KEY, newerAddress, noteOpened, opensApproval, type Kept } from "../src/approve-latest";
import { read } from "./helpers";

const store = () => {
  const held = new Map<string, string>();
  return { held, getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v) };
};
/** One browser: what every tab shares, and a tab of it with what is its own. */
const browser = () => {
  const shared = store();
  return { shared, tab: (): Kept => ({ shared, own: store() }) };
};
const at = (code: string, more = "") => `/approve?code=${code}&from=shortcut&name=%E5%AD%98%E5%85%A5%20KeepEssence${more}`;
const KEEP = at("ABCD2345", "&v=706&keep=1");
const PLAIN = at("ABCD2345", "&v=706");

describe("the approval page's newest address, per short code", () => {
  it("only the approval page for that code, as the shortcut opens it, on this site, is ever kept or gone to", () => {
    expect(opensApproval(KEEP, "ABCD2345")).toBe(true);
    expect(opensApproval(at("abcd2345"), "ABCD2345")).toBe(true);
    for (const not of ["/approve?code=ABCD2345&v=706", "/approve?code=WXYZ6789&from=shortcut", "/assistants/devices", "/", "", "/approve", "/approved?code=ABCD2345&from=shortcut", "https://example.org/approve?code=ABCD2345&from=shortcut", "//example.org/approve?code=ABCD2345&from=shortcut", "javascript:alert(1)"])
      expect(opensApproval(not, "ABCD2345"), not).toBe(false);
    expect(opensApproval(KEEP, "")).toBe(false);
  });

  it("the tab opened last is the newest: a tab opened before it is given its address, and it is given none itself", () => {
    const b = browser();
    const first = b.tab();
    const later = b.tab();
    noteOpened("ABCD2345", KEEP, first);
    expect(newerAddress("ABCD2345", KEEP, first)).toBeNull();
    noteOpened("ABCD2345", PLAIN, later);
    expect(newerAddress("ABCD2345", KEEP, first)).toBe(PLAIN);
    expect(newerAddress("ABCD2345", PLAIN, later)).toBeNull();
    // The first tab went there: it shows that address now, which changes nothing for either.
    noteOpened("ABCD2345", PLAIN, first);
    expect(newerAddress("ABCD2345", PLAIN, first)).toBeNull();
    expect(newerAddress("ABCD2345", PLAIN, later)).toBeNull();
  });

  it("a tab loaded again, or gone back to, at an address it showed before is not newer than what was opened after it", () => {
    const b = browser();
    const first = b.tab();
    noteOpened("ABCD2345", KEEP, first);
    noteOpened("ABCD2345", PLAIN, b.tab());
    // The phone loads the first tab again: the same tab, at the address it had.
    noteOpened("ABCD2345", KEEP, first);
    expect(newerAddress("ABCD2345", KEEP, first)).toBe(PLAIN);
    // It took the newest address, and is then gone back to the old one.
    noteOpened("ABCD2345", PLAIN, first);
    noteOpened("ABCD2345", KEEP, first);
    expect(newerAddress("ABCD2345", KEEP, first)).toBe(PLAIN);
    // A tab that never showed it is another matter: opened now, it is the newest.
    noteOpened("ABCD2345", KEEP, b.tab());
    expect(newerAddress("ABCD2345", PLAIN, first)).toBe(KEEP);
  });

  it("each code has its own newest address, and only a handful of codes are kept", () => {
    const b = browser();
    const tab = b.tab();
    noteOpened("ABCD2345", KEEP, tab);
    noteOpened("WXYZ6789", at("WXYZ6789", "&v=706"), b.tab());
    expect(newerAddress("ABCD2345", KEEP, tab)).toBeNull();
    expect(newerAddress("WXYZ6789", at("WXYZ6789", "&v=706&keep=1"), tab)).toBe(at("WXYZ6789", "&v=706"));
    for (let n = 0; n < LATEST_KEPT; n++) noteOpened(`CODE000${n}`, at(`CODE000${n}`), b.tab());
    const kept = JSON.parse(b.shared.held.get(LATEST_KEY)!) as [string, string][];
    expect(kept).toHaveLength(LATEST_KEPT);
    expect(kept.map(([code]) => code)).not.toContain("ABCD2345");
    expect(newerAddress("ABCD2345", PLAIN, tab)).toBeNull();
  });

  it("what is not the approval page for the code is not noted, and what is kept but is not such an address is not given", () => {
    const b = browser();
    const tab = b.tab();
    for (const not of ["/approve?code=ABCD2345", "/assistants/devices", "https://example.org/approve?code=ABCD2345&from=shortcut"]) noteOpened("ABCD2345", not, tab);
    expect(b.shared.held.size).toBe(0);
    expect(tab.own.getItem(OPENED_KEY)).toBeNull();
    for (const kept of [
      JSON.stringify([["ABCD2345", "/assistants/devices"]]),
      JSON.stringify([["ABCD2345", "https://example.org/approve?code=ABCD2345&from=shortcut"]]),
      JSON.stringify([["ABCD2345", at("WXYZ6789")]]),
      JSON.stringify([["ABCD2345", 7], "x", null, ["ABCD2345"]]),
      JSON.stringify({ ABCD2345: PLAIN }),
      "{not json",
      "",
    ]) {
      b.shared.held.set(LATEST_KEY, kept);
      expect(newerAddress("ABCD2345", KEEP, tab), kept).toBeNull();
    }
  });

  it("a browser that lets the page keep nothing: nothing is noted, nothing is given, and nothing fails", () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
    const throwing = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    for (const s of [refusing, throwing]) {
      expect(() => noteOpened("ABCD2345", KEEP, { shared: s, own: s })).not.toThrow();
      expect(newerAddress("ABCD2345", KEEP, { shared: s })).toBeNull();
    }
  });

  it("the page notes itself when it is opened and looks for a newer address then, when it comes back to the front, and before either button is carried out; only on the route from the shortcut, and only until it is answered", () => {
    const page = read("src/pages/Approve.tsx");
    expect(page).toContain("const undecided = fromShortcut && !done && !lapsed && !busy;");
    expect(page).toContain("const kept = undecided ? browserKept() : null;");
    expect(page).toContain("if (newer) go(newer, true);");
    expect(page).toContain("const kept = fromShortcut ? browserKept() : null;\n    if (kept) noteOpened(code, here, kept);\n    turned();");
    expect(page).toContain("useFront(undecided, turned);");
    expect(page).toContain("onClick={() => turned() || run(allow())}");
    expect(page).toMatch(/turned\(\) \|\|\s+run\(\s+api\.denyCode\(code\)/);
    // The address is the one the router holds, path and query: the page is told when it changes.
    expect(page).toContain("const here = route.path + route.search;");
  });
});
