// internal-qa#145, part A (Project's rulings: comments 7375064739, 7375124652): a page that shows the deep-dive queue
// finds out by itself that an assistant has claimed an entry, also when every row on it only waits.
// - While the page is in front and a row waits for a deep read or is being read, the queue is read again every quarter
//   of a minute, with the one request for the whole list. However many parts of the page show the queue (the list and
//   the panel beside it on a wide screen), it is one request an interval.
// - In the background nothing is asked; back in front the queue is read at once.
// - With no row in either state nothing is asked.
// - As before: a claim that ends is seen with the next read; a read that fails leaves the rows and takes the busy sign
//   away until a read answers.
// The reader has nothing of the browser in it, so it runs here with a stand-in for the core, for the clock and for
// whether the page is in front. `e2e/qa-145.spec.ts` checks the same in a browser.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anyPending } from "../src/queue-state";
import { watchQueue } from "../src/queue-watch";
import type { QueueEntry } from "../src/types";
import { read, walk } from "./helpers";

type State = QueueEntry["deep_read"];
type Answer = { entries: Pick<QueueEntry, "item_id" | "deep_read">[] };
const list = (...states: State[]): Answer => ({ entries: states.map((deep_read, i) => ({ item_id: "AB"[i] ?? `it_${i}`, deep_read })) });
const states = (answer: Answer | undefined) => answer?.entries.map((e) => e.deep_read);
const EVERY = 15000;

