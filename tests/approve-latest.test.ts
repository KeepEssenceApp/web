// The same short code open in more than one tab (web#148): the browser keeps the address the approval page was last
// opened with, per code, and a tab opened before that takes it. These are the rules of what is kept and what is taken.
import { afterEach, describe, expect, it, vi } from "vitest";
import { LATEST_KEPT, LATEST_KEY, newerAddress, noteOpened, openedAnew, opensApproval, type Shared } from "../src/approve-latest";
import { read } from "./helpers";

/** What one browser keeps for all of its tabs. */
const browser = () => {
  const held = new Map<string, string>();
  const shared: Shared = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v) };
  return { held, shared };
};
/** One document in a tab: opened (someone went to the address), or brought back (loaded again, gone back to). */
const doc = (shared: Shared, anew = true) => {
  const noted = new Set<string>();
  return { shows: (code: string, address: string) => noteOpened(code, address, shared, anew, noted) };
};
const at = (code: string, more = "") => `/approve?code=${code}&from=shortcut&name=%E5%AD%98%E5%85%A5%20KeepEssence${more}`;
const KEEP = at("ABCD2345", "&v=706&keep=1");
const PLAIN = at("ABCD2345", "&v=706");

afterEach(() => vi.unstubAllGlobals());

describe("the approval page's newest address, per short code", () => {
  it("only the approval page for that code, as the shortcut opens it, on this site, is ever kept or gone to", () => {
    expect(opensApproval(KEEP, "ABCD2345")).toBe(true);
    expect(opensApproval(at("abcd2345"), "ABCD2345")).toBe(true);
    for (const not of ["/approve?code=ABCD2345&v=706", "/approve?code=WXYZ6789&from=shortcut", "/assistants/devices", "/", "", "/approve", "/approved?code=ABCD2345&from=shortcut", "https://example.org/approve?code=ABCD2345&from=shortcut", "//example.org/approve?code=ABCD2345&from=shortcut", "javascript:alert(1)"])
      expect(opensApproval(not, "ABCD2345"), not).toBe(false);
    expect(opensApproval(KEEP, "")).toBe(false);
  });

  it("the page opened last is the newest: a page opened before it is given its address, and it is given none itself", () => {
    const b = browser();
    const first = doc(b.shared);
    const later = doc(b.shared);
    first.shows("ABCD2345", KEEP);
    expect(newerAddress("ABCD2345", KEEP, b.shared)).toBeNull();
    later.shows("ABCD2345", PLAIN);
    expect(newerAddress("ABCD2345", KEEP, b.shared)).toBe(PLAIN);
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBeNull();
    // The first page went there: it shows that address now, which changes nothing for either.
    first.shows("ABCD2345", PLAIN);
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBeNull();
    // And being drawn again, it says nothing twice: a third page opened meanwhile stays the newest.
    doc(b.shared).shows("ABCD2345", KEEP);
    first.shows("ABCD2345", PLAIN);
    later.shows("ABCD2345", PLAIN);
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBe(KEEP);
  });

  it("a page that was brought back (loaded again, gone back to) is not newer than what was opened after it; a page that was opened is, even at an address its tab showed before", () => {
    const b = browser();
    doc(b.shared).shows("ABCD2345", KEEP);
    doc(b.shared).shows("ABCD2345", PLAIN);
    // The phone loads the first tab again: a new document, at the address the tab had, and not opened.
    const again = doc(b.shared, false);
    again.shows("ABCD2345", KEEP);
    expect(newerAddress("ABCD2345", KEEP, b.shared)).toBe(PLAIN);
    // It takes the newest address; that too changes nothing.
    again.shows("ABCD2345", PLAIN);
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBeNull();
    // The shortcut opens the page once more with keep=1, in whichever tab: that is an opening, and the newest.
    doc(b.shared).shows("ABCD2345", KEEP);
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBe(KEEP);
    expect(newerAddress("ABCD2345", KEEP, b.shared)).toBeNull();
    // A page brought back when nothing is kept for its code says nothing either: it stays as it is.
    const empty = browser();
    doc(empty.shared, false).shows("ABCD2345", KEEP);
    expect(empty.held.size).toBe(0);
    expect(newerAddress("ABCD2345", KEEP, empty.shared)).toBeNull();
  });

  it("opened or brought back is what the browser says of the document: loaded again and gone back or forward to are brought back; everything else, and a browser that does not say, is opened", () => {
    const says = (type: string | undefined) => vi.stubGlobal("performance", { getEntriesByType: (kind: string) => (kind === "navigation" && type !== undefined ? [{ type }] : []) });
    says("navigate");
    expect(openedAnew()).toBe(true);
    says("prerender");
    expect(openedAnew()).toBe(true);
    says("reload");
    expect(openedAnew()).toBe(false);
    says("back_forward");
    expect(openedAnew()).toBe(false);
    says(undefined);
    expect(openedAnew()).toBe(true);
    vi.stubGlobal("performance", { getEntriesByType: () => { throw new Error("no"); } });
    expect(openedAnew()).toBe(true);
    vi.stubGlobal("performance", undefined);
    expect(openedAnew()).toBe(true);
  });

  it("each code has its own newest address, and only a handful of codes are kept", () => {
    const b = browser();
    doc(b.shared).shows("ABCD2345", KEEP);
    doc(b.shared).shows("WXYZ6789", at("WXYZ6789", "&v=706"));
    expect(newerAddress("ABCD2345", KEEP, b.shared)).toBeNull();
    expect(newerAddress("WXYZ6789", at("WXYZ6789", "&v=706&keep=1"), b.shared)).toBe(at("WXYZ6789", "&v=706"));
    for (let n = 0; n < LATEST_KEPT; n++) doc(b.shared).shows(`CODE000${n}`, at(`CODE000${n}`));
    const kept = JSON.parse(b.held.get(LATEST_KEY)!) as [string, string][];
    expect(kept).toHaveLength(LATEST_KEPT);
    expect(kept.map(([code]) => code)).not.toContain("ABCD2345");
    expect(newerAddress("ABCD2345", PLAIN, b.shared)).toBeNull();
  });

  it("what is not the approval page for the code is not noted, and what is kept but is not such an address is not given", () => {
    const b = browser();
    const page = doc(b.shared);
    for (const not of ["/approve?code=ABCD2345", "/assistants/devices", "https://example.org/approve?code=ABCD2345&from=shortcut"]) page.shows("ABCD2345", not);
    expect(b.held.size).toBe(0);
    for (const kept of [
      JSON.stringify([["ABCD2345", "/assistants/devices"]]),
      JSON.stringify([["ABCD2345", "https://example.org/approve?code=ABCD2345&from=shortcut"]]),
      JSON.stringify([["ABCD2345", at("WXYZ6789")]]),
      JSON.stringify([["ABCD2345", 7], "x", null, ["ABCD2345"]]),
      JSON.stringify({ ABCD2345: PLAIN }),
      "{not json",
      "",
    ]) {
      b.held.set(LATEST_KEY, kept);
      expect(newerAddress("ABCD2345", KEEP, b.shared), kept).toBeNull();
    }
  });

  it("a browser that lets the page keep nothing: nothing is noted, nothing is given, and nothing fails", () => {
    const refusing: Shared = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
    const throwing: Shared = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    for (const shared of [refusing, throwing]) {
      expect(() => doc(shared).shows("ABCD2345", KEEP)).not.toThrow();
      expect(newerAddress("ABCD2345", KEEP, shared)).toBeNull();
    }
  });

  it("the page notes itself when it is opened and looks for a newer address then, when it comes back to the front, and before either button is carried out; only on the route from the shortcut, and only until it is answered", () => {
    const page = read("src/pages/Approve.tsx");
    expect(page).toContain("const undecided = fromShortcut && !done && !lapsed && !busy;");
    expect(page).toContain("const shared = undecided ? browserShared() : null;");
    expect(page).toContain("if (newer) go(newer, true);");
    expect(page).toContain("const shared = fromShortcut ? browserShared() : null;\n    if (shared) noteOpened(code, here, shared);\n    turned();");
    expect(page).toContain("useFront(undecided, turned);");
    // A press goes through `press`, which asks first whether the page takes a newer address, and carries the press out only when it does not.
    expect(page).toContain('onClick={() => press("allow", allow)}');
    expect(page).toContain('press("refuse", () =>');
    expect(page).toMatch(/const press = \(button: "allow" \| "refuse", act: \(\) => Promise<string>\) => \{\s+const newer = turned\(\);\s+setUpdated\(newer \? \{ button, refusal \} : null\);\s+if \(!newer\) run\(act\(\)\);\s+\};/);
    expect(page).toMatch(/press\("refuse", \(\) =>\s+api\.denyCode\(code\)/);
    // Nothing answers a press without going through it.
    expect(page.split("run(").length - 1).toBe(1);
    // The address is the one the router holds, path and query: the page is told when it changes.
    expect(page).toContain("const here = route.path + route.search;");
    // Nothing is kept for one tab alone: a tab loaded again is known by what the browser says of the document.
    expect(read("src/approve-latest.ts")).not.toContain("sessionStorage");
  });
});
