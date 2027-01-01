// Ticket 957, from the look at pull request 938 (c8269920642, follow-up 2): `src/today-line-late.ts` had no test of
// its own. What it holds for Today (ticket 532): how long the first list waits for the line's answer, and when a line
// that comes after the list may still be put in. What the page draws with it is in `e2e/web-532.spec.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Enough of an element for `watchList`: where it is (in the head of the page or not) and how far it is scrolled. */
class El extends EventTarget {
  scrollTop = 0;
  constructor(readonly inHead = false, readonly holdsPage = true) {
    super();
  }
  closest(sel: string) {
    return sel === ".page-head" && this.inHead ? this : null;
  }
  contains() {
    return this.holdsPage;
  }
}
const doc = Object.assign(new EventTarget(), { scrollingElement: new El() });

type Late = typeof import("../src/today-line-late");
type Session = typeof import("../src/session");
let late: Late, session: Session;
let stop = () => {};

/** An event as the browser gives it to `watchList`: at `page` or at the document, from `from`. */
const send = (at: EventTarget, type: string, from: EventTarget = at) => {
  const ev = new Event(type);
  Object.defineProperty(ev, "target", { value: from });
  at.dispatchEvent(ev);
};
const answered = () => {
  session.statusSeen.set({} as never);
  session.digestAsked.set(true);
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Element", El);
  vi.stubGlobal("document", doc);
  vi.resetModules();
  late = await import("../src/today-line-late");
  session = await import("../src/session");
  doc.scrollingElement.scrollTop = 0;
});
afterEach(() => {
  stop();
  stop = () => {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the first list of a visit to Today waits for the line's answer, and not long", () => {
  const settled = async (p: Promise<unknown>) => {
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    return done;
  };

  it("waits 200 ms", () => expect(late.LINE_WAIT_MS).toBe(200));

  it("is given at once when the answer is already there", async () => {
    answered();
    const list = ["a"];
    expect(await late.heldForLine(list)).toBe(list);
  });

  it("is kept back until the answer is there: both halves of it, the status and whether a digest is unread", async () => {
    const held = late.heldForLine("the list");
    expect(await settled(held)).toBe(false);
    session.statusSeen.set({} as never);
    expect(await settled(held)).toBe(false);
    await vi.advanceTimersByTimeAsync(120);
    expect(await settled(held)).toBe(false);
    session.digestAsked.set(true);
    expect(await settled(held)).toBe(true);
    expect(await held).toBe("the list");
  });

  it("is given after 200 ms without the answer, and not before", async () => {
    const held = late.heldForLine("the list");
    await vi.advanceTimersByTimeAsync(late.LINE_WAIT_MS - 1);
    expect(await settled(held)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(held)).toBe(true);
    // The answer, come later, finds nobody waiting.
    expect(vi.getTimerCount()).toBe(0);
    answered();
    expect(await held).toBe("the list");
  });
});

describe("a line that comes after the list may be put in only while the list is not under a finger", () => {
  it("a list drawn before the answer came first; one drawn after it did not", () => {
    stop = late.watchList(new El() as never);
    expect([late.listIsShown(), late.listCameFirst()]).toEqual([true, true]);
    stop();
    expect([late.listIsShown(), late.listCameFirst()]).toEqual([false, false]);
    answered();
    stop = late.watchList(new El() as never);
    expect([late.listIsShown(), late.listCameFirst()]).toEqual([true, false]);
  });

  for (const type of ["pointerdown", "keydown"]) {
    it(`${type} on the list counts as pressed; on the head of the page it does not`, () => {
      const page = new El();
      stop = late.watchList(page as never);
      expect(late.mayComeLate()).toBe(true);
      send(page, type, new El(true));
      expect(late.mayComeLate()).toBe(true);
      send(page, type, new El());
      expect(late.mayComeLate()).toBe(false);
      // The next time Today is opened nothing of it is left.
      stop();
      stop = late.watchList(page as never);
      expect(late.mayComeLate()).toBe(true);
    });
  }

  it("scrolled away from the top counts as pressed; back at the top it does not any more, and that is told once", () => {
    const page = new El();
    stop = late.watchList(page as never);
    const told: number[] = [];
    const off = late.returned.subscribe(() => told.push(late.returned.get()));
    send(doc, "scroll");
    expect([late.mayComeLate(), told.length]).toEqual([true, 0]);
    doc.scrollingElement.scrollTop = 300;
    send(doc, "scroll");
    expect(late.mayComeLate()).toBe(false);
    doc.scrollingElement.scrollTop = 0;
    send(doc, "scroll");
    expect(late.mayComeLate()).toBe(true);
    expect(told).toHaveLength(1);
    send(doc, "scroll");
    expect(told).toHaveLength(1);
    off();
  });

  it("a column that holds the page scrolls as the page does (a wide screen); a box that does not hold it is not looked at", () => {
    const page = new El();
    stop = late.watchList(page as never);
    const column = new El(), other = new El(false, false);
    other.scrollTop = 80;
    send(doc, "scroll", other);
    expect(late.mayComeLate()).toBe(true);
    column.scrollTop = 80;
    send(doc, "scroll", column);
    expect(late.mayComeLate()).toBe(false);
    column.scrollTop = 0;
    send(doc, "scroll", column);
    expect(late.mayComeLate()).toBe(true);
  });

  it("pressed, then scrolled away and back: the press is forgiven with the return", () => {
    const page = new El();
    stop = late.watchList(page as never);
    send(page, "pointerdown", new El());
    doc.scrollingElement.scrollTop = 10;
    send(doc, "scroll");
    doc.scrollingElement.scrollTop = 0;
    send(doc, "scroll");
    expect(late.mayComeLate()).toBe(true);
  });

  it("where less motion is asked for it is never put in late", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }));
    stop = late.watchList(new El() as never);
    expect(late.mayComeLate()).toBe(false);
  });
});