/** A stand-in core. Each read is answered when the test says so (`answer`, `refuse`), or at once from `now`. */
function setup() {
  const core = { now: list("waiting", "waiting") as Answer | Error, asked: [] as number[], held: [] as { resolve: (a: Answer) => void; reject: (e: unknown) => void }[], hold: false, front: true };
  const watch = watchQueue<Answer>({
    ask: () => {
      core.asked.push(Date.now());
      if (core.hold) return new Promise<Answer>((resolve, reject) => core.held.push({ resolve, reject }));
      return core.now instanceof Error ? Promise.reject(core.now) : Promise.resolve(structuredClone(core.now));
    },
    pending: (answer) => anyPending(answer.entries),
    inFront: () => core.front,
    every: EVERY,
    failed: () => ({ error: "said", status: 500 }),
  });
  return { core, watch };
}
/** Lets the reads that were started answer. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers({ now: 0 }));
afterEach(() => void vi.useRealTimers());

describe("one reader of the deep-dive queue for the page (internal-qa#145)", () => {
  it("reads once, however many parts of the page show the queue", async () => {
    const { core, watch } = setup();
    watch.enter();
    watch.enter();
    await settle();
    expect(core.asked).toHaveLength(1);
    expect(states(watch.view().data)).toEqual(["waiting", "waiting"]);
    // A part that comes later shows what is there and asks nothing.
    watch.enter();
    await settle();
    expect(core.asked).toHaveLength(1);
  });

  it("rows that only wait: the queue is read again every quarter of a minute, one request an interval, and the claim is seen", async () => {
    const { core, watch } = setup();
    watch.enter();
    watch.enter();
    await settle();
    await pass(EVERY - 1);
    expect(core.asked).toEqual([0]);
    // An assistant claims A at some point in the first interval.
    core.now = list("reading", "waiting");
    await pass(1);
    expect(core.asked).toEqual([0, EVERY]);
    expect(states(watch.view().data)).toEqual(["reading", "waiting"]);
    expect(watch.view().sure).toBe(true);
    // And on: each interval one request, for a minute.
    await pass(4 * EVERY);
    expect(core.asked).toEqual([0, EVERY, 2 * EVERY, 3 * EVERY, 4 * EVERY, 5 * EVERY]);
  });

  it("a claim that ends is seen with the next read, and the page goes on asking while the row waits", async () => {
    const { core, watch } = setup();
    core.now = list("reading", "waiting");
    watch.enter();
    await settle();
    core.now = list("waiting", "waiting");
    await pass(EVERY);
    expect(states(watch.view().data)).toEqual(["waiting", "waiting"]);
    await pass(EVERY);
    expect(core.asked).toHaveLength(3);
  });

  it("no row waits or is being read: nothing is asked again", async () => {
    for (const quiet of [list("ready", "none"), list()]) {
      const { core, watch } = setup();
      core.now = quiet;
      watch.enter();
      await settle();
      await pass(10 * EVERY);
      expect(core.asked).toHaveLength(1);
      // Coming back to the front asks nothing either.
      watch.front();
      await settle();
      expect(core.asked).toHaveLength(1);
    }
  });

  it("the last pending row gets its deep read: the asking stops; a new pending row starts it again", async () => {
    const { core, watch } = setup();
    core.now = list("reading");
    watch.enter();
    await settle();
    core.now = list("ready");
    await pass(EVERY);
    expect(states(watch.view().data)).toEqual(["ready"]);
    await pass(10 * EVERY);
    expect(core.asked).toHaveLength(2);
    // The user adds an item to the queue: the page reads the queue again, and from then on asks.
    core.now = list("ready", "waiting");
    watch.reload();
    await settle();
    expect(core.asked).toHaveLength(3);
    await pass(EVERY);
    expect(core.asked).toHaveLength(4);
  });

  it("in the background nothing is asked; back in front the queue is read at once, and the next read is a full interval later", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    await pass(4000);
    core.front = false;
    watch.front();
    await pass(10 * EVERY);
    expect(core.asked).toEqual([0]);
    core.now = list("reading", "waiting");
    core.front = true;
    watch.front();
    await settle();
    const back = 4000 + 10 * EVERY;
    expect(core.asked).toEqual([0, back]);
    expect(states(watch.view().data)).toEqual(["reading", "waiting"]);
    await pass(EVERY - 1);
    expect(core.asked).toHaveLength(2);
    await pass(1);
    expect(core.asked).toEqual([0, back, back + EVERY]);
  });

  it("a read made after a change counts as the interval's read: the next quiet ask is a full interval after it", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    await pass(9000);
    // Two things ask for a reload in one go (the row that changed, and the page's refresh): one read.
    watch.reload();
    watch.reload();
    await settle();
    expect(core.asked).toEqual([0, 9000]);
    await pass(EVERY - 1);
    expect(core.asked).toHaveLength(2);
    await pass(1);
    expect(core.asked).toEqual([0, 9000, 9000 + EVERY]);
  });

  it("a quiet ask that fails leaves the rows and takes `sure` away; the next answer gives it back", async () => {
    const { core, watch } = setup();
    core.now = list("reading", "waiting");
    watch.enter();
    await settle();
    const before = watch.view();
    core.now = new Error("500");
    await pass(EVERY);
    expect(watch.view().sure).toBe(false);
    expect(watch.view().data).toBe(before.data);
    expect(watch.view().error).toBeNull();
    // It goes on asking, and the answer that comes puts `sure` back, with the rows as the core has them then.
    core.now = list("reading", "waiting");
    await pass(EVERY);
    expect(core.asked).toHaveLength(3);
    expect(watch.view().sure).toBe(true);
    expect(states(watch.view().data)).toEqual(["reading", "waiting"]);
  });

  it("a load that fails takes the list away and shows the failure; nothing is asked until the page reads again", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    core.now = new Error("500");
    watch.reload();
    await settle();
    expect(watch.view()).toMatchObject({ data: undefined, error: "said", status: 500, sure: false });
    await pass(10 * EVERY);
    expect(core.asked).toHaveLength(2);
    core.now = list("waiting");
    watch.reload();
    await settle();
    expect(watch.view()).toMatchObject({ error: null, status: 200, sure: true });
    expect(states(watch.view().data)).toEqual(["waiting"]);
  });

  it("answers that arrive out of order: an older read does not undo a newer one", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    core.hold = true;
    await pass(EVERY);
    watch.front();
    expect(core.held).toHaveLength(2);
    // The read started last answers first, then the older one with what was true before.
    core.held[1].resolve(list("reading", "waiting"));
    await settle();
    core.held[0].resolve(list("waiting", "waiting"));
    await settle();
    expect(states(watch.view().data)).toEqual(["reading", "waiting"]);
    // The same with a load in between: a quiet ask from before the load says nothing after it.
    watch.front();
    watch.reload();
    await settle();
    expect(core.held).toHaveLength(4);
    core.held[3].resolve(list("ready", "waiting"));
    await settle();
    core.held[2].resolve(list("waiting", "waiting"));
    await settle();
    expect(states(watch.view().data)).toEqual(["ready", "waiting"]);
    // An older read that fails after a newer one has answered does not take `sure` away.
    watch.front();
    watch.front();
    core.held[5].resolve(list("ready", "reading"));
    await settle();
    core.held[4].reject(new Error("500"));
    await settle();
    expect(watch.view().sure).toBe(true);
    expect(states(watch.view().data)).toEqual(["ready", "reading"]);
  });

  it("a quiet ask that fails while a load is on its way does not stop the load from answering", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    core.hold = true;
    watch.reload();
    await settle();
    watch.front();
    core.held[1].reject(new Error("500"));
    await settle();
    core.held[0].resolve(list("reading", "waiting"));
    await settle();
    expect(states(watch.view().data)).toEqual(["reading", "waiting"]);
  });

  it("`asOf` moves with the loads and not with the quiet asks in between", async () => {
    const { core, watch } = setup();
    watch.enter();
    await settle();
    const first = watch.view().asOf;
    core.now = list("reading", "waiting");
    await pass(EVERY);
    core.now = list("ready", "waiting");
    await pass(EVERY);
    expect(states(watch.view().data)).toEqual(["ready", "waiting"]);
    expect(watch.view().asOf).toBe(first);
    watch.reload();
    await settle();
    expect(watch.view().asOf).toBeGreaterThan(first);
    // A quiet ask started after a load, and answering before it, carries what the load would: it counts as that load.
    const second = watch.view().asOf;
    core.hold = true;
    watch.reload();
    await settle();
    watch.front();
    core.held[1].resolve(list("ready", "waiting"));
    await settle();
    expect(watch.view().asOf).toBeGreaterThan(second);
  });

  it("when nobody shows the queue any more nothing is asked, what was read is dropped, and a read on its way says nothing", async () => {
    const { core, watch } = setup();
    watch.enter();
    watch.enter();
    await settle();
    watch.leave();
    await pass(EVERY);
    expect(core.asked).toHaveLength(2);
    core.hold = true;
    await pass(EVERY);
    expect(core.held).toHaveLength(1);
    watch.leave();
    expect(watch.view()).toMatchObject({ data: undefined, error: null, sure: true });
    core.held[0].resolve(list("reading", "waiting"));
    await pass(10 * EVERY);
    expect(watch.view().data).toBeUndefined();
    expect(core.asked).toHaveLength(3);
    // The next visit reads afresh.
    core.hold = false;
    core.now = list("waiting");
    watch.enter();
    await settle();
    expect(core.asked).toHaveLength(4);
    expect(states(watch.view().data)).toEqual(["waiting"]);
  });

  it("everyone who shows the queue hears of each change once", async () => {
    const { core, watch } = setup();
    let heard = 0;
    watch.subscribe(() => heard++);
    watch.enter();
    await settle();
    expect(heard).toBe(1);
    // The same answer again: nothing to hear.
    await pass(EVERY);
    expect(heard).toBe(1);
    core.now = list("reading", "waiting");
    await pass(EVERY);
    expect(heard).toBe(2);
  });
});

describe("where the queue is read (internal-qa#145)", () => {
  const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("the whole queue is asked for in one place, so that a page never makes one request for each part that shows it", () => {
    const askers = walk("src", [".ts", ".tsx"]).filter((f) => f !== "src/api.ts" && /api\.queue\b/.test(code(f)));
    expect(askers).toEqual(["src/queue.ts"]);
  });

  it("the interval is the quarter of a minute the other pages wait, and it is handed to the reader in one place", () => {
    expect(code("src/lib.ts")).toMatch(/export const WATCH_EVERY_MS = 15000;/);
    expect(code("src/queue.ts")).toMatch(/every: WATCH_EVERY_MS,/);
  });
});
